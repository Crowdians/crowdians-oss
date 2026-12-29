"""Check the application role against the candidate schema. DDL requires --upgrade."""

import argparse
import asyncio
import os
import secrets
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.persistence.database import create_engine

CONFIG = Path(__file__).resolve().parents[2] / "alembic.ini"
MISSING = text("""
    SELECT permission
    FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS required(permission)
    WHERE has_table_privilege(CAST(:role AS name),
              to_regclass('public.plan_launch_notices'), permission) IS NOT TRUE
""")
LOCK = text("SELECT pg_try_advisory_xact_lock(CAST(:key AS bigint))")


class ReleaseError(RuntimeError):
    """Operator-safe errors only. Never include credentials, SQL parameters or DSNs."""


def _upgrade(connection, config):
    config.attributes["connection"] = connection
    command.upgrade(config, "head")


async def _check(connection, role, head):
    if not await connection.scalar(
        text("""
            SELECT has_table_privilege(CAST(:role AS name),
                       to_regclass('public.alembic_version'), 'SELECT')
        """),
        {"role": role},
    ):
        raise ReleaseError("Application cannot read the schema version")
    versions = (
        await connection.scalars(text("SELECT version_num FROM public.alembic_version"))
    ).all()
    if versions != [head]:
        raise ReleaseError(
            "Schema does not match this image. Use a compatible release."
        )
    missing = (await connection.scalars(MISSING, {"role": role})).all()
    if missing:
        raise ReleaseError(
            "Missing plan_launch_notices privileges: " + ", ".join(missing)
        )


async def _migrate(settings, app, role, config, head):
    engine = create_engine(settings, for_migrations=True)
    try:
        async with engine.begin() as ddl:
            # A transaction-scoped advisory lock is visible only in the same database.
            # This works even with two different hostnames for the same PostgreSQL server.
            params = {"key": secrets.randbits(63)}
            if not await app.scalar(LOCK, params) or await ddl.scalar(LOCK, params):
                raise ReleaseError("Application and migration database targets differ")
            if await ddl.scalar(text("SELECT current_schema()")) != "public":
                raise ReleaseError("Migration role must use the public schema")
            await ddl.run_sync(_upgrade, config)
            await _check(ddl, role, head)
    finally:
        await engine.dispose()


async def verify(settings, *, upgrade=False):
    config = Config(str(CONFIG))
    head = ScriptDirectory.from_config(config).get_current_head()
    engine = create_engine(settings)
    try:
        async with engine.connect() as app:
            role, schema = (
                await app.execute(text("SELECT current_user, current_schema()"))
            ).one()
            if schema != "public":
                raise ReleaseError("Application role must use the public schema")
            if upgrade:
                await _migrate(settings, app, role, config, head)
            # Recheck via the real application connection, including check-only releases.
            await _check(app, role, head)
    finally:
        await engine.dispose()
    return head


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upgrade", action="store_true")
    args = parser.parse_args()
    if not os.getenv("POSTGRES_DSN"):
        raise SystemExit("Explicit POSTGRES_DSN required")
    try:
        head = asyncio.run(verify(Settings(), upgrade=args.upgrade))
    except ReleaseError as exc:
        raise SystemExit(str(exc)) from None
    except Exception:
        raise SystemExit(
            "Database release check failed. Check connectivity, grants and revision."
        ) from None
    print(f"Application schema {head} and launch notice permissions verified")


if __name__ == "__main__":
    main()
