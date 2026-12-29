"""Signed-in beta members can request one launch email. No billing or sending."""

from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, model_validator
from sqlalchemy import select

from crowdians_api.domain.plans import (
    LAUNCH_CONSENT_VERSION,
    TRIAL_DOCUMENT_LIMIT,
    TRIAL_HISTORY_LIMIT,
)
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.models import PlanLaunchNotice, User
from crowdians_api.infrastructure.persistence.plan_usage import owned_document_count


class NoticeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr = Field(max_length=254)
    collection: StrictBool
    launch_email: StrictBool
    consent_version: str = Field(min_length=1, max_length=32)
    origin: Literal["home", "settings"]

    @model_validator(mode="after")
    def require_both_permissions(self):
        if not (self.collection and self.launch_email):
            raise ValueError("both launch notice permissions are required")
        return self


class NoticeState(BaseModel):
    masked_email: str | None
    document_count: int
    document_limit: int = TRIAL_DOCUMENT_LIMIT
    history_limit: int = TRIAL_HISTORY_LIMIT


async def state(db, user_id, notice):
    masked = None
    if notice:
        local, domain = notice.email.rsplit("@", 1)
        masked = f"{local[:1]}***@{domain}"
    return NoticeState(
        masked_email=masked,
        document_count=await db.scalar(owned_document_count(user_id)),
    )


async def lock_active_account(db, user_id):
    # Serialize concurrent requests with each other and with account withdrawal.
    account = await db.scalar(
        select(User.id)
        .where(
            User.id == user_id, User.deleted_at.is_(None), User.disabled_at.is_(None)
        )
        .with_for_update()
    )
    if not account:
        raise HTTPException(401, "unauthorized")


def plan_notice_router(sessions, account):
    router = APIRouter(prefix="/users/me/plan-notice")

    @router.get("", response_model=NoticeState)
    async def get_notice(
        response: Response, user=Depends(account), db=Depends(sessions)
    ):
        response.headers["Cache-Control"] = "private, no-store"
        notice = await db.get(PlanLaunchNotice, user.id)
        if notice and notice.expires_at <= datetime.now(UTC):
            notice = None
        return await state(db, user.id, notice)

    @router.put("", response_model=NoticeState)
    async def subscribe(
        body: NoticeRequest,
        response: Response,
        user=Depends(account),
        db=Depends(sessions),
    ):
        response.headers["Cache-Control"] = "private, no-store"
        if body.consent_version != LAUNCH_CONSENT_VERSION:
            raise HTTPException(409, "launch_notice_changed")
        await lock_active_account(db, user.id)
        now = datetime.now(UTC)
        notice = await db.get(PlanLaunchNotice, user.id)
        active = notice and notice.expires_at > now
        if active:
            if notice.email != body.email:
                raise HTTPException(409, "launch_notice_exists")
            return await state(db, user.id, notice)
        if not notice:
            notice = PlanLaunchNotice(user_id=user.id)
            db.add(notice)
        notice.email = body.email
        notice.consent_version = body.consent_version
        notice.consented_at = now
        notice.expires_at = now + timedelta(days=365)
        result = await state(db, user.id, notice)
        await db.commit()
        track(db, user.id, "plan_notice_requested", origin=body.origin)
        return result

    @router.delete("", response_model=NoticeState)
    async def unsubscribe(
        response: Response,
        origin: Literal["home", "settings"],
        user=Depends(account),
        db=Depends(sessions),
    ):
        response.headers["Cache-Control"] = "private, no-store"
        await lock_active_account(db, user.id)
        notice = await db.get(PlanLaunchNotice, user.id)
        active = notice and notice.expires_at > datetime.now(UTC)
        if notice:
            await db.delete(notice)
        result = await state(db, user.id, None)
        await db.commit()
        if active:
            track(db, user.id, "plan_notice_cancelled", origin=origin)
        return result

    return router
