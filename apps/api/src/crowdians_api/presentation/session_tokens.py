"""Issue browser credentials and replace only the session held by this browser."""

from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from uuid import UUID, uuid4

import jwt
from fastapi import HTTPException, Response
from sqlalchemy import delete, select

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.persistence.models import RefreshToken, WebSession

from .pending import token_digest


def signing_key(settings: Settings):
    secret = settings.api_jwt_secret
    if (
        not secret
        or len(secret.get_secret_value()) < 32
        or secret == settings.internal_auth_exchange_secret
    ):
        raise HTTPException(503, "auth_unconfigured")
    return secret.get_secret_value()


def read_access(request, settings):
    claims = jwt.decode(
        request.cookies.get("accessToken", ""),
        signing_key(settings),
        algorithms=["HS256"],
        issuer=settings.api_jwt_issuer,
        audience=settings.api_jwt_audience,
        options={"require": ["exp", "sub", "sid", "iat", "iss", "aud"]},
    )
    return UUID(claims["sub"]), UUID(claims["sid"]), claims.get("reauthenticated") is True


async def retire_browser_session(db, settings, request):
    # Never use the long-lived browser marker as authorization to end a session.
    access = request.cookies.get("accessToken")
    refresh = request.cookies.get("refreshToken")
    session_id = None
    if access:
        try:
            _, session_id, _ = read_access(request, settings)
        except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError):
            pass
    if session_id is None and refresh:
        # A lost rotation response can leave the browser with the predecessor.
        # It may identify a session to retire, never authorize a new session.
        session_id = await db.scalar(
            select(RefreshToken.session_id).where(
                RefreshToken.token_hash == token_digest(refresh)
            )
        )
    if session_id is None:
        return
    previous = await db.scalar(
        select(WebSession)
        .where(WebSession.id == session_id, WebSession.revoked_at.is_(None))
        .with_for_update()
    )
    if previous:
        previous.revoked_at = datetime.now(UTC)
        await db.execute(delete(RefreshToken).where(RefreshToken.session_id == session_id))


def set_session_cookies(
    settings: Settings,
    response: Response,
    session: WebSession,
    refresh: str,
    issued_at: datetime,
    now: datetime,
    *,
    reauthenticated: bool = False,
):
    remaining = int((session.expires_at - now).total_seconds())
    if remaining < 1:
        raise HTTPException(401, "expired_session")
    expires = min(issued_at + timedelta(minutes=15), session.expires_at)
    access = jwt.encode(
        {
            "iss": settings.api_jwt_issuer,
            "aud": settings.api_jwt_audience,
            "sub": str(session.user_id),
            "sid": str(session.id),
            "iat": issued_at,
            "exp": expires,
            "reauthenticated": reauthenticated,
        },
        signing_key(settings),
        algorithm="HS256",
    )
    secure = settings.cookie_secure or settings.environment.strip().lower() in {
        "prod",
        "production",
    }
    response.set_cookie(
        "accessToken",
        access,
        max_age=int((expires - now).total_seconds()),
        secure=secure,
        httponly=True,
        samesite="lax",
    )
    response.set_cookie(
        "refreshToken",
        refresh,
        max_age=remaining,
        path="/api/v1/auth",
        secure=secure,
        httponly=True,
        samesite="lax",
    )
    response.headers["Cache-Control"] = "no-store"


async def issue_session(db, settings, request, response, session, *, reauthenticated=False):
    await db.flush()
    now = datetime.now(UTC)
    refresh = token_urlsafe(48)
    db.add(
        RefreshToken(
            session_id=session.id, generation=0, token_hash=token_digest(refresh)
        )
    )
    set_session_cookies(
        settings, response, session, refresh, now, now, reauthenticated=reauthenticated
    )
    await db.commit()
    request.state.web_user_id = session.user_id
    request.state.web_session_id = session.id


async def rotate_after_proof(db, settings, request, response, session):
    # The caller holds the session row lock. Keep the public handle, first login
    # time, notices and absolute deadline, but invalidate both old credentials.
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id == session.id))
    session.id = uuid4()
    session.verified_at = session.last_active_at = datetime.now(UTC)
    session.reauth_hash = session.reauth_until = None
    await issue_session(db, settings, request, response, session, reauthenticated=True)
