from datetime import datetime

from sqlalchemy import func, select, update

from crowdians_api.domain.plans import PLANS, document_restore_period
from crowdians_api.infrastructure.persistence.models import Document, Repository, User


async def document_restore_until(db, repository_id, now: datetime) -> datetime:
    plan = await db.scalar(
        select(User.plan)
        .join(Repository, Repository.owner_id == User.id)
        .where(Repository.id == repository_id)
    )
    return now + document_restore_period(plan)


async def change_plan(db, user_id, plan: str, now: datetime):
    """Execute in a caller-owned transaction when billing changes the user's plan."""
    if plan not in PLANS:
        raise ValueError(plan)
    await db.execute(update(User).where(User.id == user_id).values(plan=plan))
    owned = select(Repository.id).where(Repository.owner_id == user_id)
    period = document_restore_period(plan)
    pending = (
        Document.repository_id.in_(owned),
        Document.deleted_at.is_not(None),
        Document.restore_until > now,
    )
    # D-115: 하향 시 남은 기간을 하향 시점부터 새 요금제 기간으로 줄이고,
    # 상향 시 삭제 시점 기준 새 요금제 기간까지 늘린다. 이미 지난 문서는 되살리지 않는다.
    await db.execute(
        update(Document)
        .where(*pending)
        .values(
            restore_until=func.greatest(
                func.least(Document.restore_until, now + period),
                Document.deleted_at + period,
            )
        )
    )
