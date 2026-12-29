"""Read-only measures shared by the plan preview and analytics worker."""

from sqlalchemy import func, select

from .models import Document, Repository, Revision


def owned_document_count(owner_id, *, registered_by=None):
    query = (
        select(func.count(Document.id))
        .join(Repository, Repository.id == Document.repository_id)
        .where(
            Repository.owner_id == owner_id,
            Repository.deleted_at.is_(None),
            Document.deleted_at.is_(None),
            Document.registered_head_id.is_not(None),
        )
    )
    if registered_by is not None:
        # Later documents may have been added while the event waited in the queue.
        query = query.where(
            select(Revision.id)
            .where(
                Revision.document_id == Document.id,
                Revision.registered_at <= registered_by,
            )
            .exists()
        )
    return query
