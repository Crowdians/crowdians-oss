"""Exercise existing sessions on both sides of the 0023 migration."""

import asyncio
from pathlib import Path

import asyncpg
from alembic import command
from alembic.config import Config


def test_existing_web_sessions(postgres_url, monkeypatch, tmp_path):
    assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    monkeypatch.setenv("POSTGRES_MIGRATION_DSN", postgres_url)

    def query(sql):
        async def run():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                return await db.fetch(sql)
            finally:
                await db.close()

        return asyncio.run(run())

    command.upgrade(config, "0022")
    query("""
        WITH fixture AS (
            INSERT INTO users(id, display_name) VALUES (gen_random_uuid(), 'fixture') RETURNING id
        ), sessions AS (
            INSERT INTO web_sessions(id, user_id, created_at, expires_at)
            SELECT gen_random_uuid(), fixture.id, now()-age*interval '1 day', now()+interval '20 days'
            FROM fixture, generate_series(3, 4) age RETURNING id, created_at
        )
        INSERT INTO refresh_tokens(id, session_id, generation, token_hash, used_at)
        SELECT gen_random_uuid(), id, gen, gen_random_uuid()::text::bytea, now()-(3-gen)*interval '1 hour'
        FROM sessions, generate_series(1, 2) gen WHERE created_at=now()-interval '3 days'
    """)
    command.upgrade(config, "0023")
    rows = query("""
        SELECT s.id <> s.handle AS separate, s.handle, s.verified_at IS NULL AS unverified,
            s.device_forgotten, s.notice_pending, s.device_tag IS NULL AS unrecognized,
            s.last_active_at=coalesce((SELECT max(used_at) FROM refresh_tokens t
                WHERE t.session_id=s.id), s.created_at) AS correct,
            s.last_active_at>now()-interval '24 hours' AS active
        FROM web_sessions s
    """)
    assert len(set(row["handle"] for row in rows)) == 2
    assert sum(row["active"] for row in rows) == 1
    for row in rows:
        assert row["separate"] and row["correct"] and row["unverified"]
        assert (
            row["unrecognized"]
            and not row["device_forgotten"]
            and not row["notice_pending"]
        )
    command.downgrade(config, "0022")
    assert query("SELECT count(*) FROM web_sessions")[0][0] == 2
    assert query("SELECT count(*) FROM refresh_tokens")[0][0] == 2
