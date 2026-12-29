"""Retry behavior against a disposable PostgreSQL outbox, with no external requests."""

import asyncio
import json
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from crowdians_api.infrastructure.analytics_deletion import (
    MAX_JOBS,
    MAX_SINGLE_RETRIES,
    enqueue,
    process_batch,
)
from crowdians_api.infrastructure.persistence.models import AnalyticsDeletion


def receipt(count, **changes):
    return httpx.Response(
        202,
        json={
            "persons_found": count,
            "persons_deleted": count,
            "events_queued_for_deletion": bool(count),
            "recordings_queued_for_deletion": bool(count),
            "deletion_errors": [],
            **changes,
        },
    )


@asynccontextmanager
async def outbox(postgres_url, handler):
    engine = create_async_engine(postgres_url, hide_parameters=True)
    table = AnalyticsDeletion.__table__
    try:
        async with engine.begin() as conn:
            await conn.run_sync(table.create)
        async with httpx.AsyncClient(
            base_url="https://example.invalid", transport=httpx.MockTransport(handler)
        ) as client:
            yield engine, client
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(table.drop)
        await engine.dispose()


@pytest.mark.parametrize("follow_up", [False, True])
def test_failed_then_unmatched_requires_review(postgres_url, follow_up, caplog):
    identifier = str(uuid4())
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        if calls == 1:
            if follow_up:
                raise httpx.ReadTimeout("unknown server outcome")
            return receipt(1, events_queued_for_deletion=False)
        return receipt(0)

    async def run():
        async with outbox(postgres_url, handler) as (engine, client):
            async with engine.begin() as conn:
                await conn.execute(
                    text("""INSERT INTO analytics_deletions (distinct_id, first_accepted_at)
                    VALUES (:identifier, CASE WHEN :follow THEN now() - interval '24 hours' END)"""),
                    {"identifier": identifier, "follow": follow_up},
                )
            await process_batch(engine, client, 1)
            async with engine.begin() as conn:
                assert await conn.scalar(
                    text("""SELECT attempts = 1 AND next_attempt > now()
                    FROM analytics_deletions""")
                )
                await conn.execute(
                    text("UPDATE analytics_deletions SET next_attempt=now()")
                )
            await process_batch(engine, client, 1)
            # A duplicate withdrawal and a restarted worker must leave the hold intact.
            await engine.dispose()
            async with AsyncSession(engine) as db, db.begin():
                await enqueue(db, identifier)
            await process_batch(engine, client, 1)
            async with engine.connect() as conn:
                row = (
                    await conn.execute(
                        text("""SELECT next_attempt = 'infinity'::timestamptz,
                    first_accepted_at IS NOT NULL, attempts FROM analytics_deletions""")
                    )
                ).one()
                assert tuple(row) == (True, follow_up, 1)

    asyncio.run(run())
    assert calls == 2
    assert "Analytics deletion needs review" in caplog.text
    assert identifier not in caplog.text


def test_partial_failure_splits_retries_and_keeps_new_work_moving(postgres_url):
    calls = []

    def handler(request):
        ids = json.loads(request.content)["distinct_ids"]
        calls.append(ids)
        if len(calls) == 1:
            return receipt(
                3, persons_deleted=2, deletion_errors=[{"step": "delete_person"}]
            )
        if ids == ["bad"]:
            return httpx.Response(503)
        if ids == ["unknown"]:
            return receipt(0)
        return receipt(len(ids))

    async def run():
        async with outbox(postgres_url, handler) as (engine, client):
            async with engine.begin() as conn:
                await conn.execute(
                    text("""INSERT INTO analytics_deletions (distinct_id)
                    VALUES ('bad'), ('ok'), ('unknown')""")
                )
            await process_batch(engine, client, 1)
            async with engine.begin() as conn:
                await conn.execute(
                    text("UPDATE analytics_deletions SET next_attempt=now()")
                )
                await conn.execute(
                    text("""INSERT INTO analytics_deletions (distinct_id)
                    VALUES ('fresh-1'), ('fresh-2')""")
                )
            await process_batch(engine, client, 1)
            assert calls == [
                ["bad", "ok", "unknown"],
                ["bad"],
                ["ok"],
                ["unknown"],
                ["fresh-1", "fresh-2"],
            ]
            async with engine.connect() as conn:
                states = await conn.execute(
                    text("""SELECT distinct_id, attempts,
                    first_accepted_at IS NOT NULL, isfinite(next_attempt)
                    FROM analytics_deletions ORDER BY distinct_id""")
                )
                assert [tuple(r) for r in states] == [
                    ("bad", 2, False, True),
                    ("fresh-1", 0, True, True),
                    ("fresh-2", 0, True, True),
                    ("ok", 0, True, True),
                    ("unknown", 1, False, False),
                ]

    asyncio.run(run())


def test_outage_keeps_a_per_cycle_budget(postgres_url):
    sizes = []

    def fail(request):
        sizes.append(len(json.loads(request.content)["distinct_ids"]))
        return httpx.Response(503)

    async def run():
        async with outbox(postgres_url, fail) as (engine, client):
            async with engine.begin() as conn:
                await conn.execute(
                    text("""INSERT INTO analytics_deletions (distinct_id, attempts)
                        SELECT 'retry-' || i, 1 FROM generate_series(1, :size) i
                        UNION ALL
                        SELECT 'new-' || i, 0 FROM generate_series(1, :size) i"""),
                    {"size": MAX_JOBS},
                )
            await process_batch(engine, client, 1)

    asyncio.run(run())
    assert sizes == [1] * MAX_SINGLE_RETRIES + [MAX_JOBS - MAX_SINGLE_RETRIES]
