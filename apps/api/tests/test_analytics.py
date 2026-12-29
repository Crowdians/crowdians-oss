import asyncio
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from secrets import token_hex
from threading import Event
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

import asyncpg
import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import create_async_engine

from crowdians_api.analytics_snapshot import send_totals, snapshot
from crowdians_api.infrastructure.analytics import deliver, track
from crowdians_api.infrastructure.analytics_deletion import (
    acknowledged_count,
    process_batch,
)
from crowdians_api.infrastructure.persistence.database import SessionProvider
from crowdians_api.main import create_app


def test_consent_and_delivery(postgres_url, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    internal = token_hex(32)
    for key, value in {
        "POSTGRES_DSN": postgres_url,
        "POSTGRES_MIGRATION_DSN": postgres_url,
        "API_JWT_SECRET": token_hex(32),
        "INTERNAL_AUTH_EXCHANGE_SECRET": internal,
        "ENVIRONMENT": "test",
    }.items():
        monkeypatch.setenv(key, value)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "head")
    command.check(config)

    async def skew_default():
        conn = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await conn.execute(
                "ALTER TABLE analytics_consents ALTER COLUMN created_at "
                "SET DEFAULT (clock_timestamp() + interval '1 hour')"
            )
        finally:
            await conn.close()

    asyncio.run(skew_default())
    endpoint = "/api/v1/users/me/analytics?notice=v2"
    yes = dict(collection=True, transfer=True)
    no = dict(collection=False, transfer=False)
    sender = Mock()
    queue = asyncio.Queue(maxsize=1)
    session = SimpleNamespace(info={"analytics": queue})

    async def send(item, expected_accounts=1, target=sender):
        engine = create_async_engine(postgres_url)
        try:
            totals = await snapshot(engine)
            assert totals["accounts"] == expected_accounts and all(
                isinstance(v, int) for v in totals.values()
            )
            await deliver(engine, target, item)
        finally:
            await engine.dispose()

    async def wait_for_blocked_revocation():
        conn = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            async with asyncio.timeout(5):
                while not await conn.fetchval("""
                    SELECT EXISTS (SELECT FROM pg_stat_activity
                    WHERE datname=current_database() AND pid<>pg_backend_pid()
                    AND query LIKE '%analytics_consents%FOR UPDATE%'
                    AND cardinality(pg_blocking_pids(pid))>0)
                """):
                    await asyncio.sleep(0.01)
        finally:
            await conn.close()

    def check_partial_changes(client, user_id):
        for body in ({}, {"collection": None}, {"transfer": "true"}, {"other": True}):
            assert client.patch(endpoint, json=body).status_code == 422
        assert client.patch(endpoint, json={"collection": True}).json() == dict(
            collection=True, transfer=False, decided=True
        )

        async def withdraw_first():
            """Another tab withdraws while this change waits for the member row."""
            conn = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                async with conn.transaction():
                    await conn.fetchval(
                        "SELECT id FROM users WHERE id=$1::uuid FOR UPDATE", user_id
                    )
                    change = asyncio.create_task(
                        asyncio.to_thread(
                            client.patch, endpoint, json={"transfer": True}
                        )
                    )
                    async with asyncio.timeout(5):
                        while not await conn.fetchval("""
                            SELECT EXISTS (SELECT FROM pg_stat_activity
                            WHERE datname=current_database()
                            AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))
                        """):
                            await asyncio.sleep(0.01)
                    await conn.execute(
                        "INSERT INTO analytics_consents "
                        "(user_id, version, collection, transfer) "
                        "VALUES ($1::uuid, 'v1', false, false)",
                        user_id,
                    )
                return await change
            finally:
                await conn.close()

        assert asyncio.run(withdraw_first()).json() == dict(
            collection=False, transfer=True, decided=True
        )

    def race_capture(item, revoke, *, shutdown=False):
        started, release = Event(), Event()

        def capture(*args, **kwargs):
            started.set()
            assert release.wait(10)

        ready = Event()

        async def run_delivery():
            blocked = SimpleNamespace(capture=capture)
            task = asyncio.create_task(send(item, target=blocked))
            assert await asyncio.to_thread(started.wait, 5)
            if shutdown:
                task.cancel()
                await asyncio.sleep(
                    0
                )  # Let cancellation reach deliver before revoking.
            ready.set()
            if shutdown:
                with pytest.raises(asyncio.CancelledError):
                    await task
            else:
                await task

        with ThreadPoolExecutor(max_workers=2) as pool:
            delivery = pool.submit(asyncio.run, run_delivery())
            try:
                assert ready.wait(6)
                change = pool.submit(revoke)
                asyncio.run(wait_for_blocked_revocation())
                assert not change.done()
            finally:
                release.set()
            delivery.result()
            return change.result()

    original = SessionProvider.__init__

    def enable_queue(self, *args, **kwargs):
        original(self, *args, **kwargs)
        self.analytics = queue

    monkeypatch.setattr(SessionProvider, "__init__", enable_queue)
    with TestClient(
        create_app(),
        base_url="https://testserver",
        headers={"X-Internal-Auth": internal},
    ) as client:
        assert client.get(endpoint).status_code == 401
        activity = "/api/v1/users/me/analytics/activity"
        assert (
            client.post(activity, json={"event": "document_viewed"}).status_code == 401
        )
        for choice in (yes, None):
            client.cookies.clear()
            client.post(
                "/api/v1/auth/login",
                json={"provider": "google", "subject": str(uuid4())},
            )
            profile = {"nickname": "Tester", "birth_date": "2000-01-01"}
            user = client.post("/api/v1/auth/onboarding/complete", json=profile).json()
            assert client.get(endpoint).json() == dict(no, decided=False)
            assert queue.empty()
            first = endpoint + "&initial=true"
            assert client.put(first, json=choice or no).json() == dict(
                choice or no, decided=True
            )
            assert client.put(first, json=no if choice else yes).json() == dict(
                choice or no, decided=True
            )
            if not choice:
                assert queue.empty()
                check_partial_changes(client, user["id"])
                assert queue.empty()
                continue
            started = queue.get_nowait()
            assert started[2] == "analytics_started"
            asyncio.run(send(started))
            assert sender.capture.call_count == 1
            sender.capture.reset_mock()
            assert (
                client.get("/api/v1/search", params={"q": "example"}).status_code == 200
            )
            assert queue.empty()
            for event in ("document_viewed", "search_performed"):
                assert client.post(activity, json={"event": event}).status_code == 204
                assert queue.get_nowait()[2] == event
            assert (
                client.post(activity, json={"event": "signup_completed"}).status_code
                == 422
            )
            assert (
                client.post(
                    activity, json={"event": "search_performed", "query": "example"}
                ).status_code
                == 422
            )
            uid = user["id"]
            assert (
                client.put(
                    endpoint, json={"collection": "true", "transfer": True}
                ).status_code
                == 422
            )
            track(session, uid, "unlisted")
            assert queue.empty()
            track(session, uid, "candidate_submitted", "cli", method="codex")
            item = queue.get_nowait()
            asyncio.run(send(item))
            assert sender.capture.call_count == 1
            args = sender.capture.call_args.kwargs
            assert args["distinct_id"] != uid
            assert args["properties"] == dict(
                channel="cli",
                method="codex",
                count=1,
                environment="production",
                product="crowdians_mvp",
            )
            for target in ("0019", "0018"):
                with pytest.raises(RuntimeError, match="active analytics IDs"):
                    command.downgrade(config, target)
            ids = {args["distinct_id"]}
            for flag in yes:

                def revoke(flag=flag):
                    return client.put(endpoint, json={**yes, flag: False})

                assert (
                    race_capture(item, revoke, shutdown=flag == "transfer").status_code
                    == 200
                )
                sender.capture.reset_mock()
                asyncio.run(send(item))
                assert client.put(endpoint, json=yes).status_code == 200
                asyncio.run(send(item))
                sender.capture.assert_not_called()
                item = queue.get_nowait()
                assert item[2] == "analytics_started"
                asyncio.run(send(item))
                sender.capture.assert_called_once()
                new_id = sender.capture.call_args.kwargs["distinct_id"]
                assert new_id not in ids
                ids.add(new_id)
            track(session, uid, "document_viewed")
            assert (
                race_capture(
                    item, lambda: client.delete("/api/v1/users/me")
                ).status_code
                == 204
            )
            sender.capture.reset_mock()
            asyncio.run(send(queue.get_nowait(), expected_accounts=0))
            sender.capture.assert_not_called()
            visitor = "/api/v1/analytics/visitor-deletion"
            assert (
                client.post(visitor, json={"distinct_id": str(uuid4())}).status_code
                == 422
            )
            for _ in range(2):
                assert (
                    client.post(
                        visitor, json={"distinct_id": "visitor_" + "a" * 64}
                    ).status_code
                    == 204
                )

    with pytest.raises(RuntimeError, match="pending analytics deletions"):
        command.downgrade(config, "0019")

    async def check_outbox():
        conn = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        engine = create_async_engine(postgres_url)
        try:
            assert await conn.fetchval("select count(*) from analytics_deletions") == 4
            assert (
                await conn.fetchval(
                    "select count(analytics_id) from analytics_consents"
                )
                == 0
            )
            assert await conn.fetchval(
                "select bool_and(next_attempt > now()+interval '9 minutes') from analytics_deletions"
            )
            fail = Mock(return_value=httpx.Response(503))
            async with httpx.AsyncClient(
                base_url="https://example.invalid",
                transport=httpx.MockTransport(fail),
            ) as client:
                await process_batch(engine, client, 1)
                fail.assert_not_called()
                await conn.execute("update analytics_deletions set next_attempt=now()")
                await process_batch(engine, client, 1)
            assert (
                await conn.fetchval(
                    "select count(*) from analytics_deletions where attempts=1"
                )
                == 4
            )
            await conn.execute("update analytics_deletions set next_attempt=now()")

            retries = []

            def accept(request):
                import json

                body = json.loads(request.content)
                assert body["delete_events"] and not body["keep_person"]
                assert len(body["distinct_ids"]) == 1
                retries.extend(body["distinct_ids"])
                return httpx.Response(
                    202,
                    json={
                        **QUEUED,
                        "persons_found": 1,
                        "persons_queued_for_deletion": 1,
                    },
                )

            async with httpx.AsyncClient(
                base_url="https://example.invalid",
                transport=httpx.MockTransport(accept),
            ) as client:
                await process_batch(engine, client, 1)
                await process_batch(engine, client, 1)
                assert len(retries) == len(set(retries)) == 4
                assert (
                    await conn.fetchval("""select count(*) from analytics_deletions
                    where first_accepted_at is not null and attempts=0
                    and next_attempt=first_accepted_at+interval '24 hours'""")
                    == 4
                )
                await conn.execute("update analytics_deletions set next_attempt=now()")
                async with httpx.AsyncClient(
                    base_url="https://example.invalid",
                    transport=httpx.MockTransport(
                        lambda _: httpx.Response(
                            202,
                            json={
                                **QUEUED,
                                "persons_queued_for_deletion": 0,
                                "persons_deleted": 3,
                                "deletion_errors": [{"step": "delete_person"}],
                            },
                        )
                    ),
                ) as retry:
                    await process_batch(engine, retry, 1)
                assert (
                    await conn.fetchval(
                        "select count(*) from analytics_deletions where attempts=1 and first_accepted_at is not null"
                    )
                    == 4
                )
                await conn.execute("update analytics_deletions set next_attempt=now()")
                retries.clear()
                await process_batch(engine, client, 1)
                assert len(retries) == len(set(retries)) == 4
            assert await conn.fetchval("select count(*) from analytics_deletions") == 0
        finally:
            await conn.close()
            await engine.dispose()

    asyncio.run(check_outbox())
    command.downgrade(config, "0018")


QUEUED = {
    "persons_found": 4,
    "persons_deleted": 0,
    "persons_queued_for_deletion": 4,
    "events_queued_for_deletion": True,
    "recordings_queued_for_deletion": True,
    "deletion_errors": [],
}


@pytest.mark.parametrize(
    "changes,matched",
    [
        ({"deletion_errors": [{"step": "delete_person"}]}, None),
        ({"deletion_errors": [{"step": "log_activity"}]}, 4),
        ({"deletion_errors": None}, None),
        ({"events_queued_for_deletion": False}, None),
        ({"recordings_queued_for_deletion": False}, None),
        ({"persons_queued_for_deletion": 3}, None),
        ({"persons_queued_for_deletion": 5}, None),
        ({"persons_deleted": 4, "persons_queued_for_deletion": 0}, 4),
        ({"persons_found": False}, None),
        ({"persons_found": 0, "persons_queued_for_deletion": 0}, 0),
    ],
)
def test_bulk_delete_response(changes, matched):
    assert acknowledged_count(httpx.Response(202, json=QUEUED | changes)) == matched


def test_unknown_deletion_result_is_not_accepted():
    for body in (b"", b"{}", b"[]", b"not json"):
        assert acknowledged_count(httpx.Response(202, content=body)) is None


def test_snapshot_reports_failed_delivery():
    settings = SimpleNamespace(
        posthog_capture_key=Mock(), posthog_ingest_host="https://us.i.posthog.com"
    )
    with patch("posthog.Posthog") as sdk:
        client = sdk.return_value
        client.capture.return_value = None
        with pytest.raises(SystemExit, match="delivery failed"):
            send_totals(settings, {"accounts": 1})
        client.shutdown.assert_called_once()
        client.capture.return_value = str(uuid4())
        send_totals(settings, {"accounts": 1})


def test_stage_project_boundary():
    from crowdians_api.infrastructure.analytics import deletion_enabled, enabled

    settings = SimpleNamespace(
        environment="staging",
        analytics_enabled=True,
        posthog_ingest_host="https://us.i.posthog.com",
        posthog_capture_key=True,
        posthog_delete_key=True,
        posthog_project_id="123",
    )
    assert enabled(settings)
    for project in ("536052", "0536052", None, "../536052"):
        settings.posthog_project_id = project
        assert not deletion_enabled(settings)
        assert not enabled(settings)
    settings.posthog_project_id = "123"
    settings.analytics_enabled = False
    assert deletion_enabled(settings)
    settings.environment = "production"
    assert not deletion_enabled(settings)
    settings.posthog_project_id = "536052"
    assert deletion_enabled(settings)


def test_stage_snapshot_cannot_send(monkeypatch):
    from unittest.mock import AsyncMock

    from crowdians_api import analytics_snapshot as module

    monkeypatch.setenv("POSTGRES_DSN", "postgresql+asyncpg://db/qa")
    monkeypatch.setattr(module, "Settings", lambda: SimpleNamespace(
        environment="staging", analytics_excluded_user_ids=frozenset()
    ))
    monkeypatch.setattr(module, "create_engine", lambda _: AsyncMock())
    monkeypatch.setattr(module, "snapshot", AsyncMock(return_value={}))
    monkeypatch.setattr(module, "enabled", lambda _: True)
    send = Mock()
    monkeypatch.setattr(module, "send_totals", send)
    with pytest.raises(SystemExit, match="disabled"):
        asyncio.run(module.run(True))
    send.assert_not_called()
