import os

import pytest
from pydantic import ValidationError

from crowdians_api.bootstrap.settings import load_settings
from crowdians_api.infrastructure.persistence.database import create_engine


@pytest.fixture(autouse=True)
def isolated_settings(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    for key in list(os.environ):
        if key.upper().startswith("POSTGRES_") or key.upper() == "ENVIRONMENT":
            monkeypatch.delenv(key)
    (tmp_path / ".env.local").write_text(
        "POSTGRES_DSN=postgresql+asyncpg://localhost/local_db\n"
        "POSTGRES_POOL_SIZE=7\nREDIS_URL=unused\n"
    )
    (tmp_path / ".env.prod").write_text(
        "POSTGRES_DSN=postgresql+asyncpg://localhost/prod_db\n"
        "POSTGRES_MIGRATION_DSN=postgresql+asyncpg://localhost/migration_db\n"
        "POSTGRES_MAX_OVERFLOW=0\n"
    )


def test_local_defaults_and_process_override(monkeypatch):
    settings = load_settings()
    assert create_engine(settings, for_migrations=True).url.database == "local_db"
    assert create_engine(settings).pool.size() == 7
    monkeypatch.setenv("POSTGRES_DSN", "postgresql+asyncpg://localhost/override")
    assert create_engine(load_settings()).url.database == "override"


@pytest.mark.parametrize("environment", ["prod", " Production "])
def test_separate_production_settings(monkeypatch, environment):
    monkeypatch.setenv("ENVIRONMENT", environment)
    settings = load_settings()
    assert settings.postgres_pool_size == 5
    assert settings.postgres_max_overflow == 0
    assert create_engine(settings).url.database == "prod_db"
    assert create_engine(settings, for_migrations=True).url.database == "migration_db"


@pytest.mark.parametrize(
    "key", ["POSTGRES_DSN", "POSTGRES_POOL_SIZE", "POSTGRES_COMMAND_TIMEOUT_SECONDS"]
)
def test_invalid_configuration(monkeypatch, key):
    monkeypatch.setenv(key, "0")
    with pytest.raises(ValidationError):
        load_settings()
