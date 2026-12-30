"""PYTEST_DONT_REWRITE"""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_hex
from threading import Barrier, Event
from uuid import uuid4

import asyncpg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from crowdians_api.domain.plans import MIN_REVISION_BYTES
from crowdians_api.infrastructure.decisions import (
    CRITERIA,
    OpenRouterDecisions,
    Recommendation,
    decision_state,
)
from crowdians_api.main import create_app

ROOT = Path(__file__).resolve().parents[1]
API = "/api/v1"
PENDING = API + "/auth/onboarding"
PROFILE = {"nickname": "MyName", "birth_date": "2000-02-29", "occupations": ["founder"]}


def complete(client):
    response = client.post(PENDING + "/complete", json=PROFILE)
    assert response.status_code == 200
    return response.json()


@pytest.fixture(scope="module")
def workspace(postgres_url, tmp_path_factory):
    with pytest.MonkeyPatch.context() as env:
        env.chdir(tmp_path_factory.mktemp("api"))
        internal = token_hex(32)
        env.setenv("OPENROUTER_API_KEY", token_hex(16))

        async def unavailable(self, title, markdown):
            raise TimeoutError

        env.setattr(OpenRouterDecisions, "decide", unavailable)
        for key, value in dict(
            POSTGRES_DSN=postgres_url,
            POSTGRES_MIGRATION_DSN=postgres_url,
            API_JWT_SECRET=token_hex(32),
            INTERNAL_AUTH_EXCHANGE_SECRET=internal,
            ENVIRONMENT="development",
            COOKIE_SECURE="true",
            EMAIL_DELIVERY_ENABLED="false",
        ).items():
            env.setenv(key, value)
        config = Config(str(ROOT / "alembic.ini"))
        command.upgrade(config, "head")
        command.check(config)
        with TestClient(
            create_app(),
            base_url="https://testserver",
            headers={"X-Internal-Auth": internal},
        ) as client:
            yield client
        # 0014 cannot represent an account grant used by multiple submission groups.
        # Remove disposable grant history only inside this temporary cluster.
        assert postgres_url.startswith("postgresql+asyncpg://mvp@/postgres?host=/tmp/")

        async def clear_history():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                await db.execute("TRUNCATE submission_groups, agent_reads CASCADE")
            finally:
                await db.close()

        asyncio.run(clear_history())
        command.downgrade(config, "base")


def login(client, *, identity=None):
    client.cookies.clear()
    identity = identity or {"provider": "google", "subject": str(uuid4())}
    response = client.post(API + "/auth/login", json={**identity, "display_name": "owner"})
    assert response.status_code == 200
    assert response.json()["onboarding_required"]
    complete(client)
    assert all(
        "HttpOnly" in value and "Secure" in value
        for value in response.headers.get_list("set-cookie")
    )
    return identity


def verify_social(client, identity):
    url = API + "/auth/reauth"
    begin = client.post(url + "/start", json={"provider": identity["provider"]})
    assert begin.status_code == 200
    proof = {**identity, "state": begin.json()["state"]}
    assert client.post(url + "/complete", json=proof).status_code == 204


def repository(client, *, identity=None):
    login(client, identity=identity)
    response = client.post(API + "/repositories", json={"name": "private"})
    assert response.status_code == 201
    return API + "/repositories/" + response.json()["id"]


@pytest.mark.parametrize("optional", [{}, {"occupations": []}])
def test_signup_without_occupations(workspace, optional):
    workspace.cookies.clear()
    url = API + "/auth/login"
    identity = {"provider": "google", "subject": str(uuid4()), "display_name": "owner"}
    assert workspace.post(url, json=identity).json()["onboarding_required"]
    body = {"nickname": "MyName", "birth_date": "2000-02-29", **optional}
    created = workspace.post(PENDING + "/complete", json=body)
    assert created.status_code == 200
    assert workspace.get(API + "/users/me/profile").json()["occupations"] == []
    workspace.cookies.clear()
    assert workspace.post(url, json=identity).json()["id"] == created.json()["id"]


def test_occupation_limits_and_legacy_profile(workspace, postgres_url):
    workspace.cookies.clear()
    pending = workspace.post(
        API + "/auth/login",
        json={"provider": "google", "subject": str(uuid4()), "display_name": "owner"},
    )
    assert pending.json()["onboarding_required"]
    legacy = ["founder", "frontend_dev", "design", "other"]
    signup = PENDING + "/complete"
    profile = API + "/users/me/profile"
    for values in (["founder", "창업"], legacy):
        body = {**PROFILE, "occupations": values}
        assert workspace.post(signup, json=body).status_code == 422
    created = workspace.post(signup, json={**PROFILE, "occupations": legacy[:3]})
    assert created.status_code == 200
    assert workspace.get(profile).json()["occupations"] == legacy[:3]

    async def seed_legacy():
        db = await asyncpg.connect(
            user="mvp", database="postgres", host=postgres_url.split("?host=")[1]
        )
        try:
            await db.execute(
                "UPDATE users SET occupations=$1 WHERE id=$2",
                json.dumps(legacy),
                created.json()["id"],
            )
        finally:
            await db.close()

    asyncio.run(seed_legacy())
    assert workspace.get(profile).json()["occupations"] == legacy
    changed = workspace.patch(profile, json={"nickname": "NewName"})
    assert changed.json()["occupations"] == legacy
    for values in (["founder", "창업"], legacy):
        assert workspace.patch(profile, json={"occupations": values}).status_code == 422
    assert workspace.get(profile).json()["occupations"] == legacy
    for values in (legacy[:3], legacy[:1], []):
        updated = workspace.patch(profile, json={"occupations": values})
        assert updated.json()["occupations"] == values
        assert workspace.get(profile).json()["occupations"] == values


def test_interest_limits_and_legacy_tags(workspace, postgres_url):
    login(workspace)
    me = API + "/users/me"
    url = me + "/interests"
    user_id = workspace.get(me).json()["id"]
    tags = ["ai", "startup", "가" * 50, *[f"tag{i}" for i in range(7)]]
    legacy = [*tags, "extra"]

    async def seed_legacy():
        db = await asyncpg.connect(
            user="mvp", database="postgres", host=postgres_url.split("?host=")[1]
        )
        try:
            await db.execute(
                "UPDATE users SET interests=$1 WHERE id=$2", json.dumps(legacy), user_id
            )
        finally:
            await db.close()

    asyncio.run(seed_legacy())
    assert workspace.get(url).json()["interests"] == legacy
    changed = workspace.patch(me + "/profile", json={"nickname": "NewName"})
    assert changed.status_code == 200
    for values in (legacy, ["가" * 51]):
        assert workspace.put(url, json={"interests": values}).status_code == 422
    assert workspace.get(url).json()["interests"] == legacy
    for values in (tags, []):
        saved = workspace.put(url, json={"interests": values})
        assert saved.json()["interests"] == values
        assert workspace.get(url).json()["interests"] == values


def test_session(workspace):
    client = workspace
    assert (
        client.post(
            API + "/auth/login",
            headers={"X-Internal-Auth": "invalid"},
            json={"provider": "google", "subject": "1", "display_name": "test"},
        ).status_code
        == 401
    )
    login(client)
    original = client.cookies.get("refreshToken")
    first = client.post(API + "/auth/refresh")
    assert first.status_code == 204
    retry = client.post(
        API + "/auth/refresh", headers={"Cookie": "refreshToken=" + original}
    )
    assert retry.status_code == 204
    assert first.cookies["refreshToken"] != original
    for key in ("accessToken", "refreshToken"):
        assert retry.cookies[key] == first.cookies[key]
    assert client.get(API + "/users/me").status_code == 200
    # Once the successor has rotated, even a fast replay is two generations old.
    assert client.post(API + "/auth/refresh").status_code == 204
    assert (
        client.post(
            API + "/auth/refresh", headers={"Cookie": "refreshToken=" + original}
        ).status_code
        == 401
    )
    assert client.get(API + "/users/me").status_code == 401
    login(client)
    assert client.post(API + "/auth/logout").status_code == 204
    assert client.get(API + "/users/me").status_code == 401


def test_refresh_grace_expired(workspace, postgres_url):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import update
    from sqlalchemy.ext.asyncio import create_async_engine

    from crowdians_api.infrastructure.persistence.models import RefreshToken
    from crowdians_api.presentation.pending import token_digest

    login(workspace)
    old = workspace.cookies["refreshToken"]
    assert workspace.post(API + "/auth/refresh").status_code == 204

    async def age_rotation():
        engine = create_async_engine(postgres_url, hide_parameters=True)
        try:
            async with engine.begin() as db:
                result = await db.execute(
                    update(RefreshToken)
                    .where(RefreshToken.token_hash == token_digest(old))
                    .values(used_at=datetime.now(UTC) - timedelta(seconds=11))
                )
                assert result.rowcount == 1
        finally:
            await engine.dispose()

    asyncio.run(age_rotation())
    replay = workspace.post(
        API + "/auth/refresh", headers={"Cookie": "refreshToken=" + old}
    )
    assert replay.status_code == 401
    assert workspace.get(API + "/users/me").status_code == 401
    assert workspace.post(API + "/auth/refresh").status_code == 401


def test_refresh_parallel_instances(workspace):
    login(workspace)
    old = workspace.cookies["refreshToken"]
    barrier = Barrier(2)

    def rotate(client):
        barrier.wait(timeout=5)
        return client.post(
            API + "/auth/refresh", headers={"Cookie": "refreshToken=" + old}
        )

    with (
        TestClient(
            create_app(),
            base_url="https://testserver",
            headers={"X-Internal-Auth": workspace.headers["X-Internal-Auth"]},
        ) as other,
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        first, second = pool.map(rotate, [workspace, other])
        assert first.status_code == second.status_code == 204
        for key in ("accessToken", "refreshToken"):
            assert first.cookies[key] == second.cookies[key]
        assert other.post(API + "/auth/refresh").status_code == 204
        assert workspace.get(API + "/users/me").status_code == 200


def test_direct(workspace):
    client = workspace
    repo = repository(client)
    body = {"title": "first", "markdown": "notes", "type": "decision"}
    created = client.post(repo + "/documents", json=body)
    assert created.status_code == 201
    assert created.json()["agent"] == "human"
    assert created.json()["source"] is None
    path = API + "/documents/" + created.json()["document_id"]
    version = {"If-Match": created.headers["etag"]}
    assert client.patch(path, json=body).status_code == 428
    assert client.delete(path).status_code == 428
    updated = client.patch(path, json={**body, "title": "second"}, headers=version)
    assert updated.status_code == 200
    assert client.delete(path, headers=version).status_code == 412
    storage = client.get(API + "/home").json()["storage"]
    assert storage["limit_bytes"] == 100_000_000
    assert storage["record_estimate_bytes"] == 20_000
    assert storage["breakdown"] == {
        "current": MIN_REVISION_BYTES,
        "history": MIN_REVISION_BYTES,
        "restorable": 0,
        "inbox": 0,
    }
    assert len(client.get(path + "/revisions").json()["items"]) == 2
    assert (
        client.delete(path, headers={"If-Match": updated.headers["etag"]}).status_code
        == 204
    )
    assert client.get(path).status_code == 404
    storage = client.get(API + "/home").json()["storage"]
    assert (
        storage["breakdown"]["restorable"]
        == storage["used_bytes"]
        == 2 * MIN_REVISION_BYTES
    )
    live = client.post(repo + "/documents", json={**body, "title": "live"})
    assert live.status_code == 201
    before = client.get(API + "/home").json()["storage"]
    assert before["breakdown"]["current"] == MIN_REVISION_BYTES
    assert client.delete(repo).status_code == 204
    after = client.get(API + "/home").json()["storage"]
    assert after["used_bytes"] == before["used_bytes"]
    assert sum(after["breakdown"].values()) == after["used_bytes"]
    assert after["breakdown"]["restorable"] == after["used_bytes"]
    assert client.get(repo).status_code == 404


def test_delete_and_restore_linked_document(workspace, postgres_url):
    repo = repository(workspace)
    docs = repo + "/documents"
    trash = repo + "/deleted-documents"
    body = {"title": "target", "markdown": "note", "type": "question"}
    target = workspace.post(docs, json=body).json()
    doc = workspace.post(
        docs, json={"title": "source", "markdown": "[[target]]", "type": "proposal"}
    )
    doc_id = doc.json()["document_id"]
    path = API + "/documents/" + doc_id
    restore = trash + "/" + doc_id + "/restore"
    version = {"If-Match": f'"{doc.json()["revision_id"]}"'}
    assert workspace.put(
        repo + "/start-document", json={"document_id": doc_id}
    ).is_success
    assert workspace.delete(path).status_code == 428
    assert workspace.get(path).json()["link_count"] == 1
    assert workspace.delete(path, headers=version).status_code == 204
    assert workspace.get(path).status_code == 404
    assert workspace.get(path + "/revisions").status_code == 404
    assert workspace.get(repo + "/overview").json()["start_revision"] is None
    assert workspace.get(repo + "/graph").json()["link_count"] == 0
    assert workspace.get(API + "/search?q=source").json()["count"] == 0
    assert workspace.get(repo + "/timeline?event=linked").json()["items"] == []
    (item,) = workspace.get(trash).json()
    assert item["document_id"] == doc_id and item["title"] == "source"
    expires = datetime.fromisoformat(item["expires_at"])
    assert expires - datetime.fromisoformat(item["deleted_at"]) == timedelta(days=7)
    assert "markdown" not in item
    deleted = {"If-Match": f'"{item["deleted_at"]}"'}
    assert workspace.post(restore).status_code == 428
    assert workspace.post(restore, headers=version).status_code == 412
    assert workspace.post(restore, headers=deleted).status_code == 204
    assert workspace.post(restore, headers=deleted).status_code == 404
    assert workspace.get(trash).json() == []
    recovered = workspace.get(path).json()
    assert recovered["revision_id"] == doc.json()["revision_id"]
    assert recovered["links"][0]["target_document_id"] == target["document_id"]
    assert workspace.get(API + "/search?q=source").json()["count"] == 1
    assert workspace.get(repo + "/graph").json()["link_count"] == 1

    filtered = workspace.get(repo + "/timeline?event=linked&type=proposal").json()
    assert filtered["counts_30d"] == {"linked": 1}
    assert filtered["agents_30d"] == {}
    assert filtered["items"][0]["document_id"] == doc_id
    other = workspace.get(repo + "/timeline?event=linked&type=question").json()
    assert other["counts_30d"] == {} and other["items"] == []
    assert workspace.delete(path, headers=version).status_code == 204
    assert workspace.post(restore, headers=deleted).status_code == 412

    async def expire():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await db.execute(
                "UPDATE documents SET restore_until = now() WHERE id=$1",
                doc_id,
            )
        finally:
            await db.close()

    asyncio.run(expire())
    assert workspace.get(trash).json() == []
    assert workspace.post(restore, headers=deleted).status_code == 404


def test_restore_requires_active_owned_repository(workspace):
    repo = repository(workspace)
    created = workspace.post(
        repo + "/documents",
        json={"title": "private", "markdown": "note", "type": "proposal"},
    )
    doc_id = created.json()["document_id"]
    version = {"If-Match": created.headers["etag"]}
    path = API + "/documents/" + doc_id
    assert workspace.delete(path, headers=version).status_code == 204
    trash = repo + "/deleted-documents"
    restore = trash + "/" + doc_id + "/restore"
    (item,) = workspace.get(trash).json()
    deletion = {"If-Match": f'"{item["deleted_at"]}"'}
    other = workspace.post(API + "/repositories", json={"name": "other"}).json()
    wrong = API + "/repositories/" + other["id"] + "/deleted-documents/"
    assert (
        workspace.post(wrong + doc_id + "/restore", headers=deletion).status_code == 404
    )
    login(workspace)
    assert workspace.get(trash).status_code == 404
    assert workspace.post(restore, headers=deletion).status_code == 404


@pytest.fixture
def decisions(workspace, monkeypatch):
    calls = []

    async def decide(self, title, markdown):
        calls.append(title)
        if title == "B":
            raise TimeoutError
        scores = dict.fromkeys(CRITERIA, 0.0)
        if title == "tie":
            scores.update(proposal=0.452, decision=0.448, evidence=0.1)
        else:
            scores.update(proposal=0.8, decision=0.2)
        return Recommendation("fake-v1", "proposal", scores, False)

    monkeypatch.setattr(OpenRouterDecisions, "decide", decide)
    return calls


def test_decision_state():
    import json

    body = '한글"\\' * 10000
    state, truncated = decision_state("제목", body)
    assert truncated and len(state.encode()) <= 32768
    assert body.startswith(json.loads(state)["markdown"])
    assert decision_state("title", "body")[1] is False


@pytest.mark.parametrize("kind", ["cli", "mcp"])
def test_submission(workspace, decisions, kind):
    client = workspace
    repo = repository(client)

    def grant(scope):
        response = client.post(
            repo + "/grants", json={"client_kind": kind, "scopes": [scope]}
        )
        assert response.status_code == 201
        return response.json()

    writer = grant("candidates:submit")
    reader = grant("documents:read")
    headers = {
        "Authorization": "Bearer " + writer["token"],
        "Idempotency-Key": str(uuid4()),
    }
    read = {"Authorization": "Bearer " + reader["token"]}
    document, head = str(uuid4()), str(uuid4())
    entry = {
        "id": head,
        "parent_id": None,
        "title": "proposal",
        "markdown": "idea",
        "saved_at": (datetime.now(UTC) - timedelta(days=1)).isoformat(),
    }
    body = {
        "document_id": document,
        "base_head_id": None,
        "head_id": head,
        "revisions": [entry],
    }
    url = repo + "/submissions"
    assert client.post(url, json=body, headers={**headers, **read}).status_code == 403
    assert (
        client.post(url, json={**body, "summary": "local"}, headers=headers).status_code
        == 422
    )
    assert (
        client.post(
            url, json={**body, "probabilities": {"decision": 1}}, headers=headers
        ).status_code
        == 422
    )
    first = client.post(url, json=body, headers=headers)
    assert first.status_code == 200
    assert client.post(url, json=body, headers=headers).json() == first.json()
    storage = client.get(API + "/home").json()["storage"]
    assert storage["breakdown"]["inbox"] == storage["used_bytes"] == MIN_REVISION_BYTES
    altered = {**body, "revisions": [{**entry, "title": "changed"}]}
    assert (
        client.post(
            url, json=altered, headers={**headers, "Idempotency-Key": str(uuid4())}
        ).status_code
        == 409
    )
    assert len(client.get(repo + "/candidates").json()["items"]) == 1
    path = API + "/documents/" + document
    assert client.get(path, headers=read).status_code == 404
    review = API + "/candidates/" + document
    pending = client.get(review)
    assert decisions == ["proposal"]
    assert pending.json()["probabilities"]["proposal"] == 0.8
    assert pending.json()["type"] is None
    assert pending.json()["agent"] == "unknown"
    assert pending.json()["source"] == kind
    assert pending.json()["decision_truncated"] is False
    pending = client.patch(
        review,
        headers={"If-Match": pending.headers["etag"]},
        json={"type": "question"},
    )
    assert decisions == ["proposal"]
    assert pending.json()["probabilities"]["proposal"] == 0.8
    edited = client.patch(
        review,
        headers={"If-Match": pending.headers["etag"]},
        json={
            "type": "proposal",
            "title": "confirmed",
            "commits": [{"commit_id": "a" * 40}],
        },
    )
    assert edited.status_code == 200
    assert edited.json()["agent"] == "human"
    assert edited.json()["source"] == kind
    group = client.get(API + "/submissions").json()["items"][0]
    assert group["source"] == group["candidates"][0]["source"] == kind
    assert edited.json()["probabilities"] is None
    assert edited.json()["decision_truncated"] is None
    assert decisions == ["proposal", "confirmed"]
    refreshed = client.get(review).json()
    assert refreshed["type"] == "proposal"
    assert refreshed["decision_truncated"] is False
    assert (
        client.post(
            review + "/register", headers={"If-Match": edited.headers["etag"]}
        ).status_code
        == 200
    )
    assert client.get(path, headers=headers).status_code == 403
    assert client.get(path, headers=read).json()["title"] == "confirmed"
    revisions = client.get(path + "/revisions").json()["items"]
    assert [(r["agent"], r["source"]) for r in revisions] == [
        ("human", kind),
        ("unknown", kind),
    ]
    assert client.get(path).json()["source"] == kind
    assert client.get(repo + "/documents").json()["items"][0]["source"] == kind
    assert client.get(API + "/documents").json()["items"][0]["source"] == kind
    assert client.get(API + "/search?q=confirmed").json()["items"][0]["source"] == kind
    history = API + "/search?include_revisions=true&agent="
    assert client.get(history + "unknown").json()["count"] == 1
    assert client.get(history + "mcp").json()["count"] == 0
    assert client.get(repo + "/timeline").json()["agents_30d"] == {
        "unknown": 1,
        "human": 1,
    }
    assert (
        len(client.get(repo + "/search?q=confirmed", headers=read).json()["items"]) == 1
    )
    usage = client.get(API + "/home").json()["agent_reads"]
    assert usage["used"] == 0 and usage["limit"] == 20
    clients = client.get(API + "/connections").json()["clients"]
    connection = next(item for item in clients if item["id"] == reader["id"])
    assert connection["read_count"] == 2 and connection["last_read_at"] is not None
    original = client.get(path).json()
    assert original["commits"][0]["commit_id"] == "a" * 40
    headers = {"If-Match": '"' + original["revision_id"] + '"'}
    assert (
        client.patch(
            path, headers=headers, json={"commits": [{"commit_id": "a" * 40}] * 2}
        ).status_code
        == 422
    )
    changed = client.patch(path, headers=headers, json={"commits": []}).json()
    assert (
        changed["revision_id"] != original["revision_id"] and changed["commits"] == []
    )
    assert all(
        changed[k] == original[k] for k in ("title", "markdown", "links", "type")
    )
    assert client.delete(repo + "/grants/" + reader["id"]).status_code == 204
    assert client.get(path, headers=read).status_code == 401
    login(client)
    assert client.get(path).status_code == 404
    assert client.get(repo).status_code == 404


def test_web_login_contract(workspace):
    url = API + "/auth/login"
    identity = {"provider": "google", "subject": "12345", "display_name": "user"}
    for invalid in (
        {"provider": "unsupported"},
        {"provider": "Google"},
        {"subject": " "},
        {"subject": "a@b.com"},
        {"subject": "@name"},
        {"subject": 123},
    ):
        result = workspace.post(url, json={**identity, **invalid})
        assert result.status_code == 422
        assert result.json()["error"]["code"] == "invalid_request"
    workspace.post(url, json=identity)
    owner = complete(workspace)["id"]
    assert workspace.post(url, json=identity).json()["id"] == owner
    workspace.post(url, json={**identity, "provider": "x"})
    assert complete(workspace)["id"] != owner


def test_web_repository_contract(workspace, postgres_url):
    login(workspace)
    url = API + "/repositories"
    invalid = [
        {"visibility": "invalid"},
        {"name": "   "},
        {"name": "가" * 51},
        {"description": "x" * 301},
    ]
    for values in invalid:
        result = workspace.post(url, json={"name": "repo", **values})
        assert result.status_code == 422
        assert result.json()["error"]["code"] == "invalid_request"
    rejected = workspace.post(url, json={"name": "repo", "visibility": "public"})
    assert rejected.status_code == 400
    assert rejected.json()["error"]["code"] == "public_repository_disabled"
    assert not workspace.get(url).json()["items"]
    fields = {"name": "가" * 50, "description": "가" * 300}
    padded = {**fields, "name": f"  {fields['name']}  "}
    result = workspace.post(url, json=padded)
    assert result.status_code == 201
    expected = {
        **fields,
        "id": result.json()["id"],
        "visibility": "private",
        "document_count": 0,
        "pending_count": 0,
        "updated_at": result.json()["updated_at"],
        "start_document_id": None,
    }
    assert result.json() == expected
    detail = url + "/" + expected["id"]
    assert workspace.get(url).json()["items"] == [expected]
    assert workspace.get(detail).json() == expected
    for patch in (
        {"name": "blocked", "visibility": "public"},
        {"visibility": "public"},
    ):
        rejected = workspace.patch(detail, json=patch)
        assert rejected.status_code == 400
        assert rejected.json()["error"]["code"] == "public_repository_disabled"
        assert workspace.get(detail).json() == expected
    for values in invalid:
        rejected = workspace.patch(detail, json={"name": "repo", **values})
        assert rejected.status_code == 422
    assert workspace.get(detail).json() == expected
    assert workspace.patch(detail, json=padded).json()["name"] == fields["name"]
    updated = workspace.patch(detail, json={"name": "  한 "}).json()
    assert updated["name"] == "한"
    assert updated["description"] == fields["description"]
    assert updated["visibility"] == "private"
    assert (
        workspace.patch(detail, json={"name": "updated", "description": None}).json()[
            "description"
        ]
        is None
    )
    legacy_name, legacy_description = "이" * 51, "설" * 500

    async def seed_legacy():
        db = await asyncpg.connect(
            user="mvp", database="postgres", host=postgres_url.split("?host=")[1]
        )
        try:
            await db.execute(
                "UPDATE repositories SET name=$1, description=$2 WHERE id=$3",
                legacy_name,
                legacy_description,
                expected["id"],
            )
        finally:
            await db.close()

    asyncio.run(seed_legacy())
    for item in (workspace.get(url).json()["items"][0], workspace.get(detail).json()):
        assert item["name"] == legacy_name
        assert item["description"] == legacy_description
    renamed = workspace.patch(detail, json={"name": "updated"}).json()
    assert renamed["description"] == legacy_description
    created = workspace.post(url, json={"name": "default"}).json()
    assert created["visibility"] == "private" and created["description"] is None


def test_web_openapi(workspace):
    schema = workspace.get("/openapi.json").json()
    models = schema["components"]["schemas"]
    assert models["Login"]["properties"]["provider"]["enum"] == [
        "google",
        "x",
        "github",
    ]
    assert models["RepositoryInput"]["properties"]["visibility"]["default"] == "private"
    assert models["RepositoryView"]["properties"]["visibility"]["enum"] == [
        "private",
        "public",
    ]
    for suffix, method in [("", "post"), ("/{repository_id}", "patch")]:
        operation = schema["paths"][API + "/repositories" + suffix][method]
        assert (
            "public_repository_disabled" in operation["responses"]["400"]["description"]
        )
    responses = schema["paths"][API + "/repositories"]["post"]["responses"]
    assert responses["422"]["description"] == "invalid_request"
    assert responses["201"]["content"]["application/json"]["schema"]["$ref"].endswith(
        "/RepositoryView"
    )


def test_email_flow(workspace, monkeypatch):
    from crowdians_api.infrastructure import mail

    codes = []

    async def capture(settings, email, purpose, code, *, locale):
        codes.append(code)

    monkeypatch.setattr(mail, "send_code", capture)
    workspace.cookies.clear()
    path = API + "/auth/email"
    email = "signup@example.com"
    credentials = {"email": email, "password": token_hex(16)}

    def post(action, body):
        return workspace.post(path + "/" + action, json=body)

    def error(action, body):
        return post(action, body).json()["error"]["code"]

    missing = post("password-reset/request", {"email": "missing@example.com"})
    assert missing.status_code == 200 and missing.json()["resend_in_seconds"] == 60
    assert not codes
    assert error("signup", {**credentials, "password": "short"}) == "invalid_request"
    assert error("signup", {**credentials, "email": "invalid"}) == "invalid_request"
    initial = post("signup", credentials).json()
    assert initial["expires_in_seconds"] == 300
    assert initial["resend_in_seconds"] == 60
    original_credentials = credentials
    credentials = {**original_credentials, "password": token_hex(16)}
    resumed = post("signup", credentials)
    assert resumed.status_code == 200
    assert resumed.headers["cache-control"] == "no-store"
    assert "set-cookie" not in resumed.headers
    delivery = resumed.json()
    assert delivery["email"] == email
    assert delivery["expires_at"] == initial["expires_at"]
    assert delivery["resend_at"] == initial["resend_at"]
    assert 0 < delivery["resend_in_seconds"] <= 60
    assert delivery["expires_in_seconds"] == delivery["resend_in_seconds"] + 240
    assert len(codes) == 1
    payload = {"email": email, "purpose": "signup"}
    assert error("resend", payload) == "resend_cooldown"
    wrong = f"{(int(codes[-1]) + 1) % 1000000:06d}"
    assert error("verify", {**payload, "code": wrong}) == "code_mismatch"
    assert post("verify", {**payload, "code": codes[-1]}).status_code == 200
    complete(workspace)
    assert error("verify", {**payload, "code": codes[-1]}) == "code_expired"
    assert error("login", original_credentials) == "invalid_credentials"
    assert (
        error("login", {**credentials, "email": "missing@example.com"})
        == "invalid_credentials"
    )
    assert post("login", credentials).status_code == 200
    assert len(codes) == 1
    reset = post("password-reset/request", {"email": email})
    assert reset.status_code == 200
    assert reset.json()["resend_in_seconds"] == 60
    assert post(
        "verify", {"email": email, "purpose": "password-reset", "code": codes[-1]}
    ).json()["verified"]
    password = token_hex(16)
    assert post("password-reset/confirm", {"password": password}).status_code == 204
    assert workspace.get(API + "/users/me").status_code == 401
    assert error("password-reset/confirm", {"password": password}) == "invalid_reset"
    assert error("login", credentials) == "invalid_credentials"
    assert post("login", {"email": email, "password": password}).status_code == 200
    for _ in range(16):
        result = post("password-reset/request", {"email": "rate@example.com"})
    assert result.status_code == 429


def test_password_reset_daily_failures(workspace, postgres_url, monkeypatch):
    from crowdians_api.infrastructure import mail
    from crowdians_api.presentation.email_auth import token_digest

    codes = []

    async def capture(settings, email, purpose, code, *, locale):
        codes.append(code)

    monkeypatch.setattr(mail, "send_code", capture)
    workspace.cookies.clear()
    email = "guess@example.com"
    credentials = {"email": email, "password": token_hex(16)}

    def post(action, body):
        return workspace.post(
            API + "/auth/email/" + action,
            json=body,
            headers={"X-Client-IP": "203.0.113.77"},
        )

    def execute(query, *args):
        async def run():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                await db.execute(query, *args)
            finally:
                await db.close()

        asyncio.run(run())

    def later():
        # Skip the resend cooldown and the 10-minute limits, but not the daily one.
        execute("UPDATE email_accounts SET resend_at=NULL WHERE email=$1", email)
        execute(
            "DELETE FROM email_request_limits WHERE until < now() + interval '1 hour'"
        )

    def request():
        return post("password-reset/request", {"email": email})

    def verify(code):
        return post(
            "verify", {"email": email, "purpose": "password-reset", "code": code}
        )

    def wrong():
        return f"{(int(codes[-1]) + 1) % 1000000:06d}"

    def limited(result):
        assert result.status_code == 429
        assert result.json()["error"]["code"] == "reset_limited"
        assert 86000 < int(result.headers["Retry-After"]) <= 86400

    assert post("signup", credentials).status_code == 200
    signup = {"email": email, "purpose": "signup"}
    assert post("verify", {**signup, "code": wrong()}).status_code == 422
    assert post("verify", {**signup, "code": codes[-1]}).status_code == 200
    complete(workspace)

    for failures in (4, 5, 1):
        later()
        assert request().status_code == 200
        for _ in range(failures):
            assert verify(wrong()).json()["error"]["code"] == "code_mismatch"
    sent = len(codes)
    # The daily limit is still reported once the 10-minute limit applies too.
    for _ in range(16):
        limited(verify(codes[-1]))
    limited(request())
    # Exhausting reset attempts must not block a legitimate sign-in.
    assert post("login", credentials).status_code == 200
    later()
    limited(request())
    limited(post("resend", {"email": email, "purpose": "password-reset"}))
    assert len(codes) == sent
    assert post("login", credentials).status_code == 200

    execute(
        "UPDATE email_request_limits SET until=now() WHERE key=$1",
        token_digest("reset-failures:" + email),
    )
    assert request().status_code == 200
    assert verify(codes[-1]).status_code == 200


def test_expired_daily_limits_start_a_new_day(workspace, postgres_url):
    from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

    from crowdians_api.infrastructure.persistence.models import RequestLimit
    from crowdians_api.presentation.email_auth import count_request, token_digest

    async def run():
        engine = create_async_engine(postgres_url)
        try:
            async with AsyncSession(engine) as db:
                now = datetime.now(UTC)
                key = token_digest("expired")
                db.add(
                    RequestLimit(key=key, until=now - timedelta(seconds=1), count=10)
                )
                await db.flush()
                for expected in (1, 2):
                    await count_request(db, "expired", timedelta(hours=24))
                    row = await db.get(RequestLimit, key, populate_existing=True)
                    assert row.count == expected
                    assert row.until > now + timedelta(hours=23)
                await db.rollback()
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_daily_mail_limits(workspace, postgres_url, monkeypatch):
    from crowdians_api.infrastructure import mail
    from crowdians_api.presentation.email_auth import token_digest

    sent = []
    unavailable = False

    async def capture(settings, email, purpose, code, *, locale):
        if unavailable:
            raise mail.DeliveryUnavailable
        sent.append(email)

    monkeypatch.setattr(mail, "send_code", capture)
    workspace.cookies.clear()

    def execute(query, *args):
        async def run():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                await db.execute(query, *args)
            finally:
                await db.close()

        asyncio.run(run())

    def later():
        # Skip the resend cooldown and the 10-minute limits, but not the daily ones.
        execute("UPDATE email_accounts SET resend_at=NULL")
        execute(
            "DELETE FROM email_request_limits WHERE until < now() + interval '1 hour'"
        )

    def signup(email, ip):
        return workspace.post(
            API + "/auth/email/signup",
            json={"email": email, "password": token_hex(16)},
            headers={"X-Client-IP": ip},
        )

    def limited(result):
        assert result.status_code == 429
        assert result.json()["error"]["code"] == "mail_limited"
        assert 86000 < int(result.headers["Retry-After"]) <= 86400

    email = "mailbox@example.com"
    unavailable = True
    # Provider errors are private. An accepted request still consumes one slot.
    assert signup(email, "8.8.8.8").status_code == 200
    assert sent == []
    unavailable = False
    for _ in range(4):
        later()
        assert signup(email, "8.8.8.8").status_code == 200
    later()
    # The daily limit is still reported once the 10-minute limit applies too.
    for _ in range(16):
        limited(signup(email, "8.8.4.4"))
    assert len(sent) == 4
    later()
    for number in range(15):
        assert signup(f"mail{number}@example.com", "8.8.8.8").status_code == 200
    limited(signup("mail15@example.com", "8.8.8.8"))
    # Both limits apply here. The mailbox limit ends first, so the address limit is reported.
    execute(
        "UPDATE email_request_limits SET until=now() + interval '2 hours' WHERE key=$1",
        token_digest("mail:" + email),
    )
    limited(signup(email, "8.8.8.8"))
    assert signup("mail15@example.com", "8.8.4.4").status_code == 200
    execute(
        "UPDATE email_request_limits SET until=now() WHERE key=$1",
        token_digest("mail:" + email),
    )
    assert signup(email, "8.8.4.4").status_code == 200


def test_parallel_mail_from_one_address(workspace, postgres_url, monkeypatch):
    from crowdians_api.infrastructure import mail

    started, release = Event(), Event()

    async def capture(settings, email, purpose, code, *, locale):
        started.set()
        async with asyncio.timeout(10):
            while not release.is_set():
                await asyncio.sleep(0.01)

    monkeypatch.setattr(mail, "send_code", capture)

    def signup(email, ip):
        return workspace.post(
            API + "/auth/email/signup",
            json={"email": email, "password": token_hex(16)},
            headers={"X-Client-IP": ip},
        )

    # A pending provider call cannot allow another request past the daily cap.
    from crowdians_api.presentation.email_auth import token_digest

    async def seed():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await db.execute(
                "INSERT INTO email_request_limits (key, until, count)"
                " VALUES ($1, now() + interval '1 day', 19)",
                token_digest("mail-ip:9.9.9.9"),
            )
        finally:
            await db.close()

    asyncio.run(seed())
    with ThreadPoolExecutor(1) as pool:
        first = pool.submit(signup, "parallel1@example.com", "9.9.9.9")
        try:
            assert started.wait(10)
            result = signup("parallel2@example.com", "9.9.9.9")
        finally:
            release.set()
        assert result.status_code == 429
        assert result.json()["error"]["code"] == "mail_limited"
        assert first.result().status_code == 200
    assert signup("parallel2@example.com", "9.9.9.9").status_code == 429


def test_locked_expired_limit_does_not_block_others(workspace, postgres_url):
    credentials = {"email": "waiting@example.com", "password": token_hex(16)}

    def login():
        return workspace.post(API + "/auth/email/login", json=credentials)

    async def run():
        db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await db.execute(
                "INSERT INTO email_request_limits (key, until, count)"
                " VALUES ($1, now() - interval '1 second', 1)",
                b"locked",
            )
            async with db.transaction():
                await db.execute(
                    "SELECT 1 FROM email_request_limits WHERE key=$1 FOR UPDATE",
                    b"locked",
                )
                return await asyncio.wait_for(asyncio.to_thread(login), 5)
        finally:
            await db.close()

    assert asyncio.run(run()).status_code == 401


def test_parallel_requests_after_limits_expire(workspace, postgres_url):
    from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
    from starlette.requests import Request

    from crowdians_api.infrastructure.persistence.models import RequestLimit
    from crowdians_api.presentation.email_auth import throttle, token_digest

    headers = [(b"x-client-ip", b"1.1.1.1")]
    request = Request({"type": "http", "headers": headers, "client": None})
    keys = [token_digest("ip:1.1.1.1"), token_digest("email:parallel")]

    async def run():
        engine = create_async_engine(postgres_url, pool_size=8)

        async def once():
            async with AsyncSession(engine) as db:
                await throttle(db, request, "parallel")

        try:
            # Without releasing the cleanup locks, about one round in ten deadlocks.
            for _ in range(60):
                async with AsyncSession(engine) as db:
                    past = datetime.now(UTC) - timedelta(seconds=1)
                    for key in keys:
                        await db.merge(RequestLimit(key=key, until=past, count=9))
                    await db.commit()
                await asyncio.gather(*(once() for _ in range(8)))
                async with AsyncSession(engine) as db:
                    for key in keys:
                        assert (await db.get(RequestLimit, key)).count == 8
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_mail_limits_only_group_public_addresses():
    from starlette.requests import Request

    from crowdians_api.presentation.email_auth import mail_limits

    def labels(ip):
        headers = [(b"x-client-ip", ip.encode())]
        request = Request({"type": "http", "headers": headers, "client": None})
        return [label for label, _, _ in mail_limits(request, "a@example.com")]

    for ip in ("unknown", "127.0.0.1", "172.18.0.1", "fd00::1"):
        assert labels(ip) == ["mail:a@example.com"]
    assert labels("8.8.8.8")[1] == "mail-ip:8.8.8.8" == labels("::ffff:8.8.8.8")[1]
    assert labels("2606:4700::1")[1] == labels("2606:4700::ffff:1")[1]
    assert labels("2606:4700::1")[1] != labels("2606:4700:0:1::1")[1]


def test_signup_cooldown_without_matching_cookie(workspace, monkeypatch):
    from crowdians_api.infrastructure import mail

    sent = []

    async def capture(settings, email, purpose, code, *, locale):
        sent.append(email)

    monkeypatch.setattr(mail, "send_code", capture)
    path = API + "/auth/email/signup"
    credentials = {"email": "other@example.com", "password": token_hex(16)}
    assert workspace.post(path, json=credentials).status_code == 200
    workspace.cookies.clear()
    for headers in [{}, {"Cookie": "signupToken=" + token_hex(32)}]:
        result = workspace.post(path, json=credentials, headers=headers)
        assert result.status_code == 429
        assert result.json()["error"]["code"] == "resend_cooldown"
        assert 0 < int(result.headers["Retry-After"]) <= 60
    assert sent == [credentials["email"]]


def test_onboarding(workspace, image_worker, monkeypatch):
    from base64 import b64decode

    identity = {"provider": "github", "subject": "112233", "display_name": "user"}
    assert workspace.post(API + "/auth/login", json=identity).status_code == 200
    complete(workspace)
    url = API + "/users/me"
    for name, code in [(" ", "nickname_required"), ("a", "nickname_length")]:
        assert (
            workspace.patch(url + "/profile", json={"nickname": name}).json()["error"][
                "code"
            ]
            == code
        )
    body = {
        "nickname": "사용자",
        "birth_date": "2000-02-29",
        "occupations": ["창업", "기타"],
    }
    profile = workspace.patch(url + "/profile", json=body)
    assert profile.status_code == 200
    assert profile.json()["occupations"] == ["founder", "other"]
    assert workspace.patch(
        url + "/profile", json={"occupations": ["frontend_dev"]}
    ).json()["occupations"] == ["frontend_dev"]
    assert (
        workspace.patch(url + "/profile", json={"occupations": ["unknown"]}).status_code
        == 422
    )
    assert workspace.get(url + "/profile").json()["nickname"] == body["nickname"]
    image = url + "/profile/image"
    assert (
        workspace.post(image, files={"file": ("file.png", b"bad")}).status_code == 415
    )
    png = b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
        "+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )
    assert (
        workspace.post(image, files={"file": ("file.jpg", png, "image/png")}).status_code
        == 415
    )
    saved = workspace.post(image, files={"file": ("file.png", png)})
    assert saved.status_code == 200
    before = workspace.get(image)
    assert before.headers["content-type"] == "image/png"
    assert before.headers["cache-control"] == "private, no-store"
    with monkeypatch.context() as patch:
        patch.setenv("PROFILE_IMAGE_SOCKET", str(image_worker.with_name("absent.sock")))
        failed = workspace.post(image, files={"file": ("file.png", png)})
    assert failed.status_code == 503
    assert failed.json()["error"]["code"] == "temporarily_unavailable"
    assert failed.headers["cache-control"] == "no-store"
    assert workspace.get(image).content == before.content
    assert workspace.get(url + "/profile").json()["image_id"] == saved.json()["image_id"]
    suggestions = workspace.get(url + "/interests/suggestions").json()
    assert len(suggestions) == 20 and "startup" in suggestions and "ai" in suggestions
    tags = {
        "interests": ["ai", "직접 입력", "startup", "MyTag"],
        "recent_experience": "test",
    }
    payload = {**tags, "interests": ["AI", "직접 입력", "창업", "ai", "MyTag"]}
    assert workspace.put(url + "/interests", json=payload).json() == tags
    assert workspace.get(url + "/interests").json() == tags
    assert workspace.get(url).json()["onboarding_steps"] == [
        "profile",
        "interests",
    ]


def test_activity(workspace):
    repo = repository(workspace)
    docs = repo + "/documents"
    base = {"title": "first", "markdown": "note", "type": "question"}
    first = workspace.post(docs, json=base).json()
    second = workspace.post(
        docs, json={**base, "title": "other", "markdown": "see [[first]]"}
    ).json()
    assert second["link_count"] == 1
    assert (
        workspace.put(
            repo + "/start-document", json={"document_id": first["document_id"]}
        ).status_code
        == 200
    )
    assert (
        workspace.get(repo + "/overview").json()["start_revision"]["title"] == "first"
    )
    assert (
        len(
            workspace.get(
                API + "/documents/" + first["document_id"] + "/backlinks"
            ).json()["items"]
        )
        == 1
    )
    assert workspace.get(repo + "/graph").json()["link_count"] == 1
    assert workspace.get(API + "/search?q=note").json()["count"] == 1
    home_activity = workspace.get(API + "/home").json()["activity"]
    assert home_activity["today_created"] == 2
    assert home_activity["daily_max"] == 2
    assert (
        workspace.get(API + "/repositories?q=priv&sort=name").json()["items"][0][
            "document_count"
        ]
        == 2
    )
    cursor = workspace.get(repo + "/timeline?limit=1").json()["next_cursor"]
    assert len(workspace.get(repo + "/timeline?cursor=" + cursor).json()["items"]) == 2
    login(workspace)
    assert workspace.get(repo + "/graph").status_code == 404


def test_batches(workspace, decisions):
    repo = repository(workspace)
    grant = workspace.post(
        repo + "/grants",
        json={"client_kind": "cli", "scopes": ["candidates:submit", "documents:read"]},
    ).json()
    submission = str(uuid4())
    versions = {}
    for document in sorted([str(uuid4()), str(uuid4())], reverse=True):
        head = str(uuid4())
        entry = {
            "id": head,
            "parent_id": None,
            "title": "proposal",
            "markdown": "idea",
            "saved_at": "2026-12-12T00:00:00Z",
            "commits": [{"commit_id": "a" * 40, "title": "change"}],
        }
        body = {
            "document_id": document,
            "base_head_id": None,
            "head_id": head,
            "revisions": [entry],
            "agent": "codex",
            "submission_id": submission,
        }
        headers = {
            "Authorization": "Bearer " + grant["token"],
            "Idempotency-Key": str(uuid4()),
        }
        assert (
            workspace.post(
                repo + "/submissions", json=body, headers=headers
            ).status_code
            == 200
        )
        versions[document] = 1
    assert (
        workspace.get(API + "/submissions/" + submission).json()["candidate_count"] == 2
    )
    payload = {"versions": versions, "submission_id": submission}
    result = workspace.post(API + "/registrations", json=payload).json()
    assert result["new_documents"] == 2
    assert result["document_ids"] == list(versions)
    assert result["repository_id"] == repo.split("/")[-1]
    assert result["documents"] == [
        dict(document_id=key, repository_id=result["repository_id"]) for key in versions
    ]
    schema = workspace.get("/openapi.json").json()["components"]["schemas"][
        "BatchSummary"
    ]
    assert {"document_ids", "repository_id", "documents"} <= set(schema["required"])
    assert (
        workspace.get(API + "/documents/" + document, headers=headers).status_code
        == 200
    )
    assert workspace.get(API + "/connections").json()["clients"][0]["read_count"] == 1
    assert workspace.get(API + "/home").json()["agent_reads"]["used"] == 0
    assert (
        workspace.get(repo + "/timeline?event=batch").json()["items"][0][
            "registration_id"
        ]
        == result["registration_id"]
    )
    undo = API + "/registrations/" + result["registration_id"] + "/undo"
    assert workspace.post(undo).status_code == 204
    assert workspace.post(undo).status_code == 409
    assert (
        workspace.get(API + "/submissions").json()["items"][0]["candidate_count"] == 2
    )
    assert workspace.post(API + "/registrations", json=payload).status_code == 412

    other = workspace.post(API + "/repositories", json={"name": "second"}).json()["id"]
    path = API + "/repositories/" + other
    token = workspace.post(
        path + "/grants", json={"client_kind": "cli", "scopes": ["candidates:submit"]}
    ).json()["token"]
    doc_id, head_id = str(uuid4()), str(uuid4())
    sent = workspace.post(
        path + "/submissions",
        json=dict(
            document_id=doc_id,
            head_id=head_id,
            base_head_id=None,
            revisions=[dict(entry, id=head_id)],
        ),
        headers={"Authorization": "Bearer " + token, "Idempotency-Key": head_id},
    )
    assert sent.status_code == 200
    items = workspace.get(API + "/submissions").json()["items"]
    all_versions = {
        c["candidate_id"]: c["version"] for group in items for c in group["candidates"]
    }
    mixed = workspace.post(
        API + "/registrations", json={"versions": all_versions}
    ).json()
    assert mixed["repository_id"] is None
    assert mixed["document_ids"] == [*versions, doc_id]
    assert mixed["documents"] == [
        *result["documents"],
        dict(document_id=doc_id, repository_id=other),
    ]


def test_github(workspace, monkeypatch):
    from crowdians_api.infrastructure import github

    async def metadata(token, path, params=None):
        if path == "/user":
            return {"id": 1, "login": "tester"}
        if path == "/user/repos":
            return [{"full_name": "owner/project", "default_branch": "main"}]
        assert path.lower() in (
            "/repos/owner/project/commits",
            "/repos/owner/other/commits",
        )
        offset = int("other" in path)
        return [
            {
                "sha": f"{minute:040x}",
                "commit": {
                    "message": "title\nbody",
                    "committer": {"date": f"2026-01-01T00:{minute:02d}:00Z"},
                },
            }
            for minute in range(offset, 40, 2)
        ]

    monkeypatch.setattr(github, "metadata", metadata)
    repo = repository(workspace)
    url = API + "/connections/github"
    headers = {"X-GitHub-Token": token_hex(32)}
    assert workspace.put(url, headers=headers).status_code == 200
    assert workspace.get(url + "/repositories", headers=headers).status_code == 200
    path = url + "/repositories/" + repo.split("/")[-1]
    empty = {"repositories": [], "commits": []}
    assert workspace.get(path).json() == empty

    def sync(name, branch="main"):
        response = workspace.put(
            path, headers=headers, json={"full_name": name, "branch": branch}
        )
        assert response.status_code == 200
        return response.json()["synced_at"]

    sync("owner/project")
    original = workspace.get(path).json()
    assert original["commits"][0]["title"] == "title"
    # Exercise the previous schema with a populated binding in the isolated fixture.
    config = Config(str(ROOT / "alembic.ini"))
    command.downgrade(config, "0003")
    command.upgrade(config, "0004")
    # The running app uses the current ORM, including columns added after 0004.
    command.upgrade(config, "head")
    assert workspace.get(path).json() == original
    sync("owner/other")
    latest = sync("Owner/Project", "dev")
    result = workspace.get(path).json()
    assert len(result["repositories"]) == 2
    assert {
        "full_name": "Owner/Project",
        "branch": "dev",
        "synced_at": latest,
    } in result["repositories"]
    assert [int(c["commit_id"], 16) for c in result["commits"]] == list(
        range(39, 9, -1)
    )
    assert [c["repository_full_name"] for c in result["commits"]] == [
        "owner/other",
        "Owner/Project",
    ] * 15
    assert workspace.delete(path).status_code == 422
    for _ in range(2):
        assert (
            workspace.delete(path, params={"full_name": "owner/project"}).status_code
            == 204
        )
    remaining = workspace.get(path).json()
    assert [r["full_name"] for r in remaining["repositories"]] == ["owner/other"]
    assert len(remaining["commits"]) == 20
    assert (
        workspace.delete(path, params={"full_name": "owner/other"}).status_code == 204
    )
    assert workspace.get(path).json() == empty
    schema = workspace.get("/openapi.json").json()
    params = schema["paths"][url + "/repositories/{repository_id}"]["delete"][
        "parameters"
    ]
    assert any(p["name"] == "full_name" and p["required"] for p in params)
    assert workspace.delete(url).status_code == 204


def test_repository_sorting(workspace):
    login(workspace)
    url = API + "/repositories"
    first, second = [
        url + "/" + workspace.post(url, json={"name": name}).json()["id"]
        for name in ("Zulu", "alpha")
    ]
    grant = workspace.post(
        second + "/grants", json={"client_kind": "cli", "scopes": ["candidates:submit"]}
    ).json()
    revision = str(uuid4())
    submitted = workspace.post(
        second + "/submissions",
        headers={
            "Authorization": "Bearer " + grant["token"],
            "Idempotency-Key": str(uuid4()),
        },
        json={
            "document_id": str(uuid4()),
            "head_id": revision,
            "base_head_id": None,
            "revisions": [
                {
                    "id": revision,
                    "parent_id": None,
                    "title": "pending",
                    "markdown": "notes",
                    "saved_at": "2026-12-12T00:00:00Z",
                }
            ],
        },
    )
    assert submitted.status_code == 200
    created = workspace.post(
        first + "/documents",
        json={"title": "doc", "markdown": "notes", "type": "question"},
    )
    assert created.status_code == 201
    for sort, ascending in {
        "name": ["alpha", "Zulu"],
        "created": ["Zulu", "alpha"],
        "documents": ["alpha", "Zulu"],
        "pending": ["Zulu", "alpha"],
        "updated": ["alpha", "Zulu"],
    }.items():
        for order in (None, "asc", "desc"):
            params = {"sort": sort}
            if order:
                params["order"] = order
            expected = (
                ascending
                if (order or ("asc" if sort == "name" else "desc")) == "asc"
                else ascending[::-1]
            )
            assert [
                r["name"] for r in workspace.get(url, params=params).json()["items"]
            ] == expected, (sort, order)
    assert workspace.get(url + "?order=up").status_code == 422
    assert workspace.get(url + "?sort=other").status_code == 422
    params = {
        p["name"]: p
        for p in workspace.get("/openapi.json").json()["paths"][url]["get"][
            "parameters"
        ]
    }
    assert set(params["sort"]["schema"]["enum"]) == {
        "updated",
        "name",
        "created",
        "pending",
        "documents",
    }
    assert params["order"]["schema"]["anyOf"][0]["enum"] == ["asc", "desc"]


def test_candidate_link_details(workspace, decisions):
    def create(repo, title):
        return workspace.post(
            repo + "/documents",
            json={"title": title, "markdown": "body", "type": "question"},
        )

    foreign = create(repository(workspace), "foreign").json()
    repo = repository(workspace)
    target = create(repo, "original")
    target_id = target.json()["document_id"]
    path = API + "/documents/" + target_id
    assert (
        workspace.patch(
            path,
            json={"title": "latest", "markdown": "body", "type": "decision"},
            headers={"If-Match": target.headers["etag"]},
        ).status_code
        == 200
    )
    token = workspace.post(
        repo + "/grants", json={"client_kind": "cli", "scopes": ["candidates:submit"]}
    ).json()["token"]
    group = str(uuid4())

    def submit(title, submission, links=None, expected=200):
        document, head = str(uuid4()), str(uuid4())
        entry = {
            "id": head,
            "parent_id": None,
            "title": title,
            "markdown": "body",
            "saved_at": "2026-12-12T00:00:00Z",
            "links": links or [],
        }
        payload = {
            "document_id": document,
            "base_head_id": None,
            "head_id": head,
            "revisions": [entry],
            "submission_id": submission,
        }
        result = workspace.post(
            repo + "/submissions",
            headers={
                "Authorization": "Bearer " + token,
                "Idempotency-Key": str(uuid4()),
            },
            json=payload,
        )
        assert result.status_code == expected
        return document

    peer = submit("peer", group)
    other = submit("other", str(uuid4()))
    links = [
        {
            "target_document_id": target_id,
            "target_revision_id": target.json()["revision_id"],
        },
        {"target_document_id": target_id},
        {"target_document_id": peer},
        {"target_document_id": other},
        {"target_document_id": foreign["document_id"]},
    ]
    submit("foreign", group, links, expected=409)
    links.pop()
    links.append({"target_document_id": submit("other2", str(uuid4()))})
    candidate = API + "/candidates/" + submit("review", group, links)
    response = workspace.get(candidate)
    rows = response.json()["links"]
    assert [r["kind"] for r in rows] == [
        "registered",
        "registered",
        "same_submission",
        "missing",
        "missing",
    ]
    assert [r["title"] for r in rows] == ["original", "latest", "peer", None, None]
    assert [r["type"] for r in rows] == ["question", "decision", "proposal", None, None]
    assert [r["revision_number"] for r in rows] == [1, None, None, None, None]
    assert [r["repository_name"] for r in rows] == [
        "private",
        "private",
        "private",
        None,
        None,
    ]
    assert rows[2]["short_id"] == peer[:8]
    edited = workspace.patch(
        candidate,
        json={"type": "decision"},
        headers={"If-Match": response.headers["etag"]},
    )
    assert edited.json()["links"] == rows
    doc = workspace.post(
        repo + "/documents",
        json={
            "title": "source",
            "markdown": "body",
            "type": "decision",
            "links": links[:1],
        },
    ).json()
    assert (
        workspace.get(API + "/documents/" + doc["document_id"]).json()["links"]
        == rows[:1]
    )
    latest = workspace.get(path)
    assert (
        workspace.delete(path, headers={"If-Match": latest.headers["etag"]}).status_code
        == 204
    )
    assert workspace.get(candidate).json()["links"][0]["kind"] == "missing"
    reviewed = workspace.patch(
        candidate,
        headers={"If-Match": edited.headers["etag"]},
        json={"markdown": "reviewed", "links": [{"target_document_id": peer}]},
    )
    assert reviewed.json()["source"] == "cli"
    assert reviewed.json()["agent"] == "human"
    assert reviewed.json()["type"] == "decision"
    reloaded = workspace.get(candidate).json()
    assert reloaded["markdown"] == "reviewed"
    assert [link["target_document_id"] for link in reloaded["links"]] == [peer]
    schemas = workspace.get("/openapi.json").json()["components"]["schemas"]
    for name in ("CandidateDetail", "Detail"):
        assert schemas[name]["properties"]["links"]["items"]["$ref"].endswith(
            "/LinkedDocument"
        )


def test_timeline_event_details(workspace, decisions):
    repo = repository(workspace)

    def create(title):
        return workspace.post(
            repo + "/documents",
            json={"title": title, "markdown": "body", "type": "question"},
        ).json()

    first, second = create("first"), create("second")
    grant = workspace.post(
        repo + "/grants", json={"client_kind": "cli", "scopes": ["candidates:submit"]}
    ).json()
    groups = [str(uuid4()), str(uuid4())]
    versions = {}
    # The CLI submits older drafts together, out of order. The edit and its
    # link fall outside the reporting window even though the batch is new.
    now = datetime.now(UTC)
    saved = [now - timedelta(days=days) for days in (40, 1, 2)]
    for i in range(3):
        document = first["document_id"] if i == 0 else str(uuid4())
        parent = first["revision_id"] if i == 0 else None
        head = str(uuid4())
        body = {
            "submission_id": groups[i % 2],
            "document_id": document,
            "base_head_id": parent,
            "head_id": head,
            "revisions": [
                {
                    "id": head,
                    "parent_id": parent,
                    "title": "source",
                    "markdown": "[[second]]" if not i else "body",
                    "saved_at": saved[i].isoformat(),
                }
            ],
        }
        result = workspace.post(
            repo + "/submissions",
            json=body,
            headers={
                "Authorization": "Bearer " + grant["token"],
                "Idempotency-Key": str(uuid4()),
            },
        )
        assert result.status_code == 200
        versions[document] = 1
    registration = workspace.post(
        API + "/registrations", json={"versions": versions}
    ).json()["registration_id"]
    timeline = workspace.get(repo + "/timeline").json()
    events = timeline["items"]
    assert timeline["counts_30d"] == {"registered": 4, "batch": 1}
    assert timeline["agents_30d"] == {"human": 2, "unknown": 2}
    today = now.date().isoformat()
    old, yesterday, earlier = [dt.date().isoformat() for dt in saved]
    assert [e["date"] for e in events] == [today] * 3 + [yesterday, earlier, old, old]
    assert events[0]["event"] == "batch"
    assert {e["event"] for e in events[-2:]} == {"edited", "linked"}
    assert events[-1]["revision_number"] == 2
    page = workspace.get(repo + "/timeline?limit=4").json()
    more = workspace.get(repo + "/timeline?cursor=" + page["next_cursor"]).json()
    assert page["items"] + more["items"] == events
    assert more["counts_30d"] == timeline["counts_30d"]
    activity = workspace.get(API + "/home").json()["activity"]
    dates = {today: 2, yesterday: 1, earlier: 1, old: 1}
    assert {d: n for d, n in activity["daily"].items() if n} == dates
    assert activity["today_created"] == activity["daily_max"] == 2
    assert activity["longest_streak"] == activity["current_streak"] == 3
    assert workspace.get(repo + "/overview").json()["daily_revisions"] == dates
    batch = [e for e in events if e["event"] == "batch"]
    assert len(batch) == 1
    documents = batch[0]["batch"].pop("documents")
    assert len(documents) == 3
    assert sum(d["is_new"] for d in documents) == 2
    assert {d["document_id"] for d in documents} == set(versions)
    assert batch[0]["batch"] == dict(
        registration_id=registration,
        candidate_count=3,
        submission_count=2,
        new_documents=2,
        revisions=1,
    )
    links = [e["added_links"] for e in events if e["event"] == "linked"]
    assert links == [
        [dict(document_id=second["document_id"], title="second", type="question")]
    ]
    assert all(e["batch"] is None for e in events if e["event"] != "batch")
    assert all(e["added_links"] == [] for e in events if e["event"] != "linked")
    path = API + "/documents/" + first["document_id"]
    response = workspace.get(path)
    assert (
        workspace.patch(
            path,
            json={
                "title": "edited",
                "type": "decision",
                "markdown": "still [[second]]",
            },
            headers={"If-Match": response.headers["etag"]},
        ).status_code
        == 200
    )
    assert len(workspace.get(repo + "/timeline?event=linked").json()["items"]) == 1
    assert (
        workspace.post(API + "/registrations/" + registration + "/undo").status_code
        == 409
    )
    schema = workspace.get("/openapi.json").json()["components"]["schemas"]["Event"]
    assert {"batch", "added_links"} <= set(schema["properties"])


def test_social_account_settings(workspace):
    login(workspace)
    profile = workspace.get(API + "/users/me").json()
    assert profile["providers"] == ["google"]
    assert profile["email"] is None and not profile["has_password"]
    body = {"current_password": token_hex(16), "new_password": token_hex(16)}
    result = workspace.post(API + "/auth/email/password/change", json=body)
    assert (
        result.status_code == 403
        and result.json()["error"]["code"] == "password_unavailable"
    )
    paths = workspace.get("/openapi.json").json()["paths"]
    assert "204" in paths[API + "/auth/logout-all"]["post"]["responses"]
    assert "429" in paths[API + "/auth/email/password/change"]["post"]["responses"]


def test_password_and_logout_scope(workspace, monkeypatch):
    from crowdians_api.infrastructure import mail

    codes = []

    async def capture(settings, email, purpose, code, *, locale):
        codes.append(code)

    monkeypatch.setattr(mail, "send_code", capture)
    workspace.cookies.clear()
    auth = API + "/auth"
    email_path = auth + "/email"
    email = "settings@example.org"
    old, new = token_hex(16), token_hex(16)

    def login_email(password):
        return workspace.post(
            email_path + "/login", json={"email": email, "password": password}
        )

    def session():
        return dict(workspace.cookies)

    def restore(cookies):
        workspace.cookies.clear()
        for key, value in cookies.items():
            workspace.cookies.set(
                key,
                value,
                domain="testserver.local",
                path="/" if key == "accessToken" else "/api/v1/auth",
            )

    def revoked(cookies):
        restore(cookies)
        assert workspace.get(API + "/users/me").status_code == 401
        assert workspace.post(auth + "/refresh").status_code == 401

    assert (
        workspace.post(
            email_path + "/signup", json={"email": email, "password": old}
        ).status_code
        == 200
    )
    assert (
        workspace.post(
            email_path + "/verify",
            json={"email": email, "purpose": "signup", "code": codes[-1]},
        ).status_code
        == 200
    )
    complete(workspace)
    first = session()
    workspace.cookies.clear()  # A separate browser must survive until the change.
    assert login_email(old).status_code == 200
    profile = workspace.get(API + "/users/me").json()
    assert (
        profile["email"] == email
        and profile["has_password"]
        and profile["providers"] == []
    )
    repo = (
        API
        + "/repositories/"
        + workspace.post(API + "/repositories", json={"name": "access"}).json()["id"]
    )
    grants = []
    for kind in ["cli", "mcp"]:
        grant = workspace.post(
            repo + "/grants", json={"client_kind": kind, "scopes": ["documents:read"]}
        ).json()
        grants.append({"Authorization": "Bearer " + grant["token"]})
    assert (
        workspace.post(
            email_path + "/password-reset/request", json={"email": email}
        ).status_code
        == 200
    )
    assert (
        workspace.post(
            email_path + "/verify",
            json={"email": email, "purpose": "password-reset", "code": codes[-1]},
        ).status_code
        == 200
    )
    pending_reset = session()

    def change(current, password):
        return workspace.post(
            email_path + "/password/change",
            json={"current_password": current, "new_password": password},
        )

    assert change(old, "short").status_code == 422
    invalid = change(new, old)
    assert (
        invalid.status_code == 403
        and invalid.json()["error"]["code"] == "invalid_current_password"
    )
    assert change(old, new).status_code == 204
    assert workspace.get(API + "/users/me").status_code == 200
    assert workspace.post(auth + "/refresh").status_code == 204
    current = session()
    revoked(first)
    restore(pending_reset)
    assert (
        workspace.post(
            email_path + "/password-reset/confirm", json={"password": old}
        ).status_code
        == 401
    )
    workspace.cookies.clear()
    assert login_email(old).status_code == 401
    assert login_email(new).status_code == 200
    for _ in range(3):
        assert change(old, new).status_code == 403
    assert change(old, new).status_code == 429
    assert workspace.post(auth + "/logout-all").status_code == 403
    proof = workspace.post(email_path + "/reauthenticate", json={"password": new})
    assert proof.status_code == 204
    last = session()
    assert workspace.post(auth + "/logout-all").status_code == 204
    assert not workspace.cookies.get("accessToken") and not workspace.cookies.get(
        "refreshToken"
    )
    revoked(current)
    revoked(last)
    for headers in grants:
        assert workspace.get(repo + "/documents", headers=headers).status_code == 401


def test_signup_display_name(workspace, monkeypatch):
    from crowdians_api.infrastructure import mail

    codes = []

    async def capture(settings, email, purpose, code, *, locale):
        assert not settings.email_delivery_enabled
        codes.append(code)

    monkeypatch.setattr(mail, "send_code", capture)
    url = API + "/auth/email"
    for locale in (None, "ko", "en"):
        workspace.cookies.clear()
        email = f"{uuid4()}@example.org"
        credentials = {"email": email, "password": token_hex(16)}
        assert workspace.post(url + "/signup", json=credentials).status_code == 200
        body = {"email": email, "purpose": "signup", "code": codes[-1]}
        if locale:
            body["locale"] = locale
        result = workspace.post(url + "/verify", json=body)
        assert result.status_code == 200
        assert result.json()["onboarding_required"]
        assert workspace.get(API + "/users/me").status_code == 401
        assert workspace.post(url + "/login", json=credentials).status_code == 401
        expected = PROFILE["nickname"]
        assert complete(workspace)["display_name"] == expected
        assert workspace.get(API + "/users/me").json()["display_name"] == expected
    assert (
        workspace.patch(
            API + "/users/me/profile", json={"nickname": "MyName"}
        ).status_code
        == 200
    )
    assert (
        workspace.post(url + "/login", json=credentials).json()["display_name"]
        == "MyName"
    )


def test_revision_authors_and_filters(workspace):
    repo = repository(workspace)
    grant = workspace.post(
        repo + "/grants",
        json={"client_kind": "cli", "scopes": ["candidates:submit", "documents:read"]},
    ).json()
    headers = {
        "Authorization": "Bearer " + grant["token"],
        "Idempotency-Key": str(uuid4()),
    }
    doc, first, last = (str(uuid4()) for _ in range(3))
    base = {"title": "decision", "markdown": "note", "saved_at": "2026-12-12T00:00:00Z"}
    body = {
        "document_id": doc,
        "base_head_id": None,
        "head_id": last,
        "agent": "codex",
        "revisions": [
            {**base, "id": first, "parent_id": None},
            {**base, "id": last, "parent_id": first, "agent": "claude-code"},
        ],
    }
    url = repo + "/submissions"
    assert workspace.post(url, json=body, headers=headers).status_code == 200
    assert workspace.post(url, json=body, headers=headers).status_code == 200
    body["revisions"][1]["agent"] = "antigravity"
    assert workspace.post(url, json=body, headers=headers).status_code == 409
    candidate = API + "/candidates/" + doc
    assert (
        workspace.get(repo + "/candidates").json()["items"][0]["agent"] == "claude-code"
    )
    group = workspace.get(API + "/submissions").json()["items"][0]
    assert group["agent"] == group["candidates"][0]["agent"] == "claude-code"
    assert group["mcp_client_name"] is None
    pending = workspace.get(candidate)
    typed = workspace.patch(
        candidate,
        headers={"If-Match": pending.headers["etag"]},
        json={"type": "proposal"},
    )
    assert typed.json()["agent"] == "claude-code"
    assert (
        workspace.post(
            candidate + "/register", headers={"If-Match": typed.headers["etag"]}
        ).status_code
        == 200
    )
    path = API + "/documents/" + doc
    detail = workspace.get(path)
    assert detail.json()["agent"] == "claude-code"
    assert detail.json()["source"] == "cli"
    assert (
        workspace.get(API + "/home").json()["recent_documents"][0]["agent"]
        == "claude-code"
    )
    assert (
        workspace.get(repo + "/overview").json()["recent_documents"][0]["agent"]
        == "claude-code"
    )
    for suffix in ("/documents", "/search"):
        assert not workspace.get(repo + suffix + "?agent=codex").json()["items"]
        assert (
            workspace.get(repo + suffix + "?agent=claude-code").json()["items"][0][
                "agent"
            ]
            == "claude-code"
        )
        assert workspace.get(repo + suffix + "?agent=invalid").status_code == 422
    assert workspace.get(API + "/search?agent=codex").json()["count"] == 0
    assert (
        workspace.get(API + "/search?agent=codex&include_revisions=true").json()[
            "count"
        ]
        == 1
    )
    updated = workspace.patch(
        path,
        json={"title": "edited", "markdown": "updated", "type": "proposal"},
        headers={"If-Match": detail.headers["etag"]},
    )
    assert updated.json()["agent"] == "human"
    assert updated.json()["source"] is None
    for auth in ({}, headers):
        rows = workspace.get(path + "/revisions", headers=auth).json()["items"]
        assert [row["agent"] for row in rows] == ["human", "claude-code", "codex"]
        assert [row["source"] for row in rows] == [None, "cli", "cli"]
    assert workspace.get(repo + "/timeline").json()["agents_30d"]["human"] == 1


def test_document_page_and_revision_navigation(workspace):
    first = repository(workspace)
    second_id = workspace.post(API + "/repositories", json={"name": "second"}).json()[
        "id"
    ]
    second = API + "/repositories/" + second_id
    url = API + "/documents"
    assert workspace.get(url, headers={"Cookie": ""}).status_code == 401
    assert workspace.get(url).json() == {"items": [], "count": 0, "next_cursor": None}

    def create(repo, title, **fields):
        result = workspace.post(
            repo + "/documents",
            json=dict(title=title, type="question", markdown="body", **fields),
        )
        assert result.status_code == 201
        return result.json()

    target = create(first, "Alpha")
    link = {
        "target_document_id": target["document_id"],
        "target_revision_id": target["revision_id"],
    }
    original = create(second, "Old", links=[link])
    path = url + "/" + original["document_id"]
    updated = workspace.patch(
        path,
        json={
            "title": "Zulu",
            "markdown": "changed",
            "type": "decision",
            "links": [link],
        },
        headers={"If-Match": '"' + original["revision_id"] + '"'},
    )
    assert updated.status_code == 200
    other = create(second, "Alpha")
    page = workspace.get(url + "?repository_id=&type=&agent=&limit=1&cursor=").json()
    assert page["items"][0]["document_id"] == other["document_id"]
    assert page["count"] == 3
    next_page = workspace.get(
        url, params={"cursor": page["next_cursor"], "limit": 2}
    ).json()
    assert next_page["count"] == 3 and next_page["next_cursor"] is None
    assert next_page["items"][0]["link_count"] == 1
    for endpoint in (API + "/search", second + "/search"):
        assert workspace.get(endpoint, params={"q": "x" * 513}).status_code == 422
        for query, count in (
            (" CHANGED  zu zu ", 1),
            ("Zulu absent", 0),
            ("   ", 3 if endpoint == API + "/search" else 2),
        ):
            assert (
                len(workspace.get(endpoint, params={"q": query}).json()["items"])
                == count
            )
    search = API + "/search?q=Zulu"
    assert workspace.get(search).json()["items"][0]["link_count"] == 1
    assert next_page["items"][0]["revision_id"] == updated.json()["revision_id"]
    params = {"sort": "title", "limit": 1}
    items = []
    for _ in range(3):
        data = workspace.get(url, params=params).json()
        items.extend(data["items"])
        params["cursor"] = data["next_cursor"]
    assert [r["title"] for r in items] == ["Alpha", "Alpha", "Zulu"]
    assert len({r["document_id"] for r in items}) == 3
    assert workspace.get(url + "?sort=title&order=desc").json()["items"] == items[::-1]
    assert (
        workspace.get(url + "?order=asc").json()["items"][0]["document_id"]
        == target["document_id"]
    )
    filtered = workspace.get(
        url, params={"repository_id": second_id, "type": "decision", "agent": "human"}
    ).json()
    assert (
        filtered["count"] == 1 and filtered["items"][0]["repository_name"] == "second"
    )
    assert workspace.get(url + "?agent=unknown").json()["count"] == 0
    for bad in [
        "limit=0",
        "limit=101",
        "sort=bad",
        "order=bad",
        "cursor=bad",
        "type=bad",
        "agent=bad",
    ]:
        assert workspace.get(url + "?" + bad).status_code == 422
    assert workspace.get(url + "?cursor=" + original["revision_id"]).status_code == 404
    result = workspace.get(API + "/search?q=Old&include_revisions=true").json()[
        "items"
    ][0]
    event = next(
        e
        for e in workspace.get(second + "/timeline").json()["items"]
        if e["title"] == "Old"
    )
    assert result["revision_id"] == event["revision_id"] == original["revision_id"]
    previous = workspace.get(path + "/revisions/" + result["revision_id"])
    assert previous.json() == {
        **original,
        "first_registered_at": original["registered_at"],
        "latest_revision_number": updated.json()["revision_number"],
    }
    assert "etag" not in previous.headers
    assert workspace.delete(first).status_code == 204
    visible = workspace.get(url + "?type=decision").json()
    assert visible["items"][0]["link_count"] == 0
    assert workspace.get(search).json()["items"][0]["link_count"] == 0
    revision = workspace.get(path + "/revisions/" + original["revision_id"]).json()
    assert not any(link["kind"] == "registered" for link in revision["links"])
    assert (
        workspace.get(url, params={"repository_id": first.split("/")[-1]}).status_code
        == 404
    )
    assert (
        workspace.delete(
            path, headers={"If-Match": updated.headers["etag"]}
        ).status_code
        == 204
    )
    assert (
        workspace.get(url, params={"cursor": updated.json()["revision_id"]}).status_code
        == 404
    )
    assert workspace.get(url).json()["count"] == 1
    login(workspace)
    assert workspace.get(url).json()["count"] == 0
    assert workspace.get(url + "?repository_id=" + second_id).status_code == 404
    assert workspace.get(url + "?cursor=" + other["revision_id"]).status_code == 404


def test_cli_status_after_discard(workspace):
    repo = repository(workspace)

    def grant(kind):
        token = workspace.post(
            repo + "/grants",
            json={"client_kind": kind, "scopes": ["candidates:submit"]},
        ).json()["token"]
        return {"Authorization": "Bearer " + token}

    headers = grant("cli")
    doc, head = str(uuid4()), str(uuid4())
    path = repo + "/sync/" + doc
    assert workspace.get(path, headers=grant("mcp")).status_code == 404
    assert workspace.get(path, headers=headers).json()["state"] == "missing"
    body = {
        "document_id": doc,
        "base_head_id": None,
        "head_id": head,
        "revisions": [
            {
                "id": head,
                "parent_id": None,
                "title": "draft",
                "markdown": "body",
                "saved_at": "2026-01-01T00:00:00Z",
            }
        ],
    }

    def submit():
        return workspace.post(
            repo + "/submissions",
            headers={**headers, "Idempotency-Key": head},
            json=body,
        )

    assert submit().status_code == 200
    assert workspace.get(path, headers=headers).json()["state"] == "pending"
    url = API + "/candidates/" + doc
    assert (
        workspace.delete(
            url, headers={"If-Match": workspace.get(url).headers["etag"]}
        ).status_code
        == 204
    )
    deleted = workspace.get(path, headers=headers).json()
    assert deleted["state"] == "deleted" and deleted["reason"] == "discarded"
    assert submit().status_code == 409


def test_bundle_transaction(workspace, decisions, monkeypatch):
    from crowdians_api.application import workspace as service

    repo = repository(workspace)

    def grant(kind="mcp", scope="candidates:submit"):
        return workspace.post(
            repo + "/grants", json={"client_kind": kind, "scopes": [scope]}
        ).json()["token"]

    token = grant()
    sid = str(uuid4())
    body = dict(
        submission_id=sid,
        title="A",
        candidates=[
            dict(key="a", title="A", markdown="one", links=["b"]),
            dict(key="b", title="B", markdown="two"),
        ],
    )

    def submit(data=body, auth=token):
        return workspace.post(
            repo + "/submissions/batch",
            json=data,
            headers={"Authorization": "Bearer " + auth, "Idempotency-Key": sid},
        )

    assert submit(auth=grant("cli")).status_code == 403
    assert submit(auth=grant(scope="documents:read")).status_code == 403
    assert submit({**body, "candidates": body["candidates"][:1]}).status_code == 422
    assert (
        submit(
            {
                **body,
                "candidates": [
                    dict(body["candidates"][1], key=str(i), markdown="가" * 9000)
                    for i in range(3)
                ],
            }
        ).status_code
        == 413
    )
    stage = service._stage_submission

    async def fail_second(db, client, repo_id, key, item, **kwargs):
        if item.revisions[0].title == "B":
            raise service.Conflict
        return await stage(db, client, repo_id, key, item, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(service, "_stage_submission", fail_second)
        assert submit().status_code == 409
    assert workspace.get(repo + "/candidates").json()["items"] == []
    receipt = submit()
    assert receipt.status_code == 200 and submit().json() == receipt.json()
    assert decisions == ["A", "B", "B"]
    ids = receipt.json()["candidate_ids"]
    assert (
        workspace.get(API + "/candidates/" + ids["b"]).json()["probabilities"] is None
    )
    assert (
        workspace.get(API + "/candidates/" + ids["a"]).json()["probabilities"][
            "proposal"
        ]
        == 0.8
    )
    assert submit({**body, "title": "changed"}).status_code == 409
    assert submit(auth=grant()).status_code == 409
    assert len(workspace.get(repo + "/candidates").json()["items"]) == 2


def test_decision_recovery(workspace, decisions, monkeypatch):
    import asyncio
    from datetime import UTC, datetime, timedelta
    from uuid import UUID

    from sqlalchemy import update
    from sqlalchemy.ext.asyncio import AsyncSession

    from crowdians_api.application.classification import claim, recover
    from crowdians_api.bootstrap.settings import load_settings
    from crowdians_api.infrastructure.persistence.database import create_engine
    from crowdians_api.infrastructure.persistence.models import Candidate
    from crowdians_api.presentation import workspace as routes

    async def interrupted(*args):
        pass

    monkeypatch.setattr(routes, "classify", interrupted)
    repo = repository(workspace)
    token = workspace.post(
        repo + "/grants", json={"client_kind": "mcp", "scopes": ["candidates:submit"]}
    ).json()["token"]
    sid = str(uuid4())
    receipt = workspace.post(
        repo + "/submissions/batch",
        json=dict(
            submission_id=sid,
            title="Recovery",
            candidates=[
                dict(key=str(i), title=f"recovery{i}", markdown="body")
                for i in range(4)
            ],
        ),
        headers={"Authorization": "Bearer " + token, "Idempotency-Key": sid},
    )
    assert receipt.status_code == 200
    ids = receipt.json()["candidate_ids"]
    first = UUID(ids["0"])

    async def exercise():
        settings = load_settings()
        engine = create_engine(settings)
        adapter = OpenRouterDecisions(settings)
        try:
            async with AsyncSession(engine) as db:
                head = (await db.get(Candidate, first)).pending_head_id
            assert await claim(engine, head, None)
            await asyncio.gather(recover(engine, adapter), recover(engine, adapter))
            assert sorted(decisions) == ["recovery1", "recovery2", "recovery3"]
            async with AsyncSession(engine) as db, db.begin():
                await db.execute(
                    update(Candidate)
                    .where(Candidate.document_id == first)
                    .values(
                        decision_attempted_at=datetime.now(UTC) - timedelta(minutes=2)
                    )
                )
            await recover(engine, adapter)
            assert decisions[-1] == "recovery0"
            async with AsyncSession(engine) as db:
                row = await db.get(Candidate, first)
                assert row.decision_attempts == 2 and row.decision_model == "fake-v1"
            await recover(engine, adapter)
            assert len(decisions) == 4
        finally:
            await engine.dispose()

    asyncio.run(exercise())


def test_decision_status(workspace, decisions):
    repo = repository(workspace)
    token = workspace.post(
        repo + "/grants", json={"client_kind": "cli", "scopes": ["candidates:submit"]}
    ).json()["token"]
    document, head = str(uuid4()), str(uuid4())
    receipt = workspace.post(
        repo + "/submissions",
        headers={"Authorization": "Bearer " + token, "Idempotency-Key": str(uuid4())},
        json=dict(
            document_id=document,
            head_id=head,
            base_head_id=None,
            revisions=[
                dict(
                    id=head,
                    parent_id=None,
                    title="B",
                    markdown="body",
                    saved_at="2026-12-12T00:00:00Z",
                )
            ],
        ),
    )
    path = API + "/candidates/" + document
    group = API + "/submissions/" + receipt.json()["submission_id"]
    detail = workspace.get(path)
    assert detail.json()["decision_status"] == "failed"
    assert workspace.get(group).json()["candidates"][0]["decision_status"] == "failed"
    edited = workspace.patch(
        path, headers={"If-Match": detail.headers["etag"]}, json={"title": "A"}
    )
    assert edited.json()["decision_status"] == "pending"
    assert workspace.get(path).json()["decision_status"] == "done"
    assert workspace.get(group).json()["candidates"][0]["decision_status"] == "done"
    assert (
        workspace.get(repo + "/candidates").json()["items"][0]["decision_status"]
        == "done"
    )
    typed = workspace.patch(
        path, headers={"If-Match": edited.headers["etag"]}, json={"type": "question"}
    )
    assert typed.json()["decision_status"] == "done"
    assert decisions == ["B", "B", "A"]


def test_decision_suggestion(workspace, decisions):
    repo = repository(workspace)
    token = workspace.post(
        repo + "/grants", json={"client_kind": "mcp", "scopes": ["candidates:submit"]}
    ).json()["token"]
    sid = str(uuid4())
    ids = workspace.post(
        repo + "/submissions/batch",
        json=dict(
            submission_id=sid,
            title="Suggestions",
            candidates=[
                dict(key=title, title=title, markdown="body")
                for title in ("tie", "clear", "B")
            ],
        ),
        headers={"Authorization": "Bearer " + token, "Idempotency-Key": sid},
    ).json()["candidate_ids"]
    expected = {
        ids["tie"]: ("decision", "tie"),
        ids["clear"]: ("proposal", None),
        ids["B"]: (None, None),
    }

    def suggestions(items):
        return {
            c["candidate_id"]: (c["decision_choice"], c["decision_warning"])
            for c in items
        }

    group = workspace.get(API + "/submissions/" + sid).json()
    assert suggestions(group["candidates"]) == expected
    assert suggestions(workspace.get(repo + "/candidates").json()["items"]) == expected
    paths = [API + "/candidates/" + candidate for candidate in ids.values()]
    details = [workspace.get(path) for path in paths]
    assert suggestions([detail.json() for detail in details]) == expected
    # 직접 고르지 않고 등록하면 화면에 추천한 유형과 같은 유형으로 남는다.
    assert (
        workspace.post(
            paths[0] + "/register", headers={"If-Match": details[0].headers["etag"]}
        ).status_code
        == 200
    )
    document = workspace.get(API + "/documents/" + ids["tie"]).json()
    assert document["type"] == "decision"
