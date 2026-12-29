import asyncio
from pathlib import Path
from uuid import uuid4

import asyncpg
import pytest
from alembic import command
from alembic.config import Config


def test_existing_binding_is_never_upgraded(postgres_url, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    monkeypatch.setenv("POSTGRES_MIGRATION_DSN", postgres_url)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    user, repo, grant = uuid4(), uuid4(), uuid4()

    async def check(seed=False):
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            if seed:
                await db.execute(
                    "INSERT INTO users(id,display_name) VALUES($1,'QA')", user
                )
                await db.execute(
                    "INSERT INTO repositories(id,owner_id,name) VALUES($1,$2,'QA')",
                    repo,
                    user,
                )
                await db.execute(
                    """INSERT INTO client_grants(id,user_id,repository_id,client_kind,scopes,token_hash,expires_at)
                    VALUES($1,$2,$3,'cli','["documents:read"]',$4,now())""",
                    grant,
                    user,
                    repo,
                    uuid4().bytes,
                )
            else:
                row = await db.fetchrow(
                    "SELECT repository_id,repository_scope FROM client_grants WHERE id=$1",
                    grant,
                )
                assert tuple(row) == (repo, "repository")
                with pytest.raises(asyncpg.CheckViolationError):
                    await db.execute(
                        "UPDATE client_grants SET repository_id=NULL WHERE id=$1", grant
                    )
        finally:
            await db.close()

    command.upgrade(config, "0014")
    asyncio.run(check(True))
    command.upgrade(config, "0015")
    asyncio.run(check())
    command.downgrade(config, "0014")
