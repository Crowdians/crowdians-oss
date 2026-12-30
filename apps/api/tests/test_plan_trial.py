"""The free beta stays usable, with or without analytics permission."""

import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_hex
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from crowdians_api.analytics_snapshot import snapshot
from crowdians_api.application.plan_trial import age_band, observe_registration
from crowdians_api.application.retention import purge_expired
from crowdians_api.bootstrap.settings import Settings
from crowdians_api.domain.plans import crossed_milestones, over_limit_count
from crowdians_api.infrastructure.analytics import deliver, track
from crowdians_api.infrastructure.persistence.database import SessionProvider
from crowdians_api.infrastructure.persistence.models import (
    AnalyticsConsent,
    Document,
    EmailAccount,
    PlanLaunchNotice,
    Revision,
    User,
)
from crowdians_api.main import create_app
from crowdians_api.plan_notice_readiness import readiness

API = "/api/v1"
NOTICE = API + "/users/me/plan-notice"
CONSENT = API + "/users/me/analytics"
ACTIVITY = CONSENT + "/activity"
REQUEST = {
    "email": "launch@example.org",
    "collection": True,
    "launch_email": True,
    "origin": "home",
    "consent_version": "personal-launch-v1",
}
YES = {"collection": True, "transfer": True}


@pytest.fixture(scope="module")
def app(postgres_url, tmp_path_factory):
    with pytest.MonkeyPatch.context() as env:
        env.chdir(tmp_path_factory.mktemp("plans"))
        internal = token_hex(32)
        for name, value in {
            "POSTGRES_DSN": postgres_url,
            "POSTGRES_MIGRATION_DSN": postgres_url,
            "API_JWT_SECRET": token_hex(32),
            "INTERNAL_AUTH_EXCHANGE_SECRET": internal,
            "ENVIRONMENT": "test",
        }.items():
            env.setenv(name, value)
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.upgrade(config, "head")
        queue = asyncio.Queue()
        original = SessionProvider.__init__

        def with_queue(self, *args, **kwargs):
            original(self, *args, **kwargs)
            self.analytics = queue

        env.setattr(SessionProvider, "__init__", with_queue)
        with TestClient(
            create_app(),
            base_url="https://testserver",
            headers={"X-Internal-Auth": internal},
        ) as client:
            yield client, queue


def login(client):
    client.cookies.clear()
    client.post(
        API + "/auth/login", json={"provider": "google", "subject": str(uuid4())}
    )
    profile = {"nickname": "Tester", "birth_date": "2000-01-01"}
    return UUID(
        client.post(API + "/auth/onboarding/complete", json=profile).json()["id"]
    )


def run_db(url, task):
    async def run():
        engine = create_async_engine(url, hide_parameters=True)
        try:
            async with AsyncSession(engine, expire_on_commit=False) as db:
                return await task(db, engine)
        finally:
            await engine.dispose()

    return asyncio.run(run())


def drain(queue):
    return [queue.get_nowait() for _ in range(queue.qsize())]


def test_notice_is_optional_independent_private_and_reversible(app, postgres_url):
    client, queue = app
    client.cookies.clear()
    assert client.get(NOTICE).status_code == 401
    uid = login(client)
    drain(queue)
    assert client.get(NOTICE).json() == dict(
        masked_email=None, document_count=0, document_limit=300, history_limit=3
    )
    for change in [
        {"email": "bad"},
        {"collection": False},
        {"launch_email": False},
        {"collection": "true"},
        {"origin": "secret"},
        {"user_id": str(uuid4())},
    ]:
        assert client.put(NOTICE, json={**REQUEST, **change}).status_code == 422
    assert (
        client.put(NOTICE, json={**REQUEST, "consent_version": "outdated"}).status_code
        == 409
    )
    assert queue.empty()
    result = client.put(NOTICE, json=REQUEST)
    assert result.json()["masked_email"] == "l***@example.org"
    assert "no-store" in result.headers["cache-control"]
    assert REQUEST["email"] not in result.text
    assert client.put(NOTICE, json=REQUEST).json() == result.json()
    assert (
        client.put(NOTICE, json={**REQUEST, "email": "other@example.org"}).status_code
        == 409
    )
    (event,) = drain(queue)
    assert event[2] == "plan_notice_requested" and event[3]["origin"] == "home"
    assert "example.org" not in str(event)
    assert not client.get(CONSENT).json()["decided"]

    async def before_opt_in(db, engine):
        sender = Mock()
        await deliver(engine, sender, event)
        sender.capture.assert_not_called()
        notice = await db.get(PlanLaunchNotice, uid)
        assert notice.expires_at - notice.consented_at == timedelta(days=365)
        assert (
            notice.email == REQUEST["email"]
            and notice.consent_version == "personal-launch-v1"
        )
        totals = await snapshot(engine)
        assert totals["notice_accounts"] == 1 and totals["analytics_accounts"] == 0
        assert all(type(value) is int for value in totals.values())
        assert (await readiness(engine)) == dict(
            active_requests=1,
            verified_login_matches=0,
            needs_address_confirmation=1,
            needs_consent_review=0,
        )
        assert (await readiness(engine, {uid}))["active_requests"] == 0
        assert (await snapshot(engine, {uid}))["notice_accounts"] == 0
        db.add(
            EmailAccount(user_id=uid, email=notice.email, password_hash="fixture-only")
        )
        await db.commit()
        assert (await readiness(engine))["verified_login_matches"] == 1
        notice.consent_version = "outdated"
        await db.commit()
        assert (await readiness(engine))["needs_consent_review"] == 1

    run_db(postgres_url, before_opt_in)
    cookies = dict(client.cookies)
    login(client)
    assert client.get(NOTICE).json()["masked_email"] is None
    assert client.delete(NOTICE + "?origin=settings").status_code == 200
    client.cookies.clear()
    client.cookies.update(cookies)
    assert client.get(NOTICE).json()["masked_email"]
    assert client.delete(NOTICE + "?origin=settings").json()["masked_email"] is None
    assert client.delete(NOTICE + "?origin=settings").status_code == 200
    assert [e[2] for e in drain(queue)] == ["plan_notice_cancelled"]
    assert client.put(NOTICE, json=REQUEST).status_code == 200

    async def expire(db, engine):
        notice = await db.get(PlanLaunchNotice, uid)
        notice.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        await db.commit()
        assert (await snapshot(engine))["notice_accounts"] == 0
        assert (await readiness(engine))["active_requests"] == 0

    run_db(postgres_url, expire)
    assert client.get(NOTICE).json()["masked_email"] is None

    async def cleanup(db, _):
        await purge_expired(db, datetime.now(UTC))
        await db.commit()
        assert await db.get(PlanLaunchNotice, uid) is None

    run_db(postgres_url, cleanup)
    assert client.put(NOTICE, json=REQUEST).status_code == 200
    assert client.delete(API + "/users/me").status_code == 204

    async def withdrawn(db, _):
        assert await db.get(PlanLaunchNotice, uid) is None

    run_db(postgres_url, withdrawn)


def test_only_current_consent_allows_the_new_dimensions(app, postgres_url):
    client, queue = app
    uid = login(client)
    drain(queue)

    async def previous(db, _):
        db.add(AnalyticsConsent(user_id=uid, version="v1", **YES, analytics_id=uuid4()))
        await db.commit()

    run_db(postgres_url, previous)
    assert client.get(CONSENT).json() == dict(
        collection=False, transfer=False, decided=False
    )
    assert client.put(CONSENT, json=YES).status_code == 409
    assert (
        client.patch(CONSENT + "?notice=v1", json={"collection": True}).status_code
        == 409
    )
    view = {
        "event": "document_viewed",
        "origin": "timeline",
        "depth": "previous_4_plus",
        "saved_age": "30d_plus",
        "registered_age": "under_7d",
        "document_age": "30d_plus",
    }
    assert client.post(ACTIVITY, json=view).status_code == 204
    before = queue.get_nowait()

    async def not_sent(_, engine):
        sender = Mock()
        await deliver(engine, sender, before)
        sender.capture.assert_not_called()

    run_db(postgres_url, not_sent)
    assert client.put(CONSENT + "?notice=v2&initial=true", json=YES).json() == dict(
        **YES, decided=True
    )
    drain(queue)
    run_db(postgres_url, not_sent)
    for payload in [
        {"event": "plan_notice_requested"},
        {"event": "plan_feedback"},
        {"event": "plan_feedback", "answer": "free text"},
        {"event": "plan_viewed", "email": REQUEST["email"]},
        {"event": "plan_viewed", "notice_state": "private"},
        {"event": "document_viewed", "document_age": "2026-01-04"},
        {"event": "search_performed", "scope": "my query"},
        {"event": "graph_viewed", "origin": "search"},
        {**view, "origin": "https://example.org"},
        {**view, "depth": "24"},
    ]:
        assert client.post(ACTIVITY, json=payload).status_code == 422
    assert queue.empty()
    for payload in [
        view,
        {"event": "search_performed", "scope": "history"},
        {"event": "plan_feedback", "origin": "settings", "answer": "free_enough"},
        {"event": "plan_viewed", "origin": "home", "notice_state": "available"},
        {"event": "plan_viewed", "origin": "settings", "notice_state": "subscribed"},
        {"event": "graph_viewed"},
        {"event": "timeline_viewed"},
    ]:
        assert client.post(ACTIVITY, json=payload).status_code == 204
        event = queue.get_nowait()
        assert event[2] == payload["event"]
        assert {k: event[3][k] for k in payload if k != "event"} == {
            k: v for k, v in payload.items() if k != "event"
        }
    assert client.put(NOTICE, json=REQUEST).status_code == 200
    request = queue.get_nowait()

    async def sent(_, engine):
        sender = Mock()
        await deliver(engine, sender, request)
        sender.capture.assert_called_once()
        assert "example.org" not in str(sender.capture.call_args)
        assert sender.capture.call_args.kwargs["distinct_id"] != str(uid)

    run_db(postgres_url, sent)
    assert client.patch(CONSENT, json={"transfer": False}).status_code == 200
    assert client.get(NOTICE).json()["masked_email"]
    assert client.delete(NOTICE + "?origin=home").status_code == 200
    removed = queue.get_nowait()

    async def partial(_, engine):
        sender = Mock()
        await deliver(engine, sender, removed)
        sender.capture.assert_not_called()

    run_db(postgres_url, partial)


def test_batch_crossing_is_observed_without_enforcing_a_cap(app, postgres_url):
    client, queue = app
    uid = login(client)
    client.put(CONSENT + "?notice=v2", json=YES)
    repo = (
        API
        + "/repositories/"
        + client.post(API + "/repositories", json={"name": "one"}).json()["id"]
    )
    other = client.post(API + "/repositories", json={"name": "two"}).json()["id"]
    grant = client.post(
        repo + "/grants",
        json={
            "client_kind": "cli",
            "scopes": ["candidates:submit", "documents:read"],
        },
    ).json()

    async def seed(db, _):
        member = await db.get(User, uid)
        member.created_at = datetime.now(UTC) - timedelta(days=50)
        docs = [Document(repository_id=UUID(other)) for _ in range(298)]
        db.add_all(docs)
        await db.flush()
        now = datetime.now(UTC) - timedelta(days=40)
        for doc in docs:
            rev = Revision(
                document_id=doc.id,
                title="example",
                markdown="body",
                saved_at=now,
                registered_at=now,
                final_type="decision",
                agent="human",
                digest=bytes(32),
            )
            db.add(rev)
            await db.flush()
            doc.registered_head_id = rev.id
        await db.commit()

    run_db(postgres_url, seed)
    submission = str(uuid4())
    versions = {}
    for _ in range(5):
        document, head = str(uuid4()), str(uuid4())
        headers = {
            "Authorization": "Bearer " + grant["token"],
            "Idempotency-Key": str(uuid4()),
        }
        body = {
            "document_id": document,
            "head_id": head,
            "base_head_id": None,
            "agent": "codex",
            "submission_id": submission,
            "revisions": [
                {
                    "id": head,
                    "parent_id": None,
                    "title": "idea",
                    "markdown": "content",
                    "saved_at": (datetime.now(UTC) - timedelta(days=31)).isoformat(),
                }
            ],
        }
        assert (
            client.post(repo + "/submissions", json=body, headers=headers).status_code
            == 200
        )
        review = API + "/candidates/" + document
        current = client.get(review)
        updated = client.patch(
            review,
            json={"type": "question"},
            headers={"If-Match": current.headers["etag"]},
        )
        assert updated.status_code == 200
        versions[document] = int(updated.headers["etag"].strip('"'))
    assert client.get(NOTICE).json()["document_count"] == 298
    drain(queue)
    result = client.post(
        API + "/registrations", json={"versions": versions, "submission_id": submission}
    )
    assert result.json()["new_documents"] == 5
    assert client.get(NOTICE).json()["document_count"] == 303
    assert client.get(API + "/home").json()["documents"] == {"count": 303, "limit": 300}
    queued = {item[2]: item for item in drain(queue)}
    assert queued["document_registered"][3]["count"] == 5
    assert (
        not {"document_milestone", "document_limit_simulated", "revision_registered"}
        & queued.keys()
    )

    async def check_totals(db, engine):
        sender = Mock()
        await deliver(engine, sender, queued["document_registered"])
        items = {
            call.args[0]: call.kwargs["properties"]
            for call in sender.capture.call_args_list
        }
        assert items["document_milestone"]["milestone"] == "300"
        assert items["document_limit_simulated"]["count"] == 3
        assert items["document_registered"]["mode"] == "batch"
        totals = await snapshot(engine)
        assert totals["accounts_over_300_docs"] == totals["accounts_300_docs"] == 1
        assert totals["accounts_over_300_mature"] == 1
        assert totals["accounts_over_300_recurring"] == 0
        # Three of the five were registered the preceding week. Only the last
        # of those three is beyond #300, so there are now two post-limit weeks.
        await db.execute(
            update(Revision)
            .where(Revision.document_id.in_([UUID(key) for key in list(versions)[:3]]))
            .values(registered_at=datetime.now(UTC) - timedelta(days=10))
        )
        await db.commit()
        assert (await snapshot(engine))["accounts_over_300_recurring"] == 1
        public = await snapshot(engine, {uid})
        assert (
            public["accounts_over_300_recurring"]
            == public["accounts_over_300_mature"]
            == 0
        )
        assert public["accounts"] == totals["accounts"] - 1
        assert public["analytics_accounts"] == totals["analytics_accounts"] - 1
        assert public["documents"] == totals["documents"] - 303
        assert public["stored_bytes"] < totals["stored_bytes"]
        assert totals["stored_bytes"] >= 303_000
        assert await db.scalar(select(Document.id).where(Document.id == UUID(document)))

    run_db(postgres_url, check_totals)
    assert (
        client.get(API + "/documents/" + document, headers=headers).status_code == 200
    )
    view = queue.get_nowait()
    assert view[0] == uid and view[2] == "document_viewed"
    assert view[3]["channel"] == "cli" and view[3]["saved_age"] == "30d_plus"
    assert view[3]["registered_age"] == "under_7d"
    undo = API + "/registrations/" + result.json()["registration_id"] + "/undo"
    assert client.post(undo).status_code == 204
    assert queue.get_nowait()[2] == "registration_undone"
    assert client.get(NOTICE).json()["document_count"] == 298
    assert client.delete(API + "/repositories/" + other).status_code == 204
    assert client.get(NOTICE).json()["document_count"] == 0
    assert client.get(API + "/home").json()["documents"] == {"count": 0, "limit": 300}


def test_only_links_to_preexisting_documents_and_new_overflow_count():
    now = datetime.now(UTC)
    assert [age_band(now - timedelta(days=n), now) for n in (6, 7, 29, 30)] == [
        "under_7d",
        "7_29d",
        "7_29d",
        "30d_plus",
    ]
    assert crossed_milestones(300, 300) == [10, 30, 50, 300]
    assert over_limit_count(300, 2) == 0 and over_limit_count(304, 1) == 1
    queue = asyncio.Queue()

    db = SimpleNamespace(info={"analytics": queue})
    heads = [
        SimpleNamespace(document_id="a", links=[{"target_document_id": "b"}]),
        SimpleNamespace(document_id="b", links=[{"target_document_id": "preexisting"}]),
    ]
    observe_registration(db, uuid4(), "batch", heads, revised=3)
    stats = {item[2]: item[3] for item in drain(queue)}
    assert stats["linked_document_registered"]["count"] == 1
    assert stats["revision_registered"]["count"] == 3
    assert "document_milestone" not in stats


def test_observation_does_not_reopen_or_rollback_the_product_session(app, postgres_url):
    client, queue = app
    uid = login(client)
    drain(queue)

    async def observe(db, engine):
        member = await db.get(User, uid)
        await db.commit()
        db.info["analytics"] = queue
        head = SimpleNamespace(document_id=uuid4(), links=[])
        observe_registration(db, uid, "direct", [head])
        assert not db.in_transaction()
        with patch.object(
            engine.sync_engine, "connect", side_effect=OSError
        ) as connect:
            observe_registration(db, uid, "direct", [head])
            connect.assert_not_called()
        assert not db.in_transaction()
        assert member.id == uid
        events = drain(queue)
        assert [item[2] for item in events] == ["document_registered"] * 2
        sender = Mock()
        with patch(
            "crowdians_api.infrastructure.analytics.owned_document_count"
        ) as query:
            await deliver(engine, sender, events[0])
            query.assert_not_called()
            sender.capture.assert_not_called()

    run_db(postgres_url, observe)


def test_exclusion_setting_blocks_internal_events_before_queue(
    monkeypatch, postgres_url
):
    internal = uuid4()
    monkeypatch.setenv("POSTGRES_DSN", postgres_url)
    monkeypatch.setenv("ANALYTICS_EXCLUDED_USER_IDS", f'["{internal}"]')
    config = Settings()
    assert config.analytics_excluded_user_ids == {internal}
    queue = asyncio.Queue()
    session = SimpleNamespace(
        info={
            "analytics": queue,
            "analytics_excluded": config.analytics_excluded_user_ids,
        }
    )
    track(session, internal, "plan_notice_requested", origin="settings")
    observe_registration(
        session, internal, "batch", [SimpleNamespace(document_id=uuid4(), links=[])]
    )
    assert queue.empty()
    track(session, uuid4(), "plan_viewed", origin="home", notice_state="available")
    assert queue.get_nowait()[2] == "plan_viewed"


def test_worker_count_failure_does_not_duplicate_the_registration(app, postgres_url):
    client, queue = app
    uid = login(client)
    assert client.put(CONSENT + "?notice=v2", json=YES).status_code == 200
    drain(queue)
    track(
        SimpleNamespace(info={"analytics": queue}),
        uid,
        "document_registered",
        mode="single",
    )
    item = queue.get_nowait()

    async def check(_, engine):
        for error in (TimeoutError, OSError):
            sender = Mock()
            with patch(
                "crowdians_api.infrastructure.analytics.owned_document_count",
                side_effect=error,
            ):
                await deliver(engine, sender, item)
            assert sender.capture.call_count == 1
            assert sender.capture.call_args.args == ("document_registered",)

    run_db(postgres_url, check)


def test_first_registration_survives_an_edit_and_history_eligibility(app, postgres_url):
    client, queue = app
    uid = login(client)
    client.put(CONSENT + "?notice=v2", json=YES)
    repo = (
        API
        + "/repositories/"
        + client.post(API + "/repositories", json={"name": "reuse"}).json()["id"]
    )
    grant = client.post(
        repo + "/grants",
        json={
            "client_kind": "cli",
            "scopes": ["candidates:submit", "documents:read"],
        },
    ).json()
    read = {"Authorization": "Bearer " + grant["token"]}
    body = {"title": "first", "markdown": "body", "type": "decision"}
    response = client.post(repo + "/documents", json=body)
    assert response.status_code == 201
    first = response.json()["revision_id"]
    path = API + "/documents/" + response.json()["document_id"]
    old = datetime.now(UTC) - timedelta(days=60)

    async def age(db, _):
        await db.execute(
            update(Revision)
            .where(Revision.id == UUID(first))
            .values(
                saved_at=old,
                registered_at=old,
            )
        )
        await db.commit()

    run_db(postgres_url, age)

    async def history_counts(_, engine):
        overall = await snapshot(engine)
        others = await snapshot(engine, {uid})
        return [
            overall[key] - others[key]
            for key in ("accounts_history_eligible", "analytics_history_eligible")
        ]

    for index in range(4):
        if index == 3:
            assert run_db(postgres_url, history_counts) == [0, 0]
        response = client.patch(
            path,
            json={**body, "title": f"updated-{index}"},
            headers={"If-Match": response.headers["etag"]},
        )
        assert response.status_code == 200
    assert run_db(postgres_url, history_counts) == [1, 1]
    current = client.get(path).json()
    historical_path = path + "/revisions/" + first
    previous = client.get(historical_path).json()
    assert datetime.fromisoformat(current["first_registered_at"]) == old
    assert current["first_registered_at"] == previous["first_registered_at"]
    assert current["registered_at"] != current["first_registered_at"]
    assert current["latest_revision_number"] == previous["latest_revision_number"] == 5
    assert previous["revision_number"] == 1
    assert client.get(path + "/revisions/" + str(uuid4())).status_code == 404
    drain(queue)
    latest = client.get(path, headers=read)
    historical = client.get(historical_path, headers=read)
    assert latest.status_code == historical.status_code == 200
    assert (
        "first_registered_at" not in latest.json()
        and "latest_revision_number" not in historical.json()
    )
    now_view, old_view = drain(queue)
    assert now_view[3]["registered_age"] == "under_7d"
    assert now_view[3]["depth"] == "latest"
    assert old_view[3]["depth"] == "previous_4_plus"
    assert now_view[3]["document_age"] == old_view[3]["document_age"] == "30d_plus"
    assert client.patch(CONSENT, json={"transfer": False}).status_code == 200
    assert run_db(postgres_url, history_counts) == [1, 0]
    assert client.delete(repo).status_code == 204
    assert run_db(postgres_url, history_counts) == [0, 0]
