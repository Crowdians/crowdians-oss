from uuid import UUID

from sqlalchemy import func, or_, select, tuple_

from crowdians_api.domain.records import Agent, OriginProvider
from crowdians_api.infrastructure.persistence.models import (
    Document,
    Repository,
    Revision,
)

from .workspace import Missing, owned_repository


def author_key(entry):
    if entry.get("origin_provider"):
        return entry["origin_provider"]
    if entry["agent"] == Agent.UNKNOWN and entry["mcp_client_name"]:
        return "mcp"
    return entry["agent"]


def author_condition(agent, *, split_mcp=True):
    author = func.coalesce(Revision.origin_provider, Revision.agent)
    if agent not in (Agent.UNKNOWN, "mcp"):
        return author == agent
    unknown = or_(
        Revision.agent.is_(None),
        Revision.agent.not_in([a.value for a in Agent if a != Agent.UNKNOWN]),
    )
    fallback = Revision.origin_provider.is_(None) & unknown
    if not split_mcp:
        return (Revision.origin_provider == OriginProvider.UNKNOWN) | fallback
    named = func.coalesce(Revision.mcp_client_name, "") != ""
    if agent == "mcp":
        return fallback & named
    return (Revision.origin_provider == OriginProvider.UNKNOWN) | (fallback & ~named)


async def visible_links(db, owner_id, rows):
    """Resolve only referenced targets on this page, including pinned revisions."""
    targets = set()
    pinned = set()
    for row in rows:
        for link in row.links:
            targets.add(UUID(link["target_document_id"]))
            if link.get("target_revision_id"):
                pinned.add(UUID(link["target_revision_id"]))
    if not targets:
        return set()

    query = (
        select(Document.id, Document.registered_head_id, Revision.id)
        .select_from(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .join(Revision, Revision.document_id == Document.id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Document.id.in_(targets),
            Document.registered_head_id.is_not(None),
            Revision.registered_at.is_not(None),
            or_(Revision.id == Document.registered_head_id, Revision.id.in_(pinned)),
        )
    )
    visible = set()
    for document, head, revision in await db.execute(query):
        visible.add((str(document), str(revision)))
        if revision == head:
            visible.add((str(document), None))
    return visible


async def document_list(
    db, owner_id, repository_id, kind, agent, sort, order, limit, cursor
):
    if repository_id:
        await owned_repository(db, owner_id, repository_id)
    key = func.lower(Revision.title) if sort == "title" else Revision.registered_at
    descending = (order or ("asc" if sort == "title" else "desc")) == "desc"
    query = (
        select(
            Document.id.label("document_id"),
            Repository.id.label("repository_id"),
            Repository.name.label("repository_name"),
            Revision.id.label("revision_id"),
            Revision.title,
            Revision.final_type,
            Revision.agent,
            Revision.origin_provider,
            Revision.submission_source,
            Revision.mcp_app_key,
            Revision.mcp_client_name,
            Revision.registered_at,
            Revision.links,
        )
        .select_from(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .join(Revision, Revision.id == Document.registered_head_id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Revision.registered_at.is_not(None),
        )
    )
    if repository_id:
        query = query.where(Repository.id == repository_id)
    if kind:
        query = query.where(Revision.final_type == kind)
    if agent:
        query = query.where(author_condition(agent))

    count = await db.scalar(query.with_only_columns(func.count()))
    if cursor:
        anchor = await db.scalar(
            query.with_only_columns(key).where(Revision.id == cursor)
        )
        if anchor is None:
            raise Missing
        position = tuple_(key, Revision.id)
        query = query.where(
            position < (anchor, cursor) if descending else position > (anchor, cursor)
        )
    columns = (key, Revision.id)
    query = query.order_by(
        *(col.desc() if descending else col.asc() for col in columns)
    )
    rows = (await db.execute(query.limit(limit + 1))).all()
    page = rows[:limit]
    visible = await visible_links(db, owner_id, page)
    return dict(
        count=count,
        next_cursor=page[-1].revision_id if len(rows) > limit else None,
        items=[
            dict(
                document_id=r.document_id,
                revision_id=r.revision_id,
                short_id=str(r.document_id)[:8],
                repository_id=r.repository_id,
                repository_name=r.repository_name,
                title=r.title,
                type=r.final_type,
                agent=Agent.stored(r.agent),
                origin_provider=r.origin_provider,
                source=r.submission_source,
                mcp_app_key=r.mcp_app_key,
                mcp_client_name=r.mcp_client_name,
                registered_at=r.registered_at,
                link_count=sum(
                    (link["target_document_id"], link.get("target_revision_id"))
                    in visible
                    for link in r.links
                ),
            )
            for r in page
        ],
    )
