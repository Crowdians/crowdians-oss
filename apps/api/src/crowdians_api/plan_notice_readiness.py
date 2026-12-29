"""Read-only launch preparation. Report totals only, never addresses or a mailing list."""

import asyncio
import os

from sqlalchemy import text

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.domain.plans import LAUNCH_CONSENT_VERSION
from crowdians_api.infrastructure.persistence.database import create_engine

# A matching verified sign-in address is supporting evidence, not permission to send.
# A different address, including one owned by another account, needs its own proof.
READINESS = text("""
    SELECT count(*) AS active_requests,
           count(*) FILTER (WHERE n.consent_version = :version AND e.user_id IS NOT NULL)
               AS verified_login_matches,
           count(*) FILTER (WHERE n.consent_version = :version AND e.user_id IS NULL)
               AS needs_address_confirmation,
           count(*) FILTER (WHERE n.consent_version <> :version) AS needs_consent_review
    FROM plan_launch_notices n
    JOIN users u ON u.id = n.user_id
    LEFT JOIN email_accounts e ON e.user_id = n.user_id
        AND e.email = n.email AND e.password_hash IS NOT NULL
    WHERE u.disabled_at IS NULL AND u.deleted_at IS NULL AND n.expires_at > now()
      AND u.id <> ALL(CAST(:excluded_ids AS uuid[]))
""")


async def readiness(engine, excluded_ids=()):
    async with engine.connect() as connection:
        result = await connection.execute(
            READINESS,
            {"version": LAUNCH_CONSENT_VERSION, "excluded_ids": list(excluded_ids)},
        )
        return dict(result.mappings().one())


async def main():
    if not os.getenv("POSTGRES_DSN"):
        raise SystemExit("Explicit POSTGRES_DSN required")
    settings = Settings()
    engine = create_engine(settings)
    try:
        print(await readiness(engine, settings.analytics_excluded_user_ids))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
