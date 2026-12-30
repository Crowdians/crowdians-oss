from collections import Counter
from datetime import UTC, datetime, timedelta
from uuid import uuid5
from zoneinfo import ZoneInfo

from sqlalchemy import String, case, cast, func, select, true

from crowdians_api.domain.mcp_clients import APP_KEYS
from crowdians_api.domain.plans import (
    RECORD_ESTIMATE_BYTES,
    STORAGE_LIMIT_BYTES,
    TRIAL_DOCUMENT_LIMIT,
)
from crowdians_api.domain.records import Agent
from crowdians_api.infrastructure.persistence.models import (
    AgentRead,
    Candidate,
    Document,
    Grant,
    Registration,
    Repository,
    RetainedAccess,
    Revision,
    Submission,
    SubmissionGroup,
    User,
)
from crowdians_api.infrastructure.persistence.plan_usage import owned_document_count

from .classification import decision_status, suggestion_fields
from .links import link_view
from .storage import STORED_BYTES, stored_revisions


def commit_views(commits):
    return [{**commit, "short_id": commit["commit_id"][:8]} for commit in commits]


def _max_pending_links():
    # Old discarded branches can still share this document. Follow only the
    # parent chain that registration publishes, stopping before the base.
    revisions = (
        select(
            Revision.parent_id,
            func.jsonb_array_length(Revision.links).label("link_count"),
        )
        .where(
            Revision.document_id == Candidate.document_id,
            Revision.id.is_distinct_from(Candidate.base_head_id),
        )
        .correlate(Candidate)
    )
    pending = revisions.where(Revision.id == Candidate.pending_head_id).cte(
        "pending", recursive=True, nesting=True
    )
    pending = pending.union_all(
        revisions.join(pending, Revision.id == pending.c.parent_id)
    )
    return select(func.coalesce(func.max(pending.c.link_count), 0)).scalar_subquery()


def submitted_head(owner_id):
    # A group can have multiple receipts for a document. Pick its first slot
    # exactly once, even after the pending head changes during review.
    return (
        select(
            Submission.created_at,
            Submission.receipt["position"].as_integer().label("position"),
        )
        .select_from(Submission)
        .where(
            Submission.user_id == owner_id,
            Submission.candidate_id == Candidate.document_id,
            Submission.receipt["submission_id"].astext == cast(Candidate.group_id, String),
            Submission.receipt["head_id"].astext.is_not(None),
        )
        .order_by(Submission.created_at, "position", Submission.id)
        .limit(1)
        .correlate(Candidate)
        .lateral()
    )


def original_pending_author():
    # Walk the active pending branch back to the first revision after base_head_id
    # so resubmitting into a new group or editing in review preserves creation source.
    revisions = (
        select(
            Revision.id,
            Revision.parent_id,
            Revision.agent,
            Revision.mcp_app_key,
            Revision.mcp_client_name,
            Revision.submission_source,
        )
        .where(
            Revision.document_id == Candidate.document_id,
            Revision.id.is_distinct_from(Candidate.base_head_id),
        )
        .correlate(Candidate)
    )
    chain = revisions.where(Revision.id == Candidate.pending_head_id).cte(
        "pending_origin", recursive=True, nesting=True
    )
    chain = chain.union_all(
        revisions.join(chain, Revision.id == chain.c.parent_id)
    )
    return (
        select(
            chain.c.agent,
            chain.c.mcp_app_key,
            chain.c.mcp_client_name,
            chain.c.submission_source,
        )
        .where(chain.c.parent_id.is_not_distinct_from(Candidate.base_head_id))
        .limit(1)
        .correlate(Candidate)
        .lateral()
    )


def candidate_authors(revision, agent, app_key, client_name, source=None):
    return dict(
        agent=Agent.stored(revision.agent),
        origin_provider=revision.origin_provider,
        mcp_app_key=revision.mcp_app_key,
        mcp_client_name=revision.mcp_client_name,
        original_author=dict(
            agent=Agent.stored(agent),
            mcp_app_key=app_key,
            mcp_client_name=client_name,
            source=source,
        ) if agent is not None else None,
    )


async def inbox_groups(db, owner_id, repository_id=None):
    slot = submitted_head(owner_id)
    origin = original_pending_author()
    query = (
        select(
            Repository,
            SubmissionGroup,
            Candidate,
            Revision,
            Grant.client_name,
            Grant.client_kind,
            Grant.client_id,
            _max_pending_links(),
            origin.c.agent,
            origin.c.mcp_app_key,
            origin.c.mcp_client_name,
            origin.c.submission_source,
        )
        .select_from(Repository)
        .join(SubmissionGroup, SubmissionGroup.repository_id == Repository.id)
        .join(Grant, Grant.id == SubmissionGroup.grant_id)
        .join(Candidate, Candidate.group_id == SubmissionGroup.id)
        .join(Document, Document.id == Candidate.document_id)
        .join(Revision, Revision.id == Candidate.pending_head_id)
        .outerjoin(slot, true())
        .outerjoin(origin, true())
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Candidate.state == "pending",
        )
        .order_by(
            SubmissionGroup.created_at.desc(), SubmissionGroup.id,
            slot.c.created_at, slot.c.position, Document.id,
        )
    )
    if repository_id:
        query = query.where(Repository.id == repository_id)
    groups = {}
    for (
        repo,
        group,
        candidate,
        revision,
        client_name,
        client_kind,
        client_id,
        link_count,
        agent,
        app_key,
        original_client,
        original_source,
    ) in await db.execute(query):
        summary = groups.setdefault(
            group.id,
            dict(
                submission_id=group.id,
                repository_id=repo.id,
                repository_name=repo.name,
                title=group.title,
                agent=Agent.stored(group.agent),
                source=client_kind,
                mcp_app_key=APP_KEYS.get(client_id),
                mcp_client_name=client_name if client_kind == "mcp" else None,
                commits=[],
                submitted_at=group.created_at,
                candidates=[],
                candidate_count=0,
            ),
        )
        known = {item["commit_id"] for item in summary["commits"]}
        summary["commits"].extend(
            item
            for item in commit_views(revision.commits)
            if item["commit_id"] not in known
        )
        if not summary["candidate_count"]:
            summary["origin_provider"] = revision.origin_provider
        elif summary["origin_provider"] != revision.origin_provider:
            summary["origin_provider"] = None
        summary["candidate_count"] += 1
        summary["candidates"].append(
            dict(
                candidate_id=candidate.document_id,
                **candidate_authors(revision, agent, app_key, original_client, original_source),
                source=candidate.source,
                title=revision.title,
                status=candidate.review_state,
                version=candidate.version,
                max_pending_links=link_count,
                type=candidate.selected_type,
                probabilities=candidate.probabilities,
                **suggestion_fields(candidate),
                decision_status=decision_status(db, candidate),
                decision_truncated=candidate.decision_truncated,
                is_revision=candidate.base_head_id is not None,
            )
        )
    return list(groups.values())


async def catalog(db, owner_id):
    query = (
        select(Repository, Document, Revision)
        .select_from(Repository)
        .join(Document, Document.repository_id == Repository.id)
        .join(Revision, Revision.document_id == Document.id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Revision.registered_at.is_not(None),
        )
        .order_by(Revision.registered_at, Revision.id)
    )
    entries = {}
    heads = {}
    counts = Counter()
    for repo, doc, rev in await db.execute(query):
        counts[doc.id] += 1
        entry = dict(
            repository_id=repo.id,
            repository_name=repo.name,
            document_id=doc.id,
            short_id=str(doc.id)[:8],
            revision_id=rev.id,
            short_revision_id=str(rev.id)[:8],
            revision_number=counts[doc.id],
            title=rev.title,
            type=rev.final_type,
            agent=Agent.stored(rev.agent),
            origin_provider=rev.origin_provider,
            source=rev.submission_source,
            mcp_app_key=rev.mcp_app_key,
            mcp_client_name=rev.mcp_client_name,
            commits=commit_views(rev.commits),
            registered_at=rev.registered_at,
            saved_at=rev.saved_at,
            visibility="private",
            registration_id=rev.registration_id,
            markdown=rev.markdown,
            links=rev.links,
        )
        entries[str(rev.id)] = entry
        if doc.registered_head_id == rev.id:
            heads[str(doc.id)] = entry
    for entry in entries.values():
        links = []
        for link in entry["links"]:
            target = heads.get(link["target_document_id"])
            if not target:
                continue
            pinned = entries.get(link.get("target_revision_id"))
            if link.get("target_revision_id") and (
                not pinned or pinned["document_id"] != target["document_id"]
            ):
                continue
            resolved = pinned or target
            links.append(
                link_view(
                    link,
                    "registered",
                    title=resolved["title"],
                    document_type=resolved["type"],
                    repository_name=resolved["repository_name"],
                    revision_number=pinned["revision_number"] if pinned else None,
                )
            )
        entry.update(links=links, link_count=len(links))
    return entries, heads


def summary(entry):
    return {
        key: value for key, value in entry.items() if key not in ("markdown", "links")
    }


def activity(entries):
    today = datetime.now(UTC).date()
    start = today.replace(day=1) - timedelta(days=1)
    for _ in range(10):
        start = start.replace(day=1) - timedelta(days=1)
    start = start.replace(day=1)
    days = Counter()
    created_days = Counter()
    for entry in entries:
        day = entry["saved_at"].astimezone(UTC).date()
        days[day] += 1
        if entry["revision_number"] == 1:
            created_days[day] += 1
    streak = best = 0
    daily = {}
    for i in range((today - start).days + 1):
        day = start + timedelta(days=i)
        daily[day.isoformat()] = days[day]
        if days[day]:
            streak += 1
        elif day != today:
            streak = 0
        best = max(best, streak)
    return dict(
        daily=daily,
        today_created=created_days[today],
        daily_max=max(created_days.values(), default=0),
        longest_streak=best,
        current_streak=streak,
    )


SHARED_READ_LIMIT = 20
SHARED_READ = "shared_read"


class SharedReadLimitExceeded(Exception):
    def __init__(self, used, reset_at):
        self.used = used
        self.reset_at = reset_at


def read_week(now):
    local = now.astimezone(ZoneInfo("Asia/Seoul"))
    monday = (local - timedelta(days=local.weekday())).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    return monday.astimezone(UTC), (monday + timedelta(days=7)).astimezone(UTC)


async def shared_usage(db, user_id, now):
    start, reset_at = read_week(now)
    reads = (
        select(func.count())
        .select_from(AgentRead)
        .join(Grant)
        .where(
            Grant.user_id == user_id,
            AgentRead.repository_id.is_not(None),
            AgentRead.created_at >= start,
            AgentRead.created_at < reset_at,
        )
    )
    # Reads outlive the grant when its repository is erased within the week.
    retained = (
        select(func.count())
        .select_from(RetainedAccess)
        .where(
            RetainedAccess.user_id == user_id,
            RetainedAccess.kind == SHARED_READ,
            RetainedAccess.created_at >= start,
            RetainedAccess.created_at < reset_at,
        )
    )
    # One statement: a purge committing between two would be counted twice.
    used = await db.scalar(select(reads.scalar_subquery() + retained.scalar_subquery()))
    return used, start, reset_at


async def record_agent_read(db, grant, target, *, search=False, retry=None):
    if target.owner_id == grant.user_id or (not search and grant.client_kind != "mcp"):
        return
    # Serialize all of this user's CLI/MCP grants until reader commits.
    # Use the post-lock timestamp even for transactions spanning a week boundary.
    await db.execute(select(User.id).where(User.id == grant.user_id).with_for_update())
    now = datetime.now(UTC)
    used, start, reset_at = await shared_usage(db, grant.user_id, now)
    event_id = uuid5(grant.id, f"{start}:{target.id}:{retry}") if retry else None
    if event_id and await db.get(AgentRead, event_id):
        return
    if used >= SHARED_READ_LIMIT:
        raise SharedReadLimitExceeded(used, reset_at)
    if search:
        db.add(
            AgentRead(
                id=event_id, grant_id=grant.id, repository_id=target.id, created_at=now
            )
        )


async def home(db, user: User):
    user_id = user.id
    entries, heads = await catalog(db, user_id)
    reads, week, _ = await shared_usage(db, user_id, datetime.now(UTC))
    count, deleted_repositories = (
        await db.execute(
            select(
                func.count().filter(Repository.deleted_at.is_(None)),
                func.count().filter(Repository.deleted_at.is_not(None)),
            ).where(Repository.owner_id == user_id)
        )
    ).one()
    deleted_documents = await db.scalar(
        select(func.count())
        .select_from(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .where(
            Repository.owner_id == user_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_not(None),
            Document.registered_head_id.is_not(None),
        )
    )
    # Each stored revision counts once, including pending and restorable records.
    category = case(
        (Repository.deleted_at.is_not(None), "restorable"),
        (
            Document.deleted_at.is_not(None) & Document.registered_head_id.is_not(None),
            "restorable",
        ),
        (
            Document.deleted_at.is_(None)
            & (Revision.id == Document.registered_head_id),
            "current",
        ),
        (Revision.registered_at.is_(None), "inbox"),
        else_="history",
    )
    totals = await db.execute(
        stored_revisions(
            user_id,
            *(
                func.coalesce(func.sum(STORED_BYTES).filter(category == key), 0).label(
                    key
                )
                for key in ("current", "history", "inbox", "restorable")
            ),
        )
    )
    breakdown = dict(totals.mappings().one())
    return dict(
        repository_count=count,
        documents={
            "count": await db.scalar(owned_document_count(user_id)),
            "limit": TRIAL_DOCUMENT_LIMIT,
        },
        storage={
            "used_bytes": sum(breakdown.values()),
            "limit_bytes": STORAGE_LIMIT_BYTES[user.plan],
            "breakdown": breakdown,
            "deleted_documents": deleted_documents,
            "deleted_repositories": deleted_repositories,
            "record_estimate_bytes": RECORD_ESTIMATE_BYTES,
        },
        agent_reads={"used": reads, "limit": SHARED_READ_LIMIT, "period_start": week},
        submissions=await inbox_groups(db, user_id),
        recent_documents=[summary(e) for e in reversed(list(heads.values())[-10:])],
        activity=activity(entries.values()),
    )


async def repository_stats(db, repo):
    docs = await db.scalar(
        select(func.count())
        .select_from(Document)
        .where(
            Document.repository_id == repo.id,
            Document.deleted_at.is_(None),
            Document.registered_head_id.is_not(None),
        )
    )
    pending = await db.scalar(
        select(func.count())
        .select_from(Candidate)
        .join(Document, Document.id == Candidate.document_id)
        .where(
            Document.repository_id == repo.id,
            Document.deleted_at.is_(None),
            Candidate.state == "pending",
        )
    )
    last = await db.scalar(
        select(func.max(func.greatest(Revision.created_at, Revision.registered_at)))
        .join(Document, Document.id == Revision.document_id)
        .where(Document.repository_id == repo.id, Document.deleted_at.is_(None))
    )
    return dict(
        document_count=docs,
        pending_count=pending,
        updated_at=max(repo.created_at, last or repo.created_at),
        start_document_id=repo.start_document_id,
    )


def snippet(text, keyword, *, search=False):
    if search:
        body = text.lower()
        keyword = next((word for word in keyword.split() if word.lower() in body), "")
    index = max(0, text.lower().find(keyword.lower()))
    return text[max(0, index - 50) : index + len(keyword) + 70]


async def batch_summaries(db, owner_id, registration_ids):
    """Count the full undo unit, independent of timeline filters and pagination."""
    if not registration_ids:
        return {}
    batches = (
        await db.scalars(
            select(Registration).where(
                Registration.owner_id == owner_id, Registration.id.in_(registration_ids)
            )
        )
    ).all()
    legacy_ids = [
        batch.id
        for batch in batches
        if any("is_new" not in change for change in batch.changes)
    ]
    legacy_submissions = {}
    legacy_new = set()
    if legacy_ids:
        # Older batches only recorded document IDs. Recover the last receipt before registration.
        latest_receipt = (
            select(Submission.receipt["submission_id"].astext)
            .where(
                Submission.user_id == owner_id,
                Submission.candidate_id == Revision.document_id,
                Submission.created_at <= Registration.created_at,
            )
            .order_by(Submission.created_at.desc(), Submission.id.desc())
            .limit(1)
            .correlate(Registration, Revision)
            .scalar_subquery()
        )
        rows = await db.execute(
            select(
                Registration.id,
                Revision.document_id,
                Revision.parent_id,
                latest_receipt,
            )
            .join(Revision, Revision.registration_id == Registration.id)
            .where(Registration.id.in_(legacy_ids))
        )
        for registration_id, document_id, parent_id, submission_id in rows:
            key = (registration_id, str(document_id))
            legacy_submissions[key] = submission_id
            if parent_id is None:
                legacy_new.add(key)
    summaries = {}
    for batch in batches:
        submissions = set()
        new_documents = 0
        for change in batch.changes:
            key = (batch.id, change["document_id"])
            submission_id = change.get("submission_id", legacy_submissions.get(key))
            if submission_id:
                submissions.add(submission_id)
            new_documents += int(change.get("is_new", key in legacy_new))
        summaries[batch.id] = dict(
            registration_id=batch.id,
            candidate_count=len(batch.changes),
            submission_count=len(submissions),
            new_documents=new_documents,
            revisions=len(batch.changes) - new_documents,
        )
    return summaries
