from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.infrastructure.persistence.models import RefreshToken, WebSession

IDLE_LIMIT = timedelta(hours=24)
RECENT_AUTH = timedelta(minutes=10)


def active_session(now: datetime):
    return (
        WebSession.revoked_at.is_(None),
        WebSession.expires_at > now,
        WebSession.last_active_at > now - IDLE_LIMIT,
    )


async def revoke_web_sessions(
    db: AsyncSession, user_id: UUID, *, keep_session_id: UUID | None = None
) -> None:
    conditions = [WebSession.user_id == user_id]
    if keep_session_id is not None:
        conditions.append(WebSession.id != keep_session_id)
    await db.execute(
        update(WebSession)
        .where(*conditions, WebSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    sessions = select(WebSession.id).where(*conditions)
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id.in_(sessions)))
