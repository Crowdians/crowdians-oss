from sqlalchemy import func, select, text

from crowdians_api.domain.plans import MIN_REVISION_BYTES, STORAGE_LIMIT_BYTES
from crowdians_api.infrastructure.persistence.models import (
    Document,
    Repository,
    Revision,
    User,
)

# D-057: 모든 수정본의 제목과 본문을 UTF-8 바이트로 한 번씩 세고, 짧은 수정본은 최소 용량으로 센다.
STORED_BYTES = func.greatest(
    func.octet_length(Revision.title) + func.octet_length(Revision.markdown),
    MIN_REVISION_BYTES,
)


class StorageLimitExceeded(Exception):
    pass


def stored_revisions(owner_id, *columns):
    """Select over every revision that counts toward the owner's storage."""
    return (
        select(*columns)
        .select_from(Revision)
        .join(Document, Document.id == Revision.document_id)
        .join(Repository, Repository.id == Document.repository_id)
        .where(Repository.owner_id == owner_id)
    )


async def ensure_capacity(db, owner_id):
    """Reject new revisions that put the owner over the plan limit.

    Call this last, right before commit. Nothing may wait for another lock while
    this one is held, so it cannot take part in a deadlock.
    """
    await db.flush()
    # 서로 다른 저장소에 동시에 저장해도 합계가 한도를 넘지 않게 계정별로 차례로 확인한다.
    await db.execute(
        text("SELECT pg_advisory_xact_lock(17392007, hashtext(:owner))"),
        {"owner": str(owner_id)},
    )
    used = await db.scalar(stored_revisions(owner_id, func.sum(STORED_BYTES)))
    plan = await db.scalar(select(User.plan).where(User.id == owner_id))
    if used > STORAGE_LIMIT_BYTES[plan]:
        raise StorageLimitExceeded
