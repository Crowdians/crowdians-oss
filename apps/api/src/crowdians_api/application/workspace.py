from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select

from crowdians_api.domain.mcp_clients import APP_KEYS
from crowdians_api.domain.recommendation import recommend
from crowdians_api.domain.records import Agent, content_digest
from crowdians_api.infrastructure.persistence.models import (
    Candidate,
    DeletedDocument,
    Document,
    Grant,
    GrantRepository,
    Repository,
    Revision,
    Submission,
    SubmissionGroup,
)

from .classification import invalidate_decision
from .links import resolve_links
from .storage import ensure_capacity


class Conflict(Exception):
    pass


class Missing(Exception):
    pass


async def owned_repository(db, owner_id, repository_id, lock=False):
    query = select(Repository).where(
        Repository.owner_id == owner_id,
        Repository.id == repository_id,
        Repository.deleted_at.is_(None),
    )
    repo = await db.scalar(query.with_for_update() if lock else query)
    if not repo:
        raise Missing
    return repo


async def find_document(
    db, owner_id, document_id, *, pending=False, repository_id=None, lock=False
):
    query = (
        select(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Document.id == document_id,
        )
    )
    if repository_id:
        query = query.where(Repository.id == repository_id)
    if not pending:
        query = query.where(Document.registered_head_id.is_not(None))
    document = await db.scalar(query.with_for_update() if lock else query)
    if not document:
        raise Missing
    return document


async def append_revision(db, document, parent_id, title, markdown, kind=None):
    now = datetime.now(UTC)
    revision = Revision(
        agent=Agent.HUMAN,
        id=uuid4(),
        document_id=document.id,
        parent_id=parent_id,
        title=title,
        markdown=markdown,
        saved_at=now,
        registered_at=now if kind else None,
        final_type=kind,
        digest=content_digest({"title": title, "markdown": markdown}),
    )
    db.add(revision)
    await db.flush()
    if kind:
        document.registered_head_id = revision.id
    return revision


def client_repositories(grant):
    query = select(Repository).where(
        Repository.owner_id == grant.user_id, Repository.deleted_at.is_(None)
    )
    if grant.repository_scope == "account":
        return query
    if grant.repository_scope == "selected":
        return query.where(
            Repository.id.in_(
                select(GrantRepository.repository_id).where(
                    GrantRepository.grant_id == grant.id
                )
            )
        )
    return query.where(Repository.id == grant.repository_id)


async def client_repository(db, grant, repository_id, lock=False):
    query = client_repositories(grant).where(Repository.id == repository_id)
    repo = await db.scalar(query.with_for_update() if lock else query)
    if not repo:
        raise Missing
    return repo


async def lock_current_grant(db, grant):
    token_hash = grant.token_hash
    current = await db.get(Grant, grant.id, with_for_update=True, populate_existing=True)
    if (
        not current
        or current.token_hash != token_hash
        or current.revoked_at is not None
        or current.expires_at <= datetime.now(UTC)
    ):
        raise Missing
    return current


async def submission_target(db, grant, repository_id):
    await client_repository(db, grant, repository_id, True)
    current = await lock_current_grant(db, grant)
    if (
        "candidates:submit" not in current.scopes
        or current.quick_record_repository_id not in (None, repository_id)
    ):
        raise Missing
    await client_repository(db, current, repository_id)


async def submit(db, grant, repository_id, request_key, body):
    await submission_target(db, grant, repository_id)
    links = [link for rev in body.revisions for link in rev.links]
    if links:
        ids = {link.target_document_id for link in links}
        found = await db.scalars(
            select(Document.id).where(
                Document.id.in_(ids),
                Document.repository_id == repository_id,
                Document.deleted_at.is_(None),
            )
        )
        if set(found) != ids:
            raise Conflict
        refs = {
            (x.target_revision_id, x.target_document_id)
            for x in links
            if x.target_revision_id
        }
        if refs:
            rows = await db.execute(
                select(Revision.id, Revision.document_id).where(
                    Revision.id.in_([r for r, _ in refs]),
                    Revision.registered_at.is_not(None),
                )
            )
            if set(rows) != refs:
                raise Conflict
    receipt, jobs = await _stage_submission(db, grant, repository_id, request_key, body)
    # 이미 받은 제출의 재전송은 용량을 늘리지 않으므로 같은 응답을 돌려준다.
    if jobs:
        await ensure_capacity(db, grant.user_id)
    await db.commit()
    return receipt, jobs


async def validate_cli_links(db, repository_id, entries):
    members = {item.document_id for item in entries.values()}
    external = set()
    for item in entries.values():
        for revision in item.revisions:
            for link in revision.links:
                if link.target_revision_id is not None:
                    raise Conflict
                if link.target_document_id not in members:
                    external.add(link.target_document_id)
    if external:
        registered = await db.scalars(
            select(Document.id)
            .where(
                Document.repository_id == repository_id,
                Document.id.in_(external),
                Document.registered_head_id.is_not(None),
                Document.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if set(registered) != external:
            raise Conflict


async def submit_bundle(db, grant, repository_id, bundle, entries):
    # Serialize retries before resolving the group and its member receipts.
    await submission_target(db, grant, repository_id)
    key = bundle.submission_id
    prior = await db.scalar(
        select(Submission).where(
            Submission.user_id == grant.user_id, Submission.request_key == key
        )
    )

    data = bundle.model_dump(mode="json")
    # Keep receipts issued before the optional field was introduced replayable.
    for candidate in data["candidates"]:
        for revision in candidate.get("revisions", ()):
            if revision["origin_provider"] is None:
                del revision["origin_provider"]

    def bundle_digest(source):
        payload = {"grant": str(source.id), "bundle": data}
        if source.repository_scope != "repository":
            payload["repository"] = str(repository_id)
        return content_digest(payload)

    digest = bundle_digest(grant)
    if prior:
        # Receipts can outlive empty groups after a discarded edit.
        if prior.digest == digest:
            return prior.receipt, []
        if grant.client_kind != "cli":
            raise Conflict
        # After a new login, use the original CLI grant only for comparison.
        original = await db.scalar(
            select(Grant)
            .join(SubmissionGroup, SubmissionGroup.grant_id == Grant.id)
            .where(
                SubmissionGroup.id == key,
                SubmissionGroup.repository_id == repository_id,
                Grant.user_id == grant.user_id,
                Grant.client_kind == "cli",
            )
        )
        if not original or prior.digest != bundle_digest(original):
            raise Conflict
        return prior.receipt, []
    if await db.get(SubmissionGroup, key):
        raise Conflict
    if grant.client_kind == "cli":
        await validate_cli_links(db, repository_id, entries)
    authors = {
        entry.revisions[-1].agent or entry.agent or Agent.UNKNOWN
        for entry in entries.values()
    }
    group_agent = next(iter(authors)) if len(authors) == 1 else Agent.UNKNOWN
    jobs = []
    ids = {}
    for position, (local_key, entry) in enumerate(entries.items()):
        item, revisions = await _stage_submission(
            db,
            grant,
            repository_id,
            entry.head_id,
            entry,
            position=position,
            group_agent=group_agent,
        )
        if item["submission_id"] != str(key):
            raise Conflict
        jobs.extend(revisions)
        ids[local_key] = item["candidate_id"]
    receipt = dict(submission_id=str(key), candidate_ids=ids, state="pending")
    db.add(
        Submission(
            user_id=grant.user_id,
            request_key=key,
            digest=digest,
            candidate_id=next(iter(entries.values())).document_id,
            receipt=receipt,
        )
    )
    if jobs:
        await ensure_capacity(db, grant.user_id)
    await db.commit()
    return receipt, jobs


async def _stage_submission(
    db, grant, repository_id, request_key, body, *, position=None, group_agent=None
):
    # Preserve the exact pre-agent digest for retries of older clients.
    payload = body.model_dump(mode="json")
    payload["probabilities"] = None  # Legacy submission digests included this default.
    for item in payload["revisions"]:
        if item["origin_provider"] is None:
            del item["origin_provider"]
        if item["agent"] is None:
            del item["agent"]
    representative = (
        group_agent or body.revisions[-1].agent or body.agent or Agent.UNKNOWN
    )
    digest = content_digest(
        {
            "repository": str(repository_id),
            "client": grant.client_kind,
            "body": payload,
        }
    )
    document = await db.scalar(
        select(Document)
        .where(
            Document.id == body.document_id,
            Document.repository_id == repository_id,
            Document.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not document and await db.get(DeletedDocument, body.document_id):
        raise Conflict
    candidate = await db.get(Candidate, body.document_id, with_for_update=True)
    if (
        candidate
        and candidate.state == "discarded"
        and (not document or not document.registered_head_id)
    ):
        raise Conflict
    prior = await db.scalar(
        select(Submission).where(
            Submission.user_id == grant.user_id, Submission.request_key == request_key
        )
    )
    if prior:
        if (
            prior.digest != digest
            or not document
            or (candidate and candidate.state == "discarded")
        ):
            raise Conflict
        return prior.receipt, []
    if not document:
        document = Document(id=body.document_id, repository_id=repository_id)
        db.add(document)
        await db.flush()
    head = (
        candidate.pending_head_id
        if candidate and candidate.state == "pending"
        else document.registered_head_id
    )
    if body.head_id != body.revisions[-1].id:
        raise Conflict
    parent = body.base_head_id
    parent_origin = None
    if parent is not None:
        base_revision = await db.get(Revision, parent)
        if not base_revision or base_revision.document_id != document.id:
            raise Conflict
        parent_origin = base_revision.origin_provider
    created = False
    for entry, item in zip(body.revisions, payload["revisions"], strict=True):
        if entry.parent_id != parent:
            raise Conflict
        revision_digest = content_digest(item)
        author = entry.agent or body.agent or Agent.UNKNOWN
        existing = await db.get(Revision, entry.id)
        if existing:
            if (
                existing.document_id != document.id
                or existing.digest != revision_digest
                or Agent.stored(existing.agent) != author
            ):
                raise Conflict
            parent_origin = existing.origin_provider
        else:
            if parent != head:
                raise Conflict
            created = True
            fields = entry.model_dump(exclude={"links", "commits", "agent"})
            if "origin_provider" not in entry.model_fields_set and parent_origin is not None:
                fields["origin_provider"] = parent_origin
            db.add(
                Revision(
                    agent=author,
                    submission_source=grant.client_kind,
                    mcp_app_key=APP_KEYS.get(grant.client_id),
                    mcp_client_name=grant.client_name
                    if grant.client_kind == "mcp" and grant.client_id
                    else None,
                    links=entry.model_dump(mode="json")["links"],
                    commits=entry.model_dump(mode="json")["commits"],
                    document_id=document.id,
                    digest=revision_digest,
                    **fields,
                )
            )
            await db.flush()
            head = entry.id
            parent_origin = fields.get("origin_provider")
        parent = entry.id
    if not created and candidate:
        return {
            "candidate_id": str(document.id),
            "head_id": str(body.head_id),
            "state": candidate.state,
            "submission_id": str(candidate.group_id) if candidate.group_id else None,
        }, []
    if head != body.head_id:
        raise Conflict
    if not candidate:
        candidate = Candidate(document_id=document.id, version=0)
    if candidate.pending_head_id != head:
        if (
            candidate.state == "pending"
            and candidate.base_head_id != document.registered_head_id
        ):
            raise Conflict
        group = (
            await db.get(SubmissionGroup, body.submission_id)
            if body.submission_id
            else None
        )
        if group and (
            group.repository_id != repository_id
            or group.grant_id != grant.id
            or Agent.stored(group.agent) != representative
        ):
            raise Conflict
        if not group:
            group = SubmissionGroup(
                id=body.submission_id or uuid4(),
                repository_id=repository_id,
                grant_id=grant.id,
                title=body.submission_title or body.revisions[-1].title,
                agent=representative,
                commits=body.revisions[-1].model_dump(mode="json")["commits"],
            )
            db.add(group)
            await db.flush()
        candidate.group_id = group.id
        invalidate_decision(candidate)
        candidate.review_state = "waiting"
        grant.last_record_at = datetime.now(UTC)
        candidate.version += 1
        candidate.state = "pending"
        candidate.source = grant.client_kind
        candidate.selected_type = None
        candidate.base_head_id = document.registered_head_id
        candidate.pending_head_id = head
        db.add(candidate)
    await db.flush()
    receipt = {
        "submission_id": str(candidate.group_id),
        "candidate_id": str(document.id),
        "head_id": str(head),
        "state": candidate.state,
    }
    db.add(
        Submission(
            candidate_id=document.id,
            user_id=grant.user_id,
            request_key=request_key,
            digest=digest,
            # A bundle shares one PostgreSQL transaction timestamp.
            receipt=receipt if position is None else {**receipt, "position": position},
        )
    )
    return receipt, [head]


async def register(db, document, candidate, owner_id, registration_id=None):
    if not candidate.selected_type:
        candidate.selected_type = recommend(candidate.probabilities).choice
    if (
        document.registered_head_id != candidate.base_head_id
        or not candidate.selected_type
    ):
        raise Conflict
    current = candidate.pending_head_id
    pending = []
    while current != candidate.base_head_id:
        revision = await db.get(Revision, current)
        if (
            not revision
            or revision.document_id != document.id
            or revision.registered_at
        ):
            raise Conflict
        pending.append(revision)
        current = revision.parent_id
    excluded = []
    for revision in reversed(pending):
        revision.links, missing = await resolve_links(
            db, owner_id, document, revision.markdown, revision.links
        )
        excluded.extend(missing)
        revision.registered_at = datetime.now(UTC)
        revision.registration_id = registration_id
        revision.final_type = candidate.selected_type
    document.registered_head_id = candidate.pending_head_id
    candidate.state = "registered"
    candidate.version += 1
    await db.flush()
    return excluded, pending[0] if pending else None
