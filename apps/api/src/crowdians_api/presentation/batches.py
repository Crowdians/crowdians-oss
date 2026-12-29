from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import String, cast, select
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.activity import inbox_groups
from crowdians_api.application.links import resolve_links
from crowdians_api.application.plan_trial import observe_registration
from crowdians_api.application.retention import guard_batch_undo, lock_document_links
from crowdians_api.application.workspace import (
    Conflict,
    Missing,
    find_document,
    register,
)
from crowdians_api.domain.records import MAX_REVISION_LINKS
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.models import (
    Candidate,
    Document,
    Registration,
    Repository,
    Revision,
    Submission,
    User,
)

from . import views
from .contracts import Payload


class BatchInput(Payload):
    submission_id: UUID | None = None
    repository_id: UUID | None = None
    versions: dict[UUID, int]
    confirmed_link_counts: dict[UUID, int] = Field(
        default_factory=dict,
        description="링크 축소를 확인한 후보 ID별 max_pending_links",
    )


class RegisteredDocument(BaseModel):
    document_id: UUID
    repository_id: UUID


class BatchSummary(BaseModel):
    registration_id: UUID
    new_documents: int
    revisions: int
    document_ids: list[UUID] = Field(
        description="등록 문서 ID. 제출 시각 오름차순, 묶음 내 입력 순서"
    )
    repository_id: UUID | None = Field(description="여러 저장소를 함께 등록하면 null")
    documents: list[RegisteredDocument] = Field(
        description="document_ids와 같은 순서의 문서 및 저장소 ID"
    )


async def registered_documents(db, user_id, rows):
    # Keep the lock order independent of the presentation order. A later
    # web edit changes the pending revision but not its original submission.
    docs = {
        d.id: RegisteredDocument(document_id=d.id, repository_id=d.repository_id)
        for d, _ in rows
    }
    query = (
        select(Submission.candidate_id)
        .join(Candidate, Candidate.document_id == Submission.candidate_id)
        .where(
            Submission.user_id == user_id,
            Submission.candidate_id.in_(docs),
            Submission.receipt["submission_id"].astext
            == cast(Candidate.group_id, String),
            Submission.receipt["head_id"].astext.is_not(None),
        )
        .order_by(
            Submission.created_at,
            Submission.receipt["position"].as_integer(),
            Submission.candidate_id,
        )
    )
    ids = dict.fromkeys(await db.scalars(query))
    # Legacy rows without receipts retain the stable document-ID order.
    ids.update(dict.fromkeys(docs))
    return [docs[key] for key in ids]


def batch_router(sessions, account):
    router = APIRouter()

    @router.get("/submissions", response_model=views.Submissions)
    async def submissions(
        repository_id: UUID | None = None,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        return {"items": await inbox_groups(db, user.id, repository_id)}

    @router.get("/submissions/{submission_id}", response_model=views.SubmissionView)
    async def detail(
        submission_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        for group in await inbox_groups(db, user.id):
            if group["submission_id"] == submission_id:
                return group
        raise Missing

    @router.post(
        "/registrations",
        response_model=BatchSummary,
        description="제출 또는 저장소 범위. 모두 생략하면 전체 검토함. versions에 표시된 모든 후보 ID와 버전을 전달. 선택 유형 또는 제출된 최고 확률 유형을 사용.",
    )
    async def batch(
        body: BatchInput,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        if body.confirmed_link_counts:
            await guard_batch_undo(db)
        query = (
            select(Document, Candidate)
            .join(Candidate, Candidate.document_id == Document.id)
            .join(Repository, Repository.id == Document.repository_id)
            .where(
                Repository.owner_id == user.id,
                Repository.deleted_at.is_(None),
                Document.deleted_at.is_(None),
                Candidate.state == "pending",
            )
        )
        if body.submission_id:
            query = query.where(Candidate.group_id == body.submission_id)
        if body.repository_id:
            query = query.where(Document.repository_id == body.repository_id)
        rows = (await db.execute(query.order_by(Document.id).with_for_update())).all()
        if not rows:
            raise Missing
        if body.versions != {d.id: c.version for d, c in rows}:
            raise HTTPException(412, "stale_version")
        if body.confirmed_link_counts:
            await lock_document_links(db, user.id, shared=True)
        documents = await registered_documents(db, user.id, rows)
        repositories = {item.repository_id for item in documents}
        changes = [
            dict(
                document_id=str(d.id),
                submission_id=str(c.group_id) if c.group_id else None,
                is_new=d.registered_head_id is None,
                version=c.version + 1,
                head=str(c.pending_head_id),
                selected_type=c.selected_type,
            )
            for d, c in rows
        ]
        originals = []
        over_limit = {}
        for (doc, candidate), change in zip(rows, changes, strict=True):
            if not candidate.selected_type and not candidate.probabilities:
                raise HTTPException(409, "type_required")
            current = candidate.pending_head_id
            while current != candidate.base_head_id:
                revision = await db.get(Revision, current)
                originals.append((revision, revision.links))
                if len(revision.links) > MAX_REVISION_LINKS:
                    over_limit[doc.id] = max(
                        over_limit.get(doc.id, 0), len(revision.links)
                    )
                    change.setdefault("original_links", {})[str(current)] = (
                        revision.links
                    )
                current = revision.parent_id
        if over_limit != body.confirmed_link_counts:
            raise HTTPException(412, "stale_version")

        batch = Registration(id=uuid4(), owner_id=user.id, changes=changes)
        db.add(batch)
        await db.flush()
        new_heads = []
        for doc, candidate in rows:
            is_new = doc.registered_head_id is None
            _, head = await register(db, doc, candidate, user.id, batch.id)
            if is_new and head:
                new_heads.append(head)
        created = len(new_heads)

        for revision, links in originals:
            document = await db.get(Document, revision.document_id)
            revision.links, _ = await resolve_links(
                db, user.id, document, revision.markdown, links
            )
        await db.commit()
        track(db, user.id, "candidate_approved", count=len(documents))
        observe_registration(db, user.id, "batch", new_heads, len(rows) - created)
        return BatchSummary(
            registration_id=batch.id,
            document_ids=[item.document_id for item in documents],
            repository_id=documents[0].repository_id
            if len(repositories) == 1
            else None,
            documents=documents,
            new_documents=created,
            revisions=len(rows) - created,
        )

    @router.post(
        "/registrations/{registration_id}/undo",
        status_code=204,
        description="일괄 등록 이후 수정·재제출이 있을 경우 전체 409",
    )
    async def undo(
        registration_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await guard_batch_undo(db)
        batch = await db.get(Registration, registration_id, with_for_update=True)
        if not batch or batch.owner_id != user.id:
            raise Missing
        if batch.undone_at:
            raise Conflict
        original_links = {}
        for change in batch.changes:
            doc = await find_document(
                db, user.id, UUID(change["document_id"]), lock=True
            )
            candidate = await db.get(Candidate, doc.id)
            if (
                candidate.state != "registered"
                or candidate.version != change["version"]
                or str(doc.registered_head_id) != change["head"]
            ):
                raise Conflict
            doc.registered_head_id = candidate.base_head_id
            if not doc.registered_head_id:
                repo = await db.get(Repository, doc.repository_id)
                if repo.start_document_id == doc.id:
                    repo.start_document_id = None
            candidate.version += 1
            candidate.state = "pending"
            candidate.selected_type = change["selected_type"]
            original_links.update(change.get("original_links", {}))
        for revision in await db.scalars(
            select(Revision).where(Revision.registration_id == batch.id)
        ):
            if str(revision.id) in original_links:
                revision.links = original_links[str(revision.id)]
            revision.registration_id = revision.registered_at = revision.final_type = (
                None
            )
        if original_links:
            batch.changes = [
                {key: value for key, value in change.items() if key != "original_links"}
                for change in batch.changes
            ]
        batch.undone_at = datetime.now(UTC)
        await db.commit()
        track(db, user.id, "registration_undone", count=len(batch.changes))

    return router
