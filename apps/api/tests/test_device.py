"""PYTEST_DONT_REWRITE"""

import asyncio
import json
import os
import re
import socket
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

import asyncpg
import pytest
import uvicorn
from test_workspace import API, login, repository, verify_social
from test_workspace import workspace as workspace_fixture

from crowdians_api.main import create_app

workspace = workspace_fixture
CLI = API + "/cli"
DEVICE = CLI + "/device"
READ = "documents:read"
WRITE = "candidates:submit"


def change(sql):
    async def run():
        dsn = os.environ["POSTGRES_DSN"]
        assert dsn.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")
        connection = await asyncpg.connect(dsn.replace("+asyncpg", ""))
        try:
            await connection.execute(sql)
        finally:
            await connection.close()

    asyncio.run(run())


def start(web, repo=None, scopes=None, *, legacy=True):
    body = {"repository_scope": "account"}
    if scopes:
        body["scopes"] = scopes
    result = web.post(DEVICE + "/code", json=body)
    assert result.status_code == 201 and result.headers["cache-control"] == "no-store"
    if legacy:
        # Simulate an in-flight request issued before 0015.
        fixed = f"'{repo}'" if repo else "NULL"
        change(
            f"UPDATE device_approvals SET repository_scope='repository',repository_id={fixed} WHERE status='pending' AND repository_scope='account'"
        )
    data = result.json()
    assert (
        data["verification_uri_complete"]
        == data["verification_uri"] + "#user_code=" + data["user_code"]
    )
    assert data["device_code"] not in data["verification_uri_complete"]
    return data


def lookup(web, code):
    response = web.post(
        DEVICE + "/lookup", json={"user_code": code.lower().replace("-", "")}
    )
    assert response.status_code == 200
    return response.json()


def approve(web, code, repo):
    data = lookup(web, code)
    assert data["client_kind"] == "cli"
    body = dict(
        request_id=data["request_id"],
        decision="approve",
        **({"repository_id": repo} if data["repository_scope"] == "repository" else {}),
        scopes=[READ],
    )
    assert web.post(DEVICE + "/decision", json=body).status_code == 204
    assert web.post(DEVICE + "/decision", json=body).status_code == 409


def ready():
    change("UPDATE device_approvals SET next_poll=now()")


def poll(web, device):
    return web.post(DEVICE + "/token", json={"device_code": device["device_code"]})


def refresh(web, data):
    return web.post(CLI + "/refresh", json={"refresh_token": data["refresh_token"]})


def bearer(tokens):
    return {"Authorization": "Bearer " + tokens["access_token"]}


def issue(web, repo):
    device = start(web)
    approve(web, device["user_code"], repo)
    ready()
    result = poll(web, device)
    assert result.status_code == 200
    assert poll(web, device).status_code == 400
    return result.json()


def test_account_without_repositories(workspace):
    web = workspace
    login(web)
    old = web.post(DEVICE + "/code", json={})
    assert (
        old.status_code == 400 and old.json()["error"]["code"] == "cli_update_required"
    )
    device = start(web, legacy=False)
    consent = lookup(web, device["user_code"])
    assert consent["repository_scope"] == "account" and consent["default_scopes"] == [
        READ,
        WRITE,
    ]
    decision = dict(request_id=consent["request_id"], decision="approve", scopes=[READ])
    assert (
        web.post(
            DEVICE + "/decision", json={**decision, "scopes": ["repositories:create"]}
        ).status_code
        == 403
    )
    assert web.post(DEVICE + "/decision", json=decision).status_code == 204
    ready()
    tokens = poll(web, device).json()
    assert tokens["repository_scope"] == "account" and tokens["repository_id"] is None
    assert "cli" in web.get(API + "/users/me").json()["onboarding_steps"]
    assert (
        web.get(CLI + "/me", headers=bearer(tokens)).json()["repository_name"] is None
    )
    assert (
        web.get(API + "/connections").json()["clients"][0]["repository_scope"]
        == "account"
    )
    rotated = refresh(web, tokens).json()
    assert rotated["repository_scope"] == "account"
    assert (
        web.delete(API + "/connections/clients/" + tokens["grant_id"]).status_code
        == 204
    )
    assert refresh(web, rotated).status_code == 401


def test_device_approval(workspace):
    web = workspace
    repo = repository(web)
    rid = repo.split("/")[-1]
    manual = web.post(
        repo + "/grants", json={"client_kind": "cli", "scopes": [READ]}
    ).json()
    assert not manual["renewable"]
    assert "cli" not in web.get(API + "/users/me").json()["onboarding_steps"]
    device = start(web, rid, [READ])
    assert device["interval"] == 2
    early = poll(web, device)
    assert early.status_code == 429
    assert early.json()["error"]["code"] == "slow_down"
    assert early.headers["retry-after"] == "7"
    ready()
    assert poll(web, device).json()["error"]["code"] == "authorization_pending"
    code = device["user_code"]
    assert (
        web.post(
            DEVICE + "/lookup",
            json={"user_code": code},
            headers={"X-Internal-Auth": "invalid"},
        ).status_code
        == 401
    )
    details = lookup(web, code)
    assert details["repository_id"] == rid
    body = {
        "request_id": details["request_id"],
        "decision": "approve",
        "scopes": [WRITE],
        "repository_id": rid,
    }
    assert web.post(DEVICE + "/decision", json=body).status_code == 403
    assert (
        web.post(
            DEVICE + "/decision", json={**body, "repository_id": str(uuid4())}
        ).status_code
        == 404
    )
    assert (
        web.post(
            DEVICE + "/decision",
            json={"decision": "deny", "request_id": body["request_id"]},
        ).status_code
        == 204
    )
    ready()
    assert poll(web, device).json()["error"]["code"] == "access_denied"
    expired = start(web)
    change("UPDATE device_approvals SET expires_at=now()")
    assert poll(web, expired).json()["error"]["code"] == "expired_token"
    tokens = issue(web, rid)
    assert tokens["expires_in"] == 900
    assert web.get(CLI + "/me", headers=bearer(tokens)).json()["scopes"] == [READ]
    assert (
        web.get(
            API + "/users/me",
            headers={"Cookie": "accessToken=" + tokens["access_token"]},
        ).status_code
        == 401
    )
    assert web.get(CLI + "/me").status_code == 401
    assert web.get(repo + "/documents", headers=bearer(tokens)).status_code == 200
    change("UPDATE client_grants SET expires_at=now() WHERE refresh_until IS NOT NULL")
    assert web.get(CLI + "/me", headers=bearer(tokens)).status_code == 401
    assert "cli" in web.get(API + "/users/me").json()["onboarding_steps"]
    rows = web.get(API + "/connections").json()["clients"]
    assert any(
        row["renewable"] and row["expires_at"] == tokens["refresh_expires_at"]
        for row in rows
    )

    def created_at(clients):
        return next(c["created_at"] for c in clients if c["id"] == tokens["grant_id"])

    issued = datetime.fromisoformat(created_at(rows))
    assert issued.utcoffset() is not None
    assert issued < datetime.fromisoformat(tokens["refresh_expires_at"])
    rotated = refresh(web, tokens).json()
    refreshed = web.get(API + "/connections").json()["clients"]
    assert created_at(refreshed) == created_at(rows)
    assert rotated["refresh_expires_at"] == tokens["refresh_expires_at"]
    assert web.get(CLI + "/me", headers=bearer(rotated)).status_code == 200
    assert web.delete(repo + "/grants/" + tokens["grant_id"]).status_code == 204
    assert refresh(web, rotated).status_code == 401
    assert web.get(CLI + "/me", headers=bearer(rotated)).status_code == 401
    assert "cli" not in web.get(API + "/users/me").json()["onboarding_steps"]


def test_reuse_race_and_expiry(workspace):
    web = workspace
    identity = {"provider": "google", "subject": str(uuid4())}
    repo = repository(web, identity=identity)
    rid = repo.split("/")[-1]
    device = start(web)
    approve(web, device["user_code"], rid)
    ready()
    with ThreadPoolExecutor(2) as pool:
        pair = list(pool.map(lambda _: poll(web, device), range(2)))
        assert sorted(r.status_code for r in pair) == [200, 400]
        tokens = next(r.json() for r in pair if r.status_code == 200)
        pair = list(pool.map(lambda _: refresh(web, tokens), range(2)))
        assert sorted(r.status_code for r in pair) == [200, 401]
        rotated = next(r.json() for r in pair if r.status_code == 200)
    assert web.get(CLI + "/me", headers=bearer(rotated)).status_code == 401
    assert refresh(web, rotated).status_code == 401
    tokens = issue(web, rid)
    change(
        "UPDATE client_grants SET refresh_until=now() WHERE refresh_until IS NOT NULL"
    )
    assert refresh(web, tokens).status_code == 401
    tokens = issue(web, rid)
    verify_social(web, identity)
    assert web.post(API + "/auth/logout-all").status_code == 204
    assert refresh(web, tokens).status_code == 200


def test_owner_and_rate(workspace):
    web = workspace
    repo = repository(web)
    device = start(web, repo.split("/")[-1])
    repository(web)
    request = {"user_code": device["user_code"]}
    assert web.post(DEVICE + "/lookup", json=request).status_code == 404
    for _ in range(4):
        assert web.post(DEVICE + "/lookup", json={"user_code": "no"}).status_code == 400
    assert web.post(DEVICE + "/lookup", json=request).status_code == 429


@pytest.fixture
def local_server(workspace):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        config = uvicorn.Config(
            create_app(), access_log=False, log_level="critical", ws="none"
        )
        server = uvicorn.Server(config)
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.05)
            assert server.started
            yield f"http://127.0.0.1:{port}" + API
        finally:
            server.should_exit = True
            thread.join(5)


def test_real_cli(local_server, workspace):
    web = workspace
    repo = repository(web)
    rid = repo.split("/")[-1]
    script = Path(__file__).resolve().parents[2] / "cli" / "cli.mjs"
    with TemporaryDirectory() as home:
        env = dict(
            HOME=home,
            PATH=os.environ["PATH"],
            CROWDIANS_API_URL=local_server,
            CROWDIANS_CREDENTIAL_STORE="file",
        )

        first = Path(home) / "first"
        first.mkdir()

        def cli(*args, overrides=None, ok=True, project=None, expected_error=None):
            result = subprocess.run(
                ["node", script, *args],
                cwd=project or first,
                env={**env, **(overrides or {})},
                capture_output=True,
                timeout=15,
            )
            assert result.returncode == (0 if ok else 1)
            for arg in args:
                if arg.startswith("--code="):
                    assert arg[7:].encode() not in result.stdout + result.stderr
                    assert b"access_token" not in result.stdout + result.stderr
                    assert b"refresh_token" not in result.stdout + result.stderr
            if expected_error:
                assert expected_error in result.stderr.decode()
            if ok:
                return json.loads(result.stdout)

        code = make_code(web)
        option = "--code=" + code
        result = cli("login", option)
        assert result["repository_scope"] == "account" and code not in json.dumps(
            result
        )
        assert result["display_name"] and result["scopes"] == [READ]
        cli("login", option, ok=False, expected_error="already been used")
        cli("login", "--code=invalid", ok=False, expected_error="Run crowdians login.")
        cli("login", "--no-browser", option, ok=False)
        assert cli("whoami")["user_id"] == result["user_id"]
        cli("logout")
        with subprocess.Popen(
            ["node", script, "login", "--no-browser"],
            cwd=home,
            env=env,
            stderr=subprocess.PIPE,
            stdout=subprocess.PIPE,
        ) as proc:
            try:
                prompt = proc.stderr.readline().decode()
                code = re.search(r"[A-Z2-9]{4}-[A-Z2-9]{4}", prompt)
                assert code and prompt == f"Verification code  {code.group()}\n"
                messages = proc.stderr.readline()
                assert messages.startswith(b"Approval URL  ")
                assert code.group().encode() not in messages
                assert proc.stderr.readline().startswith(b"Enter this code in your browser")
                assert proc.stderr.readline() == b"\n"
                assert proc.stderr.readline().decode() == "Waiting for approval\n"
                approve(web, code.group(), rid)
                output, _ = proc.communicate(timeout=15)
                assert b"/cli/authorize" in messages and b"#user_code=" not in messages
                assert code.group().encode() not in output
                assert proc.returncode == 0
                summary = json.loads(output)
                assert summary["repository_id"] is None
                assert (
                    summary["display_name"] and summary["repository_scope"] == "account"
                )
                assert "refresh_token" not in summary and "access_token" not in summary
            finally:
                if proc.poll() is None:
                    proc.kill()
        file = Path(home) / ".crowdians" / "credentials"
        assert file.stat().st_mode & 0o777 == 0o600
        assert cli("whoami")["repository_id"] is None
        cli("login", rid, ok=False)
        cli("whoami", rid, ok=False)
        cli("whoami", overrides={"CROWDIANS_CLI_TOKEN": str(uuid4())}, ok=False)
        assert cli("init")["repository"] is None
        cli("link", ok=False)
        assert cli("link", rid)["repository"] == rid
        assert cli("link", "--show")["repository"] == rid
        cli("link", str(uuid4()), ok=False)
        second = Path(home) / "second"
        second.mkdir()
        other = web.post(API + "/repositories", json={"name": "other"}).json()["id"]
        assert cli("link", other, project=second)["repository"] == other
        for repository_id, title in [(rid, "first"), (other, "second")]:
            created = web.post(
                API + "/repositories/" + repository_id + "/documents",
                json=dict(title=title, markdown="shared search term", type="decision"),
            )
            assert created.status_code == 201
        data = json.loads(file.read_bytes())
        record = next(iter(data.values()))
        record["until"] = 0
        file.write_text(json.dumps(data))
        with ThreadPoolExecutor(3) as pool:
            results = list(pool.map(lambda _: cli("whoami"), range(3)))
        assert all(result["renewable"] for result in results)
        change(
            "UPDATE client_grants SET expires_at=now() WHERE refresh_until IS NOT NULL"
        )
        with ThreadPoolExecutor(2) as pool:
            results = list(
                pool.map(
                    lambda folder: cli("search", "shared search term", project=folder),
                    [first, second],
                )
            )
        assert [[row["title"] for row in result["items"]] for result in results] == [
            ["first"],
            ["second"],
        ]
        assert cli("link", "--show")["repository"] == rid
        assert cli("logout")["revoked"]
        assert json.loads(file.read_bytes()) == {}
        assert web.get(API + "/connections").json()["clients"] == []
        cli("whoami", ok=False)


def test_success_budget_and_revocation(workspace):
    web = workspace
    repo = repository(web)
    rid = repo.split("/")[-1]
    device = start(web, rid)
    for _ in range(6):
        lookup(web, device["user_code"])
    approve(web, device["user_code"], rid)
    ready()
    pair = poll(web, device).json()
    manual = web.post(
        repo + "/grants", json={"client_kind": "cli", "scopes": [READ]}
    ).json()
    manual_header = {"Authorization": "Bearer " + manual["token"]}
    assert web.get(CLI + "/me", headers=manual_header).json()["renewable"] is False
    assert web.post(CLI + "/revoke", headers=manual_header).status_code == 204
    assert web.get(CLI + "/me", headers=manual_header).status_code == 401
    assert web.get(CLI + "/me", headers=bearer(pair)).status_code == 200
    assert web.delete(repo).status_code == 204
    assert refresh(web, pair).status_code == 401
    assert web.get(CLI + "/me", headers=bearer(pair)).status_code == 401


CODE = CLI + "/login-code"
EXCHANGE = CODE + "/exchange"
ACCOUNT = {"repository_scope": "account", "scopes": [READ]}


def make_code(web, body=None):
    response = web.post(CODE, json=body or ACCOUNT)
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["expires_in_seconds"] == 600
    assert re.fullmatch(r"[A-Za-z0-9_-]{32}", response.json()["code"])
    return response.json()["code"]


def test_login_code(workspace):
    web = workspace
    web.cookies.clear()
    assert web.post(CODE, json=ACCOUNT).status_code == 401
    login(web)
    with ThreadPoolExecutor(2) as pool:
        issued = list(pool.map(lambda _: make_code(web), range(2)))
    outcomes = [web.post(EXCHANGE, json={"code": value}) for value in issued]
    assert sorted(r.status_code for r in outcomes) == [200, 400]
    assert (
        next(r for r in outcomes if r.status_code == 400).json()["error"]["code"]
        == "replaced_code"
    )
    old = make_code(web)
    code = make_code(web)
    assert (
        web.post(EXCHANGE, json={"code": old}).json()["error"]["code"]
        == "replaced_code"
    )
    change("UPDATE device_approvals SET expires_at=now() WHERE status='login_ready'")
    assert (
        web.post(EXCHANGE, json={"code": code}).json()["error"]["code"]
        == "expired_code"
    )
    code = make_code(web)
    with ThreadPoolExecutor(2) as pool:
        responses = list(
            pool.map(lambda _: web.post(EXCHANGE, json={"code": code}), range(2))
        )
    assert sorted(r.status_code for r in responses) == [200, 400]
    assert (
        next(r for r in responses if r.status_code == 400).json()["error"]["code"]
        == "used_code"
    )
    tokens = next(r for r in responses if r.status_code == 200).json()
    assert tokens["repository_scope"] == "account"
    gid = tokens["grant_id"]
    assert any(g["id"] == gid for g in web.get(API + "/connections").json()["clients"])
    assert web.delete(API + "/connections/clients/" + gid).status_code == 204
    assert web.get(CLI + "/me", headers=bearer(tokens)).status_code == 401


def test_code_scope_and_limits(workspace):
    web = workspace
    repo = repository(web)
    selected = dict(
        ACCOUNT, repository_scope="selected", repository_ids=[repo.split("/")[-1]]
    )
    assert web.post(CODE, json=dict(selected, repository_ids=[])).status_code == 400
    assert (
        web.post(CODE, json=dict(selected, repository_ids=[str(uuid4())])).status_code
        == 404
    )
    assert (
        web.post(
            CODE, json=dict(ACCOUNT, repository_ids=selected["repository_ids"])
        ).status_code
        == 400
    )
    create = "repositories:create"
    assert web.post(CODE, json=dict(selected, scopes=[READ, create])).status_code == 403
    assert web.post(CODE, json=dict(ACCOUNT, scopes=[create])).status_code == 403
    code = make_code(web, selected)
    assert (
        web.post(EXCHANGE, json={"code": code}).json()["repository_scope"] == "selected"
    )
    code = make_code(web, selected)
    assert web.delete(repo).status_code == 204
    assert (
        web.post(EXCHANGE, json={"code": code}).json()["error"]["code"]
        == "access_denied"
    )
    for _ in range(31):
        result = web.post(EXCHANGE, json={"code": "invalid"})
        if result.status_code == 429:
            break
        assert result.json()["error"]["code"] == "invalid_code"
    assert result.status_code == 429 and "retry-after" in result.headers
