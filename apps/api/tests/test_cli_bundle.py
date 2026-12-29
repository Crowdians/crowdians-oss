"""PYTEST_DONT_REWRITE"""

import json
import os
import subprocess
from pathlib import Path
from uuid import uuid4

from test_device import local_server as server_fixture
from test_workspace import API, repository
from test_workspace import workspace as web_fixture

workspace = web_fixture
local_server = server_fixture


def grant(web, root, kind="cli"):
    return web.post(
        root + "/grants", json={"client_kind": kind, "scopes": ["candidates:submit"]}
    ).json()["token"]


def test_cli_linked_submission(workspace, local_server, tmp_path, monkeypatch):
    from fastapi import HTTPException

    from crowdians_api.presentation import workspace as routes

    web = workspace
    root = repository(web)
    token = grant(web, root)
    script = Path(__file__).resolve().parents[2] / "cli" / "cli.mjs"

    def run(*args, agent="codex", body="", lost=False):
        result = subprocess.run(
            ["node", script, *args],
            cwd=tmp_path,
            input=body,
            text=True,
            env=dict(
                PATH=os.environ["PATH"],
                HOME=str(tmp_path),
                CROWDIANS_HOME=str(tmp_path / "account"),
                CROWDIANS_AGENT=agent,
                CROWDIANS_API_URL=local_server,
                CROWDIANS_CLI_TOKEN=token,
            ),
            capture_output=True,
            timeout=15,
        )
        if lost:
            assert result.returncode == 1 and "--retry" in result.stderr
            return
        assert result.returncode == 0
        return json.loads(result.stdout)

    run("link", root.split("/")[-1])
    a = run("save", "A", body="first")
    b = run("save", "B", "--link", a["id"], agent="antigravity", body="second")
    submit = routes.submit_bundle
    saved = []

    async def lose_response(*args):
        receipt, _ = await submit(*args)
        saved.append(receipt)
        raise HTTPException(503)

    with monkeypatch.context() as patch:
        patch.setattr(routes, "submit_bundle", lose_response)
        run("submit", b["id"], a["id"], "--yes", lost=True)
    assert len(saved) == 1 and len(run("list", "--unsent")) == 2
    token = grant(web, root)
    receipt = run("submit", "--retry", "--yes")
    assert receipt["submission_id"] == saved[0]["submission_id"]
    assert receipt["candidate_ids"] == {item["id"]: item["id"] for item in (a, b)}
    assert run("list", "--unsent") == []
    sub = API + "/submissions/" + receipt["submission_id"]
    group = web.get(sub).json()
    assert {item["agent"] for item in group["candidates"]} == {"codex", "antigravity"}
    candidate = web.get(API + "/candidates/" + b["id"]).json()
    assert candidate["revision_id"] == b["head_id"]
    assert candidate["links"][0]["kind"] == "same_submission"
    for item in group["candidates"]:
        url = API + "/candidates/" + item["candidate_id"]
        assert (
            web.patch(
                url,
                headers={"If-Match": web.get(url).headers["etag"]},
                json={"type": "decision"},
            ).status_code
            == 200
        )
    versions = {
        item["candidate_id"]: item["version"]
        for item in web.get(sub).json()["candidates"]
    }
    result = web.post(
        API + "/registrations",
        json=dict(submission_id=receipt["submission_id"], versions=versions),
    )
    assert result.json()["document_ids"] == [b["id"], a["id"]]
    assert (
        web.get(API + "/documents/" + b["id"]).json()["links"][0]["target_document_id"]
        == a["id"]
    )
    assert all(item["state"] == "registered" for item in run("list", "--sync"))


def test_cli_limits_and_replay(workspace):
    web = workspace
    root = repository(web)
    token = grant(web, root)

    def item():
        head = str(uuid4())
        return dict(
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

    sid = str(uuid4())
    a, b = item(), item()

    def submit(items, credential=token, key=sid, target=root):
        return web.post(
            target + "/submissions/cli-batch",
            json=dict(submission_id=sid, candidates=items),
            headers={"Authorization": "Bearer " + credential, "Idempotency-Key": key},
        )

    assert submit([a], grant(web, root, "mcp")).status_code == 403
    assert submit([a], key=str(uuid4())).status_code == 400
    assert submit([a, a]).status_code == 422
    assert submit([item() for _ in range(11)]).status_code == 422
    bad = item()
    bad["revisions"][0]["markdown"] = "가" * 22000
    assert submit([bad]).status_code == 413
    bad = item()
    bad["revisions"][0]["links"] = [dict(target_document_id=str(uuid4()))]
    assert submit([bad]).status_code == 409
    assert submit([a, dict(b, head_id=str(uuid4()))]).status_code == 409
    assert web.get(root + "/candidates").json()["items"] == []
    r = submit([a, b])
    assert r.status_code == 200 and submit([a, b]).json() == r.json()
    assert submit([b, a]).status_code == 409
    renewed = grant(web, root)
    assert submit([a, b], renewed).json() == r.json()
    assert submit([b, a], renewed).status_code == 409
    other = web.post(API + "/repositories", json={"name": "other"}).json()["id"]
    second = API + "/repositories/" + other
    assert submit([a, b], renewed, target=second).status_code == 404
    assert submit([a, b], grant(web, second), target=second).status_code == 409
    foreign = repository(web)
    outsider = grant(web, foreign)
    assert submit([a, b], outsider).status_code == 404
    assert submit([a, b], outsider, target=foreign).status_code == 409
