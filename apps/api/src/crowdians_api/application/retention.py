from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha256
from itertools import batched
from uuid import UUID

from sqlalchemy import (
    String,
    Uuid,
    case,
    cast,
    delete,
    func,
    insert,
    literal,
    or_,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.infrastructure.persistence.models import (
    AgentRead,
    Candidate,
    ClientRefreshToken,
    DeletedDocument,
    DeviceApproval,
    Document,
    EmailAccount,
    GithubConnection,
    GithubRepository,
    Grant,
    Identity,
    OAuthCodeReceipt,
    OAuthRequest,
    PendingSignup,
    PlanLaunchNotice,
    ProfileImage,
    RefreshToken,
    Registration,
    Repository,
    RequestLimit,
    RetainedAccess,
    Revision,
    SecurityEvent,
    Submission,
    SubmissionGroup,
    User,
    WebSession,
)

from .activity import SHARED_READ
from .storage import STORED_BYTES

# 탈퇴 계정과 삭제 저장소의 보관 기간. 문서 복원 기간은 요금제별(D-115)로 Document.restore_until에 둔다.
DELETION_RETENTION = timedelta(days=30)
# asyncpg는 질의당 인자를 32,767개까지 받는다.
PURGE_BATCH = 1000


async def _utc(db):
    # 보관 기간의 월·연 간격을 접속 시간대와 무관하게 계산한다.
    await db.execute(text("SET LOCAL TIME ZONE 'UTC'"))


async def _retain_reads(db, grants, now):
    """Keep the access time of reads whose grants are about to be erased."""
    await db.execute(
        insert(RetainedAccess.__table__).from_select(
            ["id", "user_id", "kind", "created_at"],
            select(
                AgentRead.id,
                Grant.user_id,
                # 저장소를 바로 비워도 이번 주 타인 저장소 검색 횟수는 초기화하지 않는다.
                case(
                    (AgentRead.repository_id.is_not(None), SHARED_READ),
                    else_="agent_read",
                ),
                AgentRead.created_at,
            )
            .join(Grant)
            .where(
                AgentRead.grant_id.in_(grants),
                AgentRead.created_at + text("interval '3 months'") > now,
            ),
        )
    )
    await db.execute(delete(AgentRead).where(AgentRead.grant_id.in_(grants)))


async def _groups_of(db, docs, *submissions):
    """Find submission groups of documents, also those a candidate has moved out of."""
    receipts = select(Submission.receipt["submission_id"].astext).where(
        Submission.candidate_id.in_(docs), *submissions
    )
    return list(
        await db.scalars(
            select(SubmissionGroup.id).where(
                SubmissionGroup.repository_id.in_(
                    select(Document.repository_id).where(Document.id.in_(docs))
                ),
                or_(
                    SubmissionGroup.id.in_(
                        select(Candidate.group_id).where(
                            Candidate.document_id.in_(docs)
                        )
                    ),
                    cast(SubmissionGroup.id, String).in_(receipts),
                ),
            )
        )
    )


async def _clean_groups(db, groups, erased):
    """Delete empty submissions. Retitle shared ones that repeat an erased title."""
    member = Candidate.group_id == SubmissionGroup.id
    await db.execute(
        delete(SubmissionGroup).where(
            SubmissionGroup.id.in_(groups),
            ~select(Candidate.document_id).where(member).exists(),
        )
    )
    remaining = (
        select(Revision)
        .join(Candidate, Candidate.pending_head_id == Revision.id)
        .where(member)
        .order_by(Candidate.document_id)
        .limit(1)
    )
    await db.execute(
        update(SubmissionGroup)
        .where(
            SubmissionGroup.id.in_(groups),
            select(Revision.id)
            .where(erased, Revision.title == SubmissionGroup.title)
            .exists(),
        )
        .values(
            title=remaining.with_only_columns(Revision.title).scalar_subquery(),
            commits=remaining.with_only_columns(Revision.commits).scalar_subquery(),
        )
    )


async def guard_batch_undo(db):
    # Expiry locks documents before cleaning their links and registration
    # backups. Enter before any row locks, since undo takes them in reverse.
    await db.execute(text("SELECT pg_advisory_xact_lock_shared(17392005)"))


async def lock_document_links(db, owner_id, *, shared=False):
    # Both the purge and the batch take this lock after locking their own
    # documents, before reading or rewriting links across repositories.
    lock = "pg_advisory_xact_lock_shared" if shared else "pg_advisory_xact_lock"
    await db.execute(
        text(f"SELECT {lock}(17392006, hashtext(:owner))"),
        {"owner": str(owner_id)},
    )


async def purge_documents(db, documents, now, owner_id=None):
    """Erase documents with every revision, submission and reference to them.

    Callers lock the documents first. Links never cross owners, so on-demand
    callers pass the owner to leave other users' rows unread.
    """
    await _utc(db)
    if owner_id:
        # 같은 계정의 동시 삭제가 서로 다른 순서로 참조를 고치다 교착되지 않게 한다.
        await lock_document_links(db, owner_id)
    for docs in batched(documents, PURGE_BATCH):
        await _purge_batch(db, docs, now, owner_id)


async def _purge_batch(db, docs, now, owner_id):
    groups = await _groups_of(db, docs)
    marker = upsert(DeletedDocument).from_select(
        ["document_id", "repository_id", "expires_at", "reason"],
        select(
            Document.id,
            Document.repository_id,
            literal(now) + text("interval '1 year'"),
            # 등록한 적 없이 폐기한 후보는 CLI가 삭제가 아닌 폐기로 표시한다.
            case(
                (
                    Document.registered_head_id.is_(None)
                    & (Candidate.state == "discarded"),
                    "discarded",
                )
            ),
        )
        .outerjoin(Candidate, Candidate.document_id == Document.id)
        .where(Document.id.in_(docs)),
    )
    await db.execute(
        marker.on_conflict_do_update(
            index_elements=["document_id"],
            set_={
                key: marker.excluded[key]
                for key in ("repository_id", "expires_at", "reason")
            },
        )
    )
    # Remove references from surviving rows without deleting other documents.
    params = {"removed": [str(doc_id) for doc_id in docs]}
    owned_revisions = owned_registrations = ""
    if owner_id:
        params["owner"] = owner_id
        owned_revisions = """r.document_id IN (
            SELECT d.id FROM documents d JOIN repositories p ON p.id=d.repository_id
            WHERE p.owner_id=:owner) AND"""
        owned_registrations = "b.owner_id=:owner AND"
    await db.execute(
        text(f"""
        UPDATE document_revisions r SET links=(
            SELECT coalesce(jsonb_agg(link ORDER BY pos),'[]'::jsonb)
            FROM jsonb_array_elements(r.links) WITH ORDINALITY AS refs(link,pos)
            WHERE NOT (link->>'target_document_id'=ANY(CAST(:removed AS text[]))))
        WHERE {owned_revisions} EXISTS (SELECT 1 FROM jsonb_array_elements(r.links) link
            WHERE link->>'target_document_id'=ANY(CAST(:removed AS text[])))
    """),
        params,
    )
    # A later batch undo must not resurrect references to permanently erased targets.
    await db.execute(
        text(f"""
        UPDATE registrations b SET changes=(
            SELECT coalesce(jsonb_agg(
                CASE WHEN change ? 'original_links' THEN
                    jsonb_set(change, '{{original_links}}', (
                        SELECT jsonb_object_agg(saved.key, (
                            SELECT coalesce(jsonb_agg(link ORDER BY idx), '[]'::jsonb)
                            FROM jsonb_array_elements(saved.value) WITH ORDINALITY AS refs(link, idx)
                            WHERE NOT (link->>'target_document_id'=ANY(CAST(:removed AS text[])))
                        ))
                        FROM jsonb_each(change->'original_links') saved
                    ))
                ELSE change END ORDER BY pos),'[]'::jsonb)
            FROM jsonb_array_elements(b.changes) WITH ORDINALITY AS records(change,pos)
            WHERE NOT (change->>'document_id'=ANY(CAST(:removed AS text[]))))
        WHERE {owned_registrations} EXISTS (SELECT 1 FROM jsonb_array_elements(b.changes) change
            WHERE change->>'document_id'=ANY(CAST(:removed AS text[]))
               OR EXISTS (
                   SELECT 1 FROM jsonb_each(change->'original_links') saved
                   CROSS JOIN LATERAL jsonb_array_elements(saved.value) link
                   WHERE link->>'target_document_id'=ANY(CAST(:removed AS text[]))
               ))
    """),
        params,
    )
    await db.execute(
        update(Repository)
        .where(Repository.start_document_id.in_(docs))
        .values(start_document_id=None)
    )
    await db.execute(
        update(Document).where(Document.id.in_(docs)).values(registered_head_id=None)
    )
    # 묶음 제출의 영수증은 첫 문서에 달려 있다. 남은 후보로 옮겨 재전송이 계속 같은 응답을 받게 한다.
    # 후보는 다른 묶음으로 옮겨 갈 수 있으므로 영수증에 적힌 후보에서 찾는다.
    members = func.jsonb_each_text(Submission.receipt["candidate_ids"]).table_valued(
        "key", "value"
    )
    heir = (
        select(Candidate.document_id)
        .join(members, cast(members.c.value, Uuid) == Candidate.document_id)
        .where(Candidate.document_id.not_in(docs))
        .order_by(Candidate.document_id)
        .limit(1)
    )
    await db.execute(
        update(Submission)
        .where(
            Submission.candidate_id.in_(docs),
            Submission.receipt.has_key("candidate_ids"),
            heir.exists(),
        )
        .values(candidate_id=heir.scalar_subquery())
    )
    await db.execute(delete(Submission).where(Submission.candidate_id.in_(docs)))
    await db.execute(delete(Candidate).where(Candidate.document_id.in_(docs)))
    await _clean_groups(db, groups, Revision.document_id.in_(docs))
    await db.execute(delete(Revision).where(Revision.document_id.in_(docs)))
    await db.execute(delete(Document).where(Document.id.in_(docs)))
    emptied = delete(Registration).where(Registration.changes == [])
    if owner_id:
        emptied = emptied.where(Registration.owner_id == owner_id)
    await db.execute(emptied)


async def purge_discarded_edits(db, docs):
    """Erase the text of discarded edits but keep the registered document.

    The candidate stays discarded so that clients still hide the edited branch.
    """
    discarded = Candidate.document_id.in_(docs) & (Candidate.state == "discarded")
    erased = Revision.document_id.in_(docs) & Revision.registered_at.is_(None)
    # 등록된 수정본을 제출한 묶음은 남긴다.
    heads = select(cast(Revision.id, String)).where(erased)
    groups = await _groups_of(db, docs, Submission.receipt["head_id"].astext.in_(heads))
    await db.execute(
        update(Candidate)
        .where(discarded)
        .values(
            group_id=None,
            pending_head_id=select(Document.registered_head_id)
            .where(Document.id == Candidate.document_id)
            .scalar_subquery(),
        )
    )
    await _clean_groups(db, groups, erased)
    await db.execute(delete(Revision).where(erased))


async def purge_repositories(db, repos, now, owner_id=None):
    """Erase repositories the caller has locked. Return the number of documents."""
    await _utc(db)
    docs = list(
        await db.scalars(
            select(Document.id)
            .where(Document.repository_id.in_(repos))
            .order_by(Document.id)
            .with_for_update()
        )
    )
    await purge_documents(db, docs, now, owner_id)
    grants = select(Grant.id).where(Grant.repository_id.in_(repos))
    await _retain_reads(db, grants, now)
    for model in (SubmissionGroup, Grant, GithubRepository):
        await db.execute(delete(model).where(model.repository_id.in_(repos)))
    await db.execute(delete(Repository).where(Repository.id.in_(repos)))
    return len(docs)


async def lock_undo(db, owner_id):
    """Undo locks its batch before documents. Take the same order to avoid a deadlock."""
    await db.execute(
        select(Registration.id)
        .where(Registration.owner_id == owner_id, Registration.undone_at.is_(None))
        .order_by(Registration.id)
        .with_for_update()
    )


@dataclass
class DeletedContent:
    version: str
    repositories: dict[UUID, datetime]
    documents: dict[UUID, dict[UUID, datetime]]
    restorable_bytes: int


async def can_preview_purge(db, owner_id):
    # Don't issue a confirmation for an intermediate, partially committed state.
    return await db.scalar(
        text("SELECT pg_try_advisory_xact_lock_shared(17392010, hashtext(:owner))"),
        {"owner": str(owner_id)},
    )


@asynccontextmanager
async def purge_session(engine, owner_id):
    """Keep one connection and its owner lock across per-repository commits."""
    params = {"owner": str(owner_id)}
    async with engine.connect() as connection:
        safe_to_reuse = False
        try:
            async with AsyncSession(connection, expire_on_commit=False) as db:
                if not await db.scalar(
                    text("SELECT pg_try_advisory_lock(17392010, hashtext(:owner))"),
                    params,
                ):
                    safe_to_reuse = True
                    yield None
                    return
                try:
                    yield db
                finally:
                    # A failed repository may have left its transaction aborted.
                    await db.rollback()
                    safe_to_reuse = await db.scalar(
                        text("SELECT pg_advisory_unlock(17392010, hashtext(:owner))"),
                        params,
                    )
        finally:
            # Cancellation during either lock query leaves ownership uncertain.
            if not safe_to_reuse:
                await connection.invalidate()


async def deleted_content(db, owner_id):
    """Read the confirmation totals and their exact targets in one DB snapshot."""
    rows = await db.execute(
        select(
            Repository.id,
            Repository.deleted_at,
            Document.id,
            Document.deleted_at,
            func.sum(STORED_BYTES).filter(Revision.id.is_not(None)),
        )
        .select_from(Repository)
        .outerjoin(Document, Document.repository_id == Repository.id)
        .outerjoin(Revision, Revision.document_id == Document.id)
        .where(
            Repository.owner_id == owner_id,
            or_(
                Repository.deleted_at.is_not(None),
                Document.deleted_at.is_not(None)
                & Document.registered_head_id.is_not(None),
            ),
        )
        .group_by(Repository.id, Document.id)
        .order_by(Repository.id, Document.id)
    )
    version = sha256(owner_id.bytes)
    repositories = {}
    documents = {}
    total = 0
    for repo_id, repo_deleted, doc_id, doc_deleted, size in rows:
        # Include deletion times: restoring and deleting the same ID is a new decision.
        version.update(
            f"{repo_id}:{repo_deleted}:{doc_id}:{doc_deleted}:{size}\n".encode()
        )
        total += size or 0
        if repo_deleted is not None:
            repositories[repo_id] = repo_deleted
        else:
            documents.setdefault(repo_id, {})[doc_id] = doc_deleted
    return DeletedContent(version.hexdigest(), repositories, documents, total)


async def purge_deleted_content(db, owner_id, now, confirmed: DeletedContent):
    """Only erase targets that still match the confirmed deletion under lock.

    Commit each repository separately so that no request holds several repository locks.
    """
    for repo_id in sorted(confirmed.repositories.keys() | confirmed.documents.keys()):
        await lock_undo(db, owner_id)
        repo = (
            await db.execute(
                select(Repository.deleted_at)
                .where(Repository.id == repo_id, Repository.owner_id == owner_id)
                .with_for_update()
            )
        ).first()
        if repo and repo_id in confirmed.repositories:
            if repo.deleted_at == confirmed.repositories[repo_id]:
                await purge_repositories(db, [repo_id], now, owner_id)
        elif repo:
            # A later repository deletion must not expand a document-only confirmation.
            expected = confirmed.documents[repo_id]
            rows = await db.execute(
                select(Document.id, Document.deleted_at)
                .where(
                    Document.repository_id == repo_id, Document.deleted_at.is_not(None)
                )
                .order_by(Document.id)
                .with_for_update()
            )
            docs = [
                doc_id for doc_id, deleted in rows if expected.get(doc_id) == deleted
            ]
            await purge_documents(db, docs, now, owner_id)
        await db.commit()


async def purge_expired_oauth(db, now: datetime):
    requests = await db.execute(delete(OAuthRequest).where(OAuthRequest.expires_at <= now))
    receipts = await db.execute(
        delete(OAuthCodeReceipt).where(OAuthCodeReceipt.expires_at <= now)
    )
    return requests.rowcount + receipts.rowcount


async def purge_expired(db, now: datetime):
    """Execute in a caller-owned transaction. Use the original event time for retention."""
    await _utc(db)
    await db.execute(text("SELECT pg_advisory_xact_lock(17392005)"))
    await db.execute(delete(PendingSignup).where(PendingSignup.expires_at <= now))
    await db.execute(delete(PlanLaunchNotice).where(PlanLaunchNotice.expires_at <= now))
    await purge_expired_oauth(db, now)
    await db.execute(delete(DeviceApproval).where(DeviceApproval.expires_at <= now))
    await db.execute(
        delete(ClientRefreshToken).where(
            ClientRefreshToken.grant_id.in_(
                select(Grant.id).where(
                    or_(Grant.revoked_at.is_not(None), Grant.refresh_until <= now)
                )
            )
        )
    )
    cutoff = now - DELETION_RETENTION
    month_interval = text("interval '3 months'")
    await db.execute(
        delete(SecurityEvent).where(
            SecurityEvent.created_at + month_interval <= now
        )
    )
    users = list(
        await db.scalars(
            select(User.id)
            .where(
                or_(
                    User.deleted_at <= cutoff,
                    User.deleted_at.is_(None)
                    & ~User.profile_complete
                    & (User.created_at <= now - timedelta(days=7)),
                )
            )
            .with_for_update()
        )
    )
    repos = list(
        await db.scalars(
            select(Repository.id)
            .where(or_(Repository.owner_id.in_(users), Repository.deleted_at <= cutoff))
            .with_for_update()
        )
    )
    # 폐기한 후보는 즉시 지운다. 그 이전에 폐기돼 남은 후보와 수정안도 여기서 정리한다.
    docs = list(
        await db.scalars(
            select(Document.id)
            .where(
                or_(
                    Document.deleted_at.is_not(None) & (Document.restore_until <= now),
                    Document.registered_head_id.is_(None)
                    & select(Candidate.document_id)
                    .where(
                        Candidate.document_id == Document.id,
                        Candidate.state == "discarded",
                    )
                    .exists(),
                )
            )
            .with_for_update()
        )
    )
    edits = list(
        await db.scalars(
            select(Document.id)
            .where(
                Document.registered_head_id.is_not(None),
                select(Candidate.document_id)
                .where(
                    Candidate.document_id == Document.id, Candidate.state != "pending"
                )
                .exists(),
                select(Revision.id)
                .where(
                    Revision.document_id == Document.id,
                    Revision.registered_at.is_(None),
                )
                .exists(),
            )
            .with_for_update()
        )
    )
    sessions = select(WebSession.id).where(
        or_(
            WebSession.user_id.in_(users), WebSession.created_at + month_interval <= now
        )
    )
    expired_email = await db.execute(
        delete(EmailAccount).where(
            EmailAccount.user_id.is_(None),
            EmailAccount.created_at <= now - timedelta(days=7),
        )
    )
    await db.execute(delete(RequestLimit).where(RequestLimit.until <= now))

    # Retain only access metadata still inside its independent calendar window.
    await db.execute(
        delete(RetainedAccess).where(RetainedAccess.created_at + month_interval <= now)
    )
    await db.execute(
        insert(RetainedAccess.__table__).from_select(
            ["id", "user_id", "kind", "created_at"],
            select(
                WebSession.id,
                WebSession.user_id,
                literal("login"),
                WebSession.created_at,
            ).where(
                WebSession.user_id.in_(users),
                WebSession.created_at + month_interval > now,
            ),
        )
    )
    grants = select(Grant.id).where(Grant.user_id.in_(users))
    await _retain_reads(db, grants, now)
    await db.execute(
        delete(AgentRead).where(AgentRead.created_at + month_interval <= now)
    )
    await db.execute(
        update(Grant)
        .where(Grant.last_read_at + month_interval <= now)
        .values(last_read_at=None, read_count=0)
    )
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id.in_(sessions)))
    await db.execute(delete(WebSession).where(WebSession.id.in_(sessions)))

    await db.execute(delete(DeletedDocument).where(DeletedDocument.expires_at <= now))
    await purge_documents(db, docs, now)
    for batch in batched(edits, PURGE_BATCH):
        await purge_discarded_edits(db, batch)
    removed = await purge_repositories(db, repos, now)
    await db.execute(delete(Registration).where(Registration.owner_id.in_(users)))
    for model in (Grant, GithubConnection, ProfileImage, Identity, EmailAccount):
        await db.execute(delete(model).where(model.user_id.in_(users)))
    await db.execute(delete(User).where(User.id.in_(users)))
    return {
        "users": len(users),
        "repositories": len(repos),
        "documents": len(docs) + removed,
        "unverified": expired_email.rowcount,
    }
