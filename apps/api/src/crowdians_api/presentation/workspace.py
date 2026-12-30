from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from typing import Literal
from uuid import UUID, uuid4, uuid5

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
)
from sqlalchemy import func, or_, select, true, update
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.activity import (
    candidate_authors,
    catalog,
    original_pending_author,
    record_agent_read,
    repository_stats,
    submitted_head,
)
from crowdians_api.application.classification import (
    classify,
    decision_status,
    invalidate_decision,
    suggestion_fields,
)
from crowdians_api.application.document_list import author_condition
from crowdians_api.application.links import (
    candidate_links,
    limit_inherited_links,
    resolve_links,
)
from crowdians_api.application.plan_trial import observe_registration, record_agent_view
from crowdians_api.application.plans import document_restore_until
from crowdians_api.application.retention import (
    can_preview_purge,
    deleted_content,
    lock_undo,
    purge_deleted_content,
    purge_discarded_edits,
    purge_documents,
    purge_session,
)
from crowdians_api.application.storage import ensure_capacity
from crowdians_api.application.workspace import (
    Missing,
    append_revision,
    client_repositories,
    client_repository,
    find_document,
    lock_current_grant,
    owned_repository,
    register,
    submit,
    submit_bundle,
)
from crowdians_api.domain.records import Agent
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.models import (
    Candidate,
    DeletedDocument,
    Document,
    Grant,
    Repository,
    Revision,
    User,
)

from .auth import approval_account, client_grant, token_digest
from .contracts import (
    AUTH_ERRORS,
    MAX_GITHUB_REPOSITORY_URL_LENGTH,
    REPOSITORY_ERRORS,
    CandidateBundle,
    CLIBundle,
    ClientRepository,
    ClientRepositoryInput,
    ClientRepositoryList,
    DocumentInput,
    GrantInput,
    ManualGrant,
    RepositoryInput,
    RepositoryList,
    RepositoryView,
    Review,
    SubmissionInput,
    WebAgentFilter,
    error_responses,
)
from .views import (
    BundleReceipt,
    CandidateDetail,
    CandidateList,
    DeletedContentView,
    DeletedDocumentView,
    Detail,
    DocumentRead,
    History,
    RevisionList,
    RevisionView,
    SharedReadResponse,
    SyncStatus,
)
from .web_security import recent_account

READ_LIMIT_RESPONSE = {
    429: {
        "model": SharedReadResponse,
        "description": "shared_read_limit_exceeded — 타인 저장소 검색 주 20회 초과. 월요일 00:00 KST 초기화. MCP 본문은 미차감이며 소진 시 제한됩니다. 본인 저장소와 웹 세션은 제외됩니다.",
    }
}


def reviewed_commits(body: Review, previous: Revision):
    if body.commits is None:
        return previous.commits
    # PATCH replaces the whole list. Only the current head can carry a long URL forward.
    urls = {c["commit_id"]: c.get("github_repository_url") for c in previous.commits}
    for commit in body.commits:
        url = commit.github_repository_url
        if (
            url
            and len(url) > MAX_GITHUB_REPOSITORY_URL_LENGTH
            and urls.get(commit.commit_id) != url
        ):
            raise HTTPException(422, "invalid_request")
    return [commit.model_dump(mode="json") for commit in body.commits]


async def repository_view(db, repo):
    return RepositoryView(
        id=repo.id,
        name=repo.name,
        description=repo.description,
        visibility=repo.visibility,
        **await repository_stats(db, repo),
    )


def revision_view(revision):
    return {
        "document_id": revision.document_id,
        "agent": Agent.stored(revision.agent),
        "origin_provider": revision.origin_provider,
        "source": revision.submission_source,
        "mcp_app_key": revision.mcp_app_key,
        "mcp_client_name": revision.mcp_client_name,
        "revision_id": revision.id,
        "parent_id": revision.parent_id,
        "title": revision.title,
        "markdown": revision.markdown,
        "type": revision.final_type,
        "registered_at": revision.registered_at,
    }


def check_version(request, version):
    value = request.headers.get("if-match")
    if not value:
        raise HTTPException(428, "if_match_required")
    if value != f'"{version}"':
        raise HTTPException(412, "stale_version")


async def document_view(db, document, revision_id, access):
    owner, grant = access
    if not grant:
        entries, heads = await catalog(db, owner)
        selected = entries.get(str(revision_id))
        if not selected or selected["document_id"] != document.id:
            raise Missing
        # catalog is ordered by registration time and id, including for historical reads.
        first = next(e for e in entries.values() if e["document_id"] == document.id)
        return {
            **selected,
            "first_registered_at": first["registered_at"],
            "latest_revision_number": heads[str(document.id)]["revision_number"],
        }

    if db.info.get("analytics") is None or owner in db.info.get("analytics_excluded", ()):
        revision = await db.get(Revision, revision_id)
        if not revision or revision.document_id != document.id or not revision.registered_at:
            raise Missing
        return revision_view(revision)

    # Rank only registered revisions of this authorized document. Load one body.
    ranks = (
        select(
            Revision.id, func.min(Revision.registered_at).over().label("first_at"),
            func.row_number().over(order_by=(Revision.registered_at.desc(), Revision.id.desc())).label("rank"),
        )
        .where(Revision.document_id == document.id, Revision.registered_at.is_not(None))
        .subquery()
    )
    row = (await db.execute(
        select(Revision, ranks.c.first_at, ranks.c.rank)
        .join(ranks, ranks.c.id == Revision.id)
        .where(Revision.id == revision_id)
    )).one_or_none()
    if not row:
        raise Missing
    revision, first_at, rank = row
    record_agent_view(db, owner, grant.client_kind, revision, first_at, rank - 1)
    return revision_view(revision)


def workspace_router(sessions, account, decisions):
    recent = recent_account(account)

    def schedule(tasks, submission_result):
        receipt, heads = submission_result
        if decisions is not None:
            for head in heads:
                tasks.add_task(classify, sessions.engine, decisions, head)
        return receipt

    router = APIRouter(
        responses={
            **AUTH_ERRORS,
            **error_responses(
                {
                    403: "insufficient_scope 또는 storage_limit_exceeded(요금제 저장 용량 초과로 새 수정본을 저장하지 않음)",
                    404: "not_found",
                    409: "revision_conflict",
                    412: "stale_version",
                    422: "invalid_request",
                    428: "if_match_required",
                }
            ),
        }
    )

    async def reader(
        request: Request, response: Response, db: AsyncSession = Depends(sessions)
    ):
        if "authorization" in request.headers:
            grant = await client_grant(db, request, "documents:read")
            yield grant.user_id, grant
            await db.execute(
                update(Grant)
                .where(Grant.id == grant.id)
                .values(read_count=Grant.read_count + 1, last_read_at=datetime.now(UTC))
            )
            await db.commit()
            return
        yield (await account(request, db)).id, None

    @router.get("/client/repositories", response_model=ClientRepositoryList)
    async def list_targets(
        request: Request,
        cursor: UUID | None = None,
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, None)
        if not set(grant.scopes).intersection({"documents:read", "candidates:submit"}):
            raise HTTPException(403, "insufficient_scope")
        query = client_repositories(grant).order_by(Repository.id)
        if cursor:
            query = query.where(Repository.id > cursor)
        rows = list(await db.scalars(query.limit(101)))
        return dict(
            items=rows[:100], next_cursor=rows[99].id if len(rows) > 100 else None
        )

    @router.post(
        "/client/repositories", status_code=201, response_model=ClientRepository
    )
    async def create_target(
        body: ClientRepositoryInput,
        request: Request,
        idempotency_key: UUID = Header(),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, "repositories:create")
        if (
            grant.client_kind not in ("cli", "mcp")
            or grant.repository_scope != "account"
        ):
            raise HTTPException(403, "insufficient_scope")
        rid = uuid5(grant.id, str(idempotency_key))
        # Serialize retries, including two processes initializing the same folder.
        await db.get(User, grant.user_id, with_for_update=True)
        repo = await db.get(Repository, rid, with_for_update=True)
        grant = await lock_current_grant(db, grant)
        if (
            grant.repository_scope != "account"
            or "repositories:create" not in grant.scopes
        ):
            raise HTTPException(403, "insufficient_scope")
        if repo:
            if (
                repo.name != body.name
                or repo.owner_id != grant.user_id
                or repo.deleted_at
            ):
                raise HTTPException(409, "repository_conflict")
            return repo
        repo = Repository(
            id=rid, owner_id=grant.user_id, name=body.name, visibility="private"
        )
        db.add(repo)
        await db.commit()
        track(db, grant.user_id, "repository_created", grant.client_kind)
        return repo

    @router.post(
        "/repositories",
        status_code=201,
        response_model=RepositoryView,
        responses=REPOSITORY_ERRORS,
    )
    async def create_repository(
        body: RepositoryInput,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        repo = Repository(
            owner_id=user.id,
            name=body.name,
            description=body.description,
            visibility=body.visibility,
        )
        db.add(repo)
        await db.commit()
        track(db, user.id, "repository_created")
        return await repository_view(db, repo)

    @router.get("/repositories", response_model=RepositoryList)
    async def repositories(
        q: str = "",
        sort: Literal["updated", "name", "created", "documents", "pending"] = "updated",
        order: Literal["asc", "desc"] | None = Query(
            None, description="생략하면 name은 asc, 나머지는 desc"
        ),
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        rows = await db.scalars(
            select(Repository)
            .where(Repository.owner_id == user.id, Repository.deleted_at.is_(None))
            .order_by(Repository.created_at, Repository.id)
        )
        items = [
            await repository_view(db, repo)
            for repo in rows
            if q.casefold() in repo.name.casefold()
        ]
        descending = order == "desc" if order else sort != "name"
        if sort == "created":
            if descending:
                items.reverse()
        else:
            sort_keys = {
                "updated": lambda repo: repo.updated_at,
                "name": lambda repo: repo.name.casefold(),
                "documents": lambda repo: repo.document_count,
                "pending": lambda repo: repo.pending_count,
            }
            items.sort(key=sort_keys[sort], reverse=descending)
        return {"items": items, "next_cursor": None}

    @router.get("/repositories/{repository_id}", response_model=RepositoryView)
    async def detail(
        repository_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        return await repository_view(
            db, await owned_repository(db, user.id, repository_id)
        )

    @router.patch(
        "/repositories/{repository_id}",
        response_model=RepositoryView,
        responses=REPOSITORY_ERRORS,
    )
    async def rename(
        repository_id: UUID,
        body: RepositoryInput,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        repo = await owned_repository(db, user.id, repository_id, True)
        repo.name = body.name
        repo.visibility = body.visibility
        if "description" in body.model_fields_set:
            repo.description = body.description
        await db.commit()
        return await repository_view(db, repo)

    @router.delete("/repositories/{repository_id}", status_code=204)
    async def delete_repo(
        repository_id: UUID,
        user: User = Depends(recent),
        db: AsyncSession = Depends(sessions),
    ):
        repo = await owned_repository(db, user.id, repository_id, True)
        repo.deleted_at = datetime.now(UTC)
        await db.execute(
            update(Grant)
            .where(Grant.repository_id == repository_id, Grant.revoked_at.is_(None))
            .values(revoked_at=repo.deleted_at)
        )
        await db.commit()

    @router.post(
        "/repositories/{repository_id}/grants",
        status_code=201,
        response_model=ManualGrant,
    )
    async def grant_access(
        repository_id: UUID,
        body: GrantInput,
        response: Response,
        user: User = Depends(approval_account(account, sessions)),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id, True)
        token = token_urlsafe(48)
        grant = Grant(
            repository_id=repository_id,
            user_id=user.id,
            token_hash=token_digest(token),
            expires_at=datetime.now(UTC) + timedelta(hours=1),
            **body.model_dump(),
        )
        db.add(grant)
        await db.commit()
        response.headers["Cache-Control"] = "no-store"
        return {
            "id": grant.id,
            "token": token,
            "expires_at": grant.expires_at,
            "renewable": False,
        }

    @router.delete("/repositories/{repository_id}/grants/{grant_id}", status_code=204)
    async def revoke(
        repository_id: UUID,
        grant_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id, True)
        grant = await db.get(Grant, grant_id)
        if (
            not grant
            or grant.repository_id != repository_id
            or grant.user_id != user.id
        ):
            raise Missing
        grant.revoked_at = datetime.now(UTC)
        await db.commit()

    @router.get(
        "/repositories/{repository_id}/sync/{document_id}",
        response_model=SyncStatus,
        description="CLI 제출 동기화용 상태와 수정본 ID만 반환합니다. missing은 삭제 확인이 아닙니다.",
    )
    async def sync_status(
        repository_id: UUID,
        document_id: UUID,
        request: Request,
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, "candidates:submit")
        await client_repository(db, grant, repository_id)
        if grant.client_kind != "cli":
            raise Missing
        pair = (
            await db.execute(
                select(Document, Candidate)
                .outerjoin(Candidate, Candidate.document_id == Document.id)
                .where(
                    Document.id == document_id, Document.repository_id == repository_id
                )
            )
        ).first()
        if not pair:
            marker = await db.get(DeletedDocument, document_id)
            deleted = (
                marker
                and marker.repository_id == repository_id
                and marker.expires_at > datetime.now(UTC)
            )
            return SyncStatus(
                document_id=document_id,
                state="deleted" if deleted else "missing",
                reason=marker.reason if deleted else None,
            )
        doc, candidate = pair
        if candidate and candidate.state == "discarded" and not doc.registered_head_id:
            return SyncStatus(
                document_id=document_id, state="deleted", reason="discarded"
            )
        if doc.deleted_at:
            return SyncStatus(document_id=document_id, state="deleted")
        state = candidate.state if candidate else "registered"
        head = (
            candidate.pending_head_id if state == "pending" else doc.registered_head_id
        )
        return SyncStatus(
            document_id=document_id,
            state=state,
            head_id=head,
            registered_head_id=doc.registered_head_id,
        )

    @router.post(
        "/repositories/{repository_id}/submissions/batch",
        response_model=BundleReceipt,
        description="MCP 전용. 요청 전체 64 KiB 이하, 로컬 키로 서로 참조하는 후보 1~10건을 하나의 검토함 제출로 저장합니다. Idempotency-Key는 submission_id와 같아야 합니다.",
    )
    async def bundle_submission(
        repository_id: UUID,
        body: CandidateBundle,
        request: Request,
        tasks: BackgroundTasks,
        idempotency_key: UUID = Header(),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, "candidates:submit")
        if grant.client_kind != "mcp":
            raise HTTPException(403, "insufficient_scope")
        if idempotency_key != body.submission_id:
            raise HTTPException(400, "invalid_idempotency_key")
        if len(await request.body()) > 65536:
            raise HTTPException(413, "bundle_too_large")
        docs = {item.key: uuid4() for item in body.candidates}
        now = datetime.now(UTC)
        entries = {}
        for item in body.candidates:
            head = uuid4()
            entries[item.key] = SubmissionInput(
                submission_id=body.submission_id,
                submission_title=body.title,
                document_id=docs[item.key],
                base_head_id=None,
                head_id=head,
                agent=Agent.UNKNOWN,
                revisions=[
                    dict(
                        id=head,
                        parent_id=None,
                        saved_at=now,
                        title=item.title,
                        markdown=item.markdown,
                        links=[dict(target_document_id=docs[k]) for k in item.links],
                    )
                ],
            )
        result = await submit_bundle(db, grant, repository_id, body, entries)
        if result[1]:
            track(
                db,
                grant.user_id,
                "candidate_submitted",
                grant.client_kind,
                method=next(iter(entries.values())).agent,
                count=len(result[1]),
            )
        return schedule(tasks, result)

    @router.post(
        "/repositories/{repository_id}/submissions/cli-batch",
        response_model=BundleReceipt,
        description="CLI 전용. 1~10건, 전체 64 KiB 이하. 문서·수정본 UUID 유지. Idempotency-Key는 submission_id와 동일해야 합니다. 링크는 묶음 내부 또는 같은 저장소의 등록 문서만 허용합니다.",
    )
    async def cli_bundle(
        repository_id: UUID,
        body: CLIBundle,
        request: Request,
        tasks: BackgroundTasks,
        idempotency_key: UUID = Header(),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, "candidates:submit")
        if grant.client_kind != "cli":
            raise HTTPException(403, "insufficient_scope")
        if idempotency_key != body.submission_id:
            raise HTTPException(400, "invalid_idempotency_key")
        if len(await request.body()) > 65536:
            raise HTTPException(413, "bundle_too_large")
        title = body.candidates[0].revisions[-1].title
        entries = {
            str(item.document_id): item.model_copy(
                update={
                    "submission_id": body.submission_id,
                    "submission_title": title,
                }
            )
            for item in body.candidates
        }
        result = await submit_bundle(db, grant, repository_id, body, entries)
        if result[1]:
            track(
                db,
                grant.user_id,
                "candidate_submitted",
                grant.client_kind,
                method=next(iter(entries.values())).agent,
                count=len(result[1]),
            )
        return schedule(tasks, result)

    @router.post("/repositories/{repository_id}/submissions")
    async def submission(
        repository_id: UUID,
        body: SubmissionInput,
        request: Request,
        tasks: BackgroundTasks,
        idempotency_key: UUID = Header(),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await client_grant(db, request, "candidates:submit")
        result = await submit(db, grant, repository_id, idempotency_key, body)
        if result[1]:
            track(
                db,
                grant.user_id,
                "candidate_submitted",
                grant.client_kind,
                method=body.agent,
                count=len(result[1]),
            )
        return schedule(tasks, result)

    @router.get(
        "/repositories/{repository_id}/candidates", response_model=CandidateList
    )
    async def inbox(
        repository_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id)
        slot = submitted_head(user.id)
        origin = original_pending_author()
        rows = await db.execute(
            select(
                Candidate,
                Revision,
                origin.c.agent,
                origin.c.mcp_app_key,
                origin.c.mcp_client_name,
                origin.c.submission_source,
            )
            .join(Revision, Candidate.pending_head_id == Revision.id)
            .outerjoin(slot, true())
            .outerjoin(origin, true())
            .join(Document, Document.id == Candidate.document_id)
            .where(
                Document.repository_id == repository_id,
                Document.deleted_at.is_(None),
                Candidate.state == "pending",
            )
            .order_by(slot.c.created_at, slot.c.position, Document.id)
        )
        return {
            "items": [
                {
                    "candidate_id": c.document_id,
                    "decision_status": decision_status(db, c),
                    **suggestion_fields(c),
                    "decision_truncated": c.decision_truncated,
                    "title": r.title,
                    "version": c.version,
                    **candidate_authors(r, agent, app_key, client, source),
                    "source": c.source,
                }
                for c, r, agent, app_key, client, source in rows
            ],
            "next_cursor": None,
        }

    async def pending(
        candidate_id: UUID,
        request: Request,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        write = request.method != "GET"
        document = await find_document(
            db, user.id, candidate_id, pending=True, lock=write
        )
        candidate = await db.get(Candidate, candidate_id, with_for_update=write)
        if not candidate or candidate.state != "pending":
            raise Missing
        if write:
            check_version(request, candidate.version)
        return document, candidate

    @router.post("/candidates/{candidate_id}/review-state")
    async def change_state(
        status: Literal["reviewing", "waiting"],
        pair=Depends(pending),
        db: AsyncSession = Depends(sessions),
    ):
        candidate = pair[1]
        candidate.review_state = status
        await db.commit()
        return {"status": status}

    @router.get("/candidates/{candidate_id}", response_model=CandidateDetail)
    async def review(
        response: Response,
        user: User = Depends(account),
        pair=Depends(pending),
        db: AsyncSession = Depends(sessions),
    ):
        document, candidate = pair
        response.headers["ETag"] = f'"{candidate.version}"'
        revision = await db.get(Revision, candidate.pending_head_id)
        origin = original_pending_author()
        author = (await db.execute(
            select(
                origin.c.agent,
                origin.c.mcp_app_key,
                origin.c.mcp_client_name,
                origin.c.submission_source,
            )
            .select_from(Candidate)
            .outerjoin(origin, true())
            .where(Candidate.document_id == document.id)
        )).one()
        return {
            **revision_view(revision),
            **candidate_authors(revision, *author),
            "candidate_id": document.id,
            "type": candidate.selected_type,
            "source": candidate.source,
            "probabilities": candidate.probabilities,
            **suggestion_fields(candidate),
            "decision_status": decision_status(db, candidate),
            "decision_truncated": candidate.decision_truncated,
            "links": await candidate_links(db, user.id, candidate, revision.links),
            "commits": revision.commits,
            "submission_id": candidate.group_id,
            "is_revision": candidate.base_head_id is not None,
            "status": candidate.review_state,
        }

    @router.patch("/candidates/{candidate_id}", response_model=CandidateDetail)
    async def edit_candidate(
        body: Review,
        tasks: BackgroundTasks,
        response: Response,
        user: User = Depends(account),
        pair=Depends(pending),
        db: AsyncSession = Depends(sessions),
    ):
        document, candidate = pair
        previous = await db.get(Revision, candidate.pending_head_id)
        title = body.title or previous.title
        markdown = body.markdown or previous.markdown
        links = (
            previous.links
            if body.links is None
            else body.model_dump(mode="json")["links"]
        )
        commits = reviewed_commits(body, previous)
        if (title, markdown, links, commits) != (
            previous.title,
            previous.markdown,
            previous.links,
            previous.commits,
        ):
            revision = await append_revision(db, document, previous.id, title, markdown)
            revision.origin_provider = previous.origin_provider
            revision.submission_source = candidate.source
            revision.links = await limit_inherited_links(
                db, user.id, document, links, candidate
            )
            revision.commits = commits
            candidate.pending_head_id = revision.id
        else:
            revision = previous
        if "origin_provider" in body.model_fields_set:
            revision.origin_provider = body.origin_provider
        changed = (title, markdown) != (previous.title, previous.markdown)
        suggestion = suggestion_fields(candidate)["decision_choice"]
        overridden = (
            body.type and suggestion and body.type != suggestion
            and body.type != candidate.selected_type
        )
        if changed:
            invalidate_decision(candidate)
        candidate.selected_type = body.type or candidate.selected_type
        candidate.version += 1
        if candidate.pending_head_id != previous.id:
            await ensure_capacity(db, user.id)
        await db.commit()
        if overridden:
            track(db, user.id, "candidate_type_changed")
        if changed and decisions is not None:
            tasks.add_task(
                classify, sessions.engine, decisions, candidate.pending_head_id
            )
        return await review(response, user, pair, db)

    @router.delete(
        "/candidates/{candidate_id}",
        status_code=204,
        description="후보와 그 수정본을 즉시 지웁니다. 이미 등록된 문서의 수정안이면 등록된 내용은 유지합니다.",
    )
    async def discard(
        user: User = Depends(account),
        pair=Depends(pending),
        db: AsyncSession = Depends(sessions),
    ):
        document, candidate = pair
        candidate.state = "discarded"
        await db.flush()
        if document.registered_head_id:
            await purge_discarded_edits(db, [document.id])
        else:
            await purge_documents(db, [document.id], datetime.now(UTC), user.id)
        await db.commit()
        track(db, user.id, "candidate_discarded")

    @router.post("/candidates/{candidate_id}/register")
    async def publish(
        user: User = Depends(account),
        pair=Depends(pending),
        db: AsyncSession = Depends(sessions),
    ):
        document, candidate = pair
        is_new = document.registered_head_id is None
        excluded, head = await register(db, document, candidate, user.id)
        await db.commit()
        track(db, user.id, "candidate_approved")
        observe_registration(db, user.id, "single", [head] if is_new and head else [], int(not is_new))
        return {
            "document_id": document.id,
            "registered_head_id": document.registered_head_id,
            "excluded_links": excluded,
        }

    @router.post(
        "/repositories/{repository_id}/documents",
        status_code=201,
        response_model=Detail,
    )
    async def create_document(
        repository_id: UUID,
        body: DocumentInput,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id, True)
        document = Document(repository_id=repository_id)
        db.add(document)
        await db.flush()
        revision = await append_revision(
            db, document, None, body.title, body.markdown, body.type
        )
        revision.links, missing = await resolve_links(
            db,
            user.id,
            document,
            body.markdown,
            body.model_dump(mode="json")["links"] or [],
        )
        if missing:
            raise Missing
        await ensure_capacity(db, user.id)
        await db.commit()
        track(db, user.id, "document_created")
        observe_registration(db, user.id, "direct", [revision])
        response.headers["ETag"] = f'"{revision.id}"'
        return (await catalog(db, user.id))[0][str(revision.id)]

    @router.get(
        "/repositories/{repository_id}/documents",
        response_model=RevisionList,
        responses=READ_LIMIT_RESPONSE,
    )
    async def documents(
        repository_id: UUID,
        idempotency_key: UUID | None = Header(default=None),
        q: str = Query("", max_length=512),
        agent: WebAgentFilter = None,
        access=Depends(reader),
        db: AsyncSession = Depends(sessions),
    ):
        if access[1] and agent == "mcp":
            raise HTTPException(422, "invalid_request")
        return await repository_rows(
            repository_id, idempotency_key, q, agent, access, db, search=False
        )

    @router.get(
        "/repositories/{repository_id}/search",
        response_model=RevisionList,
        responses=READ_LIMIT_RESPONSE,
    )
    async def search_documents(
        repository_id: UUID,
        idempotency_key: UUID | None = Header(default=None),
        q: str | None = Query(None, max_length=512),
        agent: Agent | None = None,
        access=Depends(reader),
        db: AsyncSession = Depends(sessions),
    ):
        return await repository_rows(
            repository_id, idempotency_key, q, agent, access, db, search=True
        )

    async def repository_rows(
        repository_id, idempotency_key, q, agent, access, db, *, search
    ):
        owner, grant = access
        target = (
            await client_repository(db, grant, repository_id)
            if grant
            else await owned_repository(db, owner, repository_id)
        )
        # A bare /search retains its existing metering contract.
        is_search = q is None or bool(q.strip())
        q = q or ""
        if grant:
            retry = (
                (idempotency_key, q, agent) if is_search and idempotency_key else None
            )
            await record_agent_read(db, grant, target, search=is_search, retry=retry)
        query = (
            select(Revision)
            .join(Document, Document.registered_head_id == Revision.id)
            .where(
                Document.repository_id == repository_id,
                Document.deleted_at.is_(None),
                Revision.registered_at.is_not(None),
            )
        )
        if agent:
            query = query.where(
                author_condition(agent, split_mcp=not grant and not search)
            )
        for term in dict.fromkeys(q.split()):
            query = query.where(
                or_(
                    Revision.title.icontains(term, autoescape=True),
                    Revision.markdown.icontains(term, autoescape=True),
                )
            )
        rows = await db.scalars(query.order_by(Revision.registered_at.desc()))
        if grant and search and is_search:
            track(db, owner, "search_performed", grant.client_kind, scope="latest")
        return {"items": [revision_view(r) for r in rows], "next_cursor": None}

    async def readable(
        document_id: UUID,
        repository_id: UUID | None = None,
        access=Depends(reader),
        db: AsyncSession = Depends(sessions),
    ):
        owner, grant = access
        if grant:
            repository_id = repository_id or grant.repository_id
            if not repository_id:
                raise HTTPException(400, "repository_required")
            target = await client_repository(db, grant, repository_id)
        document = await find_document(
            db, owner, document_id, repository_id=repository_id if grant else None
        )
        if grant:
            await record_agent_read(db, grant, target)
        return document

    @router.get(
        "/documents/{document_id}",
        response_model=DocumentRead | RevisionView,
        responses=READ_LIMIT_RESPONSE,
    )
    async def read_document(
        response: Response,
        access=Depends(reader),
        document=Depends(readable),
        db: AsyncSession = Depends(sessions),
    ):
        response.headers["ETag"] = f'"{document.registered_head_id}"'
        return await document_view(db, document, document.registered_head_id, access)

    @router.get(
        "/documents/{document_id}/revisions",
        response_model=History | RevisionList,
        responses=READ_LIMIT_RESPONSE,
    )
    async def history(
        access=Depends(reader),
        document=Depends(readable),
        db: AsyncSession = Depends(sessions),
    ):
        if access[1]:
            rows = await db.scalars(
                select(Revision)
                .where(
                    Revision.document_id == document.id,
                    Revision.registered_at.is_not(None),
                )
                .order_by(Revision.registered_at.desc())
            )
            return {"items": [revision_view(r) for r in rows], "next_cursor": None}
        entries, _ = await catalog(db, access[0])
        return {
            "items": [
                e for e in reversed(entries.values()) if e["document_id"] == document.id
            ],
            "next_cursor": None,
        }

    @router.get(
        "/documents/{document_id}/revisions/{revision_id}",
        response_model=DocumentRead | RevisionView,
        responses=READ_LIMIT_RESPONSE,
    )
    async def revision_detail(
        revision_id: UUID,
        access=Depends(reader),
        document=Depends(readable),
        db: AsyncSession = Depends(sessions),
    ):
        return await document_view(db, document, revision_id, access)

    async def editable(
        document_id: UUID,
        request: Request,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        document = await find_document(db, user.id, document_id, lock=True)
        check_version(request, document.registered_head_id)
        return document

    @router.patch("/documents/{document_id}", response_model=Detail)
    async def edit_document(
        body: Review,
        response: Response,
        user: User = Depends(account),
        document=Depends(editable),
        db: AsyncSession = Depends(sessions),
    ):
        revision = await db.get(Revision, document.registered_head_id)
        title = body.title or revision.title
        markdown = body.markdown or revision.markdown
        kind = body.type or revision.final_type
        commits = reviewed_commits(body, revision)
        links = (
            revision.links
            if body.links is None
            else body.model_dump(mode="json")["links"]
        )
        resolved, missing = (
            (revision.links, [])
            if body.links is None and markdown == revision.markdown
            else await resolve_links(db, user.id, document, markdown, links)
        )
        if missing and body.links is not None:
            raise Missing
        origin_provider = (
            body.origin_provider
            if "origin_provider" in body.model_fields_set
            else revision.origin_provider
        )
        if (
            revision.title,
            revision.markdown,
            revision.final_type,
            revision.links,
            revision.commits,
            revision.origin_provider,
        ) != (
            title,
            markdown,
            kind,
            resolved,
            commits,
            origin_provider,
        ):
            revision = await append_revision(
                db, document, revision.id, title, markdown, kind
            )
            revision.origin_provider = origin_provider
            revision.links = await limit_inherited_links(db, user.id, document, resolved)
            revision.commits = commits
            await ensure_capacity(db, user.id)
            await db.commit()
            observe_registration(db, user.id, "direct", [], 1)
        response.headers["ETag"] = f'"{revision.id}"'
        return (await catalog(db, user.id))[0][str(revision.id)]

    @router.get(
        "/repositories/{repository_id}/deleted-documents",
        response_model=list[DeletedDocumentView],
    )
    async def deleted_documents(
        repository_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id)
        rows = await db.execute(
            select(
                Document.id, Revision.title, Document.deleted_at, Document.restore_until
            )
            .join(Revision, Revision.id == Document.registered_head_id)
            .where(
                Document.repository_id == repository_id,
                Document.deleted_at.is_not(None),
                Document.restore_until > datetime.now(UTC),
            )
            .order_by(Document.deleted_at.desc())
        )
        return [
            DeletedDocumentView(
                document_id=doc_id,
                title=title,
                deleted_at=deleted_at.isoformat(),
                expires_at=restore_until,
            )
            for doc_id, title, deleted_at, restore_until in rows
        ]

    @router.post(
        "/repositories/{repository_id}/deleted-documents/{document_id}/restore",
        status_code=204,
    )
    async def restore_document(
        repository_id: UUID,
        document_id: UUID,
        request: Request,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id, lock=True)
        document = await db.scalar(
            select(Document)
            .where(
                Document.repository_id == repository_id,
                Document.id == document_id,
                Document.registered_head_id.is_not(None),
                Document.deleted_at.is_not(None),
            )
            .with_for_update()
        )
        if not document or document.restore_until <= datetime.now(UTC):
            raise Missing
        # 같은 수정본을 복구했다가 다시 삭제해도 이전 목록에서 복구할 수 없다.
        check_version(request, document.deleted_at.isoformat())
        document.deleted_at = None
        document.restore_until = None
        await db.commit()
        track(db, user.id, "document_restored")

    @router.delete(
        "/repositories/{repository_id}/deleted-documents/{document_id}",
        status_code=204,
        description="삭제된 문서를 모든 수정본과 함께 즉시 지웁니다. 복구할 수 없습니다.",
    )
    async def purge_document(
        repository_id: UUID,
        document_id: UUID,
        request: Request,
        user: User = Depends(recent),
        db: AsyncSession = Depends(sessions),
    ):
        await lock_undo(db, user.id)
        await owned_repository(db, user.id, repository_id, lock=True)
        document = await db.scalar(
            select(Document)
            .where(
                Document.repository_id == repository_id,
                Document.id == document_id,
                Document.deleted_at.is_not(None),
            )
            .with_for_update()
        )
        if not document:
            raise Missing
        check_version(request, document.deleted_at.isoformat())
        await purge_documents(db, [document.id], datetime.now(UTC), user.id)
        await db.commit()

    @router.get(
        "/users/me/deleted-content",
        response_model=DeletedContentView,
        responses=error_responses({409: "purge_in_progress"}),
        description="모두 비우기 확인용 개수와 용량. 삭제 시 이 응답의 ETag를 If-Match로 전달합니다.",
    )
    async def preview_purge_all(
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        if not await can_preview_purge(db, user.id):
            raise HTTPException(409, "purge_in_progress")
        preview = await deleted_content(db, user.id)
        response.headers["Cache-Control"] = "no-store"
        response.headers["ETag"] = f'"{preview.version}"'
        return DeletedContentView(
            deleted_documents=sum(map(len, preview.documents.values())),
            deleted_repositories=len(preview.repositories),
            restorable_bytes=preview.restorable_bytes,
        )

    @router.delete(
        "/users/me/deleted-content",
        status_code=204,
        responses=error_responses({409: "purge_in_progress"}),
        description="확인한 문서와 저장소를 완전히 삭제합니다. If-Match가 없으면 428, 대상이 달라졌으면 412를 반환합니다.",
    )
    async def purge_all(
        request: Request,
        user: User = Depends(recent),
        db: AsyncSession = Depends(sessions),
    ):
        owner_id = user.id
        # Release the authentication query's pool slot before pinning a connection.
        await db.close()
        async with purge_session(sessions.engine, owner_id) as purge_db:
            if purge_db is None:
                raise HTTPException(409, "purge_in_progress")
            confirmed = await deleted_content(purge_db, owner_id)
            check_version(request, confirmed.version)
            await purge_deleted_content(purge_db, owner_id, datetime.now(UTC), confirmed)

    @router.delete("/documents/{document_id}", status_code=204)
    async def delete_document(
        document=Depends(editable), db: AsyncSession = Depends(sessions)
    ):
        repo = await db.get(Repository, document.repository_id)
        if repo.start_document_id == document.id:
            repo.start_document_id = None
        now = datetime.now(UTC)
        document.deleted_at = now
        document.restore_until = await document_restore_until(
            db, document.repository_id, now
        )
        await db.commit()

    return router
