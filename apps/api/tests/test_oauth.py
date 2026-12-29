"""PYTEST_DONT_REWRITE"""

import asyncio
import hmac
import os
import subprocess
import time
from base64 import urlsafe_b64encode
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import asyncpg
import pytest
from test_device import local_server as http_fixture
from test_workspace import API, repository
from test_workspace import workspace as workspace_fixture

workspace = workspace_fixture
local_server = http_fixture
RESOURCE = "https://mcp.example.invalid/mcp"
MUSE_CALLBACKS = (
    "https://muse.ai/api/hatch/oauth/callback",
    "https://agent.meta.ai/api/hatch/oauth/callback",
)


@pytest.fixture(scope="module", autouse=True)
def remote():
    with pytest.MonkeyPatch.context() as env:
        env.setenv("MCP_SERVER_URL", RESOURCE)
        env.setenv("MCP_GATEWAY_SECRET", token_urlsafe(32))
        with TemporaryDirectory(dir="/tmp") as directory:
            socket = Path(directory) / "redis.sock"
            with subprocess.Popen(
                [
                    "redis-server",
                    "--port",
                    "0",
                    "--unixsocket",
                    str(socket),
                    "--save",
                    "",
                    "--appendonly",
                    "no",
                    "--dir",
                    directory,
                ],
                stdout=subprocess.DEVNULL,
            ) as server:
                try:
                    for _ in range(100):
                        if socket.exists():
                            break
                        time.sleep(0.02)
                    assert socket.exists()
                    env.setenv("REDIS_URL", "unix://" + str(socket))
                    yield
                finally:
                    server.terminate()


def test_oauth(workspace, local_server):
    web = workspace
    root = repository(web)
    assert (
        web.get("/.well-known/oauth-protected-resource/mcp").json()["resource"]
        == RESOURCE
    )
    assert web.get("/.well-known/oauth-authorization-server").json()[
        "code_challenge_methods_supported"
    ] == ["S256"]
    verifier = token_urlsafe(48)
    params = dict(
        client_id="crowdians-claude",
        resource=RESOURCE,
        redirect_uri="https://claude.ai/api/mcp/auth_callback",
    )
    q = dict(
        **params,
        response_type="code",
        state=token_urlsafe(),
        code_challenge_method="S256",
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
    )
    assert (
        web.get(
            "/oauth/authorize", params={**q, "redirect_uri": "https://example.invalid"}
        ).status_code
        == 400
    )
    r = web.get("/oauth/authorize", params=q, follow_redirects=False)
    assert r.status_code == 302
    rid = parse_qs(urlsplit(r.headers["location"]).query)["request_id"][0]
    req = {"request_id": rid}
    consent = web.post(API + "/mcp/lookup", json=req).json()
    assert consent["client_name"] == "Claude"
    assert consent["client_id"] == "crowdians-claude"
    assert set(consent["default_scopes"]) == {"documents:read", "candidates:submit"}
    previous = root
    root = repository(web)
    assert web.post(API + "/mcp/lookup", json=req).status_code == 200
    decision = dict(
        **req,
        decision="approve",
        scopes=consent["scopes"],
        repository_scope="selected",
        repository_ids=[root.split("/")[-1]],
    )
    wrong = {**decision, "repository_ids": [previous.split("/")[-1]]}
    assert web.post(API + "/mcp/decision", json=wrong).status_code == 404
    callback = web.post(API + "/mcp/decision", json=decision).json()["redirect_uri"]
    query = parse_qs(urlsplit(callback).query)
    assert query["state"] == [q["state"]]
    assert web.post(API + "/mcp/decision", json=decision).status_code == 409
    body = dict(
        **params,
        grant_type="authorization_code",
        code=query["code"][0],
        code_verifier=verifier,
    )

    def exchange(data):
        return web.post("/oauth/token", data=data)

    assert exchange({**body, "code_verifier": token_urlsafe(48)}).status_code == 400
    assert exchange({**body, "resource": "https://wrong.invalid"}).status_code == 400
    tokens = exchange(body).json()
    assert exchange({**body, "code_verifier": token_urlsafe(48)}).status_code == 400
    assert (
        web.get(
            API + "/mcp/context",
            headers={"Authorization": "Bearer " + tokens["access_token"]},
        ).status_code
        == 401
    )
    node = Path(__file__).resolve().parents[2] / "mcp"
    result = subprocess.run(
        ["node", "--input-type=module"],
        cwd=node,
        env={
            **os.environ,
            "CROWDIANS_API_URL": local_server,
            "QA_ACCESS": tokens["access_token"],
        },
        capture_output=True,
        text=True,
        timeout=25,
        input="""
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {createApp} from "./server.mjs";
import {once} from "node:events";
const server=createApp(process.env).listen(0,"127.0.0.1");
await once(server,"listening");
const url=new URL("http://127.0.0.1:"+server.address().port+"/mcp");
const client=new Client({name:"qa",version:"1"});
try {
await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:"Bearer "+process.env.QA_ACCESS}}}));
const rows=await client.callTool({name:"list_repositories",arguments:{}});
const {items}=JSON.parse(rows.content[0].text);
if(items.length!==1) throw Error();
const call=(name,args)=>client.callTool({name,arguments:{repository_id:items[0].id,...args}});
const preview=await call("preview_candidate",{title:"qa",markdown:"summary"});
const {preview_id,digest}=JSON.parse(preview.content[0].text);
if(!digest) throw Error();
const send=()=>call("submit_candidate",{preview_id,approved:true});
const receipt=await send();
if(receipt.isError || !(await send()).isError || (await call("search_documents",{q:"qa"})).isError) throw Error();
const single=JSON.parse(receipt.content[0].text);
const bundle=await call("preview_candidates",{title:"group",candidates:[
  {key:"a",title:"A",markdown:"summary",links:["b"]},
  {key:"b",title:"B",markdown:"basis",links:["a"]},
]});
const data=JSON.parse(bundle.content[0].text);
const sent=await call("submit_candidates",{preview_id:data.preview_id,digest:data.digest,approved:true});
const group=JSON.parse(sent.content[0].text);
for(const row of [single,group])
  if(row.review_url!=="http://localhost:3000/review?submission_id="+row.submission_id) throw Error();
console.log(single.candidate_id,group.submission_id);
} finally {await client.close(); server.close();}
""",
    )
    assert result.returncode == 0
    candidate_id, group_id = result.stdout.split()
    candidate = web.get(API + "/candidates/" + candidate_id).json()
    group = web.get(API + "/submissions/" + group_id).json()
    assert group["candidate_count"] == 2
    assert group["mcp_client_name"] == "Claude"
    assert group["mcp_verified"] and group["mcp_app_key"] == "claude"
    assert all(row["mcp_verified"] for row in group["candidates"])
    single_path = API + "/candidates/" + candidate_id
    edited = web.patch(
        single_path,
        headers={"If-Match": web.get(single_path).headers["etag"]},
        json={"title": "web edit"},
    )
    assert (
        edited.json()["agent"] == "human" and edited.json()["mcp_client_name"] is None
    )
    for path, field in [
        (API + "/home", "submissions"),
        (root + "/overview", "submissions"),
        (API + "/submissions", "items"),
    ]:
        rows = web.get(path).json()[field]
        assert len(rows) == 2 and all(
            row["mcp_client_name"] == "Claude" for row in rows
        )
    single = web.get(API + "/submissions/" + candidate["submission_id"]).json()
    assert single["mcp_client_name"] == "Claude"
    assert all(
        c["probabilities"] is None and c["type"] is None for c in group["candidates"]
    )
    versions = {c["candidate_id"]: c["version"] for c in group["candidates"]}
    rejected = web.post(
        API + "/registrations", json={"submission_id": group_id, "versions": versions}
    )
    assert (
        rejected.status_code == 409
        and rejected.json()["error"]["code"] == "type_required"
    )
    for doc, version in versions.items():
        assert (
            web.patch(
                API + "/candidates/" + doc,
                headers={"If-Match": f'"{version}"'},
                json={"type": "question"},
            ).status_code
            == 200
        )
    group = web.get(API + "/submissions/" + group_id).json()
    assert all(
        c["type"] == "question" and c["probabilities"] is None
        for c in group["candidates"]
    )
    versions = {c["candidate_id"]: c["version"] for c in group["candidates"]}
    registered = web.post(
        API + "/registrations",
        json={
            "submission_id": group_id,
            "versions": dict(reversed(list(versions.items()))),
        },
    )
    assert registered.status_code == 200
    by_title = {c["title"]: c["candidate_id"] for c in group["candidates"]}
    assert registered.json()["document_ids"] == [by_title["A"], by_title["B"]]
    for doc in versions:
        links = web.get(API + "/documents/" + doc).json()["links"]
        assert {link["target_document_id"] for link in links} == set(versions) - {doc}
    assert candidate["agent"] == "unknown" and candidate["mcp_client_name"] == "Claude"
    for path in [API + "/documents", root + "/documents", API + "/search"]:
        rows = web.get(path + "?agent=mcp").json()["items"]
        assert len(rows) == 2
        assert all(
            r["agent"] == "unknown" and r["mcp_client_name"] == "Claude" for r in rows
        )
        assert web.get(path + "?agent=unknown").json()["items"] == []
    assert web.get(root + "/timeline").json()["agents_30d"] == {"mcp": 2}
    refresh = dict(
        client_id=params["client_id"],
        resource=RESOURCE,
        grant_type="refresh_token",
        refresh_token=tokens["refresh_token"],
    )
    rotated = exchange(refresh).json()
    assert exchange(refresh).status_code == 400
    assert (
        exchange({**refresh, "refresh_token": rotated["refresh_token"]}).status_code
        == 400
    )


def test_default_scopes():
    from crowdians_api.presentation.device import default_scopes
    from crowdians_api.presentation.oauth import SCOPES

    assert default_scopes(SCOPES) == ["documents:read", "candidates:submit"]
    assert default_scopes(["documents:read"]) == ["documents:read"]
    assert default_scopes(["candidates:submit"]) == ["candidates:submit"]
    assert default_scopes(["repositories:create"]) == []


@pytest.mark.parametrize(
    "client,uri,key",
    [
        (
            "https://chatgpt.com/oauth/codex/client.json",
            "http://127.0.0.1:52333/callback",
            "codex",
        ),
        (
            "https://antigravity.google/oauth/client-metadata.json",
            "https://antigravity.google/oauth-callback",
            "antigravity",
        ),
        (
            "https://cursor.com/oauth/mcp-client.json",
            "https://www.cursor.com/agents/mcp/oauth/callback",
            "grok-bot",
        ),
        *(("crowdians-muse", callback, "muse") for callback in MUSE_CALLBACKS),
        ("crowdians-muse-code", "http://127.0.0.1:53001/callback", "muse-code"),
    ],
)
def test_pinned_clients(workspace, client, uri, key):
    web = workspace
    root = repository(web)
    metadata = web.get("/.well-known/oauth-authorization-server").json()
    assert metadata["client_id_metadata_document_supported"]
    assert metadata["authorization_response_iss_parameter_supported"]
    verifier = token_urlsafe(48)
    q = dict(
        client_id=client,
        redirect_uri=uri,
        resource=RESOURCE,
        response_type="code",
        state=token_urlsafe(),
        code_challenge_method="S256",
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
        scope="documents:read candidates:submit repositories:create",
    )
    invalid_callbacks = [
        uri + "/",
        uri + "?extra",
        uri + "#fragment",
        uri.replace("://", "://fake@"),
        "http://127.0.0.1:65536/callback",
        "http://localhost:8080/callback",
    ]
    if key == "muse":
        invalid_callbacks.append("http://127.0.0.1:53001/callback")
    for wrong in invalid_callbacks:
        assert (
            web.get(
                "/oauth/authorize",
                params={**q, "redirect_uri": wrong},
                follow_redirects=False,
            ).status_code
            == 400
        )
    assert (
        web.get(
            "/oauth/authorize",
            params={**q, "client_id": "https://untrusted.invalid/client.json"},
            follow_redirects=False,
        ).status_code
        == 400
    )
    resp = web.get("/oauth/authorize", params=q, follow_redirects=False)
    req = dict(
        request_id=parse_qs(urlsplit(resp.headers["location"]).query)["request_id"][0]
    )
    consent = web.post(API + "/mcp/lookup", json=req).json()
    assert consent["verified"] and consent["app_key"] == key
    assert consent["callback_uri"] == uri
    assert consent["callback_host"] == urlsplit(uri).hostname
    assert consent["default_scopes"] == ["documents:read", "candidates:submit"]
    decision = dict(
        **req,
        decision="approve",
        scopes=["documents:read", "repositories:create"],
    )
    cb = web.post(API + "/mcp/decision", json=decision).json()["redirect_uri"]
    params = parse_qs(urlsplit(cb).query)
    assert cb.split("?")[0] == uri and params["iss"] == [metadata["issuer"]]
    form = dict(
        client_id=client,
        resource=RESOURCE,
        grant_type="authorization_code",
        code=params["code"][0],
        code_verifier=verifier,
    )
    assert (
        web.post("/oauth/token", data=dict(**form, redirect_uri=uri + "/")).status_code
        == 400
    )
    if key == "muse":
        other = next(callback for callback in MUSE_CALLBACKS if callback != uri)
        swapped = web.post("/oauth/token", data=dict(**form, redirect_uri=other))
        assert swapped.status_code == 400 and swapped.json()["error"] == "invalid_grant"
    exchange = dict(**form, redirect_uri=uri)
    tokens = web.post("/oauth/token", data=exchange).json()
    token = tokens["access_token"]
    internal = hmac.digest(
        os.environ["MCP_GATEWAY_SECRET"].encode(),
        (RESOURCE + "\n" + token).encode(),
        "sha256",
    ).hex()
    headers = {"Authorization": "Bearer " + internal, "Idempotency-Key": str(uuid4())}
    created = web.post(
        API + "/client/repositories", json={"name": "QA"}, headers=headers
    )
    assert created.status_code == 201
    assert (
        web.post(
            API + "/client/repositories", json={"name": "QA"}, headers=headers
        ).json()
        == created.json()
    )
    assert (
        web.get(API + "/repositories/" + created.json()["id"]).json()["visibility"]
        == "private"
    )
    web.post(
        root + "/grants",
        json=dict(
            client_kind="mcp",
            client_name=consent["client_name"],
            scopes=["documents:read"],
        ),
    )
    clients = web.get(API + "/connections").json()["clients"]
    assert len(clients) == 2
    assert {c["app_key"] for c in clients} == {key, None}
    assert sum(c["verified"] for c in clients) == 1
    assert web.get(API + "/mcp/context", headers=headers).status_code == 200
    replay = web.post("/oauth/token", data=exchange)
    assert replay.status_code == 400 and replay.json()["error"] == "invalid_grant"
    assert web.get(API + "/mcp/context", headers=headers).status_code == 401
    refresh = dict(
        client_id=client,
        resource=RESOURCE,
        grant_type="refresh_token",
        refresh_token=tokens["refresh_token"],
    )
    assert web.post("/oauth/token", data=refresh).status_code == 400


def test_cimd_consent_and_exchange(workspace, monkeypatch, postgres_url):
    import json

    from redis import Redis

    from crowdians_api.infrastructure import cimd

    web = workspace
    repo = repository(web).split("/")[-1]
    client = "https://bot.example/client.json"
    callback = "https://bot.example/return"
    doc = dict(
        client_id=client,
        client_name="Claude",
        redirect_uris=[callback],
        token_endpoint_auth_method="none",
    )

    async def fetch(url, host):
        assert url == client and host == "bot.example"
        return json.dumps(doc).encode()

    async def counts():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            return tuple(
                await db.fetchrow(
                    "SELECT (SELECT count(*) FROM authorization_clients WHERE id=$1), (SELECT count(*) FROM oauth_requests WHERE client_id=$1)",
                    client,
                )
            )
        finally:
            await db.close()

    monkeypatch.setattr(cimd, "fetch", fetch)
    verifier = token_urlsafe(48)
    q = dict(
        client_id=client,
        resource=RESOURCE,
        response_type="code",
        state=token_urlsafe(),
        code_challenge_method="S256",
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
        scope="documents:read candidates:submit repositories:create",
    )

    def start(uri=callback, expected=302, ip="192.0.2.8", signed=True):
        req = web.build_request(
            "GET", "/oauth/authorize", params=dict(**q, redirect_uri=uri)
        )
        stamp = str(int(time.time()))
        message = (
            f"crowdians:mcp:oauth-ip:v1\n{stamp}\n{ip}\nGET\n".encode()
            + req.url.raw_path
        )
        signature = hmac.digest(
            os.environ["MCP_GATEWAY_SECRET"].encode(), message, "sha256"
        ).hex()
        req.headers.update(
            {
                "X-MCP-IP": ip,
                "X-MCP-Time": stamp,
                "X-MCP-Signature": signature if signed else "invalid",
            }
        )
        resp = web.send(req, follow_redirects=False)
        assert resp.status_code == expected
        if expected == 302:
            return dict(
                request_id=parse_qs(urlsplit(resp.headers["location"]).query)[
                    "request_id"
                ][0]
            )

    def decide(data):
        return web.post(API + "/mcp/decision", json=data)

    scopes = ["documents:read", "candidates:submit"]
    approve = dict(
        decision="approve",
        scopes=scopes,
        repository_scope="selected",
        repository_ids=[repo],
    )
    start(expected=400, signed=False)
    doc.pop("token_endpoint_auth_method")
    start(expected=400)
    doc["token_endpoint_auth_method"] = "none"
    start("https://other.example/return", 400)
    cache = Redis.from_url(os.environ["REDIS_URL"])
    req = start()
    key = "cimd:pending:" + req["request_id"]
    assert 0 < cache.ttl(key) <= 600
    cache.delete(key)
    assert web.post(API + "/mcp/lookup", json=req).status_code == 400
    assert decide(dict(**start(), decision="deny")).status_code == 200
    req = start()
    consent = web.post(API + "/mcp/lookup", json=req).json()
    assert not consent["verified"] and consent["app_key"] is None
    assert (
        consent["client_name"] == "bot.example" and consent["callback_uri"] == callback
    )
    assert consent["default_scopes"] == scopes
    for invalid in [["documents:read"], [*scopes, "repositories:create"]]:
        assert decide({**req, **approve, "scopes": invalid}).status_code == 403
    assert asyncio.run(counts()) == (0, 0)

    def exchange_data(result, uri):
        redirect = result.json()["redirect_uri"]
        assert redirect.startswith(uri + "?")
        return dict(
            client_id=client,
            resource=RESOURCE,
            redirect_uri=uri,
            grant_type="authorization_code",
            code=parse_qs(urlsplit(redirect).query)["code"][0],
            code_verifier=verifier,
        )

    first = exchange_data(decide({**req, **approve}), callback)
    doc["redirect_uris"] = ["http://127.0.0.1/finish"]
    second_uri = "http://127.0.0.1:55443/finish"
    second = exchange_data(decide({**start(second_uri), **approve}), second_uri)
    assert asyncio.run(counts()) == (1, 2)
    for body in (second, first):
        assert (
            web.post(
                "/oauth/token",
                data={**body, "redirect_uri": body["redirect_uri"] + "/"},
            ).status_code
            == 400
        )
        tokens = web.post("/oauth/token", data=body).json()
        assert set(tokens["scope"].split()) == set(scopes)
        wrong = {**body, "redirect_uri": body["redirect_uri"] + "/"}
        assert web.post("/oauth/token", data=wrong).status_code == 400
        refresh = dict(
            client_id=client,
            resource=RESOURCE,
            grant_type="refresh_token",
            refresh_token=tokens["refresh_token"],
        )
        rotated = web.post("/oauth/token", data=refresh)
        assert rotated.status_code == 200
        assert web.post("/oauth/token", data=body).status_code == 400
        refresh["refresh_token"] = rotated.json()["refresh_token"]
        assert web.post("/oauth/token", data=refresh).status_code == 400
    for other in [approve, dict(decision="deny")]:
        req = start(second_uri)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(decide, [{**req, **approve}, {**req, **other}]))
        assert sorted(r.status_code for r in results) in ([200, 400], [200, 409])
    doc["client_id"] = client + "/"
    start(second_uri, 400)
    cache.close()


def test_gateway_limit_and_rollback(workspace, monkeypatch, postgres_url):
    from fastapi import HTTPException
    from sqlalchemy.ext.asyncio import AsyncSession

    from crowdians_api.infrastructure import cimd
    from crowdians_api.infrastructure.pending_mcp import (
        PendingStore,
        PendingUnavailable,
    )

    web = workspace
    repository(web)
    client = "https://rollback.example/info"
    callback = "https://rollback.example/return"

    async def validated(client_id, target):
        return [target] if target == callback else []

    monkeypatch.setattr(cimd, "callbacks", validated)

    def authorize(ip, target, pinned=False, timestamp=None):
        query = dict(
            client_id="crowdians-claude" if pinned else client,
            resource=RESOURCE,
            response_type="code",
            redirect_uri=target,
            state=token_urlsafe(),
            code_challenge_method="S256",
            code_challenge=token_urlsafe(32),
            scope="candidates:submit",
        )
        req = web.build_request("GET", "/oauth/authorize", params=query)
        stamp = timestamp or str(int(time.time()))
        message = (
            f"crowdians:mcp:oauth-ip:v1\n{stamp}\n{ip}\nGET\n".encode()
            + req.url.raw_path
        )
        req.headers.update(
            {
                "X-MCP-IP": ip,
                "X-MCP-Time": stamp,
                "X-MCP-Signature": hmac.digest(
                    os.environ["MCP_GATEWAY_SECRET"].encode(), message, "sha256"
                ).hex(),
            }
        )
        return web.send(req, follow_redirects=False)

    ip = "192.0.2.30"
    assert authorize(ip, callback, timestamp="9" * 400).status_code == 400

    async def metadata_failure(*args):
        raise cimd.MetadataUnavailable

    with monkeypatch.context() as patch:
        patch.setattr(cimd, "callbacks", metadata_failure)
        failure = authorize("192.0.2.32", callback)
        assert failure.status_code == 503
        assert failure.json() == {"error": "temporarily_unavailable"}

    for _ in range(120):
        assert authorize(ip, callback + "/").status_code == 400
    assert authorize(ip, callback).status_code == 429
    other = "192.0.2.31"
    response = authorize(other, callback)
    assert response.status_code == 302
    req = dict(
        request_id=parse_qs(urlsplit(response.headers["location"]).query)["request_id"][
            0
        ]
    )
    assert web.post(API + "/mcp/lookup", json=req).json()["default_scopes"] == [
        "candidates:submit"
    ]

    async def unavailable(*args):
        raise PendingUnavailable

    with monkeypatch.context() as patch:
        patch.setattr(PendingStore, "_execute", unavailable)
        assert authorize(other, callback).status_code == 503
        assert web.post(API + "/mcp/lookup", json=req).status_code == 503
        assert (
            authorize(ip, "https://claude.ai/api/mcp/auth_callback", True).status_code
            == 302
        )

    from crowdians_api.application import client_grants

    async def inactive(db, user_id, repository_id):
        assert repository_id is None
        return None

    with monkeypatch.context() as patch:
        patch.setattr(client_grants, "eligible", inactive)
        rejected = web.post(
            API + "/mcp/decision",
            json=dict(
                **req,
                decision="approve",
                scopes=["candidates:submit"],
                repository_scope="account",
            ),
        )
        assert rejected.status_code == 403
    assert web.post(API + "/mcp/lookup", json=req).status_code == 200

    async def fail_commit(db):
        await db.flush()
        raise HTTPException(503, "temporarily_unavailable")

    decision = dict(
        **req,
        decision="approve",
        scopes=["candidates:submit"],
        repository_scope="account",
    )
    with monkeypatch.context() as patch:
        patch.setattr(AsyncSession, "commit", fail_commit)
        assert web.post(API + "/mcp/decision", json=decision).status_code == 503
    assert web.post(API + "/mcp/decision", json=decision).status_code == 400

    async def absent():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            return not await db.fetchval(
                "SELECT 1 FROM authorization_clients WHERE id=$1", client
            )
        finally:
            await db.close()

    assert asyncio.run(absent())


def test_remote_cimd_gateway(workspace, local_server, monkeypatch):
    """Exercise the real gateway signature and raw query across Node and Uvicorn."""
    from crowdians_api.infrastructure import cimd

    repository(workspace)

    async def fetch(url, host):
        return b'{"client_id":"https://native.example/id","client_name":"App","redirect_uris":["http://127.0.0.1/return"],"token_endpoint_auth_method":"none"}'

    monkeypatch.setattr(cimd, "fetch", fetch)
    result = subprocess.run(
        ["node", "--input-type=module"],
        cwd=Path(__file__).resolve().parents[2] / "mcp",
        env={**os.environ, "CROWDIANS_API_URL": local_server, "MCP_CADDY_PROXY": "1"},
        capture_output=True,
        text=True,
        timeout=15,
        input="""
import {createApp} from "./server.mjs";
import {once} from "node:events";
import {randomBytes} from "node:crypto";
const server = createApp(process.env).listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const url = new URL("http://127.0.0.1:" + server.address().port + "/oauth/authorize");
  url.search = new URLSearchParams({
    client_id:"https://native.example/id", redirect_uri:"http://127.0.0.1:20132/return",
    resource:process.env.MCP_SERVER_URL, response_type:"code", state:randomBytes(16).toString("hex"),
    code_challenge_method:"S256", code_challenge:randomBytes(32).toString("base64url"),
    scope:"documents:read candidates:submit"
  });
  const res = await fetch(url, {redirect:"manual", headers:{"X-Caddy-MCP-IP":"192.0.2.40"}});
  if (res.status !== 302) throw Error(String(res.status));
  console.log(new URL(res.headers.get("location")).searchParams.get("request_id"));
} finally {server.close()}
""",
    )
    assert result.returncode == 0
    req = {"request_id": result.stdout.strip()}
    lookup = workspace.post(API + "/mcp/lookup", json=req).json()
    assert lookup["callback_uri"] == "http://127.0.0.1:20132/return"
    assert (
        workspace.post(
            API + "/mcp/decision", json=dict(**req, decision="deny")
        ).status_code
        == 200
    )


def test_cimd_approval_during_token_exchange(workspace, monkeypatch, postgres_url):
    """Observe real PostgreSQL lock contention before allowing both requests to finish."""
    from crowdians_api.infrastructure import cimd

    web = workspace
    repo_id = repository(web).split("/")[-1]
    client = "https://concurrent.example/id"
    callback = "https://concurrent.example/return"

    async def validated(client_id, uri):
        assert (client_id, uri) == (client, callback)
        return [uri]

    monkeypatch.setattr(cimd, "callbacks", validated)
    params = dict(client_id=client, resource=RESOURCE, redirect_uri=callback)

    def start():
        verifier = token_urlsafe(48)
        request = web.build_request(
            "GET",
            "/oauth/authorize",
            params=dict(
                **params,
                response_type="code",
                state=token_urlsafe(),
                code_challenge_method="S256",
                scope="documents:read",
                code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
                .decode()
                .rstrip("="),
            ),
        )
        ip = "192.0.2.45"
        stamp = str(int(time.time()))
        message = (
            f"crowdians:mcp:oauth-ip:v1\n{stamp}\n{ip}\nGET\n".encode()
            + request.url.raw_path
        )
        request.headers.update(
            {
                "X-MCP-IP": ip,
                "X-MCP-Time": stamp,
                "X-MCP-Signature": hmac.digest(
                    os.environ["MCP_GATEWAY_SECRET"].encode(), message, "sha256"
                ).hex(),
            }
        )
        response = web.send(request, follow_redirects=False)
        assert response.status_code == 302
        request_id = parse_qs(urlsplit(response.headers["location"]).query)[
            "request_id"
        ][0]
        return request_id, verifier

    def approve(request_id):
        return web.post(
            API + "/mcp/decision",
            json=dict(
                request_id=request_id,
                decision="approve",
                repository_scope="selected",
                repository_ids=[repo_id],
                scopes=["documents:read"],
            ),
        )

    def exchange(approval, verifier):
        assert approval.status_code == 200
        code = parse_qs(urlsplit(approval.json()["redirect_uri"]).query)["code"][0]
        return web.post(
            "/oauth/token",
            data=dict(
                **params,
                grant_type="authorization_code",
                code=code,
                code_verifier=verifier,
            ),
        )

    async def wait_for_blocked_select(db, blocker, table):
        async with asyncio.timeout(5):
            while True:
                await db.execute("SELECT pg_stat_clear_snapshot()")
                pid = await db.fetchval(
                    """SELECT pid FROM pg_stat_activity
                       WHERE $1 = ANY(pg_blocking_pids(pid))
                         AND query ILIKE $2""",
                    blocker,
                    f"%FROM {table} %",
                )
                if pid:
                    return pid
                await asyncio.sleep(0.01)

    first, verifier = start()
    approved = approve(first)
    second, second_verifier = start()

    async def overlap():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            async with asyncio.TaskGroup() as tasks:
                async with db.transaction():
                    # Hold the repository so token issuance pauses with the user locked.
                    await db.execute(
                        "SELECT id FROM repositories WHERE id=$1 FOR UPDATE", repo_id
                    )
                    token = tasks.create_task(
                        asyncio.to_thread(exchange, approved, verifier)
                    )
                    issuer = await wait_for_blocked_select(
                        db, db.get_server_pid(), "repositories"
                    )
                    decision = tasks.create_task(asyncio.to_thread(approve, second))
                    # Approval must wait on the issuer's user lock, not the repository.
                    await wait_for_blocked_select(db, issuer, "users")
                # Release the external lock before joining the HTTP requests.
            return token.result(), decision.result()
        finally:
            await db.close()

    issued, next_approval = asyncio.run(overlap())
    for response in (issued, exchange(next_approval, second_verifier)):
        assert response.status_code == 200
        assert response.json()["scope"] == "documents:read"


def test_antigravity_refresh_after_expiry(workspace, local_server, postgres_url):
    web = workspace
    repo = repository(web).split("/")[-1]
    client = "https://antigravity.google/oauth/client-metadata.json"
    callback = "https://antigravity.google/oauth-callback"
    verifier = token_urlsafe(48)
    params = dict(
        client_id=client,
        redirect_uri=callback,
        response_type="code",
        scope="candidates:submit",
        state=token_urlsafe(),
        code_challenge_method="S256",
        code_challenge=urlsafe_b64encode(sha256(verifier.encode()).digest())
        .decode()
        .rstrip("="),
    )
    auth = web.get(
        "/oauth/authorize",
        params={**params, "resource": RESOURCE},
        follow_redirects=False,
    )
    request_id = parse_qs(urlsplit(auth.headers["location"]).query)["request_id"][0]
    decision = web.post(
        API + "/mcp/decision",
        json=dict(
            request_id=request_id,
            decision="approve",
            scopes=["candidates:submit"],
            repository_scope="selected",
            repository_ids=[repo],
            quick_record_repository_id=repo,
        ),
    )
    form = dict(
        client_id=client,
        redirect_uri=callback,
        grant_type="authorization_code",
        code=parse_qs(urlsplit(decision.json()["redirect_uri"]).query)["code"][0],
        code_verifier=verifier,
    )

    def exchange(data):
        return web.post("/oauth/token", data=data)

    assert exchange(form).json()["error"] == "invalid_target"
    tokens = exchange({**form, "resource": RESOURCE}).json()

    async def expire():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            result = await db.execute(
                "UPDATE client_grants SET expires_at = now() - interval '1 second' "
                "WHERE quick_record_repository_id=$1 AND client_id=$2",
                repo,
                client,
            )
            assert result == "UPDATE 1"
        finally:
            await db.close()

    asyncio.run(expire())
    refresh = dict(
        client_id=client,
        grant_type="refresh_token",
        refresh_token=tokens["refresh_token"],
    )
    for invalid in (
        {"resource": ""},
        {"resource": "https://other.invalid/mcp"},
        {"resource": [RESOURCE, RESOURCE]},
        {"client_id": "crowdians-muse"},
    ):
        assert exchange({**refresh, **invalid}).json()["error"] == "invalid_target"
    assert (
        exchange({**refresh, "refresh_token": token_urlsafe(48)}).json()["error"]
        == "invalid_grant"
    )
    rotated = exchange(refresh)
    assert rotated.status_code == 200
    fresh = rotated.json()
    assert fresh["scope"] == "candidates:submit"
    assert fresh["refresh_token"] != tokens["refresh_token"]
    result = subprocess.run(
        ["node", "--input-type=module"],
        cwd=Path(__file__).resolve().parents[2] / "mcp",
        env={
            **os.environ,
            "CROWDIANS_API_URL": local_server,
            "QA_ACCESS": fresh["access_token"],
            "QA_OLD": tokens["access_token"],
        },
        capture_output=True,
        text=True,
        timeout=25,
        input="""
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {createApp} from "./server.mjs";
import {once} from "node:events";
const server = createApp(process.env).listen(0,"127.0.0.1");
await once(server,"listening");
const url = new URL("http://127.0.0.1:"+server.address().port+"/mcp");
const client = new Client({name:"qa",version:"1"});
try {
  const stale = await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+process.env.QA_OLD}});
  if(stale.status!==401) throw Error();
  await client.connect(new StreamableHTTPClientTransport(url,{
    requestInit:{headers:{Authorization:"Bearer "+process.env.QA_ACCESS}}
  }));
  const {tools} = await client.listTools();
  if(tools.length!==1 || tools[0].name!=="record_conversation") throw Error();
  const result = await client.callTool({name:"record_conversation",arguments:{
    idempotency_key:crypto.randomUUID(),candidates:[{title:"Pickup",markdown:"Friday 2pm"}]
  }});
  if(result.isError) throw Error();
  console.log(new URL(JSON.parse(result.content[0].text).review_url).searchParams.get("submission_id"));
} finally {await client.close(); server.close();}
""",
    )
    assert result.returncode == 0
    group = web.get(API + "/submissions/" + result.stdout.strip()).json()
    assert group["candidate_count"] == 1 and group["mcp_app_key"] == "antigravity"
    assert exchange(refresh).json()["error"] == "invalid_grant"
    assert (
        exchange({**refresh, "refresh_token": fresh["refresh_token"]}).json()["error"]
        == "invalid_grant"
    )
