from datetime import UTC, datetime, timedelta
from secrets import choice, token_urlsafe
from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import case, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application import client_grants as grants
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.models import (
    AuthorizationClient,
    DeviceApproval,
    Repository,
    RequestLimit,
    User,
)

from .auth import client_grant
from .contracts import Payload, error_responses

CLIENT = "crowdians-cli"
POLL_INTERVAL_SECONDS = 2
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
Scope = Literal["documents:read", "candidates:submit", "repositories:create"]
Scopes = Annotated[list[Scope], Field(min_length=1, max_length=3)]


BASE_SCOPES = ["documents:read", "candidates:submit"]


def default_scopes(requested):
    return [scope for scope in BASE_SCOPES if scope in requested]


class Start(Payload):
    target_repository_id: UUID | None = None
    repository_scope: Literal["account"] | None = None
    repository_id: UUID | None = None
    scopes: Scopes = Field(
        default_factory=lambda: [
            "documents:read",
            "candidates:submit",
            "repositories:create",
        ]
    )


class DeviceCode(BaseModel):
    device_code: str = Field(repr=False)
    user_code: str = Field(repr=False)
    verification_uri: str
    verification_uri_complete: str = Field(
        repr=False,
        description="브라우저 전용 주소. #user_code 조각은 읽은 즉시 제거하며 로그에 기록하지 않습니다.",
    )
    expires_in: int
    interval: int


class Lookup(Payload):
    user_code: str = Field(max_length=32, repr=False)


class Consent(BaseModel):
    repository_scope: Literal["account", "repository"]
    default_scopes: list[str]
    request_id: UUID
    client_kind: str
    client_name: str
    repository_id: UUID | None
    scopes: Scopes
    expires_at: datetime


class CliConsent(Consent):
    target_repository_id: UUID | None = None


class Approve(Payload):
    request_id: UUID
    decision: Literal["approve"]
    repository_id: UUID | None = None
    repository_scope: Literal["repository", "account", "selected"] | None = None
    repository_ids: list[UUID] | None = Field(
        default=None,
        description="selected에서만 지정합니다. 범위를 확대하려면 새로 승인해야 합니다.",
    )
    quick_record_repository_id: UUID | None = Field(
        default=None,
        description="MCP 간편 기록에 동의한 경우에만 지정하는 검토함 저장소입니다.",
    )
    scopes: Scopes


async def check_unverified_scope(db, row, user, body: Approve):
    if body.repository_scope not in ("selected", "account") or not set(
        default_scopes(row.scopes)
    ).issubset(body.scopes):
        raise HTTPException(403, "invalid_scope")
    # Use the same owner-before-repository lock order as token issuance.
    if not await grants.eligible(db, user.id, None):
        raise HTTPException(403, "invalid_grant")
    if body.repository_scope == "account" and not await db.scalar(
        select(Repository.id)
        .where(Repository.owner_id == user.id, Repository.deleted_at.is_(None))
        .limit(1)
        .with_for_update(read=True)
    ):
        raise HTTPException(400, "invalid_repository_scope")


async def approve_scope(db, row, user, body: Approve, *, unverified=False):
    if unverified:
        await check_unverified_scope(db, row, user, body)
    mode = body.repository_scope or row.repository_scope
    if row.repository_scope == "account" and row.repository_id:
        if not await grants.eligible(db, user.id, row.repository_id):
            raise HTTPException(404, "not_found")
        if mode == "selected" and row.repository_id not in (body.repository_ids or []):
            raise HTTPException(400, "invalid_repository_scope")
    if row.repository_scope == "repository":
        if (
            mode != "repository"
            or not body.repository_id
            or body.repository_ids is not None
            or row.repository_id not in (None, body.repository_id)
            or not await grants.eligible(db, user.id, body.repository_id)
        ):
            raise HTTPException(404, "not_found")
    elif mode == "repository" or body.repository_id is not None:
        raise HTTPException(400, "invalid_repository_scope")
    if not grants.permitted(row.scopes, body.scopes) or not set(
        body.scopes
    ).intersection({"documents:read", "candidates:submit"}):
        raise HTTPException(403, "invalid_scope")
    if "repositories:create" in body.scopes and mode != "account":
        raise HTTPException(403, "invalid_scope")
    ids = body.repository_ids or []
    if mode == "selected":
        if not ids or len(set(ids)) != len(ids):
            raise HTTPException(400, "invalid_repository_scope")
        owned = select(Repository.id).where(
            Repository.id.in_(ids),
            Repository.owner_id == user.id,
            Repository.deleted_at.is_(None),
        )
        if unverified:
            owned = owned.order_by(Repository.id).with_for_update(read=True)
        found = await db.scalars(owned)
        if set(found) != set(ids):
            raise HTTPException(404, "not_found")
    elif body.repository_ids is not None:
        raise HTTPException(400, "invalid_repository_scope")
    quick = body.quick_record_repository_id
    if quick is not None:
        if row.client_id == CLIENT or "candidates:submit" not in body.scopes:
            raise HTTPException(403, "invalid_scope")
        if mode == "repository" or (mode == "selected" and quick not in ids):
            raise HTTPException(400, "invalid_repository_scope")
        if mode == "account" and not await grants.eligible(db, user.id, quick):
            raise HTTPException(404, "not_found")
    row.quick_record_repository_id = quick
    row.repository_ids = [str(i) for i in ids]
    row.repository_scope = mode
    row.repository_id = body.repository_id
    row.scopes = sorted(set(body.scopes))


class LoginCodeRequest(Payload):
    repository_scope: Literal["account", "selected"]
    repository_ids: list[UUID] | None = None
    scopes: Scopes


class LoginCode(BaseModel):
    code: str = Field(repr=False)
    expires_at: datetime
    expires_in_seconds: int


class ExchangeCode(Payload):
    code: SecretStr = Field(max_length=256)


class Deny(Payload):
    request_id: UUID
    decision: Literal["deny"]


class Poll(Payload):
    device_code: SecretStr = Field(min_length=1, max_length=256)


class Refresh(Payload):
    refresh_token: SecretStr = Field(min_length=1, max_length=256)


class GrantView(BaseModel):
    grant_id: UUID
    repository_id: UUID | None
    repository_scope: Literal["repository", "account", "selected"]
    user_id: UUID
    scopes: Scopes


class Tokens(GrantView):
    token_type: Literal["Bearer"]
    access_token: str = Field(repr=False)
    refresh_token: str = Field(repr=False)
    expires_in: int
    refresh_expires_at: datetime


class Identity(GrantView):
    user_id: UUID
    display_name: str
    repository_name: str | None
    expires_at: datetime
    renewable: bool


async def limit(db, label, maximum):
    now = datetime.now(UTC)
    key = grants.digest("cli:" + label)
    query = insert(RequestLimit).values(
        key=key, count=1, until=now + timedelta(minutes=10)
    )

    query = query.on_conflict_do_update(
        index_elements=["key"],
        set_={
            "count": case((RequestLimit.until <= now, 1), else_=RequestLimit.count + 1),
            "until": case(
                (RequestLimit.until <= now, query.excluded.until),
                else_=RequestLimit.until,
            ),
        },
    ).returning(RequestLimit.count, RequestLimit.until)
    count, until = (await db.execute(query)).one()
    if count > maximum:
        await db.commit()
        raise HTTPException(
            429,
            "rate_limited",
            headers={
                "Retry-After": str(max(1, int((until - now).total_seconds()) + 1))
            },
        )

    return key


def check_pending(row):
    if not row or row.expires_at <= datetime.now(UTC):
        raise HTTPException(400, "expired_token")
    if row.status != "pending":
        raise HTTPException(409, "already_decided")


def verification_uri(settings):
    uri = settings.cli_verification_uri
    local = settings.environment.strip().lower() in {"development", "test", "local"}
    if not uri and local:
        return "http://localhost:3000/cli/authorize"
    parsed = urlsplit(uri or "")
    if (
        parsed.hostname
        and not parsed.username
        and not parsed.query
        and not parsed.fragment
        and (
            parsed.scheme == "https"
            or (
                local
                and parsed.scheme == "http"
                and parsed.hostname in {"localhost", "127.0.0.1", "::1"}
            )
        )
    ):
        return uri
    raise HTTPException(503, "auth_unconfigured")


def device_router(settings, sessions, account):
    def no_store(response: Response):
        response.headers["Cache-Control"] = "no-store"

    router = APIRouter(
        prefix="/cli",
        tags=["CLI"],
        dependencies=[Depends(no_store)],
        responses=error_responses(
            {
                400: "invalid_user_code, expired_token, authorization_pending, access_denied, cli_update_required, invalid_repository_scope",
                401: "unauthorized, invalid_grant",
                403: "invalid_scope",
                404: "not_found",
                409: "already_decided",
                429: "rate_limited, slow_down",
                503: "auth_unconfigured",
            }
        ),
    )

    @router.post(
        "/login-code",
        status_code=201,
        response_model=LoginCode,
        description="CSRF 검증을 마친 웹 BFF 전용. 이전 코드를 무효화하고 10분간 유효한 일회용 코드를 발급합니다.",
    )
    async def login_code(
        body: LoginCodeRequest,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await limit(db, f"issue-code:{user.id}", 10)
        # Both paths lock the owner before the approval, even across instances.
        if not await grants.eligible(db, user.id, None):
            raise HTTPException(401, "unauthorized")
        code = token_urlsafe(24)
        now = datetime.now(UTC)
        row = DeviceApproval(
            id=uuid4(),
            client_id=CLIENT,
            user_id=user.id,
            device_hash=grants.digest(token_urlsafe(32)),
            code_hash=grants.digest("login:" + code),
            repository_scope="account",
            scopes=Start().scopes,
            status="login_ready",
            expires_at=now + timedelta(minutes=10),
            next_poll=now,
            interval=0,
        )
        await approve_scope(
            db,
            row,
            user,
            Approve(request_id=row.id, decision="approve", **body.model_dump()),
        )
        await db.execute(
            update(DeviceApproval)
            .where(
                DeviceApproval.user_id == user.id,
                DeviceApproval.client_id == CLIENT,
                DeviceApproval.status == "login_ready",
            )
            .values(status="login_replaced")
        )
        db.add(row)
        await db.commit()
        return LoginCode(code=code, expires_at=row.expires_at, expires_in_seconds=600)

    @router.post(
        "/login-code/exchange",
        response_model=Tokens,
        description="CLI 전용. 코드를 한 번만 교환합니다. IP당 10분에 30회까지 시도할 수 있습니다.",
        responses=error_responses(
            {400: "invalid_code, expired_code, used_code, replaced_code, access_denied"}
        ),
    )
    async def exchange_code(
        body: ExchangeCode, request: Request, db: AsyncSession = Depends(sessions)
    ):
        await limit(db, "exchange-code:" + request.client.host, 30)
        lookup = select(DeviceApproval).where(
            DeviceApproval.client_id == CLIENT,
            DeviceApproval.code_hash
            == grants.digest("login:" + body.code.get_secret_value()),
        )
        owner = await db.scalar(lookup.with_only_columns(DeviceApproval.user_id))
        if not owner or not await grants.eligible(db, owner, None):
            await db.commit()
            raise HTTPException(400, "invalid_code")
        row = await db.scalar(lookup.with_for_update())
        if (
            not row
            or row.status != "login_ready"
            or row.expires_at <= datetime.now(UTC)
        ):
            reason = {
                "login_used": "used_code",
                "login_replaced": "replaced_code",
                "login_ready": "expired_code",
            }.get(row.status if row else None, "invalid_code")
            await db.commit()
            raise HTTPException(400, reason)
        client = await db.get(AuthorizationClient, CLIENT)
        result = await grants.issue(db, client, row)
        row.status = "login_used"
        await db.commit()
        if not result:
            raise HTTPException(400, "access_denied")
        track(db, row.user_id, "cli_connected", "cli")
        return result

    @router.post(
        "/device/code",
        status_code=201,
        response_model=DeviceCode,
        description="승인 URL과 사용자 코드만 표시합니다. device_code는 CLI 메모리에만 보관합니다.",
    )
    async def start(
        body: Start, request: Request, db: AsyncSession = Depends(sessions)
    ):
        if not body.repository_scope:
            raise HTTPException(400, "cli_update_required")
        if body.repository_id is not None:
            raise HTTPException(400, "invalid_repository_scope")
        if not set(body.scopes).intersection({"documents:read", "candidates:submit"}):
            raise HTTPException(403, "invalid_scope")
        uri = verification_uri(settings)
        await limit(db, "start:" + request.client.host, 10)
        return await start_device(
            db,
            CLIENT,
            uri,
            body.scopes,
            interval=POLL_INTERVAL_SECONDS,
            target=body.target_repository_id,
        )

    router.include_router(
        device_consent_router(sessions, account, CLIENT), prefix="/device"
    )

    @router.post(
        "/device/token",
        response_model=Tokens,
        description="승인 대기 중 interval초 이상 간격으로 폴링합니다. slow_down이면 Retry-After로 간격을 늘립니다.",
    )
    async def poll(body: Poll, request: Request, db: AsyncSession = Depends(sessions)):
        await limit(db, "poll:" + request.client.host, 1500)
        row = await poll_device(db, CLIENT, body.device_code.get_secret_value())
        client = await db.get(AuthorizationClient, CLIENT)
        result = await grants.issue(db, client, row)
        row.status = "consumed"
        await db.commit()
        if not result:
            raise HTTPException(400, "access_denied")
        track(db, row.user_id, "cli_connected", "cli")
        return result

    @router.post(
        "/refresh",
        response_model=Tokens,
        description="CLI 전용 refresh를 회전합니다. 이전 토큰 재사용 시 연결을 폐기하며 최초 발급 후 30일을 넘기지 않습니다.",
    )
    async def refresh(
        body: Refresh, request: Request, db: AsyncSession = Depends(sessions)
    ):
        await limit(db, "refresh:" + request.client.host, 120)
        result = await grants.exchange(
            db, CLIENT, body.refresh_token.get_secret_value()
        )
        await db.commit()
        if not result:
            raise HTTPException(401, "invalid_grant")
        return result

    @router.get(
        "/me", response_model=Identity, description="Authorization: Bearer CLI access"
    )
    async def me(request: Request, db: AsyncSession = Depends(sessions)):
        grant = await client_grant(db, request, None)
        if grant.client_kind != "cli":
            raise HTTPException(401, "unauthorized")
        return dict(
            grant_id=grant.id,
            repository_scope=grant.repository_scope,
            repository_id=grant.repository_id,
            scopes=grant.scopes,
            user_id=grant.user_id,
            display_name=(await db.get(User, grant.user_id)).display_name,
            repository_name=(await db.get(Repository, grant.repository_id)).name
            if grant.repository_id
            else None,
            expires_at=grant.refresh_until or grant.expires_at,
            renewable=bool(grant.refresh_until),
        )

    @router.post(
        "/revoke",
        status_code=204,
        description="Authorization: Bearer CLI access 또는 refresh로 해당 연결 전체를 폐기합니다.",
    )
    async def revoke(request: Request, db: AsyncSession = Depends(sessions)):
        scheme, _, secret = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not secret:
            raise HTTPException(401, "unauthorized")
        await grants.revoke(db, "cli", secret)
        await db.commit()

    return router


def device_digest(client_id, resource, secret):
    # Existing CLI secrets have no OAuth resource. MCP codes are audience-bound.
    if client_id == CLIENT:
        return grants.digest(secret)
    return grants.digest(f"{client_id}\n{resource}\n{secret}")


async def start_device(
    db, client_id, uri, scopes, *, interval, resource=None, target=None
):
    secret = token_urlsafe(32)
    code = "".join(choice(ALPHABET) for _ in range(8))
    now = datetime.now(UTC)
    db.add(
        DeviceApproval(
            client_id=client_id,
            device_hash=device_digest(client_id, resource, secret),
            repository_id=target,
            code_hash=grants.digest(code),
            repository_scope="account",
            scopes=sorted(set(scopes)),
            status="pending",
            expires_at=now + timedelta(minutes=10),
            next_poll=now + timedelta(seconds=interval),
            interval=interval,
        )
    )
    await db.commit()
    user_code = code[:4] + "-" + code[4:]
    return dict(
        device_code=secret,
        user_code=user_code,
        verification_uri_complete=f"{uri}#user_code={user_code}",
        verification_uri=uri,
        expires_in=600,
        interval=interval,
    )


async def poll_device(db, client_id, secret, *, resource=None):
    row = await db.scalar(
        select(DeviceApproval)
        .where(
            DeviceApproval.client_id == client_id,
            DeviceApproval.device_hash == device_digest(client_id, resource, secret),
        )
        .with_for_update()
    )
    now = datetime.now(UTC)
    if not row or row.expires_at <= now or row.status == "consumed":
        await db.commit()
        raise HTTPException(400, "expired_token")
    if now < row.next_poll:
        row.interval += 5
        row.next_poll = now + timedelta(seconds=row.interval)
        await db.commit()
        raise HTTPException(
            429, "slow_down", headers={"Retry-After": str(row.interval)}
        )
    if row.status == "pending":
        row.next_poll = now + timedelta(seconds=row.interval)
        await db.commit()
        raise HTTPException(400, "authorization_pending")
    if row.status != "approved":
        await db.commit()
        raise HTTPException(400, "access_denied")
    return row


def device_consent_router(sessions, account, client_id):
    """The route selects the client. Neither the browser nor the code can switch it."""
    router = APIRouter()

    @router.post(
        "/lookup",
        response_model=CliConsent,
        description="웹 BFF 전용. 코드 입력 후 로그인 계정에 승인 요청을 귀속합니다.",
    )
    async def lookup(
        body: Lookup,
        request: Request,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        ip = request.headers.get("x-client-ip") or request.client.host
        attempts = [
            await limit(db, f"lookup:{user.id}", 5),
            await limit(db, "lookup-ip:" + ip, 30),
        ]
        code = body.user_code.strip().upper().replace("-", "")
        row = await db.scalar(
            select(DeviceApproval)
            .where(
                DeviceApproval.client_id == client_id,
                DeviceApproval.code_hash == grants.digest(code),
            )
            .with_for_update()
        )
        if not row or row.user_id not in (None, user.id):
            await db.commit()
            raise HTTPException(400, "invalid_user_code")
        check_pending(row)
        if row.repository_id and not await grants.eligible(
            db, user.id, row.repository_id
        ):
            await db.commit()
            if row.repository_scope == "account":
                raise HTTPException(404, "target_repository_unavailable")
            raise HTTPException(404, "not_found")
        # Release the two reserved attempts only after a successful lookup.
        await db.execute(
            update(RequestLimit)
            .where(RequestLimit.key.in_(attempts))
            .values(count=RequestLimit.count - 1)
        )
        row.user_id = user.id
        client = await db.get(AuthorizationClient, row.client_id)
        await db.commit()
        return dict(
            request_id=row.id,
            client_kind=client.kind,
            client_name=client.name,
            repository_id=row.repository_id
            if row.repository_scope == "repository"
            else None,
            target_repository_id=row.repository_id
            if row.repository_scope == "account"
            else None,
            repository_scope=row.repository_scope,
            default_scopes=default_scopes(row.scopes),
            scopes=row.scopes,
            expires_at=row.expires_at,
        )

    @router.post(
        "/decision",
        status_code=204,
        description="웹 BFF 전용. 본인 계정 또는 선택한 저장소와 요청된 권한을 승인하거나 거절합니다.",
    )
    async def decision(
        body: Approve | Deny,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row = await db.get(DeviceApproval, body.request_id, with_for_update=True)
        if not row or row.client_id != client_id or row.user_id != user.id:
            raise HTTPException(404, "not_found")
        check_pending(row)
        if body.decision == "approve":
            await approve_scope(db, row, user, body, unverified=client_id != CLIENT)
            row.status = "approved"
        else:
            row.status = "denied"
        await db.commit()

    return router
