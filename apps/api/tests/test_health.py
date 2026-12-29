from tempfile import TemporaryDirectory

import pytest
from fastapi.testclient import TestClient

from crowdians_api.main import create_app


@pytest.fixture(autouse=True)
def isolate_environment_files(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)


def test_unavailable_database(monkeypatch):
    with TemporaryDirectory(dir="/tmp") as directory:
        monkeypatch.setenv(
            "POSTGRES_DSN", f"postgresql+asyncpg://mvp@/postgres?host={directory}"
        )
        with TestClient(create_app()) as client:
            assert client.get("/health/live").json() == {"status": "alive"}
            response = client.get("/health/ready")
            assert response.status_code == 503
            assert response.json() == {"detail": "Database unavailable"}


def test_postgres_ready(monkeypatch, postgres_url):
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    with TestClient(create_app()) as client:
        assert client.get("/health/live").status_code == 200
        response = client.get("/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ready"}
