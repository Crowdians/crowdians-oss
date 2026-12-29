"""Explicit, bounded event delivery. No request context, identifiers or free text in properties."""

import asyncio
import logging
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.domain.plans import (
    DOCUMENT_MILESTONES,
    crossed_milestones,
    over_limit_count,
)

from .persistence.models import AnalyticsConsent, User
from .persistence.plan_usage import owned_document_count

logger = logging.getLogger(__name__)
VERSION = "v2"
SCREEN_EVENTS = {
    "document_viewed",
    "search_performed",
    "graph_viewed",
    "timeline_viewed",
    "plan_viewed",
    "plan_feedback",
}
EVENTS = {
    *SCREEN_EVENTS,
    "analytics_started",
    "login_completed",
    "repository_created",
    "cli_connected",
    "mcp_connected",
    "candidate_submitted",
    "candidate_approved",
    "document_created",
    "onboarding_completed",
    "document_registered",
    "revision_registered",
    "linked_document_registered",
    "document_milestone",
    "document_limit_simulated",
    "candidate_discarded",
    "registration_undone",
    "candidate_type_changed",
    "document_restored",
    "plan_notice_requested",
    "plan_notice_cancelled",
}
METHODS = {"email", "google", "github", "x", "claude-code", "codex", "antigravity"}
AGE_BANDS = {"under_7d", "7_29d", "30d_plus"}
PLAN_SOURCES = {"home", "settings"}
REGISTRATION_MODES = {"direct", "single", "batch"}
DIMENSIONS = {
    "document_viewed": {
        "saved_age": AGE_BANDS,
        "registered_age": AGE_BANDS,
        "document_age": AGE_BANDS,
        "origin": {
            "search",
            "graph",
            "timeline",
            "backlink",
            "link",
            "history",
            "other",
        },
        "depth": {"latest", "previous_1_3", "previous_4_plus", "unknown"},
    },
    "search_performed": {"scope": {"latest", "history"}},
    "document_registered": {"mode": REGISTRATION_MODES},
    "revision_registered": {"mode": REGISTRATION_MODES},
    "linked_document_registered": {"mode": REGISTRATION_MODES},
    "document_milestone": {"milestone": {str(n) for n in DOCUMENT_MILESTONES}},
    "document_limit_simulated": {"mode": REGISTRATION_MODES},
    "plan_viewed": {
        "origin": PLAN_SOURCES,
        "notice_state": {"available", "subscribed"},
    },
    "plan_notice_requested": {"origin": PLAN_SOURCES},
    "plan_notice_cancelled": {"origin": PLAN_SOURCES},
    "plan_feedback": {
        "origin": PLAN_SOURCES,
        "answer": {
            "more_documents",
            "full_history",
            "history_search",
            "restore",
            "storage",
            "free_enough",
            "local_enough",
            "price",
            "not_yet",
        },
    },
}


def valid_dimensions(event, dimensions):
    allowed = DIMENSIONS.get(event, {})
    return all(
        isinstance(value, str) and value in allowed.get(key, ())
        for key, value in dimensions.items()
    )


async def latest(db, user_id):
    return await db.scalar(
        select(AnalyticsConsent)
        .where(AnalyticsConsent.user_id == user_id)
        .order_by(AnalyticsConsent.id.desc())
        .limit(1)
    )


def record_choice(db, user_id, choice):
    db.add(
        AnalyticsConsent(
            user_id=user_id,
            # Use the same clock as track(), including during signup.
            created_at=datetime.now(UTC),
            version=VERSION,
            collection=choice.collection,
            transfer=choice.transfer,
            analytics_id=uuid4() if choice.collection and choice.transfer else None,
        )
    )


def track(db, user_id, event, channel="web", *, method=None, count=1, **dimensions):
    queue = db.info.get("analytics")
    if (
        queue is None
        or queue.full()
        or user_id in db.info.get("analytics_excluded", ())
        or event not in EVENTS
        or channel not in ("cli", "web", "mcp")
        or not valid_dimensions(event, dimensions)
    ):
        return
    properties = {
        "channel": channel,
        "count": count,
        "environment": "production",
        "product": "crowdians_mvp",
        **dimensions,
    }
    if method in METHODS:
        properties["method"] = str(method)
    queue.put_nowait((user_id, datetime.now(UTC), event, properties))


async def deliver(engine, client, item):
    """Only the consumer performs the optional count. Never hold up registration."""
    if not await _deliver_event(engine, client, item):
        return
    user_id, occurred, event, properties = item
    if event != "document_registered":
        return

    try:
        async with asyncio.timeout(1), engine.connect() as connection:
            current = await connection.scalar(
                owned_document_count(user_id, registered_by=occurred)
            )
    except Exception:
        # Never log query parameters or the exception text.
        logger.warning("Skipped a registration count")
        return
    added = properties["count"]
    shared = {key: properties[key] for key in ("channel", "environment", "product")}
    for milestone in crossed_milestones(current, added):
        fields = {**shared, "count": 1, "milestone": str(milestone)}
        await _deliver_event(
            engine, client, (user_id, occurred, "document_milestone", fields)
        )
    excess = over_limit_count(current, added)
    if excess:
        fields = {**shared, "count": excess, "mode": properties["mode"]}
        await _deliver_event(
            engine, client, (user_id, occurred, "document_limit_simulated", fields)
        )


async def _deliver_event(engine, client, item):
    # Recheck consent at the original event time even for derived signals.
    user_id, occurred, event, properties = item
    async with AsyncSession(engine) as db:
        row = await db.scalar(
            select(AnalyticsConsent)
            .join(User)
            .where(
                User.id == user_id,
                User.deleted_at.is_(None),
                User.disabled_at.is_(None),
            )
            .order_by(AnalyticsConsent.id.desc())
            .limit(1)
            # revoke_ids takes FOR UPDATE on this same row before clearing the ID.
            .with_for_update(read=True, of=AnalyticsConsent)
        )
        if (
            not row
            or not row.analytics_id
            or not row.collection
            or not row.transfer
            or row.version != VERSION
            or row.created_at > occurred
        ):
            return False
        distinct_id = str(row.analytics_id)
        # Cancellation does not stop a running SDK thread. Keep the lock until
        # the synchronous capture completes, including during graceful shutdown.
        capture = asyncio.create_task(
            asyncio.to_thread(
                client.capture,
                event,
                distinct_id=distinct_id,
                properties=properties,
                timestamp=occurred,
            )
        )
        try:
            await asyncio.shield(capture)
        except asyncio.CancelledError:
            await asyncio.gather(capture, return_exceptions=True)
            raise
    return True


async def consume(engine, queue, settings):
    from posthog import Posthog

    client = Posthog(
        settings.posthog_capture_key.get_secret_value(),
        host=settings.posthog_ingest_host,
        sync_mode=True,
        timeout=2,
        max_retries=0,
        disable_geoip=True,
        enable_local_evaluation=False,
    )
    try:
        while True:
            item = await queue.get()
            try:
                item[3]["environment"] = settings.environment
                await deliver(engine, client, item)
            except Exception:
                # Drop failed analytics without logging event data or retrying after withdrawal.
                logger.warning("Skipped an analytics event")
            finally:
                queue.task_done()
    finally:
        await asyncio.to_thread(client.shutdown)


def deletion_enabled(settings):
    project = settings.posthog_project_id or ""
    if not settings.posthog_delete_key:
        return False
    if settings.environment == "production":
        return project == "536052"
    return (
        settings.environment == "staging"
        and project.isascii()
        and project.isdecimal()
        and not project.startswith("0")
        and project != "536052"
    )


def enabled(settings):
    return bool(
        deletion_enabled(settings)
        and settings.analytics_enabled
        and settings.posthog_capture_key
        and settings.posthog_ingest_host == "https://us.i.posthog.com"
    )
