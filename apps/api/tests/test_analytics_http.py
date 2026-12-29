"""Loopback-only consent and delivery rehearsal using the installed PostHog SDK."""

import asyncio
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from posthog import Posthog
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from crowdians_api.analytics_snapshot import send_totals, snapshot
from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.analytics import deliver
from crowdians_api.infrastructure.analytics_deletion import process_batch
from crowdians_api.infrastructure.persistence.database import SessionProvider
from crowdians_api.presentation.analytics import analytics_router


@pytest.fixture
def collector(monkeypatch):
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    monkeypatch.delenv("POSTHOG_CAPTURE_COMPRESSION", raising=False)
    received = SimpleNamespace(events=[], deletions=[], capture_status=200)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/i/v1/analytics/events":
                received.events.extend(body["batch"])
                status = received.capture_status
                result = {
                    "results": {e["uuid"]: {"result": "ok"} for e in body["batch"]}
                }
            elif self.path == "/api/projects/123/persons/bulk_delete/":
                received.deletions.append(body)
                matched = len(received.deletions) == 1
                status = 202
                result = {
                    "persons_found": int(matched),
                    "persons_deleted": 0,
                    "persons_queued_for_deletion": int(matched),
                    "events_queued_for_deletion": matched,
                    "recordings_queued_for_deletion": matched,
                    "deletion_errors": [],
                }
            else:
                self.send_error(404)
                return
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(result).encode())

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        received.host = f"http://127.0.0.1:{server.server_port}"
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield received
        finally:
            server.shutdown()
            thread.join()


def test_real_sdk_with_local_consent_and_deletion(
    postgres_url, collector, tmp_path, monkeypatch
):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    monkeypatch.setenv("POSTGRES_MIGRATION_DSN", postgres_url)
    command.upgrade(Config(str(Path(__file__).parents[1] / "alembic.ini")), "head")
    member, internal = uuid4(), uuid4()
    settings = Settings(
        environment="test",
        posthog_capture_key="local-only",
        posthog_ingest_host=collector.host,
        analytics_excluded_user_ids={internal},
    )
    sdk = Posthog(
        "local-only",
        host=collector.host,
        sync_mode=True,
        disable_geoip=True,
        enable_local_evaluation=False,
        max_retries=0,
    )

    async def run():
        engine = create_async_engine(postgres_url, hide_parameters=True)
        try:
            async with engine.begin() as conn:
                await conn.execute(
                    text("INSERT INTO users(id,display_name) VALUES (:id,'Example')"),
                    [{"id": member}, {"id": internal}],
                )
            sessions = SessionProvider(engine)
            sessions.analytics = queue = asyncio.Queue()
            sessions.analytics_excluded = settings.analytics_excluded_user_ids
            user = SimpleNamespace(id=internal)
            app = FastAPI()
            app.include_router(analytics_router(sessions, lambda: user, settings))
            async with (
                httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app), base_url="http://local"
                ) as api,
                httpx.AsyncClient(base_url=collector.host, trust_env=False) as remote,
            ):
                consent = "/users/me/analytics?notice=v2"
                allow = {"collection": True, "transfer": True}
                assert (await api.put(consent, json=allow)).status_code == 200
                assert queue.empty()
                user.id = member
                assert (await api.put(consent, json=allow)).status_code == 200
                await deliver(engine, sdk, queue.get_nowait())
                first = collector.events[0]
                assert first["event"] == "analytics_started"
                assert first["distinct_id"] not in {str(member), str(internal)}
                activity = "/users/me/analytics/activity"
                event = {"event": "document_viewed"}
                assert (await api.post(activity, json=event)).status_code == 204
                pending = queue.get_nowait()
                change = await api.patch(consent, json={"transfer": False})
                assert change.status_code == 200 and not change.json()["transfer"]
                await deliver(engine, sdk, pending)
                assert (await api.post(activity, json=event)).status_code == 204
                await deliver(engine, sdk, queue.get_nowait())
                assert len(collector.events) == 1
                assert (await api.put(consent, json=allow)).status_code == 200
                await deliver(engine, sdk, queue.get_nowait())
                assert collector.events[-1]["distinct_id"] != first["distinct_id"]
                await process_batch(engine, remote, 123)
                assert not collector.deletions
                for remaining in (1, 0):
                    # Only this disposable database has its retry clock advanced.
                    async with engine.begin() as conn:
                        await conn.execute(
                            text("UPDATE analytics_deletions SET next_attempt=now()")
                        )
                    await process_batch(engine, remote, 123)
                    async with engine.connect() as conn:
                        assert (
                            await conn.scalar(
                                text("SELECT count(*) FROM analytics_deletions")
                            )
                            == remaining
                        )
                assert (
                    collector.deletions
                    == [
                        {
                            "distinct_ids": [first["distinct_id"]],
                            "delete_events": True,
                            "delete_recordings": True,
                            "keep_person": False,
                        }
                    ]
                    * 2
                )
            totals = await snapshot(engine, settings.analytics_excluded_user_ids)
            assert len(totals) == 22 and all(type(v) is int for v in totals.values())
            assert totals["accounts"] == totals["analytics_accounts"] == 1
            send_totals(settings, totals)
            summary = collector.events[-1]
            assert summary["event"] == "operating_snapshot"
            assert summary["distinct_id"] == "crowdians-operating-snapshot"
            assert summary["options"]["process_person_profile"] is False
            assert all(summary["properties"][k] == v for k, v in totals.items())
            assert all(
                str(uid) not in json.dumps(summary) for uid in (member, internal)
            )
            collector.capture_status = 403
            with pytest.raises(SystemExit, match="delivery failed"):
                send_totals(settings, totals)
        finally:
            await engine.dispose()

    try:
        asyncio.run(run())
    finally:
        sdk.shutdown()
