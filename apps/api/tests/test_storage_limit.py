"""PYTEST_DONT_REWRITE"""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from test_permanent_deletion import (
    TRASH,
    Client,
    add_document,
    choose_type,
    cleanup,
    confirm_trash,
    draft,
    sql,
    trash,
)
from test_workspace import API, repository
from test_workspace import workspace as web_fixture

from crowdians_api.application import retention
from crowdians_api.domain.plans import MIN_REVISION_BYTES, STORAGE_LIMIT_BYTES

workspace = web_fixture
sql = sql
FULL = "storage_limit_exceeded"


@pytest.fixture
def limit(monkeypatch):
    def change(value, plan="free"):
        monkeypatch.setitem(STORAGE_LIMIT_BYTES, plan, value)

    return change


def used(web):
    return web.get(API + "/home").json()["storage"]["used_bytes"]


def create(web, repo, title, markdown="secret"):
    body = {"title": title, "markdown": markdown, "type": "question"}
    return web.post(repo + "/documents", json=body)


def rejected(response):
    return response.status_code == 403 and response.json()["error"]["code"] == FULL


def test_new_documents_stop_at_the_limit(workspace, limit):
    repo = repository(workspace)
    limit(3000)
    # Counts UTF-8 bytes of the title and the body: 6 + 1995, one over what is left.
    body = "본" * 665
    assert create(workspace, repo, "제목", body).status_code == 201
    assert used(workspace) == 2001
    assert rejected(create(workspace, repo, "a", "b"))
    limit(3001)
    # A shorter revision counts as the minimum.
    assert create(workspace, repo, "a", "b").status_code == 201
    assert used(workspace) == 2001 + MIN_REVISION_BYTES
    assert rejected(create(workspace, repo, "a", "b"))
    assert used(workspace) == 3001
    assert len(workspace.get(repo + "/documents").json()["items"]) == 2

    # Another account is not affected.
    other = repository(workspace)
    assert create(workspace, other, "a", "b").status_code == 201


def test_only_permanent_deletion_frees_space(workspace, limit):
    repo = repository(workspace)
    target = add_document(workspace, repo, "target")
    limit(used(workspace))
    url, version = trash(workspace, repo, target)
    assert rejected(create(workspace, repo, "a", "b"))
    assert workspace.post(url + "/restore", headers=version).status_code == 204
    assert workspace.get(API + "/documents/" + target).status_code == 200

    trash(workspace, repo, target)
    assert workspace.delete(TRASH, headers=confirm_trash(workspace)).status_code == 204
    assert create(workspace, repo, "a", "b").status_code == 201


def test_edits_of_a_document_stop_at_the_limit(workspace, limit):
    repo = repository(workspace)
    url = API + "/documents/" + add_document(workspace, repo, "target")
    version = {"If-Match": workspace.get(url).headers["etag"]}
    limit(used(workspace))
    # Each of these stores the whole body again as a new revision.
    commits = [{"commit_id": "a" * 40}]
    for change in ({"markdown": "x"}, {"commits": commits}, {"type": "decision"}):
        assert rejected(workspace.patch(url, headers=version, json=change))
    unchanged = workspace.get(url)
    assert unchanged.headers["etag"] == version["If-Match"]
    assert unchanged.json()["markdown"] == "secret target"
    same = workspace.patch(url, headers=version, json={"title": "target"})
    assert same.status_code == 200
    assert workspace.delete(url, headers=version).status_code == 204


def test_review_continues_without_new_text(workspace, limit):
    repo = repository(workspace)
    client = Client(workspace, repo)
    body = draft("idea")
    assert client.submit(body).status_code == 200
    limit(used(workspace))
    url = API + "/candidates/" + body["document_id"]
    version = {"If-Match": workspace.get(url).headers["etag"]}
    assert rejected(workspace.patch(url, headers=version, json={"markdown": "x"}))
    assert workspace.get(url).headers["etag"] == version["If-Match"]

    choose_type(workspace, body["document_id"])
    version = {"If-Match": workspace.get(url).headers["etag"]}
    assert workspace.post(url + "/register", headers=version).status_code == 200


def test_rejected_submissions_can_be_sent_again(workspace, limit, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    kept = draft("kept")
    receipt = client.submit(kept)
    batch_id, batch = str(uuid4()), [draft("one"), draft("two")]
    batch_receipt = client.batch(batch_id, batch)
    assert receipt.status_code == batch_receipt.status_code == 200
    limit(used(workspace))

    # A retry of an accepted submission stores nothing, so it still succeeds.
    assert client.submit(kept).json() == receipt.json()
    assert client.batch(batch_id, batch).json() == batch_receipt.json()

    single, late_id, late = draft("late"), str(uuid4()), [draft("three"), draft("four")]
    assert rejected(client.submit(single))
    assert rejected(client.batch(late_id, late))
    for item in (single, *late):
        assert client.sync(item["document_id"])["state"] == "missing"
    keys = [single["head_id"], late_id, *(item["head_id"] for item in late)]
    query = "SELECT 1 FROM submissions WHERE request_key = ANY($1::uuid[])"
    assert not sql(query, keys)

    limit(6 * MIN_REVISION_BYTES)
    assert client.submit(single).status_code == 200
    assert client.batch(late_id, late).status_code == 200


def test_limit_follows_the_plan(workspace, limit, sql):
    repo = repository(workspace)
    limit(MIN_REVISION_BYTES - 1)
    limit(MIN_REVISION_BYTES, "personal")
    assert rejected(create(workspace, repo, "a", "b"))
    query = """UPDATE users SET plan=$2 WHERE id=(
        SELECT owner_id FROM repositories WHERE id=$1::uuid)"""
    sql(query, repo.rsplit("/", 1)[1], "personal")
    created = create(workspace, repo, "a", "b")
    assert created.status_code == 201
    # A downgrade keeps the records and only blocks new ones.
    sql(query, repo.rsplit("/", 1)[1], "free")
    assert rejected(create(workspace, repo, "a", "b"))
    url = API + "/documents/" + created.json()["document_id"]
    assert workspace.get(url).status_code == 200


def test_parallel_writes_to_several_repositories_share_one_limit(workspace, limit):
    first = repository(workspace)
    others = [
        workspace.post(API + "/repositories", json={"name": f"repo {i}"}).json()["id"]
        for i in range(3)
    ]
    repos = [first, *(API + "/repositories/" + item for item in others)]
    limit(5 * MIN_REVISION_BYTES)
    with ThreadPoolExecutor(8) as pool:
        results = list(
            pool.map(
                lambda i: create(workspace, repos[i % 4], "a", "123456789"), range(24)
            )
        )
    assert sorted({r.status_code for r in results}) == [201, 403]
    assert sum(r.status_code == 201 for r in results) == 5
    assert used(workspace) == 5 * MIN_REVISION_BYTES


def test_commit_github_repository_url_length_is_bounded(workspace):
    repo = repository(workspace)
    url = API + "/documents/" + add_document(workspace, repo, "commit limit")
    version = {"If-Match": workspace.get(url).headers["etag"]}
    prefix = "https://github.com/org/"
    at_limit = prefix + "a" * (200 - len(prefix))
    over_limit = prefix + "a" * (201 - len(prefix))
    over = {"commits": [{"commit_id": "a" * 40, "github_repository_url": over_limit}]}
    assert workspace.patch(url, headers=version, json=over).status_code == 422
    exact = {"commits": [{"commit_id": "a" * 40, "github_repository_url": at_limit}]}
    assert workspace.patch(url, headers=version, json=exact).status_code == 200


def test_legacy_commit_url_survives_review_registration_and_history(workspace, sql):
    repo = repository(workspace)
    item = draft("legacy commit")
    submission = Client(workspace, repo).submit(item).json()
    commit = {
        "commit_id": "b" * 40,
        "title": "before the limit",
        "github_repository_url": "https://github.com/org/" + "x" * 200,
    }
    sql(
        "UPDATE document_revisions SET commits=$1::jsonb WHERE id=$2",
        json.dumps([commit]),
        item["head_id"],
    )
    candidate = API + "/candidates/" + item["document_id"]
    assert workspace.get(candidate).json()["commits"] == [commit]
    summary = {**commit, "short_id": "b" * 8}
    group = API + "/submissions/" + submission["submission_id"]
    assert workspace.get(group).json()["commits"] == [summary]
    version = choose_type(workspace, item["document_id"])
    headers = {"If-Match": f'"{version}"'}
    assert workspace.post(candidate + "/register", headers=headers).status_code == 200
    document = API + "/documents/" + item["document_id"]
    assert workspace.get(document).json()["commits"] == [summary]
    history = workspace.get(document + "/revisions").json()["items"]
    assert history[0]["commits"] == [summary]


@pytest.mark.parametrize("candidate", [False, True], ids=["document", "candidate"])
def test_legacy_url_can_only_be_retained_on_its_current_commit(
    workspace, sql, candidate
):
    repo = repository(workspace)
    if candidate:
        item = draft("legacy candidate")
        assert Client(workspace, repo).submit(item).status_code == 200
        path = API + "/candidates/" + item["document_id"]
        head = item["head_id"]
    else:
        document = create(workspace, repo, "legacy document").json()
        path = API + "/documents/" + document["document_id"]
        head = document["revision_id"]
    legacy = {
        "commit_id": "a" * 40,
        "title": "original",
        "github_repository_url": "https://github.com/org/" + "x" * 200,
    }
    sql(
        "UPDATE document_revisions SET commits=$1::jsonb WHERE id=$2",
        json.dumps([legacy]),
        head,
    )

    def replace(current, commits):
        return workspace.patch(
            path,
            headers={"If-Match": current.headers["etag"]},
            json={"commits": commits},
        )

    original = workspace.get(path)
    changed_url = {
        **legacy,
        "github_repository_url": legacy["github_repository_url"] + "x",
    }
    for invalid in (
        [changed_url],
        [{**legacy, "commit_id": "b" * 40}],
        [legacy, legacy],
        [
            legacy,
            {
                "commit_id": "b" * 40,
                "github_repository_url": "https://github.com/org/repo.git",
            },
        ],
        [legacy, *({"commit_id": f"{i:040x}"} for i in range(20))],
    ):
        assert replace(original, invalid).status_code == 422
    other = {
        "commit_id": "b" * 40,
        "github_repository_url": "https://github.com/org/repo",
    }
    added = replace(original, [other, legacy])
    assert added.status_code == 200
    assert added.json()["commits"][1] == original.json()["commits"][0]
    removed = replace(added, [legacy])
    assert removed.status_code == 200
    assert removed.json()["commits"] == original.json()["commits"]
    cleared = replace(removed, [])
    assert cleared.status_code == 200
    assert cleared.json()["commits"] == []
    assert replace(removed, [legacy]).status_code == 412
    assert replace(cleared, [legacy]).status_code == 422


def test_new_submission_rejects_long_commit_url(workspace):
    repo = repository(workspace)
    item = draft("new candidate")
    item["revisions"][0]["commits"] = [
        {
            "commit_id": "a" * 40,
            "github_repository_url": "https://github.com/org/" + "x" * 200,
        }
    ]
    assert Client(workspace, repo).submit(item).status_code == 422


def test_body_edit_inherits_oversized_links_without_resubmitting_them(workspace, sql):
    repo = repository(workspace)
    ids = [add_document(workspace, repo, f"linked-{i}") for i in range(101)]
    links = [
        {"target_document_id": target, "target_revision_id": None} for target in ids
    ]
    source = create(workspace, repo, "legacy links").json()
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps(links),
        source["revision_id"],
    )
    path = API + "/documents/" + source["document_id"]
    original = workspace.get(path)
    headers = {"If-Match": original.headers["etag"]}
    assert original.json()["link_count"] == 101
    assert (
        workspace.patch(path, headers=headers, json={"links": links}).status_code == 422
    )
    edit = {
        "title": "legacy links",
        "type": "question",
        "markdown": "edited [[linked-100]]",
    }
    saved = workspace.patch(path, headers=headers, json=edit)
    assert saved.status_code == 200
    assert saved.json()["markdown"] == edit["markdown"]
    assert [link["target_document_id"] for link in saved.json()["links"]] == ids[:100]
    previous = workspace.get(path + "/revisions/" + source["revision_id"])
    assert previous.json()["link_count"] == 101


def test_legacy_link_limit_keeps_live_pins_and_pending_peers_before_deleted_targets(
    workspace, sql
):
    repo = repository(workspace)
    deleted = add_document(workspace, repo, "deleted")
    trash(workspace, repo, deleted)
    targets = [add_document(workspace, repo, f"linked-{i}") for i in range(99)]
    pinned = create(workspace, repo, "pinned").json()
    doc = create(workspace, repo, "document").json()
    candidate, peer = draft("candidate"), draft("peer")
    assert (
        Client(workspace, repo).batch(str(uuid4()), [candidate, peer]).status_code
        == 200
    )

    def edit(path, head, ids):
        links = [{"target_document_id": target} for target in [deleted, *ids]]
        links.append(
            {
                "target_document_id": pinned["document_id"],
                "target_revision_id": pinned["revision_id"],
            }
        )
        sql(
            "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
            json.dumps(links),
            head,
        )
        original = workspace.get(path)
        saved = workspace.patch(
            path,
            headers={"If-Match": original.headers["etag"]},
            json={"title": "renamed"},
        )
        assert saved.status_code == 200
        # Registered document responses hide deleted targets. Check both stored lists.
        sizes = sql(
            "SELECT id::text, jsonb_array_length(links) FROM document_revisions "
            "WHERE id IN ($1, $2)",
            head,
            saved.json()["revision_id"],
        )
        assert dict(sizes) == {head: 101, saved.json()["revision_id"]: 100}
        kept = saved.json()["links"]
        assert [link["target_document_id"] for link in kept] == [
            *ids,
            pinned["document_id"],
        ]
        assert kept[-1]["target_revision_id"] == pinned["revision_id"]
        return kept

    edit(API + "/documents/" + doc["document_id"], doc["revision_id"], targets)
    kept = edit(
        API + "/candidates/" + candidate["document_id"],
        candidate["head_id"],
        [*targets[:-1], peer["document_id"]],
    )
    assert kept[-2]["kind"] == "same_submission"


def test_link_limit_preserves_pins_and_stops_accumulation_on_edit(workspace, sql):
    repo = repository(workspace)
    targets = [create(workspace, repo, f"target-{i}").json() for i in range(101)]
    ids = [target["document_id"] for target in targets]
    pin = {
        "target_document_id": ids[-1],
        "target_revision_id": targets[-1]["revision_id"],
    }
    body = {
        "title": "source",
        "type": "decision",
        "links": [pin],
        "markdown": "[[target-0]]" + "".join(f"[[target-{i}]]" for i in range(101)),
    }
    created = workspace.post(repo + "/documents", json=body)
    assert created.status_code == 201
    source = created.json()
    expected = [ids[-1], *ids[:99]]
    assert [link["target_document_id"] for link in source["links"]] == expected
    assert source["links"][0]["target_revision_id"] == pin["target_revision_id"]

    url = API + "/documents/" + source["document_id"]
    version = {"If-Match": created.headers["etag"]}
    changed = workspace.patch(url, headers=version, json={"markdown": "[[target-99]]"})
    assert changed.status_code == 200
    assert changed.json()["links"] == source["links"]
    assert changed.json()["markdown"] == "[[target-99]]"
    stored = sql(
        "SELECT jsonb_array_length(links) FROM document_revisions WHERE id=$1",
        changed.json()["revision_id"],
    )
    assert stored[0][0] == 100

    # Older oversized revisions stay readable, but a title edit must not copy the excess.
    legacy = [{"target_document_id": target} for target in ids]
    previous = changed.json()["revision_id"]
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps(legacy),
        previous,
    )
    version = {"If-Match": changed.headers["etag"]}
    renamed = workspace.patch(url, headers=version, json={"title": "renamed"})
    assert renamed.json()["link_count"] == 100
    assert workspace.get(url + "/revisions/" + previous).json()["link_count"] == 101


def test_automatic_links_skip_unresolved_and_ambiguous_titles_in_long_bodies(workspace):
    repo = repository(workspace)
    add_document(workspace, repo, "duplicate")
    add_document(workspace, repo, "duplicate")
    target = add_document(workspace, repo, "valid")
    missing = "".join(f"[[{i}]]" for i in range(32_768))
    result = create(workspace, repo, "source", missing + "[[duplicate]][[valid]]")
    assert result.status_code == 201
    assert [link["target_document_id"] for link in result.json()["links"]] == [target]


def test_markdown_link_survives_undo_of_pinned_revision(workspace):
    repo = repository(workspace)
    client = Client(workspace, repo)
    target = create(workspace, repo, "target").json()
    target_id = target["document_id"]
    edit = draft("target", target_id, target["revision_id"])
    assert client.submit(edit).status_code == 200
    versions = {target_id: choose_type(workspace, target_id)}
    batch = workspace.post(API + "/registrations", json={"versions": versions}).json()

    source = draft("source", links=[target_id])
    revision = source["revisions"][0]
    revision["markdown"] = "[[target]]"
    revision["links"][0]["target_revision_id"] = edit["head_id"]
    assert client.submit(source).status_code == 200
    undo = API + "/registrations/" + batch["registration_id"] + "/undo"
    assert workspace.post(undo).status_code == 204

    source_id = source["document_id"]
    version = choose_type(workspace, source_id)
    registered = workspace.post(
        API + "/candidates/" + source_id + "/register",
        headers={"If-Match": f'"{version}"'},
    )
    assert registered.json()["excluded_links"] == []
    (link,) = workspace.get(API + "/documents/" + source_id).json()["links"]
    assert link["target_document_id"] == target_id
    assert link["target_revision_id"] is None


def test_batch_counts_only_the_active_branch_after_a_legacy_discard(workspace, sql):
    repo = repository(workspace)
    base = create(workspace, repo, "base").json()
    doc, head = base["document_id"], base["revision_id"]
    old = draft("discarded edit", doc, head)
    group = Client(workspace, repo).submit(old).json()["submission_id"]
    path = API + "/candidates/" + doc

    def edit(title):
        response = workspace.patch(
            path,
            headers={"If-Match": workspace.get(path).headers["etag"]},
            json={"title": title, "type": "decision"},
        )
        assert response.status_code == 200
        return response.json()["revision_id"]

    parent = edit("active edit")
    edit("current")
    # Reproduce a historical branch split: the discarded revision and the
    # active edit both descend from the same registered base.
    sql("UPDATE document_revisions SET parent_id=$1 WHERE id=$2", head, parent)
    links = [{"target_document_id": str(uuid4())} for _ in range(106)]
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id IN ($2, $3)",
        json.dumps(links),
        head,
        old["head_id"],
    )
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps(links[:102]),
        parent,
    )
    item = workspace.get(API + "/submissions/" + group).json()["candidates"][0]
    assert item["max_pending_links"] == 102
    assert (
        workspace.post(
            API + "/registrations",
            json={
                "versions": {doc: item["version"]},
                "confirmed_link_counts": {doc: item["max_pending_links"]},
            },
        ).status_code
        == 200
    )


@pytest.mark.parametrize("during_undo", [False, True])
def test_batch_waits_for_cross_repository_purge(
    workspace, sql, postgres_url, monkeypatch, during_undo
):
    repo = repository(workspace)
    other = workspace.post(API + "/repositories", json={"name": "target"}).json()["id"]
    other_repo = API + "/repositories/" + other
    target = add_document(workspace, other_repo, "erased")
    source = draft("source")
    doc = source["document_id"]
    assert Client(workspace, repo).submit(source).status_code == 200
    links = [{"target_document_id": str(uuid4())} for _ in range(100)]
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps([*links, {"target_document_id": target}]),
        source["head_id"],
    )
    path = API + "/registrations"
    body = {
        "versions": {doc: choose_type(workspace, doc)},
        "confirmed_link_counts": {doc: 101},
    }
    if during_undo:
        batch = workspace.post(path, json=body).json()["registration_id"]
        path += "/" + batch + "/undo"
        body = None
    url, version = trash(workspace, other_repo, target)
    purge = retention._purge_batch
    waiting = []

    async def overlap(db, docs, now, owner_id):
        if UUID(target) in docs:
            waiting.append(pool.submit(workspace.post, path, json=body))
            # Wait for PostgreSQL to confirm the HTTP request is blocked on this
            # transaction, then complete the real cleanup and release its locks.
            blocked = text("""SELECT EXISTS (
                SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted
                AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))""")
            async with asyncio.timeout(5):
                while not await db.scalar(blocked):
                    await asyncio.sleep(0.01)
        await purge(db, docs, now, owner_id)

    monkeypatch.setattr(retention, "_purge_batch", overlap)
    with ThreadPoolExecutor(1) as pool:
        if during_undo:
            sql(
                """UPDATE documents SET deleted_at=now()-interval '60 days',
                   restore_until=now()-interval '1 day' WHERE id=$1""",
                target,
            )
            cleanup(postgres_url)
        else:
            assert workspace.delete(url, headers=version).status_code == 204
        assert waiting[0].result().status_code == (204 if during_undo else 412)
    stored = sql("SELECT links FROM document_revisions WHERE id=$1", source["head_id"])
    assert json.loads(stored[0][0]) == links


@pytest.fixture
def pending_pair(workspace):
    client = Client(workspace, repository(workspace))
    items = [draft("first"), draft("second")]
    assert client.batch(str(uuid4()), items).status_code == 200
    return {
        item["document_id"]: choose_type(workspace, item["document_id"])
        for item in items
    }


def test_undo_conflict_keeps_entire_batch_registered(workspace, pending_pair):
    register = API + "/registrations"
    result = workspace.post(register, json={"versions": pending_pair})
    assert result.status_code == 200
    # Undo processes document IDs in order. Conflict after the first change.
    peer, edited = sorted(pending_pair)
    documents = API + "/documents/"
    peer_before = workspace.get(documents + peer)
    assert peer_before.status_code == 200
    path = documents + edited
    edit = workspace.patch(
        path,
        headers={"If-Match": workspace.get(path).headers["etag"]},
        json={"title": "edited", "type": "decision", "markdown": "new content"},
    )
    assert edit.status_code == 200

    undo = register + "/" + result.json()["registration_id"] + "/undo"
    assert workspace.post(undo).status_code == 409
    assert workspace.get(API + "/submissions").json()["items"] == []
    assert workspace.get(documents + peer).json() == peer_before.json()
    current = workspace.get(path).json()
    assert current["revision_id"] == edit.json()["revision_id"]
    assert current["markdown"] == "new content"


def test_register_all_rejects_stale_inbox_after_another_tab_edits(
    workspace, pending_pair
):
    def versions():
        return {
            item["candidate_id"]: item["version"]
            for group in workspace.get(API + "/submissions").json()["items"]
            for item in group["candidates"]
        }

    original = versions()
    assert original == pending_pair
    edited = max(original)
    path = API + "/candidates/" + edited
    edit = workspace.patch(
        path,
        headers={"If-Match": workspace.get(path).headers["etag"]},
        json={"title": "updated in another tab", "type": "decision"},
    )
    assert edit.status_code == 200
    latest = versions()
    assert latest[edited] > original[edited]

    register = API + "/registrations"
    assert workspace.post(register, json={"versions": original}).status_code == 412
    assert versions() == latest
    retry = workspace.post(register, json={"versions": latest})
    assert retry.status_code == 200
    assert set(retry.json()["document_ids"]) == set(original)
    document = workspace.get(API + "/documents/" + edited).json()
    assert document["title"] == "updated in another tab"


def test_batch_confirms_older_pending_links_and_restores_pins_on_undo(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    targets = [create(workspace, repo, f"target-{i}").json() for i in range(102)]
    links = [
        {"target_document_id": target["document_id"], "target_revision_id": None}
        for target in targets
    ]
    links[-1]["target_revision_id"] = targets[-1]["revision_id"]
    group = str(uuid4())
    source, peer = draft("source"), draft("peer")
    assert client.batch(group, [source, peer]).status_code == 200
    source_id, peer_id = source["document_id"], peer["document_id"]
    parent = source["head_id"]
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps(links),
        parent,
    )
    # The new head is within the limit, but its parent is still being registered.
    candidate = API + "/candidates/" + source_id
    edit = workspace.patch(
        candidate,
        headers={"If-Match": workspace.get(candidate).headers["etag"]},
        json={"title": "updated", "type": "decision"},
    )
    assert len(edit.json()["links"]) == 100
    choose_type(workspace, peer_id)
    path = API + "/submissions/" + group
    register = API + "/registrations"

    def versions():
        return {
            c["candidate_id"]: c["version"]
            for c in workspace.get(path).json()["candidates"]
        }

    def stored():
        return json.loads(
            sql("SELECT links FROM document_revisions WHERE id=$1", parent)[0][0]
        )

    items = workspace.get(path).json()["candidates"]
    assert {c["candidate_id"]: c["max_pending_links"] for c in items} == {
        source_id: 102,
        peer_id: 0,
    }
    original_versions = versions()
    for scope in ({}, {"submission_id": group}, {"repository_id": repo.split("/")[-1]}):
        request = {**scope, "versions": original_versions}
        assert workspace.post(register, json=request).status_code == 412
    for invalid in ({source_id: 101}, {peer_id: 102}, {source_id: 102, peer_id: 100}):
        request = {"versions": original_versions, "confirmed_link_counts": invalid}
        assert workspace.post(register, json=request).status_code == 412
    assert stored() == links
    assert versions() == original_versions
    assert not sql(
        "SELECT 1 FROM registrations WHERE changes @> $1::jsonb",
        json.dumps([{"document_id": source_id}]),
    )

    def publish(**scope):
        result = workspace.post(
            register,
            json={
                **scope,
                "confirmed_link_counts": {source_id: 102},
            },
        )
        assert result.status_code == 200
        return result.json()

    # Register the entire inbox across repositories, without a submission filter.
    other = workspace.post(API + "/repositories", json={"name": "other"}).json()["id"]
    other_client = Client(workspace, API + "/repositories/" + other)
    extra = draft("other submission")
    assert other_client.submit(extra).status_code == 200
    extra_id = extra["document_id"]
    all_versions = {**versions(), extra_id: choose_type(workspace, extra_id)}
    result = publish(versions=all_versions)
    assert result["repository_id"] is None
    assert result["new_documents"] == 3
    assert set(result["document_ids"]) == set(all_versions)
    batch = result["registration_id"]
    assert stored() == links[:100]
    assert workspace.post(register + "/" + batch + "/undo").status_code == 204
    assert stored() == links
    assert other_client.sync(extra_id)["state"] == "pending"
    assert (
        "original_links"
        not in sql("SELECT changes FROM registrations WHERE id=$1", batch)[0][0]
    )

    # Permanently erasing a target while registered must erase the undo copy, too.
    result = publish(submission_id=group, versions=versions())
    assert result["new_documents"] == 2
    batch = result["registration_id"]
    removed = targets[-1]["document_id"]
    url, version = trash(workspace, repo, removed)
    assert workspace.delete(url, headers=version).status_code == 204
    assert (
        removed not in sql("SELECT changes FROM registrations WHERE id=$1", batch)[0][0]
    )
    assert workspace.post(register + "/" + batch + "/undo").status_code == 204
    assert stored() == links[:-1]


def test_batch_does_not_require_confirmation_for_exactly_100_links(workspace, sql):
    repo = repository(workspace)
    item = draft("at the limit")
    assert Client(workspace, repo).submit(item).status_code == 200
    links = [{"target_document_id": str(uuid4())} for _ in range(100)]
    sql(
        "UPDATE document_revisions SET links=$1::jsonb WHERE id=$2",
        json.dumps(links),
        item["head_id"],
    )
    versions = {item["document_id"]: choose_type(workspace, item["document_id"])}
    result = workspace.post(API + "/registrations", json={"versions": versions})
    assert result.status_code == 200
    changes = sql(
        "SELECT changes FROM registrations WHERE id=$1",
        result.json()["registration_id"],
    )
    assert "original_links" not in changes[0][0]


def test_single_and_batch_registration_share_the_final_link_limit(workspace):
    repo = repository(workspace)
    client = Client(workspace, repo)
    explicit = [add_document(workspace, repo, f"explicit-{i}") for i in range(99)]
    first = add_document(workspace, repo, "first")
    add_document(workspace, repo, "second")

    def targets(item):
        document = workspace.get(API + "/documents/" + item["document_id"]).json()
        return [link["target_document_id"] for link in document["links"]]

    single = draft("single", links=explicit)
    single["revisions"][0]["markdown"] = "[[first]][[second]]"
    assert client.submit(single).status_code == 200
    version = choose_type(workspace, single["document_id"])
    registered = workspace.post(
        API + "/candidates/" + single["document_id"] + "/register",
        headers={"If-Match": f'"{version}"'},
    )
    assert registered.status_code == 200
    assert targets(single) == [*explicit, first]

    # The batch re-resolves links after all its members have been registered.
    source = draft("batch source", links=explicit)
    source["revisions"][0]["markdown"] = "[[peer]][[first]]"
    peer = draft("peer")
    versions = {}
    for item in (source, peer):
        assert client.submit(item).status_code == 200
        versions[item["document_id"]] = choose_type(workspace, item["document_id"])
    batch = workspace.post(API + "/registrations", json={"versions": versions})
    assert batch.status_code == 200
    assert targets(source) == [*explicit, peer["document_id"]]
