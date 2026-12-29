import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.domain.recommendation import recommend
from crowdians_api.infrastructure.persistence.models import (
    Candidate,
    Document,
    Repository,
    Revision,
    User,
)

logger = logging.getLogger(__name__)
RECOVERY_BATCH = 3
LEASE = timedelta(seconds=30)


def decision_status(db, candidate):
    if candidate.probabilities:
        return "done"
    if candidate.state != "pending":
        return "none"
    if candidate.decision_attempts >= 2 and (
        candidate.decision_attempted_at is None
        or candidate.decision_attempted_at < datetime.now(UTC) - LEASE
    ):
        return "failed"
    return "pending" if db.info["decisions_enabled"] else "none"


def suggestion_fields(candidate):
    # DB의 decision_choice는 모델 원본 선택값이다. 응답에는 서버 규칙으로 고른 유형을 쓴다.
    choice, warning = recommend(candidate.probabilities)
    return {"decision_choice": choice, "decision_warning": warning}


def invalidate_decision(candidate):
    candidate.probabilities = None
    candidate.decision_model = None
    candidate.decision_choice = None
    candidate.decision_at = None
    candidate.decision_truncated = None
    candidate.decision_attempts = 0
    candidate.decision_attempted_at = None


def eligible():
    return (
        select(Candidate)
        .join(Document, Document.id == Candidate.document_id)
        .join(Repository, Repository.id == Document.repository_id)
        .join(User, User.id == Repository.owner_id)
        .where(
            Candidate.state == "pending",
            Candidate.probabilities.is_(None),
            Candidate.decision_attempts < 2,
            Document.deleted_at.is_(None),
            Repository.deleted_at.is_(None),
            User.deleted_at.is_(None),
            User.disabled_at.is_(None),
        )
    )


def available():
    return or_(
        Candidate.decision_attempted_at.is_(None),
        Candidate.decision_attempted_at < datetime.now(UTC) - LEASE,
    )


async def claim(engine, head_id, previous_attempt):
    # Commit the attempt before contacting the provider. Only this caller may
    # retry immediately. A crashed worker leaves a time-limited lease.
    condition = (
        available()
        if previous_attempt is None
        else (Candidate.decision_attempted_at == previous_attempt)
    )
    async with AsyncSession(engine, expire_on_commit=False) as db, db.begin():
        candidate = await db.scalar(
            eligible()
            .where(Candidate.pending_head_id == head_id, condition)
            .with_for_update(of=Candidate, skip_locked=True)
        )
        if candidate is None:
            return None
        revision = await db.get(Revision, head_id)
        candidate.decision_attempts += 1
        candidate.decision_attempted_at = datetime.now(UTC)
        return revision, candidate.decision_attempted_at, candidate.decision_attempts


async def classify(engine, adapter, head_id):
    attempt_time = None
    try:
        for _ in range(2):
            job = await claim(engine, head_id, attempt_time)
            if job is None:
                return
            revision, attempt_time, attempts = job
            try:
                async with asyncio.timeout(5):
                    result = await adapter.decide(revision.title, revision.markdown)
            except Exception:
                if attempts == 2:
                    async with AsyncSession(engine) as db, db.begin():
                        await db.execute(
                            update(Candidate)
                            .where(
                                Candidate.document_id == revision.document_id,
                                Candidate.decision_attempted_at == attempt_time,
                            )
                            .values(decision_attempted_at=None)
                        )
                    logger.warning("Candidate classification failed after retry")
                    return
                continue
            async with AsyncSession(engine) as db, db.begin():
                await db.execute(
                    update(Candidate)
                    .where(
                        Candidate.document_id == revision.document_id,
                        Candidate.state == "pending",
                        Candidate.decision_attempted_at == attempt_time,
                        Candidate.probabilities.is_(None),
                    )
                    .values(
                        probabilities=result.probabilities,
                        decision_choice=result.choice,
                        decision_model=result.model,
                        decision_at=datetime.now(UTC),
                        decision_truncated=result.truncated,
                    )
                )
            return
    except Exception:
        logger.warning("Could not claim or save candidate classification")


async def recover(engine, adapter):
    async with AsyncSession(engine) as db:
        heads = list(
            await db.scalars(
                eligible()
                .with_only_columns(Candidate.pending_head_id)
                .where(available())
                .order_by(Candidate.document_id)
                .limit(RECOVERY_BATCH)
            )
        )
    for head_id in heads:
        await classify(engine, adapter, head_id)


async def recovery_loop(engine, adapter):
    while True:
        try:
            await recover(engine, adapter)
        except Exception:
            logger.warning("Candidate classification recovery unavailable")
        await asyncio.sleep(60)
