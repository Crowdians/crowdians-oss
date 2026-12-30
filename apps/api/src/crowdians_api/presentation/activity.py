from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BeforeValidator
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.activity import (
    batch_summaries,
    catalog,
    home,
    inbox_groups,
    snippet,
    summary,
)
from crowdians_api.application.document_list import author_key, document_list
from crowdians_api.application.workspace import Missing, find_document, owned_repository
from crowdians_api.domain.records import DocumentType
from crowdians_api.infrastructure.persistence.models import User

from . import views
from .contracts import Payload, WebAgentFilter

EmptyAsNone = BeforeValidator(lambda value: None if value == "" else value)


class StartDocument(Payload):
    document_id: UUID | None


def timeline_time(item):
    return item["registered_at"] if item["event"] == "batch" else item["saved_at"]


def activity_router(sessions, account):
    router = APIRouter()

    @router.get(
        "/home",
        response_model=views.Dashboard,
        description="등록된 수정본을 최근 12개월의 저장일(UTC)별로 집계합니다. 저장량은 소유 저장소의 모든 수정본 제목·본문 UTF-8 바이트 합계입니다. 공유 문서 조회 한도는 매주 월요일 00:00 KST에 초기화합니다.",
    )
    async def dashboard(
        user: User = Depends(account), db: AsyncSession = Depends(sessions)
    ):
        return await home(db, user)

    @router.get(
        "/documents",
        response_model=views.DocumentPage,
        description="웹 전용. 소유 저장소의 최신 등록본만 조회합니다. updated는 등록 시각 내림차순, title은 제목 오름차순이 기본입니다. 다음 페이지는 같은 조건에 next_cursor를 전달하며 기준 수정본이 변경되면 404입니다.",
    )
    async def documents(
        repository_id: Annotated[UUID | None, EmptyAsNone] = None,
        sort: Literal["updated", "title"] = "updated",
        order: Literal["asc", "desc"] | None = None,
        type: Annotated[DocumentType | None, EmptyAsNone] = None,
        agent: Annotated[WebAgentFilter, EmptyAsNone] = None,
        limit: int = Query(30, ge=1, le=100),
        cursor: Annotated[UUID | None, EmptyAsNone] = None,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        return await document_list(
            db, user.id, repository_id, type, agent, sort, order, limit, cursor
        )

    @router.get(
        "/search",
        response_model=views.Results,
        description="소유 저장소 통합 제목·본문 검색. snippet은 평문이며 highlight는 강조할 검색어이다.",
    )
    async def search(
        q: str = Query("", max_length=512),
        repository_id: UUID | None = None,
        type: DocumentType | None = None,
        include_revisions: bool = False,
        agent: WebAgentFilter = None,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        entries, heads = await catalog(db, user.id)
        items = []
        terms = dict.fromkeys(q.lower().split())
        for e in reversed((entries if include_revisions else heads).values()):
            if (
                repository_id
                and e["repository_id"] != repository_id
                or type
                and type != e["type"]
            ):
                continue
            if agent and author_key(e) != agent:
                continue
            text = (e["title"] + " " + e["markdown"]).lower()
            if any(term not in text for term in terms):
                continue
            items.append(
                {
                    **summary(e),
                    "snippet": snippet(e["markdown"], q, search=True),
                    "highlight": q,
                }
            )
        return {"items": items, "count": len(items)}

    @router.put("/repositories/{repository_id}/start-document")
    async def start(
        repository_id: UUID,
        body: StartDocument,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        repo = await owned_repository(db, user.id, repository_id, True)
        if body.document_id:
            await find_document(
                db, user.id, body.document_id, repository_id=repository_id
            )
        repo.start_document_id = body.document_id
        await db.commit()
        return body

    @router.get("/repositories/{repository_id}/overview", response_model=views.Overview)
    async def overview(
        repository_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        repo = await owned_repository(db, user.id, repository_id)
        entries, heads = await catalog(db, user.id)
        start = heads.get(str(repo.start_document_id))
        recent = [
            summary(e)
            for e in reversed(heads.values())
            if e["repository_id"] == repo.id
        ]
        dots = Counter(
            e["saved_at"].astimezone(UTC).date().isoformat()
            for e in entries.values()
            if e["repository_id"] == repo.id
        )
        return dict(
            start_revision=start,
            recent_documents=recent[:10],
            submissions=await inbox_groups(db, user.id, repo.id),
            daily_revisions=dots,
        )

    @router.get("/documents/{document_id}/backlinks", response_model=views.Backlinks)
    async def backlinks(
        document_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        _, heads = await catalog(db, user.id)
        if str(document_id) not in heads:
            raise Missing
        return {
            "items": [
                {**summary(e), "snippet": snippet(e["markdown"], link["title"])}
                for e in heads.values()
                for link in e["links"]
                if link["target_document_id"] == str(document_id)
            ]
        }

    @router.get("/repositories/{repository_id}/graph", response_model=views.Graph)
    async def graph(
        repository_id: UUID,
        type: DocumentType | None = None,
        document_id: UUID | None = None,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id)
        _, heads = await catalog(db, user.id)
        nodes = {
            key: summary(e)
            for key, e in heads.items()
            if e["repository_id"] == repository_id and (not type or e["type"] == type)
        }
        edges = [
            {"source": key, "target": link["target_document_id"]}
            for key, e in heads.items()
            if key in nodes
            for link in e["links"]
            if link["target_document_id"] in nodes
        ]
        return dict(
            nodes=list(nodes.values()),
            edges=edges,
            document_count=len(nodes),
            link_count=len(edges),
            incoming=[edge for edge in edges if edge["target"] == str(document_id)],
            outgoing=[edge for edge in edges if edge["source"] == str(document_id)],
        )

    @router.get(
        "/repositories/{repository_id}/timeline",
        response_model=views.Timeline,
        description="문서 작성·수정·링크는 저장 시각, 일괄 등록은 등록 시각 역순입니다. 날짜는 UTC 기준이며 cursor는 마지막 이벤트 ID입니다.",
    )
    async def timeline(
        repository_id: UUID,
        event: Literal["registered", "edited", "linked", "batch"] | None = None,
        type: DocumentType | None = None,
        cursor: str | None = None,
        limit: int = Query(30, ge=1, le=100),
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id)
        entries, _ = await catalog(db, user.id)
        events = []
        batches = set()
        previous = {}
        for e in entries.values():
            if e["repository_id"] != repository_id:
                continue
            targets = {link["target_document_id"] for link in e["links"]}
            added = targets - previous.get(e["document_id"], set())
            previous[e["document_id"]] = targets
            if type and e["type"] != type:
                continue
            kinds = ["registered" if e["revision_number"] == 1 else "edited"]
            if added:
                kinds.append("linked")
            if e["registration_id"] and e["registration_id"] not in batches:
                batches.add(e["registration_id"])
                kinds.append("batch")
            for kind in kinds:
                if not event or kind == event:
                    events.append(
                        {
                            **summary(e),
                            "event": kind,
                            "batch": None,
                            "added_links": [
                                {
                                    "document_id": link["target_document_id"],
                                    "title": link["title"],
                                    "type": link["type"],
                                }
                                for link in e["links"]
                                if link["target_document_id"] in added
                            ]
                            if kind == "linked"
                            else [],
                            "event_id": str(e["revision_id"]) + ":" + kind,
                        }
                    )
        # 링크 차이는 수정본 순서대로 계산하고, 표시할 이벤트만 저장 시각순으로 정렬한다.
        events.sort(key=timeline_time)
        events.reverse()
        now = datetime.now(UTC)
        cutoff = now - timedelta(days=30)
        recent = [e for e in events if cutoff <= timeline_time(e) <= now]
        if cursor:
            index = next(
                (i for i, e in enumerate(events) if e["event_id"] == cursor), None
            )
            if index is None:
                raise Missing
            events = events[index + 1 :]
        page = events[:limit]
        ids = {item["registration_id"] for item in page if item["event"] == "batch"}
        summaries = await batch_summaries(db, user.id, ids)
        # The undo counts cover the entire batch. Only expose accessible
        # documents from this repository, once each at the batch's final head.
        documents = {key: {} for key in summaries}
        for entry in entries.values():
            key = entry["registration_id"]
            if key not in documents or entry["repository_id"] != repository_id:
                continue
            doc_id = entry["document_id"]
            doc = documents[key].setdefault(
                doc_id, dict(document_id=doc_id, is_new=entry["revision_number"] == 1)
            )
            doc.update(
                revision_id=entry["revision_id"], title=entry["title"], type=entry["type"]
            )
        for key, docs in documents.items():
            summaries[key]["documents"] = list(docs.values())
        for item in page:
            item["date"] = timeline_time(item).astimezone(UTC).date()
            if item["event"] == "batch":
                item["batch"] = summaries.get(item["registration_id"])
        return dict(
            items=page,
            next_cursor=events[limit - 1]["event_id"] if len(events) > limit else None,
            counts_30d=Counter(e["event"] for e in recent),
            agents_30d=Counter(
                author_key(e) for e in recent if e["event"] in ("registered", "edited")
            ),
        )

    return router
