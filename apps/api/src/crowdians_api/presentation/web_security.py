"""Web-only session management and proof of recent authentication."""

import re
from datetime import UTC, datetime, timedelta
from secrets import compare_digest, token_urlsafe
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from crowdians_api.application.client_grants import lock_authorizations
from crowdians_api.application.web_sessions import RECENT_AUTH, active_session
from crowdians_api.infrastructure.persistence.models import Identity, User, WebSession

from .contracts import Login, Payload
from .pending import token_digest
from .session_tokens import rotate_after_proof


class SessionView(BaseModel):
    id: UUID
    browser: str | None
    platform: str | None
    created_at: datetime
    last_active_at: datetime
    current: bool


class SocialStart(Payload):
    provider: Literal["google", "x", "github"]


class SocialProof(Login):
    state: str = Field(min_length=40, max_length=100, repr=False)


def recent_account(account):
    async def recent(request: Request, user: User = Depends(account)):
        verified = request.state.web_verified_at
        if not verified or verified <= datetime.now(UTC) - RECENT_AUTH:
            raise HTTPException(403, "reauthentication_required")
        return user

    return recent


async def login_session(db, request, user_id, signup):
    # The BFF sends only coarse, allowlisted labels and an opaque random cookie.
    marker = request.headers.get("x-web-device", "")
    browser = request.headers.get("x-web-browser")
    platform = request.headers.get("x-web-platform")
    tag = (
        token_digest(f"device:{user_id}:{marker}")
        if re.fullmatch(r"[a-zA-Z0-9_-]{43}", marker)
        else None
    )
    new_device = False
    if tag and not signup:
        known = await db.scalar(
            select(WebSession.id)
            .where(
                WebSession.user_id == user_id,
                WebSession.device_tag == tag,
                WebSession.device_forgotten.is_(False),
            )
            .limit(1)
        )
        new_device = known is None
    now = datetime.now(UTC)
    return WebSession(
        user_id=user_id,
        expires_at=now + timedelta(days=30),
        verified_at=now,
        last_active_at=now,
        device_tag=tag,
        browser=browser
        if browser
        in {"Chrome", "Edge", "Safari", "Firefox", "Opera", "Samsung Internet"}
        else None,
        platform=platform
        if platform in {"Windows", "macOS", "iOS", "Android", "Linux", "ChromeOS"}
        else None,
        notice_pending=new_device,
    )


def view(session, current):
    return SessionView(
        id=session.handle,
        browser=session.browser,
        platform=session.platform,
        created_at=session.created_at,
        last_active_at=session.last_active_at,
        current=session.id == current,
    )


async def current_locked(db, request, user_id):
    row = await db.scalar(
        select(WebSession)
        .where(
            WebSession.id == request.state.web_session_id,
            WebSession.user_id == user_id,
            *active_session(datetime.now(UTC)),
        )
        .with_for_update()
    )
    if not row:
        raise HTTPException(401, "unauthorized")
    return row


async def require_logout_proof(db, request, user_id):
    # Login also sets verified_at. Only a separate proof issues this signed flag.
    if not request.state.web_reauthenticated:
        raise HTTPException(403, "reauthentication_required")
    # Password changes and resets revoke multiple sessions too. Serialize these
    # operations before either browser can hold a session row the other needs.
    await lock_authorizations(db, user_id)
    # Login takes a key-share lock on the user before replacing its old session.
    await db.scalar(select(User.id).where(User.id == user_id).with_for_update())
    session = await current_locked(db, request, user_id)
    if not session.verified_at or session.verified_at <= datetime.now(UTC) - RECENT_AUTH:
        raise HTTPException(403, "reauthentication_required")


def web_security_router(sessions, account, settings):
    router = APIRouter()

    @router.get("/users/me/sessions", response_model=list[SessionView])
    async def list_sessions(
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        current = request.state.web_session_id
        rows = await db.scalars(
            select(WebSession)
            .where(WebSession.user_id == user.id, *active_session(datetime.now(UTC)))
            .order_by(
                (WebSession.id == current).desc(), WebSession.last_active_at.desc()
            )
        )
        response.headers["Cache-Control"] = "private, no-store"
        return [view(row, current) for row in rows]

    def notices(user_id, request):
        # A new browser cannot silence an earlier alert, even via remote logout.
        # Keep first-seen history separate from recognition after a forced logout.
        previous = aliased(WebSession)
        tag = request.state.web_device_tag
        seen_before = (
            select(previous.id)
            .where(
                previous.user_id == user_id,
                previous.device_tag == tag
                if tag is not None
                else previous.id == request.state.web_session_id,
                previous.created_at < WebSession.created_at,
            )
            .exists()
        )
        return (
            WebSession.user_id == user_id,
            WebSession.notice_pending.is_(True),
            WebSession.id != request.state.web_session_id,
            WebSession.device_tag.is_distinct_from(tag),
            WebSession.created_at > datetime.now(UTC) - timedelta(days=30),
            seen_before,
        )

    @router.delete(
        "/users/me/sessions/{handle}",
        status_code=204,
        responses={403: {"description": "reauthentication_required"}},
    )
    async def revoke(
        request: Request,
        handle: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await require_logout_proof(db, request, user.id)
        now = datetime.now(UTC)
        result = await db.execute(
            update(WebSession)
            .where(
                WebSession.handle == handle,
                WebSession.user_id == user.id,
                WebSession.id != request.state.web_session_id,
                *active_session(now),
            )
            .values(
                revoked_at=now,
                notice_pending=case(
                    (and_(*notices(user.id, request)), False),
                    else_=WebSession.notice_pending,
                ),
            )
            .returning(WebSession.device_tag)
        )
        target = result.first()
        if not target:
            raise HTTPException(404, "not_found")
        if (
            target.device_tag is not None
            and target.device_tag != request.state.web_device_tag
        ):
            await db.execute(
                update(WebSession)
                .where(
                    WebSession.user_id == user.id,
                    WebSession.device_tag == target.device_tag,
                    WebSession.device_forgotten.is_(False),
                )
                .values(device_forgotten=True)
            )
        await db.commit()

    @router.get("/users/me/session-notice", response_model=SessionView | None)
    async def notice(
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        row = await db.scalar(
            select(WebSession)
            .where(*notices(user.id, request))
            .order_by(WebSession.created_at.desc())
            .limit(1)
        )
        response.headers["Cache-Control"] = "private, no-store"
        return view(row, request.state.web_session_id) if row else None

    @router.post("/users/me/session-notice/{handle}/acknowledge", status_code=204)
    async def acknowledge(
        request: Request,
        handle: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        result = await db.execute(
            update(WebSession)
            .where(
                WebSession.handle == handle,
                *notices(user.id, request),
            )
            .values(notice_pending=False)
        )
        if result.rowcount != 1:
            raise HTTPException(404, "not_found")
        await db.commit()

    @router.post("/auth/reauth/start")
    async def begin_social(
        body: SocialStart,
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        if not await db.scalar(
            select(Identity.id).where(
                Identity.user_id == user.id,
                Identity.provider == body.provider,
            )
        ):
            raise HTTPException(403, "identity_mismatch")
        session = await current_locked(db, request, user.id)
        state = f"reauth.{body.provider}.{token_urlsafe(32)}"
        session.reauth_hash = token_digest(state)
        session.reauth_until = datetime.now(UTC) + timedelta(minutes=5)
        await db.commit()
        response.headers["Cache-Control"] = "no-store"
        return {"state": state}

    @router.post("/auth/reauth/complete", status_code=204)
    async def finish_social(
        body: SocialProof,
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        session = await current_locked(db, request, user.id)
        now = datetime.now(UTC)
        if (
            not session.reauth_hash
            or not session.reauth_until
            or session.reauth_until <= now
            or not body.state.startswith(f"reauth.{body.provider}.")
            or not compare_digest(session.reauth_hash, token_digest(body.state))
        ):
            raise HTTPException(403, "invalid_reauthentication")
        session.reauth_hash = session.reauth_until = None
        identity = await db.scalar(
            select(Identity.id).where(
                Identity.user_id == user.id,
                Identity.provider == body.provider,
                Identity.subject == body.subject,
            )
        )
        if not identity:
            await db.commit()
            raise HTTPException(403, "identity_mismatch")
        await rotate_after_proof(db, settings, request, response, session)

    return router
