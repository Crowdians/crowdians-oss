"""PYTEST_DONT_REWRITE"""

import hmac
import os
from base64 import urlsafe_b64encode
from hashlib import sha256
from secrets import token_urlsafe
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from test_device import DEVICE as CLI_DEVICE
from test_device import READ, WRITE, change, lookup, start
from test_oauth import MUSE_CALLBACKS, RESOURCE
from test_oauth import remote as remote_fixture
from test_pickle_oauth import DEVICE, PARAMS, TOKEN, begin, poll, ready
from test_workspace import API, repository
from test_workspace import workspace as workspace_fixture

workspace = workspace_fixture
remote = remote_fixture


def internal(tokens):
    secret = hmac.digest(
        os.environ["MCP_GATEWAY_SECRET"].encode(),
        (RESOURCE + "\n" + tokens["access_token"]).encode(),
        "sha256",
    ).hex()
    return {"Authorization": "Bearer " + secret}


def test_pickle_quick_record_binding_and_retry(workspace, monkeypatch):
    web = workspace
    root = repository(web)
    repo = root.split("/")[-1]
    other = web.post(API + "/repositories", json={"name": "other"}).json()["id"]
    device = begin(web, WRITE)
    info = web.post(DEVICE + "/lookup", json={"user_code": device["user_code"]}).json()
    decision = dict(
        request_id=info["request_id"],
        decision="approve",
        scopes=[WRITE],
        repository_scope="selected",
        repository_ids=[repo],
        quick_record_repository_id=other,
    )
    assert web.post(DEVICE + "/decision", json=decision).status_code == 400
    decision.update(repository_ids=[repo, other], quick_record_repository_id=repo)
    assert web.post(DEVICE + "/decision", json=decision).status_code == 204
    ready()
    tokens = poll(web, device).json()
    rotated = web.post(
        TOKEN,
        data={
            **PARAMS,
            "grant_type": "refresh_token",
            "refresh_token": tokens["refresh_token"],
        },
    ).json()
    headers = internal(rotated)
    context = web.get(API + "/mcp/context", headers=headers).json()
    assert context["quick_record_repository_id"] == repo
    client = web.get(API + "/connections").json()["clients"][0]
    assert client["quick_record_repository_id"] == repo

    def record(target, key, title="summary"):
        return web.post(
            f"{API}/repositories/{target}/submissions/batch",
            headers={**headers, "Idempotency-Key": key},
            json={
                "submission_id": key,
                "title": title,
                "candidates": [{"key": "1", "title": title, "markdown": "decision"}],
            },
        )

    import asyncio

    from crowdians_api.application import workspace as service

    original = service.lock_current_grant

    async def narrow_before_lock(db, grant):
        await asyncio.to_thread(
            change,
            f"DELETE FROM grant_repositories WHERE grant_id='{grant.id}' AND repository_id='{repo}'",
        )
        return await original(db, grant)

    with monkeypatch.context() as patch:
        patch.setattr(service, "lock_current_grant", narrow_before_lock)
        assert record(repo, str(uuid4())).status_code == 404
    change(
        f"INSERT INTO grant_repositories(grant_id,repository_id) VALUES ('{client['id']}','{repo}')"
    )
    key = str(uuid4())
    assert record(other, key).status_code == 404
    first = record(repo, key)
    assert first.status_code == 200 and first.json()["state"] == "pending"
    assert record(repo, key).json() == first.json()
    assert record(repo, key, "changed").status_code == 409
    assert len(web.get(root + "/candidates").json()["items"]) == 1
    change(f"UPDATE repositories SET deleted_at=now() WHERE id='{repo}'")
    assert record(repo, str(uuid4())).status_code == 404
    assert record(other, str(uuid4())).status_code == 404


def test_muse_quick_record_is_approved_by_owner_only(workspace):
    web = workspace
    foreign = repository(web).split("/")[-1]
    repo = repository(web).split("/")[-1]
    verifier = token_urlsafe(48)
    client = dict(
        client_id="crowdians-muse", redirect_uri=MUSE_CALLBACKS[0], resource=RESOURCE
    )
    params = dict(
        **client,
        response_type="code",
        scope=READ + " " + WRITE,
        state=token_urlsafe(),
        code_challenge_method="S256",
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
        quick_record_repository_id=foreign,
    )
    for quick in (None, repo):
        url = web.get("/oauth/authorize", params=params, follow_redirects=False)
        request_id = parse_qs(urlsplit(url.headers["location"]).query)["request_id"][0]
        decision = dict(
            request_id=request_id,
            decision="approve",
            scopes=[WRITE],
            repository_scope="account",
            quick_record_repository_id=foreign,
        )

        def decide(body):
            return web.post(API + "/mcp/decision", json=body)

        assert decide(decision).status_code == 404
        assert decide({**decision, "scopes": [READ]}).status_code == 403
        if quick:
            decision["quick_record_repository_id"] = quick
        else:
            del decision["quick_record_repository_id"]
        redirect = decide(decision).json()["redirect_uri"]
        form = dict(
            **client,
            grant_type="authorization_code",
            code=parse_qs(urlsplit(redirect).query)["code"][0],
            code_verifier=verifier,
        )
        headers = internal(web.post(TOKEN, data=form).json())
        context = web.get(API + "/mcp/context", headers=headers).json()
        assert context["quick_record_repository_id"] == quick


def test_quick_record_rejects_cli_and_missing_target_at_exchange(workspace):
    web = workspace
    repo = repository(web).split("/")[-1]
    cli = start(web, scopes=[WRITE], legacy=False)
    decision = dict(
        decision="approve",
        request_id=lookup(web, cli["user_code"])["request_id"],
        scopes=[WRITE],
        repository_scope="account",
        quick_record_repository_id=repo,
    )
    assert web.post(CLI_DEVICE + "/decision", json=decision).status_code == 403
    device = begin(web, WRITE)
    info = web.post(DEVICE + "/lookup", json={"user_code": device["user_code"]}).json()
    decision.update(request_id=info["request_id"])
    assert web.post(DEVICE + "/decision", json=decision).status_code == 204
    change(f"UPDATE repositories SET deleted_at=now() WHERE id='{repo}'")
    ready()
    assert poll(web, device).json()["error"] == "invalid_grant"


def test_edit_mcp_connection(workspace):
    web = workspace
    foreign = repository(web).split("/")[-1]
    repo = repository(web).split("/")[-1]
    other = web.post(API + "/repositories", json={"name": "other"}).json()["id"]
    device = begin(web, WRITE)
    info = web.post(DEVICE + "/lookup", json={"user_code": device["user_code"]}).json()
    body = dict(
        request_id=info["request_id"],
        decision="approve",
        scopes=[WRITE],
        repository_scope="account",
    )
    assert web.post(DEVICE + "/decision", json=body).status_code == 204
    ready()
    headers = internal(poll(web, device).json())

    def current():
        return web.get(API + "/connections").json()["clients"][0]

    gid = current()["id"]
    path = API + "/connections/clients/" + gid

    def patch(**data):
        return web.patch(path, json=data).status_code

    change(f"""UPDATE client_grants SET scopes='["candidates:submit","repositories:create"]'
               WHERE id='{gid}'""")
    assert patch(quick_record_repository_id=foreign) == 404
    assert patch(quick_record_repository_id=repo) == 204
    for ids, status in [
        ([], 400),
        ([repo, repo], 400),
        ([repo, foreign], 404),
        ([other], 400),
    ]:
        assert patch(repository_scope="selected", repository_ids=ids) == status
    assert current()["repository_scope"] == "account"
    assert patch(repository_scope="selected", repository_ids=[repo]) == 204
    assert current()["scopes"] == [WRITE]
    assert patch(quick_record_repository_id=other) == 400
    assert patch(repository_ids=[other], quick_record_repository_id=other) == 204
    assert current()["repository_ids"] == [other]
    assert (
        web.get(API + "/mcp/context", headers=headers).json()[
            "quick_record_repository_id"
        ]
        == other
    )
    assert patch(repository_scope="account", quick_record_repository_id=None) == 204
    assert (
        current()["repository_ids"] == []
        and current()["quick_record_repository_id"] is None
    )
    change(f"UPDATE repositories SET deleted_at=now() WHERE id='{repo}'")
    assert patch(repository_scope="selected", repository_ids=[repo]) == 404
    change(f"""UPDATE client_grants SET scopes='["documents:read"]' WHERE id='{gid}'""")
    assert patch(quick_record_repository_id=other) == 403
    assert patch(repository_scope="selected", repository_ids=[other]) == 204
    change(f"UPDATE repositories SET deleted_at=now() WHERE id='{other}'")
    assert patch(repository_scope="account") == 400
    for update in (
        "client_kind='mcp', refresh_until=now()",
        "refresh_until=now()+interval '1 day', revoked_at=now()",
    ):
        change(f"UPDATE client_grants SET {update} WHERE id='{gid}'")
        assert patch(repository_scope="account") == 404
    change(f"UPDATE client_grants SET revoked_at=NULL WHERE id='{gid}'")
    repository(web)
    assert patch(repository_scope="account") == 404
