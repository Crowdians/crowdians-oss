"""Daily operating totals. Read-only by default, upload requires --send."""

import argparse
import asyncio
import os

from sqlalchemy import text

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.domain.plans import (
    MIN_REVISION_BYTES,
    STORAGE_LIMIT_BYTES,
    TRIAL_DOCUMENT_LIMIT,
    TRIAL_HISTORY_LIMIT,
)
from crowdians_api.infrastructure.analytics import VERSION, enabled
from crowdians_api.infrastructure.persistence.database import create_engine

TOTALS = text("""
WITH members AS (
    SELECT id, created_at, interests FROM users WHERE deleted_at IS NULL AND disabled_at IS NULL
      AND id <> ALL(CAST(:excluded_ids AS uuid[]))
), repos AS (
    SELECT r.id, r.owner_id FROM repositories r JOIN members m ON m.id = r.owner_id
    WHERE r.deleted_at IS NULL
), docs AS (
    SELECT d.id, d.registered_head_id, r.owner_id FROM documents d
    JOIN repos r ON r.id = d.repository_id WHERE d.deleted_at IS NULL
), records AS (
    SELECT d.owner_id, d.id, min(v.registered_at) AS first_registered, count(*) AS revisions
    FROM docs d JOIN document_revisions v ON v.document_id = d.id
    WHERE d.registered_head_id IS NOT NULL AND v.registered_at IS NOT NULL
    GROUP BY d.owner_id, d.id
), ranked AS (
    SELECT *, row_number() OVER (PARTITION BY owner_id ORDER BY first_registered, id) AS ordinal
    FROM records
), owned AS (
    SELECT owner_id, count(*) AS total,
           bool_or(revisions >= :eligible_revisions) AS has_old_history,
           count(DISTINCT date_trunc('week', first_registered AT TIME ZONE 'Asia/Seoul'))
               FILTER (WHERE ordinal > :doc_limit AND first_registered >= now() - interval '30 days'
                       AND first_registered <= now()) AS weeks_after_limit
    FROM ranked GROUP BY owner_id
), mature_over_limit AS (
    SELECT o.weeks_after_limit FROM owned o JOIN members m ON m.id = o.owner_id
    WHERE o.total > :doc_limit AND m.created_at <= now() - interval '30 days'
), usage_bytes AS (
    SELECT r.owner_id, sum(greatest(:minimum_bytes,
        octet_length(v.title) + octet_length(v.markdown))) AS used
    FROM document_revisions v JOIN documents d ON d.id = v.document_id
    JOIN repositories r ON r.id = d.repository_id JOIN members m ON m.id = r.owner_id
    GROUP BY r.owner_id
), choices AS (
    SELECT DISTINCT ON (c.user_id) c.user_id, c.collection, c.transfer, c.version, c.analytics_id
    FROM analytics_consents c JOIN members m ON m.id = c.user_id ORDER BY c.user_id, c.id DESC
), consented AS (
    SELECT user_id FROM choices WHERE version = :version AND collection AND transfer
      AND analytics_id IS NOT NULL
), connections AS (
    SELECT g.client_kind FROM client_grants g JOIN members m ON m.id = g.user_id
    WHERE g.revoked_at IS NULL AND coalesce(g.refresh_until, g.expires_at) > now()
    AND (g.repository_id IS NULL OR g.repository_id IN (SELECT id FROM repos))
)
SELECT (SELECT count(*) FROM members) AS accounts,
       (SELECT count(*) FROM members WHERE created_at >= now() - interval '24 hours') AS new_accounts,
       (SELECT count(*) FROM members WHERE created_at >= now() - interval '24 hours'
         AND interests IS NOT NULL) AS new_accounts_with_interests,
       (SELECT count(*) FROM repos) AS repositories,
       (SELECT count(*) FROM docs WHERE registered_head_id IS NOT NULL) AS documents,
       (SELECT count(*) FROM consented) AS analytics_accounts,
       (SELECT count(*) FROM plan_launch_notices n JOIN members m ON m.id = n.user_id
         WHERE n.expires_at > now()) AS notice_accounts,
       (SELECT count(*) FROM owned) AS accounts_with_documents,
       (SELECT count(*) FROM owned WHERE total >= 10) AS accounts_10_docs,
       (SELECT count(*) FROM owned WHERE total >= 30) AS accounts_30_docs,
       (SELECT count(*) FROM owned WHERE total >= 50) AS accounts_50_docs,
       (SELECT count(*) FROM owned WHERE total >= :doc_limit) AS accounts_300_docs,
       (SELECT count(*) FROM owned WHERE total > :doc_limit) AS accounts_over_300_docs,
       (SELECT count(*) FROM mature_over_limit) AS accounts_over_300_mature,
       (SELECT count(*) FROM mature_over_limit WHERE weeks_after_limit >= 2) AS accounts_over_300_recurring,
       (SELECT count(*) FROM owned WHERE has_old_history) AS accounts_history_eligible,
       (SELECT count(*) FROM owned o JOIN consented c ON c.user_id = o.owner_id
         WHERE o.has_old_history) AS analytics_history_eligible,
       (SELECT count(*) FROM usage_bytes WHERE used >= :near_limit) AS accounts_near_free_storage,
       (SELECT coalesce(sum(used),0)::bigint FROM usage_bytes) AS stored_bytes,
       (SELECT count(*) FROM candidates c JOIN docs d ON c.document_id = d.id
        WHERE c.state = 'pending') AS pending_candidates,
       (SELECT count(*) FROM connections WHERE client_kind = 'cli') AS cli_grants,
       (SELECT count(*) FROM connections WHERE client_kind = 'mcp') AS mcp_grants
""").bindparams(
    version=VERSION,
    doc_limit=TRIAL_DOCUMENT_LIMIT,
    eligible_revisions=TRIAL_HISTORY_LIMIT + 2,
    minimum_bytes=MIN_REVISION_BYTES,
    near_limit=STORAGE_LIMIT_BYTES["free"] * 8 // 10,
)


async def snapshot(engine, excluded_ids=()):
    async with engine.connect() as connection:
        result = await connection.execute(TOTALS, {"excluded_ids": list(excluded_ids)})
        return dict(result.mappings().one())


async def run(send):
    if not os.getenv("POSTGRES_DSN"):
        raise SystemExit("Explicit POSTGRES_DSN required")
    settings = Settings()
    engine = create_engine(settings)
    try:
        totals = await snapshot(engine, settings.analytics_excluded_user_ids)
    finally:
        await engine.dispose()
    if not send:
        print(totals)
        return
    if settings.environment != "production" or not enabled(settings):
        raise SystemExit("Production analytics disabled")
    send_totals(settings, totals)


def send_totals(settings, totals):
    from posthog import Posthog

    client = Posthog(
        settings.posthog_capture_key.get_secret_value(),
        host=settings.posthog_ingest_host,
        sync_mode=True,
        enable_local_evaluation=False,
        disable_geoip=True,
    )
    try:
        sent = client.capture(
            "operating_snapshot",
            distinct_id="crowdians-operating-snapshot",
            properties={
                **totals,
                "product": "crowdians_mvp",
                "environment": "production",
                "$process_person_profile": False,
            },
        )
        if sent is None:
            raise SystemExit("PostHog snapshot delivery failed")
    finally:
        client.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--send", action="store_true")
    asyncio.run(run(parser.parse_args().send))
