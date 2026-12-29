import asyncio
import json
from pathlib import Path
from uuid import uuid4

import asyncpg
from alembic import command
from alembic.config import Config

from crowdians_api.domain.profile_options import INTEREST_CODES, OCCUPATION_CODES


def test_profile_migration(postgres_url, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    monkeypatch.setenv("POSTGRES_MIGRATION_DSN", postgres_url)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    user_id = uuid4()
    custom = ["나만의 태그", "Mixed Case", "AI 도구"]

    async def rows(seed=False):
        db = await asyncpg.connect(
            user="mvp", database="postgres", host=postgres_url.split("?host=")[1]
        )
        try:
            if seed:
                await db.execute(
                    "INSERT INTO users(id,display_name,occupations,interests) VALUES($1,'fixture',$2,$3)",
                    user_id,
                    json.dumps(list(OCCUPATION_CODES)),
                    json.dumps([*INTEREST_CODES, "ai", *custom]),
                )
                await db.execute(
                    "INSERT INTO users(id,display_name,interests) VALUES($1,'empty','[]')",
                    uuid4(),
                )
            assert (
                await db.fetchval(
                    "SELECT count(*) FROM users WHERE occupations IS NULL AND interests='[]'::jsonb"
                )
                == 1
            )
            row = await db.fetchrow(
                "SELECT occupations,interests FROM users WHERE id=$1", user_id
            )
            return [json.loads(value) for value in row]
        finally:
            await db.close()

    command.upgrade(config, "0005")
    try:
        asyncio.run(rows(True))
        command.upgrade(config, "0006")
        assert asyncio.run(rows()) == [
            list(OCCUPATION_CODES.values()),
            [*INTEREST_CODES.values(), *custom],
        ]
        command.downgrade(config, "0005")
        assert asyncio.run(rows()) == [
            list(OCCUPATION_CODES),
            [*INTEREST_CODES, *custom],
        ]
    finally:
        command.downgrade(config, "base")
