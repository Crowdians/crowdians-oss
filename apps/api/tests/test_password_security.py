"""PYTEST_DONT_REWRITE"""

import asyncio
import os
import time
from concurrent.futures import ThreadPoolExecutor
from secrets import token_hex
from threading import Event
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from test_device import EXCHANGE, make_code
from test_loopback import BASE, begin
from test_web_security import sql as database_fixture
from test_workspace import API, complete
from test_workspace import workspace as web_fixture

from crowdians_api.domain.password_policy import password_blocked
from crowdians_api.infrastructure import mail, password_blocklist
from crowdians_api.main import create_app
from crowdians_api.presentation import email_auth, web_security
from crowdians_api.presentation.email_auth import hasher

workspace = web_fixture
sql = database_fixture
AUTH = API + "/auth/email"


@pytest.fixture
def inbox(monkeypatch, workspace):
    # The module shares a database and client. Keep IP quotas local to each test.
    monkeypatch.setitem(workspace.headers, "X-Client-IP", f"fd00::{token_hex(2)}:{token_hex(2)}")
    delivered = []

    async def capture(settings, email, purpose, code, *, locale):
        delivered.append((purpose, code))

    monkeypatch.setattr(mail, "send_code", capture)
    return delivered


def register(client, inbox):
    client.cookies.clear()
    account = {"email": f"{uuid4()}@example.org", "password": token_hex(16)}
    assert client.post(AUTH + "/signup", json=account).status_code == 200
    assert (
        client.post(
            AUTH + "/verify",
            json={"email": account["email"], "purpose": "signup", "code": inbox[-1][1]},
        ).status_code
        == 200
    )
    complete(client)
    return account


def assert_blocked(response):
    assert response.status_code == 422
    assert response.json() == {
        "error": {"code": "password_blocked", "message": "password blocked"}
    }


def test_offline_policy_compares_whole_values():
    entries = password_blocklist.common_passwords()
    assert len(entries) >= 3000
    sequence = "".join(str(i) for i in range(1, 9))
    assert password_blocked(sequence, entries)
    assert password_blocked("  ＣｒＯｗＤｉＡｎＳ.com  ", entries)
    assert password_blocked("크라우디언스" + str(2026), entries)
    assert not password_blocked(f"{token_hex(12)} Crowdians {sequence}", entries)


def test_blocked_signup_does_not_disclose_membership_or_replace_pending_password(
    workspace, inbox, sql
):
    client = workspace
    member = register(client, inbox)
    client.cookies.clear()
    pending = {"email": f"{uuid4()}@example.org", "password": token_hex(16)}
    assert client.post(AUTH + "/signup", json=pending).status_code == 200
    sent = len(inbox)
    other = f"{uuid4()}@example.org"
    for email in (other, member["email"], pending["email"]):
        response = client.post(
            AUTH + "/signup",
            json={"email": email, "password": "Crowdians" + str(2026)},
        )
        assert_blocked(response)
        assert "set-cookie" not in response.headers
    assert len(inbox) == sent
    assert not sql("SELECT 1 FROM email_accounts WHERE email = $1", other)
    verify = {"email": pending["email"], "purpose": "signup", "code": inbox[-1][1]}
    assert client.post(AUTH + "/verify", json=verify).status_code == 200
    complete(client)
    client.cookies.clear()
    assert client.post(AUTH + "/login", json=pending).status_code == 200


def test_blocked_change_requires_current_proof_and_keeps_access(workspace, inbox):
    account = register(workspace, inbox)
    grant = make_code(workspace)
    body = {
        "current_password": token_hex(16),
        "new_password": "".join(str(i) for i in range(1, 9)),
    }
    url = AUTH + "/password/change"
    invalid = workspace.post(url, json=body)
    assert invalid.status_code == 403
    assert invalid.json()["error"]["code"] == "invalid_current_password"
    body["current_password"] = account["password"]
    assert_blocked(workspace.post(url, json=body))
    assert workspace.get(API + "/users/me").status_code == 200
    assert workspace.post(EXCHANGE, json={"code": grant}).status_code == 200
    workspace.cookies.clear()
    assert workspace.post(AUTH + "/login", json=account).status_code == 200


def test_blocked_reset_preserves_proof_for_retry(workspace, inbox):
    account = register(workspace, inbox)
    address = {"email": account["email"]}
    url = AUTH + "/password-reset/confirm"
    rejected = {"password": "Crowdians" + str(2026)}
    assert workspace.post(url, json=rejected).status_code == 401
    request = workspace.post(AUTH + "/password-reset/request", json=address)
    assert request.status_code == 200
    verify = {**address, "purpose": "password-reset", "code": inbox[-1][1]}
    assert workspace.post(AUTH + "/verify", json=verify).status_code == 200
    assert_blocked(workspace.post(url, json=rejected))
    assert workspace.get(API + "/users/me").status_code == 200
    valid = {"password": token_hex(128)}
    assert workspace.post(url, json=valid).status_code == 204
    assert workspace.post(url, json=valid).status_code == 401
    assert workspace.post(AUTH + "/login", json={**address, **valid}).status_code == 200


def test_legacy_password_is_valid_for_login_and_proof(workspace, inbox, sql):
    account = register(workspace, inbox)
    legacy = "Crowdians" + str(2026)
    sql(
        "UPDATE email_accounts SET password_hash = $1 WHERE email = $2",
        hasher.hash(legacy),
        account["email"],
    )
    workspace.cookies.clear()
    account["password"] = legacy
    assert workspace.post(AUTH + "/login", json=account).status_code == 200
    proof = workspace.post(AUTH + "/reauthenticate", json={"password": legacy})
    assert proof.status_code == 204
    for length in (7, 257):
        rejected = workspace.post(
            AUTH + "/password/change",
            json={"current_password": legacy, "new_password": token_hex(130)[:length]},
        )
        assert rejected.status_code == 422
        assert rejected.json()["error"]["code"] == "invalid_request"
    valid = {"current_password": legacy, "new_password": "한글" + token_hex(3)}
    assert workspace.post(AUTH + "/password/change", json=valid).status_code == 204


@pytest.mark.parametrize("missing", [True, False])
def test_unavailable_blocklist_stops_new_passwords_only(
    workspace, inbox, tmp_path, monkeypatch, missing
):
    account = register(workspace, inbox)
    table = tmp_path / "offline.bin"
    if not missing:
        table.write_bytes(b"incomplete")
    monkeypatch.setattr(password_blocklist, "_TABLE", table)
    password_blocklist.common_passwords.cache_clear()
    workspace.cookies.clear()
    assert workspace.post(AUTH + "/login", json=account).status_code == 200
    body = {"email": f"{uuid4()}@example.org", "password": token_hex(16)}
    rejected = workspace.post(AUTH + "/signup", json=body)
    assert rejected.status_code == 503
    assert rejected.json()["error"]["code"] == "password_policy_unavailable"
    assert len(inbox) == 1


@pytest.mark.parametrize("change_first", [True, False])
@pytest.mark.parametrize("all_devices", [True, False])
def test_password_change_and_logout_serialize_before_locking_sessions(
    workspace, inbox, sql, monkeypatch, change_first, all_devices
):
    account = register(workspace, inbox)
    pending = make_code(workspace)
    new = token_hex(16)
    locked, resume = Event(), Event()
    lock_current = web_security.current_locked
    first_pid = None

    async def pause_with_session_locked(db, request, user_id):
        nonlocal first_pid
        row = await lock_current(db, request, user_id)
        first_pid = await db.scalar(text("SELECT pg_backend_pid()"))
        locked.set()
        assert await asyncio.to_thread(resume.wait, 10)
        return row

    with (
        TestClient(
            create_app(),
            base_url="https://testserver",
            headers={"X-Internal-Auth": os.environ["INTERNAL_AUTH_EXCHANGE_SECRET"]},
        ) as other,
        ThreadPoolExecutor(2) as pool,
    ):
        assert other.post(AUTH + "/login", json=account).status_code == 200
        proof = other.post(
            AUTH + "/reauthenticate", json={"password": account["password"]}
        )
        assert proof.status_code == 204
        sessions = API + "/users/me/sessions"
        (target,) = [s["id"] for s in other.get(sessions).json() if not s["current"]]

        def change():
            return workspace.post(
                AUTH + "/password/change",
                json={"current_password": account["password"], "new_password": new},
            )

        def logout():
            if all_devices:
                return other.post(API + "/auth/logout-all")
            return other.delete(sessions + "/" + target)

        monkeypatch.setattr(
            email_auth if change_first else web_security,
            "current_locked",
            pause_with_session_locked,
        )
        first = pool.submit(change if change_first else logout)
        try:
            assert locked.wait(5)
            second = pool.submit(logout if change_first else change)
            deadline = time.monotonic() + 5
            while True:
                waiting = sql(
                    "SELECT wait_event FROM pg_stat_activity "
                    "WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))",
                    first_pid,
                )
                if waiting:
                    break
                assert not second.done() and time.monotonic() < deadline
                time.sleep(0.01)
            assert waiting[0]["wait_event"] == "advisory"
        finally:
            resume.set()
        assert first.result(timeout=5).status_code == 204
        assert second.result(timeout=5).status_code == 401
        for client, active in (
            (workspace, change_first),
            (other, not change_first and not all_devices),
        ):
            assert client.get(API + "/users/me").status_code == (200 if active else 401)
            refreshed = client.post(API + "/auth/refresh")
            assert refreshed.status_code == (204 if active else 401)

    saved = sql(
        "SELECT password_hash FROM email_accounts WHERE email = $1", account["email"]
    )
    expected = new if change_first else account["password"]
    assert hasher.verify(saved[0]["password_hash"], expected)
    exchanged = workspace.post(EXCHANGE, json={"code": pending})
    assert exchanged.status_code == (400 if change_first else 200)


def test_password_change_preserves_all_64_characters(workspace, inbox, sql):
    account = register(workspace, inbox)
    password = f" 한{token_hex(30)}글 "
    assert len(password) == 64
    changed = workspace.post(
        AUTH + "/password/change",
        json={"current_password": account["password"], "new_password": password},
    )
    assert changed.status_code == 204
    stored = sql(
        "SELECT password_hash FROM email_accounts WHERE email = $1", account["email"]
    )
    assert hasher.verify(stored[0]["password_hash"], password)
    workspace.cookies.clear()
    assert (
        workspace.post(
            AUTH + "/login", json={"email": account["email"], "password": password}
        ).status_code
        == 200
    )


def test_private_receipt_and_verification_do_not_disclose_membership(workspace, inbox):
    client = workspace
    member = register(client, inbox)
    other = {"email": f"{uuid4()}@example.org", "password": token_hex(16)}
    inbox.clear()

    def submit(path, data):
        return client.post(AUTH + path, json=data)

    for purpose in ("signup", "password-reset"):
        signup = purpose == "signup"
        for credentials in (member, other):
            client.cookies.clear()
            email = credentials["email"]
            body = {"email": email, "purpose": purpose}
            path = "/signup" if signup else "/password-reset/request"
            params = {"email": email}
            if signup:
                params["password"] = token_hex(16)
            result = submit(path, params)
            assert result.status_code == 200
            assert result.headers["cache-control"] == "no-store"
            assert bool(result.cookies.get("signupToken")) == signup
            assert "resetToken" not in result.cookies
            assert result.json()["expires_in_seconds"] == 300
            assert result.json()["resend_in_seconds"] == 60
            assert set(result.json()) == {
                "email",
                "expires_in_seconds",
                "resend_in_seconds",
                "expires_at",
                "resend_at",
            }
            if signup:
                again = submit(path, params)
                assert again.status_code == 200
                assert again.json()["expires_at"] == result.json()["expires_at"]
            resend = submit("/resend", body)
            assert resend.status_code == 429
            assert resend.json()["error"]["code"] == "resend_cooldown"
            wrong = f"{(int(inbox[-1][1]) + 1) % 1000000:06d}" if inbox else "000000"
            response = submit("/verify", {**body, "code": wrong})
            assert response.status_code == 422
            assert response.json()["error"]["code"] == "code_mismatch"
    assert [purpose for purpose, _ in inbox] == ["signup", "password-reset"]
    assert submit("/login", member).status_code == 200


@pytest.mark.parametrize("reset", [True, False])
def test_password_revokes_all_agent_access_and_pending_approvals(
    workspace, inbox, sql, reset
):
    client = workspace
    account = register(client, inbox)
    user = UUID(client.get(API + "/users/me").json()["id"])
    code = make_code(client)
    access = client.post(EXCHANGE, json={"code": code}).json()
    pending = make_code(client)
    request, _, _ = begin(client)
    assert client.post(BASE + "/lookup", json=request).status_code == 200
    assert (
        client.post(
            BASE + "/decision",
            json={**request, "decision": "approve", "scopes": ["documents:read"]},
        ).status_code
        == 200
    )
    repo = client.post(API + "/repositories", json={"name": "private"}).json()["id"]
    url = API + f"/repositories/{repo}"
    mcp = client.post(
        url + "/grants", json={"client_kind": "mcp", "scopes": ["documents:read"]}
    ).json()
    headers = {"Authorization": "Bearer " + mcp["token"]}
    assert client.get(url + "/documents", headers=headers).status_code == 200
    new = token_hex(16)
    if reset:
        address = {"email": account["email"]}
        assert (
            client.post(AUTH + "/password-reset/request", json=address).status_code
            == 200
        )
        assert (
            client.post(
                AUTH + "/verify",
                json={**address, "purpose": "password-reset", "code": inbox[-1][1]},
            ).status_code
            == 200
        )
        assert (
            client.post(
                AUTH + "/password-reset/confirm", json={"password": new}
            ).status_code
            == 204
        )
    else:
        assert (
            client.post(
                AUTH + "/password/change",
                json={"current_password": account["password"], "new_password": new},
            ).status_code
            == 204
        )
    assert client.get(API + "/users/me").status_code == (401 if reset else 200)
    assert client.get(url + "/documents", headers=headers).status_code == 401
    assert client.post(EXCHANGE, json={"code": pending}).status_code in (400, 401)
    assert (
        client.post(
            API + "/cli/refresh", json={"refresh_token": access["refresh_token"]}
        ).status_code
        == 401
    )
    for table in ("device_approvals", "oauth_requests"):
        assert not sql(f"SELECT 1 FROM {table} WHERE user_id=$1", user)
    assert not sql(
        "SELECT 1 FROM client_refresh_tokens t JOIN client_grants g ON t.grant_id=g.id WHERE g.user_id=$1",
        user,
    )
    assert not sql(
        "SELECT 1 FROM client_grants WHERE user_id=$1 AND revoked_at IS NULL", user
    )
    assert (
        client.post(AUTH + "/login", json={**account, "password": new}).status_code
        == 200
    )


@pytest.mark.parametrize("registered", [True, False])
def test_superseded_signup_cookie_cannot_restart_or_consume_attempts(
    workspace, inbox, sql, registered
):
    from crowdians_api.presentation.email_auth import receipt_key

    client = workspace
    address = (
        register(client, inbox)["email"] if registered else f"{uuid4()}@example.org"
    )
    inbox.clear()
    client.cookies.clear()
    body = {"email": address, "password": token_hex(16)}
    proof = {"email": address, "purpose": "signup"}
    key = receipt_key(address, "signup")

    def advance_cooldown():
        sql(
            "UPDATE email_request_limits SET until=until-interval '61 seconds' WHERE key=$1",
            key,
        )

    assert client.post(AUTH + "/signup", json=body).status_code == 200
    previous = client.cookies["signupToken"]
    advance_cooldown()
    assert client.post(AUTH + "/signup", json=body).status_code == 200
    current = client.cookies["signupToken"]
    assert current != previous
    wrong = f"{(int(inbox[-1][1]) + 1) % 1000000:06d}" if inbox else "000000"

    def verify():
        response = client.post(AUTH + "/verify", json={**proof, "code": wrong})
        assert response.status_code == 422
        return response.json()["error"]["code"]

    client.cookies.clear()
    assert verify() == "code_mismatch"
    client.cookies.set("signupToken", previous)
    assert verify() == "code_mismatch"
    assert sql("SELECT count FROM email_request_limits WHERE key=$1", key)[0][0] == 0
    client.cookies.set("signupToken", current)
    for _ in range(5):
        assert verify() == "code_mismatch"
    advance_cooldown()
    client.cookies.set("signupToken", previous)
    assert client.post(AUTH + "/resend", json=proof).status_code == 401
    assert verify() == "code_expired"
    assert len(inbox) == (0 if registered else 2)


def test_last_allowed_signup_can_resume_without_sending_again(workspace, inbox, sql):
    from crowdians_api.presentation.email_auth import token_digest

    client = workspace
    client.cookies.clear()
    email = f"{uuid4()}@example.org"
    sql(
        "INSERT INTO email_request_limits (key, until, count)"
        " VALUES ($1, now()+interval '1 day', 4)",
        token_digest("mail:" + email),
    )
    body = {"email": email, "password": token_hex(16)}
    original = client.post(AUTH + "/signup", json=body)
    resumed = client.post(AUTH + "/signup", json=body)
    assert original.status_code == resumed.status_code == 200
    assert resumed.json()["expires_at"] == original.json()["expires_at"]
    assert len(inbox) == 1
