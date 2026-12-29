"""Deployment checks on disposable PostgreSQL databases with separate login roles."""

import asyncio

import asyncpg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.exc import DBAPIError

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.release_db import CONFIG, ReleaseError, verify


def test_upgrade_is_transactional_and_recovery_preserves_notices(
    postgres_url, monkeypatch, tmp_path
):
    assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")
    monkeypatch.chdir(tmp_path)
    runtime = postgres_url.replace("mvp@", "app@")
    settings = Settings(postgres_dsn=runtime, postgres_migration_dsn=postgres_url)
    monkeypatch.setenv("POSTGRES_DSN", runtime)
    monkeypatch.setenv("POSTGRES_MIGRATION_DSN", postgres_url)

    def sql(statement):
        async def run():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                return await db.fetchval(statement)
            finally:
                await db.close()

        return asyncio.run(run())

    command.upgrade(Config(str(CONFIG)), "0027")
    sql("CREATE ROLE app LOGIN")
    sql("GRANT SELECT ON alembic_version TO app")
    sql("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app")
    sql("REVOKE INSERT, UPDATE, DELETE ON alembic_version FROM app")
    sql("INSERT INTO users (id, display_name) VALUES (gen_random_uuid(), 'test')")
    with pytest.raises(ReleaseError, match="Schema does not match"):
        asyncio.run(verify(settings))
    with pytest.raises(ReleaseError, match="Missing plan_launch_notices"):
        asyncio.run(verify(settings, upgrade=True))
    assert sql("SELECT version_num FROM alembic_version") == "0027"
    assert sql("SELECT to_regclass('plan_launch_notices') IS NULL")
    assert sql("SELECT count(*) FROM users") == 1

    sql(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO app"
    )
    assert asyncio.run(verify(settings, upgrade=True)) == "0028"
    for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
        sql(f"REVOKE {privilege} ON plan_launch_notices FROM app")
        with pytest.raises(ReleaseError, match=privilege):
            asyncio.run(verify(settings))
        sql(f"GRANT {privilege} ON plan_launch_notices TO app")
    sql("""
        INSERT INTO plan_launch_notices
        SELECT id, 'qa@example.com', 'personal-launch-v1', now(), now()+interval '1 day'
        FROM users
    """)
    with pytest.raises(DBAPIError, match="Keep 0028"):
        command.downgrade(Config(str(CONFIG)), "0027")
    assert sql("SELECT version_num FROM alembic_version") == "0028"
    assert sql("SELECT count(*) FROM plan_launch_notices") == 1
    assert asyncio.run(verify(settings)) == "0028"
    sql("DELETE FROM plan_launch_notices")
    command.downgrade(Config(str(CONFIG)), "0027")
    assert sql("SELECT version_num FROM alembic_version") == "0027"


def test_mismatched_databases_stop_before_ddl(postgres_url):
    other = postgres_url.replace("/postgres?", "/template1?")
    assert other != postgres_url and "host=/tmp/" in other
    settings = Settings(postgres_dsn=other, postgres_migration_dsn=postgres_url)
    with pytest.raises(ReleaseError, match="targets differ"):
        asyncio.run(verify(settings, upgrade=True))
