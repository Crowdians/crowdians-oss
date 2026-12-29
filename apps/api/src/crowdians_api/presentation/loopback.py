from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from urllib.parse import urlencode
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application import client_grants as grants
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.models import (
    AuthorizationClient,
    OAuthRequest,
    User,
)

from .contracts import Payload
from .device import (
    CLIENT,
    Approve,
    CliConsent,
    Deny,
    Start,
    Tokens,
    approve_scope,
    default_scopes,
    limit,
    verification_uri,
)

RESOURCE = "urn:crowdians:cli"
NONCE = r"^[A-Za-z0-9_-]{43}$"


class Begin(Payload):
    port: int = Field(strict=True, ge=1024, le=65535)
    state: str = Field(pattern=NONCE, repr=False)
    code_challenge: str = Field(pattern=NONCE, repr=False)
    target_repository_id: UUID | None = None


class Lookup(Payload):
    request_id: UUID


class Started(BaseModel):
    request_id: UUID
    verification_uri: str
    expires_in: int


class Callback(BaseModel):
    redirect_uri: str = Field(repr=False)


class Exchange(Payload):
    code: SecretStr = Field(min_length=43, max_length=43)
    code_verifier: SecretStr = Field(min_length=43, max_length=128)
    redirect_uri: str = Field(max_length=128)


async def pending(db, user, request_id):
    row = await db.get(OAuthRequest, request_id, with_for_update=True)
    if (
        not row
        or row.client_id != CLIENT
        or row.resource != RESOURCE
        or row.user_id not in (None, user.id)
    ):
        raise HTTPException(404, "not_found")
    if row.expires_at <= datetime.now(UTC):
        raise HTTPException(400, "expired_token")
    if row.code_hash:
        raise HTTPException(409, "already_decided")
    return row


def loopback_router(settings, sessions, account):
    def no_store(response: Response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"

    router = APIRouter(
        prefix="/cli/loopback", tags=["CLI"], dependencies=[Depends(no_store)]
    )

    @router.post("/start", response_model=Started, status_code=201)
    async def start(
        body: Begin, request: Request, db: AsyncSession = Depends(sessions)
    ):
        uri = verification_uri(settings)
        await limit(db, "loopback:" + request.client.host, 10)
        row = OAuthRequest(
            client_id=CLIENT,
            resource=RESOURCE,
            repository_scope="account",
            repository_id=body.target_repository_id,
            scopes=Start().scopes,
            redirect_uri=f"http://127.0.0.1:{body.port}/callback",
            challenge=body.code_challenge,
            state=body.state,
            expires_at=datetime.now(UTC) + timedelta(minutes=10),
        )
        db.add(row)
        await db.commit()
        return Started(request_id=row.id, verification_uri=uri, expires_in=600)

    @router.post("/lookup", response_model=CliConsent)
    async def lookup(
        body: Lookup,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row = await pending(db, user, body.request_id)
        if row.repository_id and not await grants.eligible(
            db, user.id, row.repository_id
        ):
            raise HTTPException(404, "target_repository_unavailable")
        row.user_id = user.id
        client = await db.get(AuthorizationClient, CLIENT)
        await db.commit()
        return CliConsent(
            request_id=row.id,
            client_kind=client.kind,
            client_name=client.name,
            repository_scope="account",
            repository_id=None,
            target_repository_id=row.repository_id,
            default_scopes=default_scopes(row.scopes),
            scopes=row.scopes,
            expires_at=row.expires_at,
        )

    @router.post("/decision", response_model=Callback)
    async def decision(
        body: Approve | Deny,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row = await pending(db, user, body.request_id)
        if row.user_id != user.id:
            raise HTTPException(404, "not_found")
        result = {"state": row.state}
        if isinstance(body, Deny):
            result["error"] = "access_denied"
            await db.delete(row)
        else:
            await approve_scope(db, row, user, body)
            result["code"] = token_urlsafe(32)
            row.code_hash = grants.digest(result["code"])
            row.expires_at = datetime.now(UTC) + timedelta(seconds=60)
        callback = row.redirect_uri + "?" + urlencode(result)
        await db.commit()
        return Callback(redirect_uri=callback)

    @router.post("/token", response_model=Tokens)
    async def token(
        body: Exchange, request: Request, db: AsyncSession = Depends(sessions)
    ):
        await limit(db, "loopback-token:" + request.client.host, 30)
        client = await db.get(AuthorizationClient, CLIENT)
        try:
            result = await grants.redeem_code(
                db,
                client,
                code=body.code.get_secret_value(),
                verifier=body.code_verifier.get_secret_value(),
                redirect_uri=body.redirect_uri,
                resource=RESOURCE,
            )
        except grants.InvalidAuthorizationCode:
            await db.commit()
            raise HTTPException(400, "invalid_grant") from None
        await db.commit()
        if not result:
            raise HTTPException(400, "access_denied")
        track(db, result["user_id"], "cli_connected", "cli")
        return result

    return router
