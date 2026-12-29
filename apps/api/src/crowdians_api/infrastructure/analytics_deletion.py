"""Durable deletion requests. A 202 acknowledges queuing, not completed erasure."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import func, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from .persistence.models import AnalyticsConsent, AnalyticsDeletion

log = logging.getLogger(__name__)

MAX_JOBS = 100
MAX_SINGLE_RETRIES = 4


async def enqueue(db, distinct_id):
    await db.execute(
        insert(AnalyticsDeletion)
        .values(
            distinct_id=distinct_id,
            next_attempt=func.clock_timestamp() + timedelta(minutes=10),
        )
        .on_conflict_do_nothing()
    )


async def revoke_ids(db, user_id):
    rows = await db.scalars(
        select(AnalyticsConsent)
        .where(
            AnalyticsConsent.user_id == user_id,
            AnalyticsConsent.analytics_id.is_not(None),
        )
        .with_for_update()
    )
    for row in rows:
        await enqueue(db, str(row.analytics_id))
        row.analytics_id = None


def acknowledged_count(response: httpx.Response) -> int | None:
    """Return the matched count, including zero, or None for an incomplete request."""
    if response.status_code != 202:
        return None
    try:
        summary = response.json()
    except ValueError:
        return None
    if not isinstance(summary, dict):
        return None
    errors = summary.get("deletion_errors", [])
    # A log_activity failure happens after deletion. All other failures need retry.
    if not isinstance(errors, list) or any(
        not isinstance(error, dict) or error.get("step") != "log_activity"
        for error in errors
    ):
        return None
    found = summary.get("persons_found")
    deleted = summary.get("persons_deleted")
    queued = summary.get("persons_queued_for_deletion", 0)
    if not all(type(n) is int and n >= 0 for n in (found, deleted, queued)):
        return None
    if deleted + queued != found:
        return None
    if found and (
        summary.get("events_queued_for_deletion") is not True
        or summary.get("recordings_queued_for_deletion") is not True
    ):
        return None
    return found


async def _send_due(
    engine, client, project, *, retry: bool, limit: int = MAX_JOBS
) -> int:
    """Hold locks for just one request. Retried IDs must never share a response."""
    async with AsyncSession(engine) as db, db.begin():
        jobs = list(
            await db.scalars(
                select(AnalyticsDeletion)
                .where(
                    AnalyticsDeletion.next_attempt <= func.now(),
                    AnalyticsDeletion.attempts > 0
                    if retry
                    else AnalyticsDeletion.attempts == 0,
                )
                .order_by(AnalyticsDeletion.next_attempt, AnalyticsDeletion.distinct_id)
                .limit(1 if retry else limit)
                .with_for_update(skip_locked=True)
            )
        )
        if not jobs:
            return 0
        try:
            result = await client.post(
                f"/api/projects/{project}/persons/bulk_delete/",
                json={
                    "distinct_ids": [job.distinct_id for job in jobs],
                    "delete_events": True,
                    "delete_recordings": True,
                    "keep_person": False,
                },
            )
            matched = acknowledged_count(result)
        except httpx.HTTPError:
            matched = None
        if matched is None:
            # PostHog reports failures by person UUID, not by our distinct IDs.
            log.warning(
                "Analytics deletion batch failed; retry scheduled (%d jobs)", len(jobs)
            )
        elif retry and matched == 0:
            # A failed call may have removed the profile before queuing its events.
            # Keep this job across restarts until an operator verifies the outcome.
            jobs[0].next_attempt = literal_column("'infinity'::timestamptz")
            log.error(
                "Analytics deletion needs review: no profile after a failed request"
            )
            return 1
        for job in jobs:
            if matched is None:
                job.attempts += 1
                job.next_attempt = datetime.now(UTC) + timedelta(
                    seconds=min(3600, 30 * 2 ** min(job.attempts, 7))
                )
            elif job.first_accepted_at is not None:
                await db.delete(job)
            else:
                # A late arrival can recreate the person after the first request.
                job.first_accepted_at = datetime.now(UTC)
                job.next_attempt = job.first_accepted_at + timedelta(hours=24)
                job.attempts = 0
        return len(jobs)


async def process_batch(engine, client, project):
    # Bound request volume during an outage and always leave room for new work.
    remaining = MAX_JOBS
    for _ in range(MAX_SINGLE_RETRIES):
        if not await _send_due(engine, client, project, retry=True):
            break
        remaining -= 1
    await _send_due(engine, client, project, retry=False, limit=remaining)


async def deletion_worker(engine, settings):
    async with httpx.AsyncClient(
        base_url="https://us.posthog.com",
        timeout=5,
        headers={
            "Authorization": "Bearer " + settings.posthog_delete_key.get_secret_value()
        },
    ) as client:
        while True:
            try:
                await process_batch(engine, client, settings.posthog_project_id)
            except Exception:
                log.error("Analytics deletion worker unavailable; will retry")
            await asyncio.sleep(30)
