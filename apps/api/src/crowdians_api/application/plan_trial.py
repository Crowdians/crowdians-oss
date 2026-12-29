"""Observe the proposed free tier without changing any entitlements."""

from datetime import UTC, datetime, timedelta

from crowdians_api.domain.plans import TRIAL_HISTORY_LIMIT
from crowdians_api.infrastructure.analytics import track


def age_band(when, now):
    if now - when >= timedelta(days=30):
        return "30d_plus"
    if now - when >= timedelta(days=7):
        return "7_29d"
    return "under_7d"


def record_agent_view(db, owner, channel, revision, first_registered_at, depth):
    now = datetime.now(UTC)
    band = (
        "latest"
        if depth == 0
        else ("previous_1_3" if depth <= TRIAL_HISTORY_LIMIT else "previous_4_plus")
    )
    track(
        db,
        owner,
        "document_viewed",
        channel,
        saved_age=age_band(revision.saved_at, now),
        registered_age=age_band(revision.registered_at, now),
        document_age=age_band(first_registered_at, now),
        depth=band,
    )


def observe_registration(db, owner_id, mode, new_heads, revised=0):
    """Run after commit. Count links to pre-existing documents, not batch siblings."""
    queue = db.info.get("analytics")
    if queue is None or queue.full():
        return
    if revised:
        track(db, owner_id, "revision_registered", count=revised, mode=mode)
    if not new_heads:
        return
    added = len(new_heads)
    track(db, owner_id, "document_registered", count=added, mode=mode)
    new_ids = {str(head.document_id) for head in new_heads}
    linked = sum(
        any(
            link.get("target_document_id")
            and str(link["target_document_id"]) not in new_ids
            for link in head.links
        )
        for head in new_heads
    )
    if linked:
        track(db, owner_id, "linked_document_registered", count=linked, mode=mode)
