"""PYTEST_DONT_REWRITE"""

import hmac
import os
from urllib.parse import urlsplit
from uuid import uuid4

from test_device import DEVICE as CLI_DEVICE
from test_device import READ, WRITE, change
from test_oauth import RESOURCE
from test_oauth import remote as remote_fixture
from test_workspace import API, login, repository
from test_workspace import workspace as workspace_fixture

workspace = workspace_fixture
remote = remote_fixture
DEVICE = API + "/mcp/device"
START = "/oauth/device/authorize"
TOKEN = "/oauth/token"
GRANT = "urn:ietf:params:oauth:grant-type:device_code"
CLIENT = "crowdians-pickle"
PARAMS = {"client_id": CLIENT, "resource": RESOURCE}


def begin(web, scope=READ):
    response = web.post(START, data={**PARAMS, "scope": scope})
    assert (
        response.status_code == 200 and response.headers["cache-control"] == "no-store"
    )
    data = response.json()
    assert data["expires_in"] == 600 and data["interval"] == 5
    assert urlsplit(data["verification_uri"]).path == "/mcp/device"
    assert data["verification_uri_complete"] == (
        data["verification_uri"] + "#user_code=" + data["user_code"]
    )
    assert data["device_code"] not in data["verification_uri_complete"]
    return data


def poll(web, device, **overrides):
    data = {**PARAMS, "grant_type": GRANT, "device_code": device["device_code"]}
    return web.post(TOKEN, data={**data, **overrides})


def ready():
    change(
        "UPDATE device_approvals SET next_poll=now() WHERE client_id='crowdians-pickle'"
    )


def test_device_discovery_and_client_isolation(workspace):
    web = workspace
    metadata = web.get("/.well-known/oauth-authorization-server").json()
    assert (
        metadata["device_authorization_endpoint"]
        == RESOURCE.removesuffix("/mcp") + START
    )
    assert GRANT in metadata["grant_types_supported"]
    assert web.post(START, json=PARAMS).status_code == 400
    for extra, error in [
        ({"client_id": "crowdians-muse"}, "invalid_client"),
        ({"resource": "https://other.invalid/mcp"}, "invalid_target"),
        ({"redirect_uri": "https://other.invalid"}, "invalid_request"),
        ({"scope": "repositories:create"}, "invalid_scope"),
        ({"scope": "documents:read admin"}, "invalid_scope"),
    ]:
        response = web.post(START, data={**PARAMS, **extra})
        assert response.status_code == 400 and response.json()["error"] == error
    assert (
        web.post(START, data={"client_id": CLIENT}).json()["error"] == "invalid_target"
    )
    assert (
        web.post(TOKEN, data={**PARAMS, "grant_type": "authorization_code"}).json()[
            "error"
        ]
        == "unauthorized_client"
    )
    login(web)
    device = begin(web)
    cli = web.post(CLI_DEVICE + "/code", json={"repository_scope": "account"}).json()
    for path, other in [(CLI_DEVICE, device), (DEVICE, cli)]:
        assert (
            web.post(
                path + "/lookup", json={"user_code": other["user_code"]}
            ).status_code
            == 400
        )
    assert poll(web, cli).json()["error"] == "expired_token"
    assert (
        web.post(
            CLI_DEVICE + "/token", json={"device_code": device["device_code"]}
        ).status_code
        == 400
    )
    assert (
        poll(web, device, client_id="crowdians-muse").json()["error"]
        == "unauthorized_client"
    )
    assert (
        poll(web, device, resource="https://other.invalid/mcp").json()["error"]
        == "invalid_target"
    )


def test_device_approval_and_single_use(workspace):
    web = workspace
    repo_id = repository(web).split("/")[-1]
    device = begin(web)
    early = poll(web, device)
    assert early.json()["error"] == "slow_down" and early.headers["retry-after"] == "10"
    ready()
    assert poll(web, device).json()["error"] == "authorization_pending"
    lookup = {"user_code": device["user_code"].lower().replace("-", "")}
    consent = web.post(DEVICE + "/lookup", json=lookup).json()
    assert consent["client_name"] == "Pickle" and consent["client_kind"] == "mcp"
    assert consent["default_scopes"] == [READ] and not consent.get("verified")
    assert "device_code" not in consent and "callback_uri" not in consent
    decision = dict(
        request_id=consent["request_id"],
        decision="approve",
        scopes=[READ],
        repository_scope="selected",
        repository_ids=[repo_id],
    )
    assert web.post(CLI_DEVICE + "/decision", json=decision).status_code == 404
    assert (
        web.post(DEVICE + "/decision", json={**decision, "scopes": [WRITE]}).status_code
        == 403
    )
    assert (
        web.post(
            DEVICE + "/decision", json={**decision, "repository_ids": [str(uuid4())]}
        ).status_code
        == 404
    )
    assert web.post(DEVICE + "/decision", json=decision).status_code == 204
    assert web.post(DEVICE + "/decision", json=decision).status_code == 409
    ready()
    result = poll(web, device)
    assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
    tokens = result.json()
    assert tokens["scope"] == READ and tokens["token_type"] == "Bearer"
    assert poll(web, device).json()["error"] == "expired_token"
    public = tokens["access_token"]
    internal = hmac.digest(
        os.environ["MCP_GATEWAY_SECRET"].encode(),
        (RESOURCE + "\n" + public).encode(),
        "sha256",
    ).hex()

    def get(path, bearer):
        return web.get(API + path, headers={"Authorization": "Bearer " + bearer})

    assert get("/mcp/context", public).status_code == 401
    assert get("/cli/me", internal).status_code == 401
    context = get("/mcp/context", internal).json()
    assert context["scopes"] == [READ] and context["repository_scope"] == "selected"
    refresh = {
        **PARAMS,
        "grant_type": "refresh_token",
        "refresh_token": tokens["refresh_token"],
    }
    assert (
        web.post(TOKEN, data={**refresh, "client_id": "crowdians-muse"}).status_code
        == 400
    )
    assert web.post(TOKEN, data=refresh).status_code == 200
    assert get("/mcp/context", internal).status_code == 401
    assert web.post(TOKEN, data=refresh).json()["error"] == "invalid_grant"


def test_device_denial_expiry_and_owner(workspace):
    web = workspace
    login(web)
    device = begin(web, WRITE)
    lookup = {"user_code": device["user_code"]}
    consent = web.post(DEVICE + "/lookup", json=lookup).json()
    assert consent["scopes"] == [WRITE]
    deny = {"request_id": consent["request_id"], "decision": "deny"}
    assert web.post(DEVICE + "/decision", json=deny).status_code == 204
    ready()
    assert poll(web, device).json()["error"] == "access_denied"

    pending = begin(web)
    lookup = {"user_code": pending["user_code"]}
    request_id = web.post(DEVICE + "/lookup", json=lookup).json()["request_id"]
    login(web)
    assert web.post(DEVICE + "/lookup", json=lookup).status_code == 400
    assert (
        web.post(
            DEVICE + "/decision", json={**deny, "request_id": request_id}
        ).status_code
        == 404
    )
    change(
        "UPDATE device_approvals SET expires_at=now() WHERE client_id='crowdians-pickle'"
    )
    assert poll(web, pending).json()["error"] == "expired_token"


def test_device_requires_base_scopes_and_an_existing_repository(workspace):
    web = workspace
    login(web)
    device = begin(web, READ + " " + WRITE)
    consent = web.post(
        DEVICE + "/lookup", json={"user_code": device["user_code"]}
    ).json()
    decision = dict(
        request_id=consent["request_id"],
        decision="approve",
        repository_scope="account",
        scopes=[READ, WRITE],
    )
    missing_scope = web.post(DEVICE + "/decision", json={**decision, "scopes": [READ]})
    assert missing_scope.status_code == 403
    assert missing_scope.json()["error"]["code"] == "invalid_scope"
    no_repos = web.post(DEVICE + "/decision", json=decision)
    assert no_repos.status_code == 400
    assert no_repos.json()["error"]["code"] == "invalid_repository_scope"
    repo = web.post(API + "/repositories", json={"name": "private"}).json()
    selected = {
        **decision,
        "repository_scope": "selected",
        "repository_ids": [repo["id"]],
    }
    assert web.post(DEVICE + "/decision", json=selected).status_code == 204
    ready()
    assert set(poll(web, device).json()["scope"].split()) == {READ, WRITE}
