"""Run python -m crowdians_api.cleanup --apply with an explicit POSTGRES_DSN."""

import argparse
import asyncio
import os
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.retention import purge_expired, purge_expired_oauth
from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.persistence.database import create_engine


async def run_cleanup(*, oauth_only=False):
    if not os.getenv("POSTGRES_DSN"):
        raise SystemExit("Explicit POSTGRES_DSN required")
    engine = create_engine(Settings())
    try:
        async with AsyncSession(engine) as db, db.begin():
            now = datetime.now(UTC)
            if oauth_only:
                counts = {"expired_oauth": await purge_expired_oauth(db, now)}
            else:
                counts = await purge_expired(db, now)
        print(counts)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Delete expired accounts, content and access records"
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--expired-oauth-only", action="store_true")
    args = parser.parse_args()
    asyncio.run(run_cleanup(oauth_only=args.expired_oauth_only))
