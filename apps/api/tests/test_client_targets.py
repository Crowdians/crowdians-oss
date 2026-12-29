"""PYTEST_DONT_REWRITE"""

from uuid import uuid4

from test_device import DEVICE, READ, WRITE, bearer, lookup, poll, ready, start
from test_workspace import API, login
from test_workspace import workspace as fixture

workspace = fixture
TARGETS = API + "/client/repositories"
CREATE = "repositories:create"


def authorize(web, scopes, ids=None):
    device = start(web, legacy=False)
    consent = lookup(web, device["user_code"])
    body = dict(request_id=consent["request_id"], decision="approve", scopes=scopes)
    if ids is not None:
        body.update(repository_scope="selected", repository_ids=ids)
    assert web.post(DEVICE + "/decision", json=body).status_code == 204
    ready()
    return poll(web, device).json()


def test_targets(workspace):
    web = workspace
    login(web)
    headers = bearer(authorize(web, [READ, WRITE, CREATE]))
    assert web.get(TARGETS, headers=headers).json()["items"] == []

    def create(name, key):
        return web.post(
            TARGETS, headers={**headers, "Idempotency-Key": key}, json={"name": name}
        )

    key = str(uuid4())
    a = create(" alpha ", key).json()
    assert create("alpha", key).json() == a
    assert create("beta", key).status_code == 409
    b = create("beta", str(uuid4())).json()
    assert {r["id"] for r in web.get(TARGETS, headers=headers).json()["items"]} == {
        a["id"],
        b["id"],
    }
    first, second = [API + "/repositories/" + x["id"] for x in (a, b)]
    assert web.get(first).json()["visibility"] == "private"
    doc = web.post(
        first + "/documents", json=dict(title="a", markdown="text", type="decision")
    ).json()
    url = API + "/documents/" + doc["document_id"]
    assert web.get(url, headers=headers).status_code == 400
    assert (
        web.get(url, headers=headers, params={"repository_id": a["id"]}).status_code
        == 200
    )
    assert (
        web.get(url, headers=headers, params={"repository_id": b["id"]}).status_code
        == 404
    )
    sid, head = str(uuid4()), str(uuid4())
    body = dict(
        submission_id=sid,
        candidates=[
            dict(
                document_id=str(uuid4()),
                head_id=head,
                base_head_id=None,
                revisions=[
                    dict(
                        id=head,
                        parent_id=None,
                        title="one",
                        markdown="body",
                        saved_at="2026-01-01T00:00:00Z",
                    )
                ],
            )
        ],
    )

    def submit(root):
        return web.post(
            root + "/submissions/cli-batch",
            json=body,
            headers={**headers, "Idempotency-Key": sid},
        )

    saved = submit(first)
    assert saved.status_code == 200 and submit(first).json() == saved.json()
    assert submit(second).status_code == 409
    login(web)
    other = web.post(API + "/repositories", json={"name": "other"}).json()["id"]
    assert (
        web.get(
            API + "/repositories/" + other + "/documents", headers=headers
        ).status_code
        == 404
    )


def test_selected_never_expands(workspace):
    from test_device import CLI, refresh

    web = workspace

    def create(name):
        return web.post(API + "/repositories", json={"name": name}).json()["id"]

    login(web)
    foreign = create("foreign")
    login(web)
    first, second, third = map(create, ["one", "two", "three"])
    device = start(web, legacy=False)
    consent = lookup(web, device["user_code"])

    def decide(ids, scopes=None):
        return web.post(
            DEVICE + "/decision",
            json=dict(
                request_id=consent["request_id"],
                decision="approve",
                scopes=scopes or [READ],
                repository_scope="selected",
                repository_ids=ids,
            ),
        )

    assert decide([]).status_code == 400
    assert decide([first, first]).status_code == 400
    assert decide([first, foreign]).status_code == 404
    assert decide([first], [READ, CREATE]).status_code == 403
    assert decide([first, second]).status_code == 204
    assert decide([first, second, third]).status_code == 409
    ready()
    tokens = poll(web, device).json()
    assert tokens["repository_scope"] == "selected"
    auth = bearer(tokens)

    def visible():
        return {r["id"] for r in web.get(TARGETS, headers=auth).json()["items"]}

    assert visible() == {first, second}
    root = API + "/repositories/"
    assert web.get(root + first + "/documents", headers=auth).status_code == 200
    assert web.get(root + third + "/documents", headers=auth).status_code == 404
    assert (
        web.post(
            TARGETS,
            headers={**auth, "Idempotency-Key": str(uuid4())},
            json={"name": "bad"},
        ).status_code
        == 403
    )
    assert web.delete(root + first).status_code == 204
    assert visible() == {second}
    assert web.delete(root + second).status_code == 204
    rotated = refresh(web, tokens).json()
    auth = bearer(rotated)
    assert rotated["repository_scope"] == "selected" and visible() == set()
    info = web.get(API + "/connections").json()["clients"][0]
    assert info["repository_ids"] == [] and info["repository_scope"] == "selected"
    assert web.get(root + third + "/documents", headers=auth).status_code == 404
    new = authorize(web, [WRITE], [third])
    assert web.get(root + third + "/documents", headers=bearer(new)).status_code == 403
    assert web.get(TARGETS, headers=bearer(new)).json()["items"][0]["id"] == third
    assert visible() == set()
    assert (
        web.delete(API + "/connections/clients/" + tokens["grant_id"]).status_code
        == 204
    )
    assert web.get(CLI + "/me", headers=auth).status_code == 401


def test_deleted_before_exchange(workspace):
    login(workspace)
    root = API + "/repositories"
    rid = workspace.post(root, json={"name": "temp"}).json()["id"]
    device = start(workspace, legacy=False)
    request_id = lookup(workspace, device["user_code"])["request_id"]
    assert (
        workspace.post(
            DEVICE + "/decision",
            json=dict(
                request_id=request_id,
                decision="approve",
                scopes=[READ],
                repository_scope="selected",
                repository_ids=[rid],
            ),
        ).status_code
        == 204
    )
    workspace.delete(root + "/" + rid)
    ready()
    assert poll(workspace, device).status_code == 400


def test_cli_settings_lock_order_and_concurrent_narrowing(workspace, monkeypatch):
    import asyncio

    from sqlalchemy.ext.asyncio import AsyncSession
    from test_device import change

    from crowdians_api.infrastructure.persistence.models import Grant

    web = workspace
    login(web)
    rid = web.post(API + "/repositories", json={"name": "one"}).json()["id"]
    tokens = authorize(web, [READ, WRITE, CREATE])
    gid = tokens["grant_id"]
    path = API + "/connections/clients/" + gid
    for quick in (None, rid):
        assert (
            web.patch(path, json={"quick_record_repository_id": quick}).status_code
            == 400
        )

    original = AsyncSession.get
    phase = "patch"

    async def intercept(db, model, key, **kwargs):
        nonlocal phase
        if model is Grant and str(key) == gid and kwargs.get("with_for_update"):
            assert kwargs.get("populate_existing")
            if phase == "patch":
                from sqlalchemy import text

                # A second transaction can still lock the grant while the repo is held.
                await asyncio.to_thread(
                    change,
                    f"SELECT id FROM client_grants WHERE id='{gid}' FOR UPDATE NOWAIT",
                )
                locked = await db.scalar(
                    text(
                        "SELECT count(*) FROM pg_locks WHERE pid=pg_backend_pid() "
                        "AND relation='repositories'::regclass AND mode='RowShareLock'"
                    )
                )
                assert locked
                phase = "checked"
            elif phase == "create":
                await asyncio.to_thread(
                    change,
                    f"""UPDATE client_grants SET
                    repository_scope='selected', scopes='["documents:read","candidates:submit"]'
                    WHERE id='{gid}'""",
                )
                phase = "narrowed"
        return await original(db, model, key, **kwargs)

    monkeypatch.setattr(AsyncSession, "get", intercept)
    assert (
        web.patch(
            path, json={"repository_scope": "selected", "repository_ids": [rid]}
        ).status_code
        == 204
    )
    assert phase == "checked"
    info = web.get(API + "/connections").json()["clients"][0]
    assert info["repository_ids"] == [rid] and CREATE not in info["scopes"]
    assert web.patch(path, json={"repository_scope": "account"}).status_code == 204
    change(f"""UPDATE client_grants SET scopes='["documents:read","candidates:submit","repositories:create"]'
               WHERE id='{gid}'""")
    phase = "create"
    response = web.post(
        TARGETS,
        headers={**bearer(tokens), "Idempotency-Key": str(uuid4())},
        json={"name": "blocked"},
    )
    assert response.status_code == 403 and phase == "narrowed"
