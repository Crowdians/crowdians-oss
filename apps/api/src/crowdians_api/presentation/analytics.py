from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator
from sqlalchemy import select

from crowdians_api.infrastructure.analytics import (
    SCREEN_EVENTS,
    VERSION,
    latest,
    record_choice,
    track,
    valid_dimensions,
)
from crowdians_api.infrastructure.analytics_deletion import enqueue, revoke_ids
from crowdians_api.infrastructure.persistence.models import User

from .auth import require_bff
from .device import limit


class ScreenEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event: str
    saved_age: str | None = None
    registered_age: str | None = None
    document_age: str | None = None
    notice_state: str | None = None
    origin: str | None = None
    depth: str | None = None
    scope: str | None = None
    answer: str | None = None

    @model_validator(mode="after")
    def check_properties(self):
        fields = self.model_dump(exclude={"event"}, exclude_none=True)
        if (
            self.event not in SCREEN_EVENTS
            or not valid_dimensions(self.event, fields)
            or (self.event == "plan_feedback" and not self.answer)
        ):
            raise ValueError("invalid analytics event")
        return self


class Choice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    collection: StrictBool
    transfer: StrictBool


class ChoiceChange(BaseModel):
    """Only the items the member just changed. Omitted items keep their saved value."""

    model_config = ConfigDict(extra="forbid")
    collection: StrictBool = Field(default=None)
    transfer: StrictBool = Field(default=None)

    @model_validator(mode="after")
    def require_change(self):
        if not self.model_fields_set:
            raise ValueError("at least one item is required")
        return self


class ChoiceState(Choice):
    decided: bool


class VisitorDeletion(BaseModel):
    distinct_id: str = Field(pattern=r"^visitor_[a-f0-9]{64}$")


def current(row):
    if row and row.version == VERSION:
        return Choice(collection=row.collection, transfer=row.transfer)
    return Choice(collection=False, transfer=False)


def decided(row):
    # A past refusal remains in force. No old grant permits the new dimensions.
    return bool(
        row and (row.version == VERSION or not (row.collection or row.transfer))
    )


async def lock_latest(db, user_id):
    """Serialize consent changes per member, then read the newest saved choice."""
    active = await db.scalar(
        select(User.id)
        .where(
            User.id == user_id,
            User.deleted_at.is_(None),
            User.disabled_at.is_(None),
        )
        .with_for_update()
    )
    if not active:
        raise HTTPException(401, "unauthorized")
    return await latest(db, user_id)


async def save_choice(db, user_id, row, choice):
    if not row or row.version != VERSION or current(row) != choice:
        await revoke_ids(db, user_id)
        record_choice(db, user_id, choice)
        await db.commit()
        if choice.collection and choice.transfer:
            track(db, user_id, "analytics_started")
    return ChoiceState(**choice.model_dump(), decided=True)


def analytics_router(sessions, account, settings):
    router = APIRouter()

    @router.post("/analytics/visitor-deletion", status_code=204)
    async def delete_visitor(
        request: Request, body: VisitorDeletion, db=Depends(sessions)
    ):
        require_bff(request, settings)
        await limit(
            db, "visitor-deletion:" + request.headers.get("x-client-ip", "unknown"), 100
        )
        await enqueue(db, body.distinct_id)
        await db.commit()

    @router.get("/users/me/analytics", response_model=ChoiceState)
    async def get_choice(
        response: Response, user=Depends(account), db=Depends(sessions)
    ):
        response.headers["Cache-Control"] = "private, no-store"
        row = await latest(db, user.id)
        return ChoiceState(**current(row).model_dump(), decided=decided(row))

    @router.put("/users/me/analytics", response_model=ChoiceState)
    async def set_choice(
        body: Choice,
        response: Response,
        initial: bool = False,
        notice: str | None = None,
        user=Depends(account),
        db=Depends(sessions),
    ):
        response.headers["Cache-Control"] = "private, no-store"
        row = await lock_latest(db, user.id)
        if initial and decided(row):
            return ChoiceState(**current(row).model_dump(), decided=True)
        if (body.collection or body.transfer) and notice != VERSION:
            raise HTTPException(409, "analytics_notice_changed")
        return await save_choice(db, user.id, row, body)

    @router.patch("/users/me/analytics", response_model=ChoiceState)
    async def change_choice(
        body: ChoiceChange,
        response: Response,
        notice: str | None = None,
        user=Depends(account),
        db=Depends(sessions),
    ):
        response.headers["Cache-Control"] = "private, no-store"
        row = await lock_latest(db, user.id)
        if (body.collection or body.transfer) and notice != VERSION:
            raise HTTPException(409, "analytics_notice_changed")
        choice = current(row).model_copy(update=body.model_dump(exclude_unset=True))
        return await save_choice(db, user.id, row, choice)

    @router.post("/users/me/analytics/activity", status_code=204)
    async def screen_activity(
        body: ScreenEvent, user=Depends(account), db=Depends(sessions)
    ):
        track(db, user.id, **body.model_dump(exclude_none=True))

    return router
