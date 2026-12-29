import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from crowdians_api.application.activity import (
    SHARED_READ_LIMIT,
    SharedReadLimitExceeded,
)
from crowdians_api.application.classification import recovery_loop
from crowdians_api.application.storage import StorageLimitExceeded
from crowdians_api.application.workspace import Conflict, Missing
from crowdians_api.bootstrap.settings import load_settings
from crowdians_api.infrastructure.analytics import consume, deletion_enabled, enabled
from crowdians_api.infrastructure.analytics_deletion import deletion_worker
from crowdians_api.infrastructure.cimd import MetadataUnavailable
from crowdians_api.infrastructure.decisions import OpenRouterDecisions
from crowdians_api.infrastructure.github import ProviderError
from crowdians_api.infrastructure.pending_mcp import PendingStore, PendingUnavailable
from crowdians_api.infrastructure.persistence.database import (
    SessionProvider,
    create_engine,
)
from crowdians_api.presentation.activity import activity_router
from crowdians_api.presentation.analytics import analytics_router
from crowdians_api.presentation.auth import (
    account_dependency,
    approval_account,
    auth_router,
)
from crowdians_api.presentation.batches import batch_router
from crowdians_api.presentation.connections import connections_router
from crowdians_api.presentation.device import device_router
from crowdians_api.presentation.email_auth import email_router, queue_login_notice
from crowdians_api.presentation.health import health_router
from crowdians_api.presentation.loopback import loopback_router
from crowdians_api.presentation.oauth import oauth_router
from crowdians_api.presentation.onboarding import onboarding_router
from crowdians_api.presentation.plan_notice import plan_notice_router
from crowdians_api.presentation.security_audit import SecurityAudit
from crowdians_api.presentation.views import SharedReadError, SharedReadResponse
from crowdians_api.presentation.web_security import web_security_router
from crowdians_api.presentation.workspace import workspace_router


def create_app() -> FastAPI:
    settings = load_settings()
    engine = create_engine(settings)
    pending = PendingStore(settings.redis_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        deletion = None
        if deletion_enabled(settings):
            deletion = asyncio.create_task(deletion_worker(engine, settings))
        analytics = None
        if enabled(settings):
            sessions.analytics = asyncio.Queue(maxsize=1024)
            analytics = asyncio.create_task(
                consume(engine, sessions.analytics, settings)
            )
        worker = (
            asyncio.create_task(recovery_loop(engine, decisions)) if decisions else None
        )
        try:
            yield
        finally:
            if deletion:
                deletion.cancel()
                await asyncio.gather(deletion, return_exceptions=True)
            if analytics:
                sessions.analytics = None
                analytics.cancel()
                await asyncio.gather(analytics, return_exceptions=True)
            if worker:
                worker.cancel()
                await asyncio.gather(worker, return_exceptions=True)
            await pending.close()
            await engine.dispose()

    app = FastAPI(title="Crowdians MVP", lifespan=lifespan)
    app.add_middleware(SecurityAudit, engine=engine, settings=settings)
    decisions = OpenRouterDecisions(settings) if settings.openrouter_api_key else None
    sessions = SessionProvider(engine, decisions_enabled=decisions is not None)
    sessions.analytics_excluded = settings.analytics_excluded_user_ids
    account = account_dependency(settings, sessions)
    approving = approval_account(account, sessions)
    app.include_router(analytics_router(sessions, account, settings), prefix="/api/v1")
    app.include_router(plan_notice_router(sessions, account), prefix="/api/v1")
    app.include_router(oauth_router(settings, sessions, approving, pending))
    app.include_router(activity_router(sessions, account), prefix="/api/v1")
    app.include_router(batch_router(sessions, account), prefix="/api/v1")
    app.include_router(
        connections_router(settings, sessions, account), prefix="/api/v1"
    )
    app.include_router(loopback_router(settings, sessions, approving), prefix="/api/v1")
    app.include_router(device_router(settings, sessions, approving), prefix="/api/v1")
    app.include_router(email_router(settings, sessions, account), prefix="/api/v1")
    app.include_router(onboarding_router(sessions, account), prefix="/api/v1")
    app.include_router(health_router(sessions))
    app.include_router(
        auth_router(settings, sessions, account, queue_login_notice), prefix="/api/v1"
    )
    app.include_router(web_security_router(sessions, account, settings), prefix="/api/v1")
    app.include_router(workspace_router(sessions, account, decisions), prefix="/api/v1")

    @app.exception_handler(MetadataUnavailable)
    @app.exception_handler(PendingUnavailable)
    async def mcp_unavailable(request, exc):
        return JSONResponse(
            {"error": "temporarily_unavailable"}
            if request.url.path.startswith("/oauth/")
            else {
                "error": {
                    "code": "temporarily_unavailable",
                    "message": "Temporarily unavailable",
                }
            },
            status_code=503,
            headers={"Cache-Control": "no-store"},
        )

    @app.exception_handler(SharedReadLimitExceeded)
    async def shared_read_limit(request, exc):
        body = SharedReadResponse(
            error=SharedReadError(
                limit=SHARED_READ_LIMIT, used=exc.used, reset_at=exc.reset_at
            )
        )
        return JSONResponse(body.model_dump(mode="json"), status_code=429)

    @app.exception_handler(ProviderError)
    async def provider_error(request, exc):
        return JSONResponse(
            {"error": {"code": "github_unavailable", "message": "GitHub unavailable"}},
            status_code=502,
        )

    @app.exception_handler(RequestValidationError)
    @app.exception_handler(IntegrityError)
    @app.exception_handler(Conflict)
    @app.exception_handler(Missing)
    @app.exception_handler(StorageLimitExceeded)
    @app.exception_handler(HTTPException)
    async def api_error(request, exc):
        if isinstance(exc, HTTPException):
            if request.url.path.startswith("/health/"):
                return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
            code, status = exc.detail, exc.status_code
        elif isinstance(exc, Missing):
            code, status = "not_found", 404
        elif isinstance(exc, StorageLimitExceeded):
            code, status = "storage_limit_exceeded", 403
        elif isinstance(exc, RequestValidationError):
            code, status = "invalid_request", 422
            for issue in exc.errors():
                if issue["loc"] == ("body", "nickname"):
                    value = issue.get("input")
                    code = (
                        "nickname_required"
                        if value is None or isinstance(value, str) and not value.strip()
                        else "nickname_length"
                    )

        else:
            code, status = "revision_conflict", 409
        return JSONResponse(
            {"error": {"code": code, "message": code.replace("_", " ")}},
            status_code=status,
            headers=getattr(exc, "headers", None),
        )

    return app
