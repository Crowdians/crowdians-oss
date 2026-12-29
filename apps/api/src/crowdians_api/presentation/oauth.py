import hmac
import re
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from urllib.parse import urlencode, urlsplit
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application import client_grants as grants
from crowdians_api.domain.mcp_clients import APP_KEYS, AppKey, allowed_callback
from crowdians_api.infrastructure import cimd
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.pending_mcp import (
    PendingRequest,
    PendingStore,
    PendingUnavailable,
)
from crowdians_api.infrastructure.persistence.models import (
    AuthorizationClient,
    Grant,
    OAuthRequest,
    Repository,
    User,
)

from .auth import client_grant
from .contracts import Payload
from .device import (
    BASE_SCOPES,
    Approve,
    Consent,
    Deny,
    DeviceCode,
    approve_scope,
    default_scopes,
    device_consent_router,
    limit,
    poll_device,
    start_device,
    verification_uri,
)
from .mcp_gateway import source_ip

SCOPES = [*BASE_SCOPES, "repositories:create"]
DEVICE_CLIENT = "crowdians-pickle"
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"
HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}


class MCPConsent(Consent):
    client_id: str
    default_scopes: list[str]
    verified: bool
    callback_host: str
    app_key: AppKey | None
    callback_uri: str


class Lookup(Payload):
    request_id: UUID


class Callback(Payload):
    redirect_uri: str


def error(code):
    return JSONResponse({"error": code}, status_code=400, headers=HEADERS)


def device_error(exc):
    return JSONResponse(
        {"error": exc.detail},
        status_code=429 if exc.detail == "rate_limited" else 400,
        headers={**HEADERS, **(exc.headers or {})},
    )


def oauth_router(settings, sessions, account, store: PendingStore):
    def configured():
        parsed = urlsplit(resource)
        local = settings.environment in (
            "development",
            "local",
            "test",
        ) and parsed.hostname in ("localhost", "127.0.0.1")
        if (
            not parsed.hostname
            or parsed.username is not None
            or parsed.path != "/mcp"
            or parsed.query
            or parsed.fragment
            or parsed.scheme not in (["https", "http"] if local else ["https"])
            or len(key) < 32
        ):
            raise HTTPException(503, "auth_unconfigured")

    resource = settings.mcp_server_url or ""
    issuer = resource.removesuffix("/mcp")
    key = (
        settings.mcp_gateway_secret.get_secret_value()
        if settings.mcp_gateway_secret
        else ""
    )
    router = APIRouter(tags=["Remote MCP"], dependencies=[Depends(configured)])
    router.include_router(
        device_consent_router(sessions, account, DEVICE_CLIENT),
        prefix="/api/v1/mcp/device",
    )

    @router.get("/.well-known/oauth-protected-resource/mcp")
    @router.get("/.well-known/oauth-protected-resource")
    async def protected():
        return dict(
            resource=resource,
            authorization_servers=[issuer],
            scopes_supported=SCOPES,
            bearer_methods_supported=["header"],
        )

    @router.get("/.well-known/oauth-authorization-server")
    async def metadata():
        return dict(
            issuer=issuer,
            authorization_response_iss_parameter_supported=True,
            client_id_metadata_document_supported=bool(store.url),
            authorization_endpoint=issuer + "/oauth/authorize",
            device_authorization_endpoint=issuer + "/oauth/device/authorize",
            token_endpoint=issuer + "/oauth/token",
            scopes_supported=SCOPES,
            response_types_supported=["code"],
            grant_types_supported=["authorization_code", "refresh_token", DEVICE_GRANT],
            code_challenge_methods_supported=["S256"],
            token_endpoint_auth_methods_supported=["none"],
        )

    @router.post("/oauth/device/authorize", response_model=DeviceCode)
    async def device(request: Request, db: AsyncSession = Depends(sessions)):
        if (
            request.headers.get("content-type", "").split(";")[0]
            != "application/x-www-form-urlencoded"
        ):
            return error("invalid_request")
        form = await request.form()
        if len(form) != len(form.multi_items()) or "redirect_uri" in form:
            return error("invalid_request")
        if form.get("client_id") != DEVICE_CLIENT:
            return error("invalid_client")
        if form.get("resource") != resource:
            return error("invalid_target")
        scopes = form.get("scope", "documents:read").split()
        if not grants.permitted(SCOPES, scopes) or not default_scopes(scopes):
            return error("invalid_scope")
        try:
            ip = source_ip(request, key, pinned=True)
            await limit(db, "mcp-device:" + ip, 10)
        except HTTPException as exc:
            return device_error(exc)
        client = await db.get(AuthorizationClient, DEVICE_CLIENT)
        if not client or client.kind != "mcp":
            return error("invalid_client")
        web = urlsplit(verification_uri(settings))
        data = await start_device(
            db,
            client.id,
            f"{web.scheme}://{web.netloc}/mcp/device",
            scopes,
            resource=resource,
            interval=5,
        )
        return JSONResponse(data, headers=HEADERS)

    @router.get("/oauth/authorize")
    async def authorize(request: Request, db: AsyncSession = Depends(sessions)):
        q = request.query_params
        client_id = q.get("client_id", "")
        callback = q.get("redirect_uri", "")
        if (
            len(q) != len(q.multi_items())
            or not callback
            or not client_id
            or client_id == DEVICE_CLIENT
            or any("\x00" in value for value in q.values())
            or q.get("response_type") != "code"
            or q.get("resource") != resource
            or q.get("code_challenge_method") != "S256"
            or not re.fullmatch("[A-Za-z0-9_-]{43}", q.get("code_challenge", ""))
            or not 0 < len(q.get("state", "")) <= 2048
        ):
            return error("invalid_request")
        # 생략된 OAuth 요청 범위는 승인 화면의 기본값과 별도로 유지한다.
        implicit = (
            " ".join(BASE_SCOPES)
            if client_id == "crowdians-claude"
            else "documents:read"
        )
        scopes = q.get("scope", implicit).split()
        if not grants.permitted(SCOPES, scopes) or not set(scopes).intersection(
            BASE_SCOPES
        ):
            return error("invalid_scope")
        pinned = client_id in APP_KEYS
        ip = source_ip(request, key, pinned)
        await limit(db, ("oauth:" if pinned else "cimd:") + ip, 120)
        web = urlsplit(verification_uri(settings))
        request_id = uuid4()
        data = PendingRequest(
            client_id=client_id,
            redirect_uri=callback,
            resource=resource,
            scopes=sorted(set(scopes)),
            challenge=q["code_challenge"],
            state=q["state"],
            expires_at=datetime.now(UTC) + timedelta(minutes=10),
        )
        if pinned:
            client = await db.get(AuthorizationClient, client_id)
            if (
                not client
                or client.kind != "mcp"
                or not allowed_callback(client_id, client.redirect_uris, callback)
            ):
                return error("invalid_request")
            db.add(
                OAuthRequest(
                    id=request_id, repository_scope="account", **data.model_dump()
                )
            )
            await db.commit()
        else:
            await db.commit()
            if not store.url:
                raise PendingUnavailable
            if not await cimd.callbacks(client_id, callback):
                return error("invalid_request")
            await store.save(request_id, data)
        return RedirectResponse(
            f"{web.scheme}://{web.netloc}/mcp/authorize?request_id={request_id}",
            302,
            headers=HEADERS,
        )

    async def pending(db, user, body):
        row = await db.get(OAuthRequest, body.request_id, with_for_update=True)
        original = None
        if not row and store.url:
            original = await store.read(body.request_id)
            if original:
                data = PendingRequest.model_validate_json(original)
                if data.client_id in APP_KEYS:
                    raise HTTPException(400, "invalid_request")
                row = OAuthRequest(
                    id=body.request_id, repository_scope="account", **data.model_dump()
                )
        if not row or row.resource != resource or row.expires_at <= datetime.now(UTC):
            raise HTTPException(400, "expired_token")
        if row.user_id not in (None, user.id):
            raise HTTPException(404, "not_found")
        if row.code_hash:
            raise HTTPException(409, "already_decided")
        if original:
            return row, original, cimd.public_host(row.client_id)
        client = await db.get(AuthorizationClient, row.client_id)
        if (
            not client
            or client.kind != "mcp"
            or not allowed_callback(client.id, client.redirect_uris, row.redirect_uri)
        ):
            raise HTTPException(400, "invalid_request")
        return row, None, client.name

    @router.post("/api/v1/mcp/lookup", response_model=MCPConsent)
    async def lookup(
        body: Lookup,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row, _, name = await pending(db, user, body)
        return MCPConsent(
            client_id=row.client_id,
            verified=row.client_id in APP_KEYS,
            app_key=APP_KEYS.get(row.client_id),
            callback_uri=row.redirect_uri,
            callback_host=urlsplit(row.redirect_uri).hostname,
            default_scopes=default_scopes(row.scopes),
            request_id=row.id,
            client_kind="mcp",
            client_name=name,
            repository_id=None,
            repository_scope=row.repository_scope,
            scopes=row.scopes,
            expires_at=row.expires_at,
        )

    @router.post("/api/v1/mcp/decision", response_model=Callback)
    async def decide(
        body: Approve | Deny,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row, original, name = await pending(db, user, body)
        result = {"state": row.state, "iss": issuer}
        if isinstance(body, Approve):
            await approve_scope(db, row, user, body, unverified=bool(original))
        if original:
            if not await store.consume(row.id, original):
                if await db.get(OAuthRequest, row.id):
                    raise HTTPException(409, "already_decided")
                raise HTTPException(400, "expired_token")
            if row.expires_at <= datetime.now(UTC):
                raise HTTPException(400, "expired_token")
        if isinstance(body, Deny):
            result["error"] = "access_denied"
            if not original:
                await db.delete(row)
        else:
            if original:
                await db.execute(
                    insert(AuthorizationClient)
                    .values(id=row.client_id, kind="mcp", name=name, redirect_uris=[])
                    .on_conflict_do_nothing(index_elements=["id"])
                )
                client = await db.get(AuthorizationClient, row.client_id)
                if not client or client.kind != "mcp":
                    raise HTTPException(400, "invalid_request")
                db.add(row)
            result["code"] = token_urlsafe(32)
            row.user_id = user.id
            row.code_hash = grants.digest(result["code"])
            row.expires_at = datetime.now(UTC) + timedelta(seconds=60)
        await db.commit()
        return JSONResponse(
            {"redirect_uri": row.redirect_uri + "?" + urlencode(result)},
            headers=HEADERS,
        )

    @router.post("/oauth/token")
    async def token(request: Request, db: AsyncSession = Depends(sessions)):
        if (
            request.headers.get("content-type", "").split(";")[0]
            != "application/x-www-form-urlencoded"
        ):
            return error("invalid_request")
        form = await request.form()
        grant_type = form.get("grant_type")
        client_id = form.get("client_id", "")
        # Antigravity may omit resource on refresh. The original grant is
        # bound to this client and this server serves a single MCP resource.
        implicit_target = (
            grant_type == "refresh_token"
            and "resource" not in form
            and APP_KEYS.get(client_id) == "antigravity"
        )
        if len(form) != len(form.multi_items()) or (
            not implicit_target and form.get("resource") != resource
        ):
            return error("invalid_target")
        client = await db.get(AuthorizationClient, client_id)
        if (
            not client
            or client.kind != "mcp"
            or (
                client.id != DEVICE_CLIENT
                and client.id not in APP_KEYS
                and not client.id.startswith("https://")
            )
        ):
            return error("invalid_client")
        if grant_type == DEVICE_GRANT:
            if client.id != DEVICE_CLIENT:
                return error("unauthorized_client")
            secret = form.get("device_code", "")
            if not 0 < len(secret) <= 256:
                return error("invalid_request")
            try:
                ip = source_ip(request, key, pinned=True)
                await limit(db, "mcp-poll:" + ip, 1500)
                row = await poll_device(db, client.id, secret, resource=resource)
            except HTTPException as exc:
                return device_error(exc)
            data = await grants.issue(db, client, row)
            row.status = "consumed"
        elif grant_type == "authorization_code":
            if client.id == DEVICE_CLIENT:
                return error("unauthorized_client")
            verifier = form.get("code_verifier", "")
            redirect = form.get("redirect_uri", "")
            if not re.fullmatch(r"[A-Za-z0-9._~-]{43,128}", verifier) or (
                client.id in APP_KEYS
                and not allowed_callback(client.id, client.redirect_uris, redirect)
            ):
                return error("invalid_grant")
            try:
                data = await grants.redeem_code(
                    db,
                    client,
                    code=form.get("code", ""),
                    verifier=verifier,
                    redirect_uri=redirect,
                    resource=resource,
                )
            except grants.InvalidAuthorizationCode:
                data = None
        elif grant_type == "refresh_token":
            data = await grants.exchange(db, client.id, form.get("refresh_token", ""))
        else:
            return error("unsupported_grant_type")
        if not data:
            await db.commit()
            return error("invalid_grant")
        # The private API accepts only a gateway-derived credential, never the public bearer.
        grant = await db.get(Grant, data["grant_id"])
        internal = hmac.digest(
            key.encode(), (resource + "\n" + data["access_token"]).encode(), "sha256"
        ).hex()
        grant.token_hash = grants.digest(internal)
        await db.commit()
        if grant_type in ("authorization_code", DEVICE_GRANT):
            track(db, grant.user_id, "mcp_connected", "mcp")
        return JSONResponse(
            {
                **{
                    k: data[k]
                    for k in (
                        "access_token",
                        "refresh_token",
                        "expires_in",
                        "token_type",
                    )
                },
                "scope": " ".join(data["scopes"]),
            },
            headers=HEADERS,
        )

    @router.get("/api/v1/mcp/context")
    async def context(request: Request, db: AsyncSession = Depends(sessions)):
        grant = await client_grant(db, request, None)
        if grant.client_kind != "mcp" or not grant.client_id:
            raise HTTPException(401, "unauthorized")
        repo = (
            await db.get(Repository, grant.repository_id)
            if grant.repository_id
            else None
        )
        web = urlsplit(verification_uri(settings))
        return dict(
            web_origin=f"{web.scheme}://{web.netloc}",
            grant_id=grant.id,
            repository_scope=grant.repository_scope,
            repository_id=grant.repository_id,
            repository_name=repo.name if repo else None,
            quick_record_repository_id=grant.quick_record_repository_id,
            scopes=grant.scopes,
        )

    return router
