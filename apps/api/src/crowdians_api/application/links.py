import re
from uuid import UUID

from sqlalchemy import ARRAY, String, Uuid, any_, func, literal, select

from crowdians_api.domain.recommendation import recommend
from crowdians_api.domain.records import MAX_REVISION_LINKS
from crowdians_api.infrastructure.persistence.models import (
    Candidate,
    Document,
    Repository,
    Revision,
)


async def resolve_links(db, owner_id, document, markdown, links):
    requested = {UUID(str(link["target_document_id"])): link for link in links}
    titles = dict.fromkeys(re.findall(r"\[\[([^\]\n]{1,500})\]\]", markdown))
    if not requested and not titles:
        return [], []

    # A long body can contain more distinct references than the driver's bind limit.
    ids = literal(list(requested), type_=ARRAY(Uuid))
    names = literal(list(titles), type_=ARRAY(String))
    query = (
        select(Document.id, Document.repository_id, Revision.title)
        .select_from(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .join(Revision, Revision.id == Document.registered_head_id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Document.id != document.id,
            (Document.id == any_(ids))
            | (
                (Document.repository_id == document.repository_id)
                & (Revision.title == any_(names))
            ),
        )
    )
    permitted = set()
    by_title = {}
    for target_id, repository_id, title in await db.execute(query):
        permitted.add(target_id)
        if repository_id == document.repository_id:
            # Multiple matches in this repository make the title ambiguous.
            by_title[title] = target_id if title not in by_title else None

    result = {}
    for target_id, link in requested.items():
        if len(result) == MAX_REVISION_LINKS:
            break
        if target_id not in permitted:
            continue
        if link.get("target_revision_id"):
            revision = await db.get(Revision, UUID(str(link["target_revision_id"])))
            if (
                not revision
                or revision.document_id != target_id
                or not revision.registered_at
            ):
                continue
        result[target_id] = link
    # Preserve explicit links (including pins), then fill free slots in body order.
    for title in titles:
        if len(result) == MAX_REVISION_LINKS:
            break
        target_id = by_title.get(title)
        # A withdrawn pin can still resolve by title to the current registered head.
        if target_id is not None and target_id not in result:
            result[target_id] = {
                "target_document_id": str(target_id),
                "target_revision_id": None,
            }
    return list(result.values()), list(requested.keys() - result.keys())


async def limit_inherited_links(db, owner_id, document, links, candidate=None):
    if len(links) <= MAX_REVISION_LINKS:
        return links

    # Only oversized legacy lists need a lookup. Preserve usable links first,
    # including pending peers, then keep restorable missing targets if space permits.
    if candidate is None:
        active, _ = await resolve_links(db, owner_id, document, "", links)
    else:
        views = await candidate_links(db, owner_id, candidate, links)
        active = [view for view in views if view["kind"] != "missing"]
    targets = {link["target_document_id"] for link in active}
    ordered = sorted(links, key=lambda link: link["target_document_id"] not in targets)
    return ordered[:MAX_REVISION_LINKS]


def link_view(
    link,
    kind="missing",
    *,
    title=None,
    document_type=None,
    repository_name=None,
    revision_number=None,
):
    return {
        **link,
        "kind": kind,
        "short_id": str(link["target_document_id"])[:8],
        "title": title,
        "type": document_type,
        "repository_name": repository_name,
        "revision_number": revision_number,
    }


async def candidate_links(db, owner_id, candidate, links):
    if not links:
        return []
    targets = {UUID(link["target_document_id"]) for link in links} - {
        candidate.document_id
    }
    registered = (
        select(
            Document.id.label("document_id"),
            Document.registered_head_id,
            Repository.name.label("repository_name"),
            Revision.id.label("revision_id"),
            Revision.title,
            Revision.final_type,
            func.row_number()
            .over(
                partition_by=Document.id, order_by=(Revision.registered_at, Revision.id)
            )
            .label("number"),
        )
        .select_from(Document)
        .join(Repository, Repository.id == Document.repository_id)
        .join(Revision, Revision.document_id == Document.id)
        .where(
            Document.id.in_(targets),
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Document.registered_head_id.is_not(None),
            Revision.registered_at.is_not(None),
        )
        .subquery()
    )
    pins = [
        UUID(link["target_revision_id"])
        for link in links
        if link.get("target_revision_id")
    ]
    rows = await db.execute(
        select(registered).where(
            (registered.c.revision_id == registered.c.registered_head_id)
            | registered.c.revision_id.in_(pins)
        )
    )
    lookup = {}
    for row in rows:
        lookup[str(row.document_id), str(row.revision_id)] = row
        if row.registered_head_id == row.revision_id:
            lookup[str(row.document_id), None] = row
    pending = {}
    if candidate.group_id:
        query = (
            select(
                Document.id,
                Repository.name,
                Revision.title,
                Candidate.probabilities,
                Candidate.pending_head_id,
            )
            .select_from(Document)
            .join(Repository, Repository.id == Document.repository_id)
            .join(Candidate, Candidate.document_id == Document.id)
            .join(Revision, Revision.id == Candidate.pending_head_id)
            .where(
                Document.id.in_(targets),
                Repository.owner_id == owner_id,
                Repository.deleted_at.is_(None),
                Document.deleted_at.is_(None),
                Candidate.state == "pending",
                Candidate.group_id == candidate.group_id,
            )
        )
        pending = {str(row.id): row for row in await db.execute(query)}
    result = []
    for link in links:
        target = link["target_document_id"]
        pin = link.get("target_revision_id")
        row = lookup.get((target, pin))
        peer = pending.get(target)
        if row:
            result.append(
                link_view(
                    link,
                    "registered",
                    title=row.title,
                    document_type=row.final_type,
                    repository_name=row.repository_name,
                    revision_number=row.number if pin else None,
                )
            )
        elif peer and (not pin or pin == str(peer.pending_head_id)):
            result.append(
                link_view(
                    link,
                    "same_submission",
                    title=peer.title,
                    document_type=recommend(peer.probabilities).choice,
                    repository_name=peer.name,
                )
            )
        else:
            result.append(link_view(link))
    return result
