from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert

from crowdians_api.infrastructure.persistence.models import PendingSignup

PATH = "/api/v1/auth/onboarding"
COOKIE = "onboardingToken"


class PendingView(BaseModel):
    onboarding_required: Literal[True] = True
    expires_at: datetime


def token_digest(value: str) -> bytes:
    return sha256(value.encode()).digest()


async def invalidate_email_signup(db, email):
    await db.execute(
        delete(PendingSignup).where(
            PendingSignup.provider == "email", PendingSignup.subject == email
        )
    )


async def begin_signup(db, settings, response, provider, subject, user_id=None):
    token = token_urlsafe(48)
    expires = datetime.now(UTC) + timedelta(minutes=30)
    values = dict(token_hash=token_digest(token), expires_at=expires, user_id=user_id)
    await db.execute(
        insert(PendingSignup)
        .values(provider=provider, subject=subject, **values)
        .on_conflict_do_update(index_elements=["provider", "subject"], set_=values)
    )
    await db.commit()
    response.set_cookie(
        COOKIE,
        token,
        max_age=1800,
        path=PATH,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure
        or settings.environment.strip().lower() in {"prod", "production"},
    )
    response.headers["Cache-Control"] = "no-store"
    return PendingView(expires_at=expires)


async def resolve_signup(request, db, *, lock=False):
    digest = token_digest(request.cookies.get(COOKIE, ""))
    row = await db.get(
        PendingSignup, digest, with_for_update=lock, populate_existing=True
    )
    if not row or row.expires_at <= datetime.now(UTC):
        raise HTTPException(401, "unauthorized")
    return row


def clear_signup(response):
    response.delete_cookie(COOKIE, path=PATH, httponly=True)
    response.headers["Cache-Control"] = "no-store"
