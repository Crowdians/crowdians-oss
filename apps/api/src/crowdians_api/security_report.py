"""Read-only security counts for the host watchdog. Never export event identifiers."""

import argparse
import asyncio
import json
import os
from datetime import UTC, datetime

from sqlalchemy import text

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.persistence.database import create_engine

# Delay the upper bound beyond the audit writer's two-second timeout. Use the DB
# clock for both bounds, and retain five minutes of history across poll boundaries.
REPORT = text("""
WITH bounds AS (
    SELECT date_trunc('second', statement_timestamp()) - interval '3 seconds' AS cutoff,
           CAST(:since AS timestamptz) AS previous
), recent AS (
    SELECT kind, actor_tag, created_at
    FROM security_events, bounds
    WHERE created_at >= coalesce(previous, cutoff - interval '5 minutes') - interval '5 minutes'
      AND created_at < cutoff
      AND (kind = 'auth_failure' OR (kind = 'read' AND operation <> 'connections'))
), series AS (
    SELECT kind, actor_tag, created_at FROM recent WHERE actor_tag IS NOT NULL
    UNION ALL
    SELECT 'total_failures', NULL, created_at FROM recent WHERE kind = 'auth_failure'
), bursts AS (
    SELECT kind, created_at,
           count(*) OVER (
               PARTITION BY kind, actor_tag ORDER BY created_at
               RANGE BETWEEN interval '5 minutes' PRECEDING AND CURRENT ROW
           ) AS hits
    FROM series
), observations AS (
    -- Peaks since our last check, including a burst spanning two checks.
    SELECT kind, hits FROM bursts, bounds
    WHERE created_at >= coalesce(previous, cutoff - interval '5 minutes')
    UNION ALL
    -- A quiet poll must not clear a burst still in the current five minutes.
    SELECT kind, count(*) FROM series, bounds
    WHERE created_at >= cutoff - interval '5 minutes'
    GROUP BY kind, actor_tag
)
SELECT extract(epoch FROM cutoff)::bigint AS until,
       (SELECT count(*) FROM security_events
        WHERE kind = 'refresh_reuse' AND created_at < cutoff
          AND created_at >= coalesce(previous, '-infinity'::timestamptz)) AS reuses,
       coalesce(max(hits) FILTER (WHERE kind = 'read'), 0) AS reads,
       coalesce(max(hits) FILTER (WHERE kind = 'auth_failure'), 0) AS attempts,
       coalesce(max(hits) FILTER (WHERE kind = 'total_failures'), 0) AS failures
FROM bounds LEFT JOIN observations ON true
GROUP BY cutoff, previous
""")


async def report(engine, since: int):
    previous = datetime.fromtimestamp(since, UTC) if since else None
    async with engine.connect() as connection:
        result = await connection.execute(REPORT, {"since": previous})
        return dict(result.mappings().one())


async def run(since):
    if not os.getenv("POSTGRES_DSN"):
        raise SystemExit("Explicit POSTGRES_DSN required")
    engine = create_engine(Settings())
    try:
        print(json.dumps(await report(engine, since)))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", type=int, default=0)
    asyncio.run(run(parser.parse_args().since))
