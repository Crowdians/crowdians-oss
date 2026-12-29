"""PYTEST_DONT_REWRITE"""

import asyncio
import time
from datetime import UTC, datetime
from secrets import randbelow, token_urlsafe
from uuid import uuid4

import asyncpg
import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from test_workspace import API, login, repository, verify_social
from test_workspace import workspace as web_fixture

from crowdians_api.application.retention import purge_expired
from crowdians_api.bootstrap.settings import load_settings
from crowdians_api.presentation import auth, email_auth, security_audit
from crowdians_api.security_report import report

workspace = web_fixture


@pytest.fixture
def audit(workspace, postgres_url):
    assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")

    def query(statement="SELECT * FROM security_events ORDER BY created_at", *args):
        async def execute():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                return await db.fetch(statement, *args)
            finally:
                await db.close()

        return asyncio.run(execute())

    query("TRUNCATE security_events")
    return query


def test_web_reads_and_denials_are_pseudonymous_and_scoped(workspace, audit):
    repo = repository(workspace)
    created = workspace.post(
        repo + "/documents",
        json={
            "title": "private note",
            "markdown": "sensitive text",
            "type": "question",
        },
    )
    assert created.status_code == 201
    document_id = created.json()["document_id"]
    url = API + "/documents/" + document_id
    for path in ("/users/me", "/users/me/profile", "/search?q=private"):
        assert workspace.get(API + path).status_code == 200
    assert workspace.get(url).status_code == 200
    assert workspace.get(url + "/revisions").status_code == 200
    first = audit()
    assert [row["operation"] for row in first] == [
        "signup",
        "account",
        "profile",
        "search",
        "document",
        "history",
    ]
    assert all(row["kind"] == "read" for row in first[1:])
    assert len({row["actor_tag"] for row in first}) == 1
    assert len({row["session_tag"] for row in first}) == 1
    assert first[-1]["target_tag"] == first[-2]["target_tag"]
    assert (
        len({first[-1][key] for key in ("actor_tag", "session_tag", "target_tag")}) == 3
    )
    assert all(
        len(first[-1][key]) == 16 for key in ("actor_tag", "session_tag", "target_tag")
    )
    assert set(first[0].keys()) == {
        "id",
        "created_at",
        "kind",
        "operation",
        "status",
        "actor_tag",
        "session_tag",
        "target_tag",
    }
    assert all(
        value not in str(first)
        for value in (document_id, "private", "sensitive text", "2000-02-29")
    )
    identity = login(workspace)
    assert workspace.get(url).status_code == 404
    denied = audit()[-1]
    assert denied["kind"] == "denied" and denied["status"] == 404
    assert denied["actor_tag"] != first[-1]["actor_tag"]
    assert denied["target_tag"] == first[-1]["target_tag"]
    verify_social(workspace, identity)
    assert workspace.post(API + "/auth/logout-all").status_code == 204
    assert audit()[-1]["operation"] == "logout_all"


def test_auth_failures_use_normalized_tags_and_exclude_normal_expiry(
    workspace, audit, monkeypatch
):
    email = f"{uuid4()}@example.org"
    for address in (email, email.upper()):
        response = workspace.post(
            API + "/auth/email/login",
            json={"email": address, "password": token_urlsafe(20)},
        )
        assert response.status_code == 401

    async def limited(*args):
        raise HTTPException(429, "rate_limited")

    monkeypatch.setattr(email_auth, "throttle", limited)
    response = workspace.post(
        API + "/auth/email/login",
        json={"email": f"{uuid4()}@example.org", "password": token_urlsafe(20)},
    )
    assert response.status_code == 429
    failed = audit()
    assert [row["status"] for row in failed] == [401, 401, 429]
    assert all(row["kind"] == "auth_failure" for row in failed)
    assert failed[0]["actor_tag"] == failed[1]["actor_tag"] != failed[2]["actor_tag"]
    assert email not in str(failed)
    login(workspace)

    def expired(*args, **kwargs):
        raise auth.jwt.ExpiredSignatureError()

    monkeypatch.setattr(auth.jwt, "decode", expired)
    assert workspace.get(API + "/users/me").status_code == 401
    assert len(audit()) == 4  # Only the new session, no extra failure.


def test_only_confirmed_reuse_is_a_replay_event(workspace, audit):
    login(workspace)
    refresh = API + "/auth/refresh"
    previous = {"Cookie": "refreshToken=" + workspace.cookies["refreshToken"]}
    assert workspace.post(refresh).status_code == 204
    assert workspace.post(refresh, headers=previous).status_code == 204
    assert workspace.post(refresh).status_code == 204
    assert workspace.post(refresh, headers=previous).status_code == 401
    assert workspace.post(refresh, headers=previous).status_code == 401
    assert workspace.get(API + "/users/me").status_code == 401
    rows = audit()
    assert [row["kind"] for row in rows] == [
        "session",
        "session",
        "session",
        "session",
        "refresh_reuse",
        "auth_failure",
        "auth_failure",
    ]
    assert rows[4]["session_tag"] == rows[0]["session_tag"]
    assert rows[4]["actor_tag"] == rows[0]["actor_tag"]
    assert rows[4]["status"] == 401


def test_failed_audit_cannot_undo_revocation_or_print_payload(
    workspace, audit, monkeypatch, capsys
):
    login(workspace)
    refresh = API + "/auth/refresh"
    previous = {"Cookie": "refreshToken=" + workspace.cookies["refreshToken"]}
    assert workspace.post(refresh).status_code == 204
    assert workspace.post(refresh).status_code == 204

    def unavailable(*args):
        raise RuntimeError("database details must stay private")

    monkeypatch.setattr(security_audit, "insert", unavailable)
    capsys.readouterr()
    assert workspace.post(refresh, headers=previous).status_code == 401
    assert workspace.get(API + "/users/me").status_code == 401
    assert capsys.readouterr().err.splitlines() == [
        "security_audit:refresh_reuse_write_failed",
        "security_audit:write_failed",
    ]


def test_report_counts_sliding_peaks_across_polls_and_replays_once(audit, postgres_url):
    since = int(time.time()) - 60
    for kind, actor, seconds, count in [
        ("read", b"a", -280, 119),
        ("read", b"a", 10, 1),
        ("read", b"b", 10, 40),
        ("read", b"a", -300, 8),
        ("denied", b"a", 10, 40),
        ("auth_failure", b"c", -100, 7),
        ("auth_failure", b"c", 11, 1),
        ("auth_failure", None, 12, 22),
        ("refresh_reuse", b"d", -1, 2),
        ("refresh_reuse", b"d", 0, 1),
    ]:
        audit(
            """INSERT INTO security_events (id, created_at, kind, actor_tag, operation, status)
               SELECT gen_random_uuid(), to_timestamp($1), $2, $3, 'fixture', 200
               FROM generate_series(1, $4::integer)""",
            since + seconds,
            kind,
            actor,
            count,
        )

    async def check():
        engine = create_async_engine(postgres_url, hide_parameters=True)
        try:
            counts = await report(engine, since)
            assert counts == {
                "until": counts["until"],
                "reads": 120,
                "attempts": 8,
                "failures": 30,
                "reuses": 1,
            }
            assert (await report(engine, counts["until"]))["reuses"] == 0
            assert (await report(engine, 0))["reuses"] == 3
        finally:
            await engine.dispose()

    asyncio.run(check())


def test_security_events_expire_after_three_calendar_months(audit, postgres_url):
    audit("""INSERT INTO security_events (id, created_at, kind, operation, status)
             VALUES (gen_random_uuid(), '2024-11-30 12:00:00+00', 'read', 'profile', 200),
                    (gen_random_uuid(), '2024-11-30 12:00:01+00', 'session', 'signup', 200)""")

    async def cleanup():
        engine = create_async_engine(postgres_url, hide_parameters=True)
        try:
            async with AsyncSession(engine) as db, db.begin():
                await purge_expired(db, datetime(2025, 2, 28, 12, tzinfo=UTC))
        finally:
            await engine.dispose()

    asyncio.run(cleanup())
    assert [row["kind"] for row in audit()] == ["session"]


def test_revoked_cookie_links_only_to_the_original_session(workspace, audit):
    identity = login(workspace)
    verify_social(workspace, identity)
    proof = audit()[-1]
    assert proof["operation"] == "social_reauth"
    cookie = {"Cookie": "accessToken=" + workspace.cookies["accessToken"]}
    assert workspace.post(API + "/auth/logout-all").status_code == 204
    assert workspace.get(API + "/users/me", headers=cookie).status_code == 401
    rows = audit()
    assert rows[-1]["kind"] == "auth_failure"
    assert rows[-1]["session_tag"] == proof["session_tag"] is not None
    assert proof["session_tag"] != rows[0]["session_tag"]
    assert rows[-1]["actor_tag"] is None


def test_verification_distinguishes_lockout_expiry_and_success(workspace, audit):
    email = f"{uuid4()}@example.org"
    purpose = "password-reset"
    code = f"{randbelow(1_000_000):06d}"
    digest = email_auth.challenge_hash(load_settings(), email, purpose, code)
    audit(
        """INSERT INTO email_accounts (email, purpose, challenge_hash, attempts, expires_at)
           VALUES ($1, $2, $3, 5, now() + interval '1 minute')""",
        email,
        purpose,
        digest,
    )
    url = API + "/auth/email/verify"
    body = {"email": email, "purpose": purpose, "code": code}
    assert workspace.post(url, json=body).status_code == 422
    audit(
        "UPDATE email_accounts SET expires_at = now() - interval '1 minute' WHERE email = $1",
        email,
    )
    assert workspace.post(url, json=body).status_code == 422
    audit(
        "UPDATE email_accounts SET attempts = 0, expires_at = now() + interval '1 minute' WHERE email = $1",
        email,
    )
    assert workspace.post(url, json=body).status_code == 200
    rows = audit()
    assert [(row["kind"], row["status"]) for row in rows] == [
        ("auth_failure", 422),
        ("verification", 200),
    ]
    assert rows[0]["actor_tag"] == rows[1]["actor_tag"] is not None
    assert all(row["session_tag"] is None for row in rows)


def test_quiet_polls_keep_current_bursts_without_counting_connection_polls(
    audit, postgres_url
):
    audit("""INSERT INTO security_events (id, created_at, kind, actor_tag, operation, status)
             SELECT gen_random_uuid(), now() - interval '160 seconds', kind, decode('aa','hex'), op, status
             FROM (VALUES ('read', 'document', 120, 200), ('read', 'connections', 100, 200),
                          ('auth_failure', 'email_login', 8, 401)) AS data(kind, op, n, status),
                  generate_series(1, n)""")

    def counts(seconds_ago):
        async def check():
            engine = create_async_engine(postgres_url, hide_parameters=True)
            try:
                return await report(engine, int(time.time()) - seconds_ago)
            finally:
                await engine.dispose()

        return asyncio.run(check())

    for age in (180, 120, 60):
        result = counts(age)
        assert result["reads"] == 120
        assert result["attempts"] == result["failures"] == 8
    audit("""INSERT INTO security_events (id, created_at, kind, actor_tag, operation, status)
             VALUES (gen_random_uuid(), now() - interval '10 seconds', 'read', decode('aa','hex'), 'profile', 200)""")
    assert counts(60)["reads"] == 121
    audit("UPDATE security_events SET created_at = created_at - interval '3 minutes'")
    result = counts(60)
    assert result["reads"] == 1 and result["attempts"] == result["failures"] == 0
