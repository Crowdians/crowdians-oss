"""PYTEST_DONT_REWRITE"""

import asyncio
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from secrets import token_urlsafe
from threading import Event
from uuid import uuid4

import asyncpg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from test_workspace import API, PROFILE, verify_social
from test_workspace import workspace as web_fixture

from crowdians_api.infrastructure import mail
from crowdians_api.main import create_app
from crowdians_api.presentation import auth
from crowdians_api.presentation.email_auth import hasher
from crowdians_api.presentation.pending import token_digest

workspace = web_fixture
ME = API + "/users/me"
SESSIONS = ME + "/sessions"
NOTICE = ME + "/session-notice"
REFRESH = API + "/auth/refresh"
PROOF = API + "/auth/reauth"


@pytest.fixture
def sql(postgres_url):
    assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")

    def run(query, *args):
        async def execute():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                return await db.fetch(query, *args)
            finally:
                await db.close()

        return asyncio.run(execute())

    return run


def device(browser="Safari"):
    return {
        "X-Web-Device": token_urlsafe(32),
        "X-Web-Browser": browser,
        "X-Web-Platform": "macOS",
    }


def sign_in(client, headers, identity=None):
    client.cookies.clear()
    identity = identity or {"provider": "google", "subject": str(uuid4())}
    response = client.post(API + "/auth/login", json=identity, headers=headers)
    assert response.status_code == 200
    if response.json().get("onboarding_required"):
        response = client.post(
            API + "/auth/onboarding/complete", json=PROFILE, headers=headers
        )
        assert response.status_code == 200
    return identity, response.json()["id"]


def select_browser(client, cookies):
    client.cookies.clear()
    for name, value in cookies.items():
        client.cookies.set(
            name, value, domain="testserver.local",
            path="/api/v1/auth" if name == "refreshToken" else "/",
        )


def test_own_sessions_only_and_revoke_remote_access_and_refresh(workspace, sql):
    first = device()
    identity, owner = sign_in(workspace, first)
    saved = dict(workspace.cookies)
    sign_in(workspace, device("Firefox"), identity)
    other = dict(workspace.cookies)
    assert workspace.get(NOTICE).json() is None
    select_browser(workspace, saved)
    listing = workspace.get(SESSIONS)
    assert "no-store" in listing.headers["cache-control"]
    current, remote = listing.json()
    assert current["current"] and not remote["current"]
    assert current["browser"] == "Safari" and remote["browser"] == "Firefox"
    assert workspace.get(NOTICE).json()["id"] == remote["id"]
    assert set(current) == {
        "id",
        "current",
        "browser",
        "platform",
        "created_at",
        "last_active_at",
    }
    internal = sql("SELECT id FROM web_sessions WHERE user_id = $1", owner)
    assert all(str(row["id"]) not in listing.text for row in internal)
    assert first["X-Web-Device"] not in listing.text
    target = SESSIONS + "/" + remote["id"]
    assert workspace.delete(target).status_code == 403
    assert workspace.post(API + "/auth/logout-all").status_code == 403
    verify_social(workspace, identity)
    assert workspace.delete(SESSIONS + "/" + current["id"]).status_code == 404
    saved = dict(workspace.cookies)
    stranger, _ = sign_in(workspace, device())
    verify_social(workspace, stranger)
    assert workspace.delete(target).status_code == 404
    assert (
        workspace.post(NOTICE + "/" + remote["id"] + "/acknowledge").status_code == 404
    )
    select_browser(workspace, saved)
    assert workspace.delete(target).status_code == 204
    assert len(workspace.get(SESSIONS).json()) == 1
    assert workspace.get(NOTICE).json() is None
    select_browser(workspace, other)
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401


def test_browser_recognition_and_notice_acknowledgement(workspace):
    original = device()
    identity, _ = sign_in(workspace, original)
    initial = dict(workspace.cookies)
    sign_in(workspace, original, identity)
    select_browser(workspace, initial)
    assert workspace.get(NOTICE).json() is None
    sign_in(workspace, device("Unknown browser with version"), identity)
    item = workspace.get(SESSIONS).json()[0]
    assert item["browser"] is None
    ack = NOTICE + "/" + item["id"] + "/acknowledge"
    assert workspace.post(ack).status_code == 404
    select_browser(workspace, initial)
    notice = workspace.get(NOTICE)
    assert "no-store" in notice.headers["cache-control"]
    assert set(notice.json()) == {
        "id",
        "current",
        "browser",
        "platform",
        "created_at",
        "last_active_at",
    }
    assert notice.json()["id"] == item["id"]
    assert workspace.post(ack).status_code == 204
    assert workspace.get(NOTICE).json() is None
    assert len(workspace.get(SESSIONS).json()) == 3


def test_refresh_does_not_extend_the_absolute_session_deadline(workspace, sql):
    _, owner = sign_in(workspace, device())
    lookup = "SELECT expires_at, last_active_at FROM web_sessions WHERE user_id = $1"
    initial = sql(lookup, owner)[0]
    assert initial["expires_at"] - initial["last_active_at"] == timedelta(days=30)
    assert workspace.post(REFRESH).status_code == 204
    assert sql(lookup, owner)[0]["expires_at"] == initial["expires_at"]

    # Keep the session active so only the absolute deadline can end it.
    sql(
        "UPDATE web_sessions SET expires_at = now(), last_active_at = now() "
        "WHERE user_id = $1",
        owner,
    )
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401


def test_idle_timeout_on_access_and_refresh_without_passive_extension(workspace, sql):
    _, owner = sign_in(workspace, device())
    sql(
        "UPDATE web_sessions SET last_active_at = now() - interval '23 hours' WHERE user_id = $1",
        owner,
    )
    active = "SELECT last_active_at FROM web_sessions WHERE user_id = $1"
    previous = sql(active, owner)[0][0]
    assert workspace.get(NOTICE).status_code == 200
    assert workspace.get(API + "/connections").status_code == 200
    assert workspace.post(REFRESH).status_code == 204
    assert sql(active, owner)[0][0] == previous
    assert workspace.get(ME + "/profile").status_code == 200
    assert sql(active, owner)[0][0] > previous
    sql(
        "UPDATE web_sessions SET last_active_at = now() - interval '24 hours' WHERE user_id = $1",
        owner,
    )
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401


def test_expired_proof_blocks_destructive_actions_without_mutation(workspace, sql):
    _, owner = sign_in(workspace, device())
    repo = (
        API
        + "/repositories/"
        + workspace.post(API + "/repositories", json={"name": "kept"}).json()["id"]
    )
    sql(
        "UPDATE web_sessions SET verified_at = now() - interval '10 minutes' WHERE user_id = $1",
        owner,
    )
    assert workspace.post(REFRESH).status_code == 204
    for url in (
        ME,
        ME + "/deleted-content",
        repo,
        repo + "/deleted-documents/" + str(uuid4()),
    ):
        result = workspace.delete(url)
        assert result.status_code == 403
        assert result.json()["error"]["code"] == "reauthentication_required"
    assert workspace.get(repo).status_code == 200
    assert workspace.get(ME).status_code == 200


def test_social_proof_bound_to_session_owner_and_state(workspace, sql):
    identity, owner = sign_in(workspace, device())
    first = dict(workspace.cookies)
    sign_in(workspace, device(), identity)
    other = dict(workspace.cookies)
    sql("UPDATE web_sessions SET verified_at = NULL WHERE user_id = $1", owner)

    def start():
        response = workspace.post(PROOF + "/start", json={"provider": "google"})
        assert response.status_code == 200
        return response.json()["state"]

    def verify(state, subject=identity["subject"]):
        return workspace.post(
            PROOF + "/complete", json={**identity, "state": state, "subject": subject}
        ).status_code

    assert workspace.post(PROOF + "/start", json={"provider": "x"}).status_code == 403
    bad = start()
    assert verify(bad, str(uuid4())) == 403
    assert verify(bad) == 403
    stale = start()
    sql("UPDATE web_sessions SET reauth_until = now() WHERE user_id = $1", owner)
    assert verify(stale) == 403
    state = start()
    select_browser(workspace, first)
    assert verify(state) == 403
    select_browser(workspace, other)
    assert verify(state) == 204
    assert verify(state) == 403
    assert workspace.delete(ME + "/deleted-content").status_code == 428
    select_browser(workspace, first)
    assert workspace.delete(ME).status_code == 403
    assert workspace.get(ME).status_code == 200


def attach_email(workspace, sql):
    _, owner = sign_in(workspace, device())
    email, password = f"{uuid4()}@example.org", token_urlsafe(20)
    sql(
        """INSERT INTO email_accounts(email, user_id, password_hash, attempts)
           VALUES ($1, $2, $3, 0)""",
        email,
        owner,
        hasher.hash(password),
    )
    return owner, email, password


@pytest.mark.parametrize("refresh_only", [False, True])
def test_relogin_retires_only_the_presented_session(workspace, refresh_only):
    identity, _ = sign_in(workspace, device())
    elsewhere = dict(workspace.cookies)
    marker = device("Chrome")
    sign_in(workspace, marker, identity)
    previous = dict(workspace.cookies)
    if refresh_only:
        workspace.cookies.delete("accessToken")
    login = workspace.post(API + "/auth/login", json=identity, headers=marker)
    assert login.status_code == 200
    assert len(workspace.get(SESSIONS).json()) == 2
    assert workspace.get(ME).status_code == 200
    select_browser(workspace, previous)
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401
    select_browser(workspace, elsewhere)
    assert workspace.get(ME).status_code == 200
    assert workspace.post(REFRESH).status_code == 204


def test_relogin_after_lost_refresh_response_retires_the_old_session(workspace):
    marker = device()
    identity, _ = sign_in(workspace, marker)
    previous = workspace.cookies["refreshToken"]
    assert workspace.post(REFRESH).status_code == 204
    rotated = dict(workspace.cookies)
    select_browser(workspace, {"refreshToken": previous})
    response = workspace.post(API + "/auth/login", json=identity, headers=marker)
    assert response.status_code == 200
    assert len(workspace.get(SESSIONS).json()) == 1
    select_browser(workspace, rotated)
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401


def test_logout_all_waits_for_in_flight_relogin(workspace, sql, monkeypatch):
    identity, _ = sign_in(workspace, device())
    verify_social(workspace, identity)
    retired, resume = Event(), Event()
    retire = auth.retire_browser_session
    login_pid = None

    async def hold_after_retirement(db, settings, request):
        nonlocal login_pid
        await retire(db, settings, request)
        login_pid = await db.scalar(text("SELECT pg_backend_pid()"))
        retired.set()
        assert await asyncio.to_thread(resume.wait, 10)

    with (
        TestClient(
            create_app(),
            base_url="https://testserver",
            headers={"X-Internal-Auth": os.environ["INTERNAL_AUTH_EXCHANGE_SECRET"]},
        ) as other,
        ThreadPoolExecutor(2) as pool,
    ):
        marker = device("Chrome")
        sign_in(other, marker, identity)
        monkeypatch.setattr(auth, "retire_browser_session", hold_after_retirement)
        login = pool.submit(
            other.post, API + "/auth/login", json=identity, headers=marker
        )
        try:
            assert retired.wait(5)
            logout = pool.submit(workspace.post, API + "/auth/logout-all")
            deadline = time.monotonic() + 5
            while not sql(
                "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() "
                "AND $1 = ANY(pg_blocking_pids(pid))",
                login_pid,
            ):
                assert not logout.done() and time.monotonic() < deadline
                time.sleep(0.01)
        finally:
            resume.set()
        assert login.result(timeout=5).status_code == 200
        assert logout.result(timeout=5).status_code == 204
        assert other.get(ME).status_code == 401
        assert other.post(REFRESH).status_code == 401


def test_password_proof_replaces_credentials_without_extending_deadline(workspace, sql):
    owner, _, password = attach_email(workspace, sql)
    before = dict(workspace.cookies)
    lookup = "SELECT id, handle, expires_at, created_at FROM web_sessions WHERE user_id = $1"
    original = sql(lookup, owner)[0]
    path = API + "/auth/email/reauthenticate"
    assert workspace.post(path, json={"password": password}).status_code == 204
    current = dict(workspace.cookies)
    assert all(current[k] != before[k] for k in ("accessToken", "refreshToken"))
    updated = sql(lookup, owner)[0]
    assert updated["id"] != original["id"]
    for key in ("handle", "expires_at", "created_at"):
        assert updated[key] == original[key]
    select_browser(workspace, before)
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401
    select_browser(workspace, current)
    assert workspace.get(ME).status_code == 200
    sql(
        "UPDATE web_sessions SET verified_at = now() - interval '10 minutes' "
        "WHERE user_id = $1", owner,
    )
    assert workspace.post(API + "/auth/logout-all").status_code == 403
    assert workspace.post(REFRESH).status_code == 204


def test_social_proof_is_separate_from_login_and_expires_for_remote_logout(workspace, sql):
    identity, owner = sign_in(workspace, device())
    target = SESSIONS + "/" + workspace.get(SESSIONS).json()[0]["id"]
    sign_in(workspace, device("Chrome"), identity)
    before = dict(workspace.cookies)
    verify_social(workspace, identity)
    after = dict(workspace.cookies)
    assert all(after[k] != before[k] for k in ("accessToken", "refreshToken"))
    select_browser(workspace, before)
    assert workspace.get(ME).status_code == 401
    assert workspace.post(REFRESH).status_code == 401
    select_browser(workspace, after)
    sql(
        "UPDATE web_sessions SET verified_at = now() - interval '10 minutes' "
        "WHERE user_id = $1", owner,
    )
    denied = workspace.delete(target)
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "reauthentication_required"
    assert len(workspace.get(SESSIONS).json()) == 2
    verify_social(workspace, identity)
    assert len(workspace.get(SESSIONS).json()) == 2
    assert workspace.delete(target).status_code == 204
    assert workspace.post(API + "/auth/logout-all").status_code == 204


def test_password_proof_is_checked_and_throttled(workspace, sql):
    owner, _, password = attach_email(workspace, sql)
    url = API + "/auth/email/reauthenticate"
    sql("UPDATE web_sessions SET verified_at = NULL WHERE user_id = $1", owner)
    assert workspace.post(url, json={"password": token_urlsafe(20)}).status_code == 403
    assert workspace.delete(ME).status_code == 403
    assert workspace.post(url, json={"password": password}).status_code == 204
    assert workspace.get(ME).status_code == 200
    assert workspace.delete(ME + "/deleted-content").status_code == 428
    for _ in range(3):
        assert (
            workspace.post(url, json={"password": token_urlsafe(20)}).status_code == 403
        )
    assert workspace.post(url, json={"password": password}).status_code == 429


def test_signin_mail_only_for_new_browser_with_no_real_delivery(
    workspace, sql, monkeypatch
):
    _, email, password = attach_email(workspace, sql)
    messages = []

    async def capture(settings, to, content):
        assert to == email
        messages.append(content)
        raise mail.DeliveryUnavailable

    monkeypatch.setattr(mail, "_deliver", capture)
    monkeypatch.setenv("EMAIL_DELIVERY_ENABLED", "true")
    marker = {**device(), "X-Web-Locale": "en"}
    with TestClient(
        create_app(),
        base_url="https://testserver",
        headers={"X-Internal-Auth": os.environ["INTERNAL_AUTH_EXCHANGE_SECRET"]},
    ) as other:
        for _ in range(2):
            response = other.post(
                API + "/auth/email/login",
                json={"email": email, "password": password},
                headers=marker,
            )
            assert response.status_code == 200
            assert other.get(ME).status_code == 200
    assert len(messages) == 1
    assert "New browser" in messages[0]["subject"] and "Safari" in messages[0]["text"]
    assert all(
        value not in str(messages)
        for value in (email, password, marker["X-Web-Device"])
    )
    assert workspace.get(NOTICE).json()["browser"] == "Safari"


def test_only_preexisting_browser_can_clear_earlier_alert_even_after_revoke(workspace):
    trusted = device()
    identity, _ = sign_in(workspace, trusted)
    first = device("Firefox")
    sign_in(workspace, first, identity)
    first_id = workspace.get(SESSIONS).json()[0]["id"]
    first_cookies = dict(workspace.cookies)
    sign_in(workspace, device("Chrome"), identity)
    late = dict(workspace.cookies)
    second_id = workspace.get(SESSIONS).json()[0]["id"]
    assert workspace.get(NOTICE).json() is None
    assert workspace.post(f"{NOTICE}/{first_id}/acknowledge").status_code == 404
    select_browser(workspace, first_cookies)
    assert workspace.post(f"{NOTICE}/{second_id}/acknowledge").status_code == 204
    select_browser(workspace, late)
    verify_social(workspace, identity)
    assert workspace.delete(f"{SESSIONS}/{first_id}").status_code == 204
    # The original browser can still review the first event after signing in again.
    sign_in(workspace, trusted, identity)
    assert workspace.get(NOTICE).json()["id"] == first_id
    assert workspace.post(f"{NOTICE}/{first_id}/acknowledge").status_code == 204
    assert workspace.get(NOTICE).json() is None


def test_remote_logout_forgets_browser_without_ending_its_other_sessions(workspace):
    identity, _ = sign_in(workspace, device())
    trusted = dict(workspace.cookies)
    foreign = device("Chrome")
    sign_in(workspace, foreign, identity)
    original = workspace.get(SESSIONS).json()[0]["id"]
    sign_in(workspace, foreign, identity)
    another = dict(workspace.cookies)
    select_browser(workspace, trusted)
    verify_social(workspace, identity)
    trusted = dict(workspace.cookies)
    assert workspace.delete(f"{SESSIONS}/{original}").status_code == 204
    assert workspace.get(NOTICE).json() is None
    select_browser(workspace, another)
    assert workspace.get(ME).status_code == 200
    sign_in(workspace, foreign, identity)
    new_id = workspace.get(SESSIONS).json()[0]["id"]
    select_browser(workspace, trusted)
    assert workspace.get(NOTICE).json()["id"] == new_id


def test_ending_duplicate_session_keeps_current_browser_recognized(
    workspace, sql, monkeypatch
):
    _, email, password = attach_email(workspace, sql)
    marker = device("Chrome")
    deliveries = []

    async def capture(settings, to, content):
        assert to == email
        deliveries.append(1)

    monkeypatch.setattr(mail, "_deliver", capture)
    monkeypatch.setenv("EMAIL_DELIVERY_ENABLED", "true")
    with TestClient(
        create_app(),
        base_url="https://testserver",
        headers={"X-Internal-Auth": os.environ["INTERNAL_AUTH_EXCHANGE_SECRET"]},
    ) as browser:

        def login_again():
            browser.cookies.clear()
            response = browser.post(
                API + "/auth/email/login",
                headers=marker,
                json={"email": email, "password": password},
            )
            assert response.status_code == 200

        login_again()
        first = dict(browser.cookies)
        original = workspace.get(NOTICE).json()["id"]
        assert workspace.post(f"{NOTICE}/{original}/acknowledge").status_code == 204
        login_again()
        proof = browser.post(API + "/auth/email/reauthenticate", json={"password": password})
        assert proof.status_code == 204
        assert browser.delete(f"{SESSIONS}/{original}").status_code == 204
        assert browser.get(ME).status_code == 200
        select_browser(browser, first)
        assert browser.get(ME).status_code == 401
        login_again()
        assert workspace.get(NOTICE).json() is None
        assert len(deliveries) == 1


def test_passive_access_check_and_idle_expiration_are_distinct_from_revocation(
    workspace, sql
):
    identity, owner = sign_in(workspace, device())
    original = dict(workspace.cookies)
    sql(
        "UPDATE web_sessions SET last_active_at = now() - interval '22 hours' WHERE user_id = $1",
        owner,
    )
    active = "SELECT last_active_at FROM web_sessions WHERE user_id = $1"
    previous = sql(active, owner)[0][0]
    assert workspace.get(ME, headers={"X-Web-Session-Check": "1"}).status_code == 200
    assert sql(active, owner)[0][0] == previous
    sql(
        "UPDATE web_sessions SET last_active_at = now() - interval '25 hours' WHERE user_id = $1",
        owner,
    )
    response = workspace.post(REFRESH)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "idle_session"
    assert (
        sql("SELECT count(*) FROM security_events WHERE operation='idle_timeout'")[0][0]
        >= 1
    )
    sign_in(workspace, device(), identity)
    sql("UPDATE web_sessions SET revoked_at = now() WHERE user_id = $1", owner)
    select_browser(workspace, original)
    response = workspace.post(REFRESH)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_refresh"


def test_notice_mail_budget_is_separate_and_never_blocks_signin(
    workspace, sql, monkeypatch
):
    identity, owner = sign_in(workspace, device())
    email, password = f"{uuid4()}@example.org", token_urlsafe(20)
    sql(
        """INSERT INTO email_accounts(email, user_id, password_hash, attempts)
           VALUES ($1, $2, $3, 0)""",
        email,
        owner,
        hasher.hash(password),
    )
    attempts = []

    async def capture(settings, to, content):
        assert to == email
        attempts.append(1)

    monkeypatch.setattr(mail, "_deliver", capture)
    monkeypatch.setenv("EMAIL_DELIVERY_ENABLED", "true")
    with TestClient(
        create_app(),
        base_url="https://testserver",
        headers={"X-Internal-Auth": os.environ["INTERNAL_AUTH_EXCHANGE_SECRET"]},
    ) as other:
        # Both sign-in methods use the same verified address and separate mail budget.
        sign_in(other, device(), identity)
        for _ in range(5):
            other.cookies.clear()
            result = other.post(
                API + "/auth/email/login",
                headers=device(),
                json={"email": email, "password": password},
            )
            assert result.status_code == 200
        latest = other.get(SESSIONS).json()[0]["id"]
    assert len(attempts) == 5
    assert workspace.get(NOTICE).json()["id"] == latest

    assert not sql(
        "SELECT 1 FROM email_request_limits WHERE key = $1",
        token_digest(f"mail:{email}"),
    )
