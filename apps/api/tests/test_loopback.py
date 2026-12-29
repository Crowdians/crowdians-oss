"""PYTEST_DONT_REWRITE"""

import asyncio
import json
import os
import subprocess
import sys
from base64 import urlsafe_b64encode
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from http.client import HTTPConnection
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import asyncpg
import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from test_device import CLI, DEVICE, READ, WRITE, bearer, change, refresh
from test_device import local_server as local_server_fixture
from test_workspace import login, repository
from test_workspace import workspace as workspace_fixture

workspace = workspace_fixture
local_server = local_server_fixture
BASE = CLI + "/loopback"


def begin(web, target=None):
    verifier = token_urlsafe(32)
    body = dict(
        port=51234,
        state=token_urlsafe(32),
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
        target_repository_id=target,
    )
    result = web.post(BASE + "/start", json=body)
    assert result.status_code == 201 and result.headers["cache-control"] == "no-store"
    return {"request_id": result.json()["request_id"]}, verifier, body


def test_pkce_binding_and_single_use(workspace):
    web = workspace
    login(web)
    key, verifier, start = begin(web)
    for invalid in (
        {"port": 80},
        {"port": 65536},
        {"redirect_uri": "https://example.org"},
        {"code_challenge": "plain"},
    ):
        assert web.post(BASE + "/start", json={**start, **invalid}).status_code == 422
    decision = dict(**key, decision="approve", scopes=[READ, WRITE])
    assert web.post(BASE + "/decision", json=decision).status_code == 404
    assert web.post(BASE + "/lookup", json=key).status_code == 200
    result = web.post(BASE + "/decision", json=decision)
    assert result.status_code == 200
    assert web.post(BASE + "/decision", json=decision).status_code == 409
    uri = result.json()["redirect_uri"]
    query = parse_qs(urlsplit(uri).query)
    assert query["state"] == [start["state"]]
    assert uri.split("?")[0] == "http://127.0.0.1:51234/callback"
    body = dict(
        code=query["code"][0], code_verifier=verifier, redirect_uri=uri.split("?")[0]
    )
    for invalid in (
        {"code_verifier": token_urlsafe(32)},
        {"redirect_uri": "http://127.0.0.1:51235/callback"},
    ):
        assert web.post(BASE + "/token", json={**body, **invalid}).status_code == 400
    response = web.post(BASE + "/token", json=body)
    assert response.status_code == 200
    wrong = {**body, "code_verifier": token_urlsafe(32)}
    assert web.post(BASE + "/token", json=wrong).status_code == 400
    assert web.get(CLI + "/me", headers=bearer(response.json())).status_code == 200
    rotated = refresh(web, response.json()).json()
    assert web.post(BASE + "/token", json=body).status_code == 400
    assert web.get(CLI + "/me", headers=bearer(rotated)).status_code == 401
    assert refresh(web, rotated).status_code == 401


def approved_code(web):
    key, verifier, _ = begin(web)
    assert web.post(BASE + "/lookup", json=key).status_code == 200
    decision = dict(**key, decision="approve", scopes=[READ, WRITE])
    uri = web.post(BASE + "/decision", json=decision).json()["redirect_uri"]
    return dict(
        code=parse_qs(urlsplit(uri).query)["code"][0],
        code_verifier=verifier,
        redirect_uri=uri.split("?")[0],
    )


def test_concurrent_code_exchange_and_expiry(workspace):
    web = workspace
    login(web)
    first = approved_code(web)
    independent = web.post(BASE + "/token", json=first).json()
    second = approved_code(web)
    with ThreadPoolExecutor(2) as pool:
        pair = list(pool.map(lambda _: web.post(BASE + "/token", json=second), range(2)))
    assert sorted(r.status_code for r in pair) == [200, 400]
    tokens = next(r.json() for r in pair if r.status_code == 200)
    assert web.get(CLI + "/me", headers=bearer(tokens)).status_code == 401
    assert refresh(web, tokens).status_code == 401
    assert web.get(CLI + "/me", headers=bearer(independent)).status_code == 200
    change("UPDATE oauth_code_receipts SET expires_at=now()")
    assert web.post(BASE + "/token", json=first).status_code == 400
    assert refresh(web, independent).status_code == 200


def test_code_exchange_rollback_and_cleanup(workspace, monkeypatch, postgres_url):
    assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")
    web = workspace
    login(web)
    body = approved_code(web)
    code_hash = sha256(body["code"].encode()).digest()

    async def counts():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            row = await db.fetchrow(
                """
                SELECT (SELECT count(*) FROM oauth_requests WHERE code_hash=$1),
                       (SELECT count(*) FROM oauth_code_receipts WHERE code_hash=$1),
                       (SELECT count(*) FROM client_grants),
                       (SELECT count(*) FROM client_refresh_tokens)
                """,
                code_hash,
            )
            return tuple(row)
        finally:
            await db.close()

    async def fail_commit(db):
        await db.flush()
        raise HTTPException(503, "temporarily_unavailable")

    before = asyncio.run(counts())
    assert before[:2] == (1, 0)
    with monkeypatch.context() as patch:
        patch.setattr(AsyncSession, "commit", fail_commit)
        assert web.post(BASE + "/token", json=body).status_code == 503
    assert asyncio.run(counts()) == before
    tokens = web.post(BASE + "/token", json=body).json()
    assert asyncio.run(counts()) == (0, 1, before[2] + 1, before[3] + 1)

    def cleanup():
        subprocess.run(
            [sys.executable, "-m", "crowdians_api.cleanup", "--expired-oauth-only"],
            check=True,
        )

    cleanup()
    assert asyncio.run(counts())[:2] == (0, 1)
    change("UPDATE oauth_code_receipts SET expires_at=now()")
    cleanup()
    assert asyncio.run(counts())[:2] == (0, 0)
    assert web.post(BASE + "/token", json=body).status_code == 400
    assert web.get(CLI + "/me", headers=bearer(tokens)).status_code == 200


def test_owner_and_expiry(workspace):
    web = workspace
    login(web)
    key, _, _ = begin(web)
    assert web.post(BASE + "/lookup", json=key).status_code == 200
    login(web)
    assert web.post(BASE + "/lookup", json=key).status_code == 404
    assert (
        web.post(BASE + "/decision", json={**key, "decision": "deny"}).status_code
        == 404
    )
    key, _, _ = begin(web, str(uuid4()))
    assert web.post(BASE + "/lookup", json=key).status_code == 404
    change("UPDATE oauth_requests SET expires_at=now() WHERE client_id='crowdians-cli'")
    assert web.post(BASE + "/lookup", json=key).status_code == 400


def callback(uri, *, host=None):
    url = urlsplit(uri)
    connection = HTTPConnection("127.0.0.1", url.port, timeout=5)
    try:
        connection.request(
            "GET", url.path + "?" + url.query, headers={"Host": host or url.netloc}
        )
        response = connection.getresponse()
        return response.status, response.getheader("Location")
    finally:
        connection.close()


@pytest.mark.parametrize("mode", ["approve", "deny", "device"])
def test_cli_callback(local_server, workspace, tmp_path, mode):
    web = workspace
    target = repository(web).split("/")[-1]
    script = Path(__file__).resolve().parents[2] / "cli" / "cli.mjs"
    args = ["node", script, "login", "--repo", target]
    if mode == "device":
        args.append("--device-code")
    env = dict(
        HOME=str(tmp_path),
        PATH=os.environ["PATH"],
        CI="true",
        CROWDIANS_API_URL=local_server,
        CROWDIANS_CREDENTIAL_STORE="file",
    )
    with subprocess.Popen(
        args, cwd=tmp_path, env=env, stderr=subprocess.PIPE, stdout=subprocess.PIPE
    ) as proc:
        try:
            line = proc.stderr.readline().decode().strip()
            if mode == "device":
                assert line.startswith("Verification code  ")
                key = {"user_code": line.split()[-1]}
                address = proc.stderr.readline().decode().strip()
                assert address.startswith("Approval URL  ")
                url = urlsplit(address.removeprefix("Approval URL  "))
                assert url.path == "/cli/authorize" and not url.query
                assert url.fragment == "device"
                assert key["user_code"] not in address
                assert proc.stderr.readline().startswith(b"Enter this code in your browser")
                route = DEVICE
            else:
                assert line.startswith("Open on this computer  ")
                key = {"request_id": line.split("#request_id=")[1]}
                route = BASE
            consent = web.post(route + "/lookup", json=key).json()
            assert (
                consent["target_repository_id"] == target
                and consent["repository_id"] is None
            )
            body = dict(
                request_id=consent["request_id"],
                decision="approve",
                repository_scope="selected",
                repository_ids=[str(uuid4())],
                scopes=[READ, WRITE],
            )
            assert web.post(route + "/decision", json=body).status_code == 400
            body["repository_ids"] = [target]
            if mode == "deny":
                body = dict(request_id=consent["request_id"], decision="deny")
            result = web.post(route + "/decision", json=body)
            if mode != "device":
                uri = result.json()["redirect_uri"]
                assert callback(uri, host="example.org")[0] == 400
                assert callback(uri.replace("state=", "state=x"))[0] == 400
                assert callback(uri.replace("/callback", "/wrong"))[0] == 400
                status, location = callback(uri)
                assert status == 303 and location.endswith(
                    "#result=" + ("denied" if mode == "deny" else "success")
                )
            out, err = proc.communicate(timeout=10)
            if mode == "deny":
                assert proc.returncode == 1 and b"Sign-in denied" in err and not out
            else:
                assert (
                    proc.returncode == 0
                    and json.loads(out)["repository_scope"] == "selected"
                )
                assert b"access_token" not in out and b"refresh_token" not in out
        finally:
            if proc.poll() is None:
                proc.kill()


@pytest.mark.parametrize("route", [BASE, DEVICE])
def test_wrong_account_does_not_bind_request(workspace, route):
    web = workspace
    target = repository(web).split("/")[-1]
    owner = dict(web.cookies)
    login(web)
    if route == BASE:
        key, _, _ = begin(web, target)
    else:
        result = web.post(
            DEVICE + "/code",
            json={"repository_scope": "account", "target_repository_id": target},
        )
        key = {"user_code": result.json()["user_code"]}
    error = web.post(route + "/lookup", json=key)
    assert error.status_code == 404
    assert error.json()["error"]["code"] == "target_repository_unavailable"
    web.cookies.clear()
    web.cookies.update(owner)
    consent = web.post(route + "/lookup", json=key)
    assert consent.status_code == 200
    assert consent.json()["target_repository_id"] == target
