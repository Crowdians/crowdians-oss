"""PYTEST_DONT_REWRITE"""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Event
from uuid import UUID, uuid4

import asyncpg
import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from test_workspace import API, login, repository
from test_workspace import workspace as web_fixture

from crowdians_api.application import retention
from crowdians_api.application.activity import shared_usage
from crowdians_api.application.retention import purge_expired
from crowdians_api.domain.plans import MIN_REVISION_BYTES

workspace = web_fixture
TRASH = API + "/users/me/deleted-content"


def confirm_trash(web):
    preview = web.get(TRASH)
    assert preview.status_code == 200
    return {"If-Match": preview.headers["etag"]}


@pytest.fixture
def sql(postgres_url):
    def run(query, *args):
        async def execute():
            db = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
            try:
                return await db.fetch(query, *args)
            finally:
                await db.close()

        return asyncio.run(execute())

    return run


def cleanup(postgres_url, operation=None):
    async def run():
        engine = create_async_engine(postgres_url)
        try:
            async with AsyncSession(engine) as db, db.begin():
                return await (operation or purge_expired)(db, datetime.now(UTC))
        finally:
            await engine.dispose()

    return asyncio.run(run())


def add_document(web, repo, title, links=()):
    created = web.post(
        repo + "/documents",
        json={
            "title": title,
            "markdown": "secret " + title,
            "type": "question",
            "links": [{"target_document_id": target} for target in links],
        },
    )
    assert created.status_code == 201
    return created.json()["document_id"]


def trash(web, repo, document_id):
    """Move a document to the deleted list. Return its URL and version there."""
    url = API + "/documents/" + document_id
    version = {"If-Match": web.get(url).headers["etag"]}
    assert web.delete(url, headers=version).status_code == 204
    deleted = repo + "/deleted-documents"
    item = next(i for i in web.get(deleted).json() if i["document_id"] == document_id)
    return deleted + "/" + document_id, {"If-Match": f'"{item["deleted_at"]}"'}


def draft(title, document_id=None, base=None, links=()):
    head = str(uuid4())
    return {
        "document_id": document_id or str(uuid4()),
        "base_head_id": base,
        "head_id": head,
        "revisions": [
            {
                "id": head,
                "parent_id": base,
                "title": title,
                "markdown": "secret " + title,
                "saved_at": "2026-01-01T00:00:00Z",
                "links": [{"target_document_id": target} for target in links],
            }
        ],
    }


class Client:
    def __init__(self, web, repo):
        token = web.post(
            repo + "/grants",
            json={"client_kind": "cli", "scopes": ["candidates:submit"]},
        ).json()["token"]
        self.web, self.repo = web, repo
        self.headers = {"Authorization": "Bearer " + token}

    def submit(self, body):
        headers = {**self.headers, "Idempotency-Key": body["head_id"]}
        return self.web.post(self.repo + "/submissions", json=body, headers=headers)

    def batch(self, submission_id, entries):
        return self.web.post(
            self.repo + "/submissions/cli-batch",
            json={"submission_id": submission_id, "candidates": entries},
            headers={**self.headers, "Idempotency-Key": submission_id},
        )

    def sync(self, document_id):
        url = self.repo + "/sync/" + document_id
        return self.web.get(url, headers=self.headers).json()


def discard(web, document_id):
    url = API + "/candidates/" + document_id
    version = {"If-Match": web.get(url).headers["etag"]}
    return web.delete(url, headers=version).status_code


def choose_type(web, document_id):
    url = API + "/candidates/" + document_id
    version = {"If-Match": web.get(url).headers["etag"]}
    changed = web.patch(url, headers=version, json={"type": "decision"})
    assert changed.status_code == 200
    return int(changed.headers["etag"].strip('"'))


def test_purge_one_document(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    target = add_document(workspace, repo, "target")
    source = add_document(workspace, repo, "source", [target])
    url, version = trash(workspace, repo, target)
    other = workspace.post(API + "/repositories", json={"name": "other"}).json()["id"]
    assert workspace.get(API + "/home").json()["storage"]["deleted_documents"] == 1

    assert workspace.delete(url).status_code == 428
    assert workspace.delete(url, headers={"If-Match": '"old"'}).status_code == 412
    wrong = f"{API}/repositories/{other}/deleted-documents/{target}"
    assert workspace.delete(wrong, headers=version).status_code == 404
    live = f"{repo}/deleted-documents/{source}"
    assert workspace.delete(live, headers=version).status_code == 404
    assert workspace.get(repo + "/deleted-documents").json()

    assert workspace.delete(url, headers=version).status_code == 204
    assert workspace.delete(url, headers=version).status_code == 404
    assert workspace.post(url + "/restore", headers=version).status_code == 404
    assert workspace.get(repo + "/deleted-documents").json() == []
    storage = workspace.get(API + "/home").json()["storage"]
    assert storage["deleted_documents"] == storage["breakdown"]["restorable"] == 0
    assert storage["used_bytes"] == MIN_REVISION_BYTES
    assert not sql(
        "SELECT 1 FROM document_revisions WHERE document_id=$1", UUID(target)
    )
    (row,) = sql(
        "SELECT links FROM document_revisions WHERE document_id=$1", UUID(source)
    )
    assert row["links"] == "[]"
    status = client.sync(target)
    assert status["state"] == "deleted" and status["reason"] is None
    assert client.submit(draft("again", target)).status_code == 409


def test_purge_needs_the_owner(workspace):
    repo = repository(workspace)
    url, version = trash(workspace, repo, add_document(workspace, repo, "mine"))
    token = Client(workspace, repo).headers
    confirmed = confirm_trash(workspace)
    owner = dict(workspace.cookies)
    login(workspace)
    assert workspace.delete(url, headers=version).status_code == 404
    assert workspace.delete(TRASH, headers=confirmed).status_code == 412
    assert workspace.delete(TRASH, headers=confirm_trash(workspace)).status_code == 204
    workspace.cookies.clear()
    for headers in ({}, token):
        assert workspace.delete(url, headers=version | headers).status_code == 401
        assert workspace.get(TRASH, headers=headers).status_code == 401
        assert workspace.delete(TRASH, headers=confirmed | headers).status_code == 401
    cookies = {"Cookie": "accessToken=" + owner["accessToken"]}
    assert len(workspace.get(repo + "/deleted-documents", headers=cookies).json()) == 1


def test_undo_batch_after_purging_a_member(workspace):
    repo = repository(workspace)
    client = Client(workspace, repo)
    entries = [draft("first"), draft("second")]
    kept, gone = (entry["document_id"] for entry in entries)
    assert client.batch(str(uuid4()), entries).status_code == 200
    versions = {key: choose_type(workspace, key) for key in (kept, gone)}
    batch = workspace.post(API + "/registrations", json={"versions": versions}).json()
    url, version = trash(workspace, repo, gone)
    assert workspace.delete(url, headers=version).status_code == 204
    undo = API + "/registrations/" + batch["registration_id"] + "/undo"
    assert workspace.post(undo).status_code == 204
    assert client.sync(kept)["state"] == "pending"


def test_discard_new_candidate_erases_it(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    first = draft("first")
    second = draft("second", links=[first["document_id"]])
    entries = [first, second]
    submission = str(uuid4())
    receipt = client.batch(submission, entries)
    assert receipt.status_code == 200
    first_id, second_id = (entry["document_id"] for entry in entries)

    assert discard(workspace, first_id) == 204
    for table in ("documents", "document_revisions", "submissions", "candidates"):
        column = {"documents": "id", "submissions": "candidate_id"}.get(
            table, "document_id"
        )
        assert not sql(f"SELECT 1 FROM {table} WHERE {column}=$1", UUID(first_id))
    status = client.sync(first_id)
    assert status["state"] == "deleted" and status["reason"] == "discarded"
    storage = workspace.get(API + "/home").json()["storage"]
    assert storage["used_bytes"] == MIN_REVISION_BYTES
    # The batch was named after the erased draft.
    (group,) = workspace.get(API + "/submissions").json()["items"]
    assert group["title"] == "second" and group["candidate_count"] == 1
    # A lost response is still answered after a member is gone.
    retried = client.batch(submission, entries)
    assert retried.status_code == 200 and retried.json() == receipt.json()

    assert discard(workspace, second_id) == 204
    assert workspace.get(API + "/submissions").json()["items"] == []
    assert not sql("SELECT 1 FROM submission_groups WHERE id=$1", UUID(submission))
    assert client.batch(submission, entries).status_code == 409


def test_retry_discarded_edit_bundle_returns_receipt(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    document_id = add_document(workspace, repo, "original")
    head = workspace.get(API + "/documents/" + document_id).json()["revision_id"]
    edits = [draft("updated", document_id, head)]
    key = str(uuid4())
    receipt = client.batch(key, edits)
    assert receipt.status_code == 200
    assert discard(workspace, document_id) == 204
    assert not sql("SELECT 1 FROM submission_groups WHERE id=$1", UUID(key))
    retry = client.batch(key, edits)
    assert retry.status_code == 200 and retry.json() == receipt.json()
    assert client.sync(document_id)["state"] == "discarded"


def test_discard_edit_keeps_the_registered_document(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    document_id = add_document(workspace, repo, "public")
    url = API + "/documents/" + document_id
    head = workspace.get(url).json()["revision_id"]
    edit = draft("edited", document_id, head)
    assert client.submit(edit).status_code == 200
    assert discard(workspace, document_id) == 204

    assert workspace.get(url).json()["title"] == "public"
    rows = sql(
        "SELECT title FROM document_revisions WHERE document_id=$1", UUID(document_id)
    )
    assert [row["title"] for row in rows] == ["public"]
    assert not sql("SELECT 1 FROM submission_groups WHERE title='edited'")
    status = client.sync(document_id)
    assert status["state"] == "discarded" and status["head_id"] == head
    assert client.submit(edit).status_code == 409
    assert workspace.get(API + "/submissions").json()["items"] == []
    assert client.submit(draft("next", document_id, head)).status_code == 200
    assert client.sync(document_id)["state"] == "pending"


def test_empty_all(workspace, postgres_url, sql):
    repo = repository(workspace)
    user_id = UUID(workspace.get(API + "/users/me").json()["id"])
    kept = add_document(workspace, repo, "kept")
    for title in ("one", "two"):
        trash(workspace, repo, add_document(workspace, repo, title))
    removed = workspace.post(API + "/repositories", json={"name": "old"}).json()["id"]
    path = API + "/repositories/" + removed
    inner = add_document(workspace, path, "inner")
    client = Client(workspace, path)
    assert client.submit(draft("waiting")).status_code == 200
    # Shared searches of this week must stay counted after their grant is erased.
    sql(
        "INSERT INTO agent_reads (id, grant_id, repository_id, created_at) "
        "SELECT $1, id, $2, now() FROM client_grants WHERE repository_id=$3",
        uuid4(),
        uuid4(),
        UUID(removed),
    )
    assert workspace.delete(path).status_code == 204
    storage = workspace.get(API + "/home").json()["storage"]
    assert storage["deleted_documents"] == 2
    assert storage["deleted_repositories"] == 1

    preview = workspace.get(TRASH)
    assert preview.headers["cache-control"] == "no-store"
    assert preview.json() == {
        "deleted_documents": 2,
        "deleted_repositories": 1,
        "restorable_bytes": storage["breakdown"]["restorable"],
    }
    assert workspace.delete(TRASH).status_code == 428
    assert workspace.delete(TRASH, headers={"If-Match": "*"}).status_code == 412
    assert (
        workspace.delete(
            TRASH, headers={"If-Match": preview.headers["etag"]}
        ).status_code
        == 204
    )
    home = workspace.get(API + "/home").json()
    storage = home["storage"]
    assert storage["deleted_documents"] == storage["deleted_repositories"] == 0
    assert storage["used_bytes"] == storage["breakdown"]["current"]
    assert workspace.get(API + "/documents/" + kept).status_code == 200
    for table, column, value in [
        ("repositories", "id", removed),
        ("client_grants", "repository_id", removed),
        ("documents", "id", inner),
    ]:
        assert not sql(f"SELECT 1 FROM {table} WHERE {column}=$1", UUID(value))

    async def usage(db, now):
        return (await shared_usage(db, user_id, now))[0]

    assert home["agent_reads"]["used"] == cleanup(postgres_url, usage) == 1
    assert workspace.delete(TRASH, headers=confirm_trash(workspace)).status_code == 204


def test_empty_all_interrupt_after_one_commit_requires_new_confirmation(
    workspace, monkeypatch
):
    repo = repository(workspace)
    trash(workspace, repo, add_document(workspace, repo, "first"))
    second = workspace.post(API + "/repositories", json={"name": "second"}).json()
    other = API + "/repositories/" + second["id"]
    trash(workspace, other, add_document(workspace, other, "second"))
    original = confirm_trash(workspace)
    paused, release = Event(), Event()
    lock_undo = retention.lock_undo
    calls = 0

    async def interrupt(db, owner_id):
        nonlocal calls
        await lock_undo(db, owner_id)
        calls += 1
        if calls == 2:
            paused.set()
            assert await asyncio.to_thread(release.wait, 10)
            raise HTTPException(503, "interrupted")

    monkeypatch.setattr(retention, "lock_undo", interrupt)
    with ThreadPoolExecutor(1) as pool:
        first = pool.submit(workspace.delete, TRASH, headers=original)
        try:
            assert paused.wait(10)
            for response in (
                workspace.get(TRASH),
                workspace.delete(TRASH, headers=original),
            ):
                assert response.status_code == 409
                assert response.json()["error"]["code"] == "purge_in_progress"
                assert "etag" not in response.headers
        finally:
            release.set()
        assert first.result().status_code == 503
    remaining = workspace.get(TRASH)
    assert remaining.json()["deleted_documents"] == 1
    assert remaining.headers["etag"] != original["If-Match"]
    assert workspace.delete(TRASH, headers=original).status_code == 412
    fresh = {"If-Match": remaining.headers["etag"]}
    assert workspace.delete(TRASH, headers=fresh).status_code == 204
    assert workspace.get(TRASH).json()["deleted_documents"] == 0
    assert calls == 3


@pytest.mark.parametrize("cancel_at", ["pg_try_advisory_lock", "pg_advisory_unlock"])
def test_purge_lock_cancellation_never_returns_locked_connection(
    postgres_url, monkeypatch, cancel_at
):
    scalar = AsyncSession.scalar

    async def interrupted(db, statement, *args, **kwargs):
        if cancel_at in str(statement):
            if cancel_at == "pg_try_advisory_lock":
                await scalar(db, statement, *args, **kwargs)
            raise asyncio.CancelledError
        return await scalar(db, statement, *args, **kwargs)

    async def run():
        engine = create_async_engine(postgres_url, pool_size=1, max_overflow=0)
        observer = create_async_engine(postgres_url)
        owner = uuid4()
        try:
            with monkeypatch.context() as patch:
                patch.setattr(AsyncSession, "scalar", interrupted)
                with pytest.raises(asyncio.CancelledError):
                    async with retention.purge_session(engine, owner) as db:
                        assert db is not None
            # Probe from an independent connection. The owning connection could
            # otherwise re-enter a leaked lock and make this test pass.
            async with AsyncSession(observer) as session:
                assert await retention.can_preview_purge(session, owner)
        finally:
            await observer.dispose()
            await engine.dispose()

    asyncio.run(run())


def test_empty_all_rejects_added_document_or_repository_before_any_purge(workspace):
    repo = repository(workspace)
    trash(workspace, repo, add_document(workspace, repo, "first"))
    confirmed = confirm_trash(workspace)
    trash(workspace, repo, add_document(workspace, repo, "second"))
    assert workspace.delete(TRASH, headers=confirmed).status_code == 412
    confirmed = confirm_trash(workspace)
    other = workspace.post(API + "/repositories", json={"name": "empty"}).json()
    assert workspace.delete(API + "/repositories/" + other["id"]).status_code == 204
    assert workspace.delete(TRASH, headers=confirmed).status_code == 412
    assert workspace.get(TRASH).json() == {
        "deleted_documents": 2,
        "deleted_repositories": 1,
        "restorable_bytes": 2 * MIN_REVISION_BYTES,
    }
    assert workspace.delete(TRASH, headers=confirm_trash(workspace)).status_code == 204
    assert workspace.get(TRASH).json()["deleted_repositories"] == 0


@pytest.mark.parametrize("same_document", [False, True])
def test_empty_all_rejects_matching_totals_after_restore(workspace, same_document):
    repo = repository(workspace)
    first = add_document(workspace, repo, "first")
    second = add_document(workspace, repo, "second")
    url, version = trash(workspace, repo, first)
    preview = workspace.get(TRASH)
    confirmed = {"If-Match": preview.headers["etag"]}
    assert workspace.post(url + "/restore", headers=version).status_code == 204
    assert workspace.delete(TRASH, headers=confirmed).status_code == 412
    trash(workspace, repo, first if same_document else second)
    assert workspace.get(TRASH).json() == preview.json()
    assert workspace.delete(TRASH, headers=confirmed).status_code == 412
    assert workspace.get(TRASH).json() == preview.json()


def test_empty_all_does_not_expand_after_version_check(
    workspace, postgres_url, sql, monkeypatch
):
    repo = repository(workspace)
    gone = add_document(workspace, repo, "gone")
    changed = add_document(workspace, repo, "restored and deleted again")
    added = add_document(workspace, repo, "late deletion")
    for doc_id in (gone, changed):
        trash(workspace, repo, doc_id)
    confirmed = confirm_trash(workspace)

    async def change_before_lock(_db, _owner_id):
        # A transaction can commit after the check with a timestamp before it.
        other = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await other.execute(
                "UPDATE documents SET deleted_at=now()-interval '1 minute' "
                "WHERE id IN ($1, $2)",
                UUID(changed),
                UUID(added),
            )
        finally:
            await other.close()

    monkeypatch.setattr(retention, "lock_undo", change_before_lock)
    assert workspace.delete(TRASH, headers=confirmed).status_code == 204
    rows = sql(
        "SELECT id FROM documents WHERE repository_id=$1", UUID(repo.split("/")[-1])
    )
    assert {str(row["id"]) for row in rows} == {changed, added}


def test_discard_edit_erases_superseded_submissions(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    initial = draft("public")
    document_id, head = initial["document_id"], initial["head_id"]
    assert client.submit(initial).status_code == 200
    versions = {document_id: choose_type(workspace, document_id)}
    published = workspace.post(API + "/registrations", json={"versions": versions})
    assert published.status_code == 200
    older = draft("older secret", document_id, head)
    other = draft("other")
    assert client.batch(str(uuid4()), [older, other]).status_code == 200
    middle = draft("middle secret", document_id, older["head_id"])
    assert client.submit(middle).status_code == 200
    latest = draft("latest secret", document_id, middle["head_id"])
    assert client.submit(latest).status_code == 200

    assert discard(workspace, document_id) == 204
    rows = sql(
        "SELECT title FROM submission_groups WHERE repository_id=$1 ORDER BY title",
        UUID(repo.split("/")[-1]),
    )
    # The registered revision keeps its submission. The shared one is retitled.
    assert [row["title"] for row in rows] == ["other", "public"]


def test_batch_retry_after_a_member_moved_on(workspace):
    repo = repository(workspace)
    client = Client(workspace, repo)
    entries = [draft("first"), draft("second")]
    first, second = (entry["document_id"] for entry in entries)
    submission = str(uuid4())
    receipt = client.batch(submission, entries)
    assert receipt.status_code == 200
    edit = draft("second again", second, entries[1]["head_id"])
    assert client.submit(edit).status_code == 200

    assert discard(workspace, first) == 204
    retried = client.batch(submission, entries)
    assert retried.status_code == 200 and retried.json() == receipt.json()
    assert client.sync(second)["state"] == "pending"


def test_empty_all_keeps_what_was_deleted_later(
    workspace, postgres_url, sql, monkeypatch
):
    repo = repository(workspace)
    repo_id = UUID(repo.split("/")[-1])
    kept = add_document(workspace, repo, "kept")
    trash(workspace, repo, add_document(workspace, repo, "gone"))

    # Delete the repository after the purge listed it but before it takes the lock.
    async def delete_meanwhile(_db, _owner_id):
        other = await asyncpg.connect(postgres_url.replace("+asyncpg", ""))
        try:
            await other.execute(
                "UPDATE repositories SET deleted_at=now()+interval '1 minute' "
                "WHERE id=$1",
                repo_id,
            )
        finally:
            await other.close()

    monkeypatch.setattr(retention, "lock_undo", delete_meanwhile)

    assert workspace.delete(TRASH, headers=confirm_trash(workspace)).status_code == 204
    rows = sql("SELECT id FROM documents WHERE repository_id=$1", repo_id)
    assert [str(row["id"]) for row in rows] == [kept]


def test_daily_cleanup_removes_earlier_discards(workspace, postgres_url, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    document_id = add_document(workspace, repo, "public")
    head = workspace.get(API + "/documents/" + document_id).json()["revision_id"]
    fresh = draft("fresh")
    assert client.submit(fresh).status_code == 200
    assert client.submit(draft("edited", document_id, head)).status_code == 200
    # Rows as an older server left them.
    sql(
        "UPDATE candidates SET state='discarded' WHERE document_id=ANY($1::uuid[])",
        [UUID(fresh["document_id"]), UUID(document_id)],
    )
    sql(
        "UPDATE documents SET deleted_at=now(), restore_until=now()+interval '7 days' "
        "WHERE id=$1",
        UUID(fresh["document_id"]),
    )
    pending = draft("pending")
    assert client.submit(pending).status_code == 200
    cleanup(postgres_url)
    cleanup(postgres_url)
    rows = sql(
        "SELECT r.title FROM document_revisions r JOIN documents d ON d.id=r.document_id "
        "WHERE d.repository_id=$1 ORDER BY r.title",
        UUID(repo.split("/")[-1]),
    )
    assert [row["title"] for row in rows] == ["pending", "public"]
    assert client.sync(fresh["document_id"])["reason"] == "discarded"
    assert client.sync(document_id)["state"] == "discarded"


def test_parallel_purges_and_undo(workspace, sql):
    repo = repository(workspace)
    client = Client(workspace, repo)
    entries = [draft(f"doc {i}") for i in range(6)]
    ids = [entry["document_id"] for entry in entries]
    assert client.batch(str(uuid4()), entries).status_code == 200
    versions = {key: choose_type(workspace, key) for key in ids}
    batch = workspace.post(API + "/registrations", json={"versions": versions}).json()
    waiting = [draft(f"waiting {i}", links=ids[:2]) for i in range(4)]
    assert client.batch(str(uuid4()), waiting).status_code == 200
    calls = [
        (workspace.delete, *trash(workspace, repo, document_id))
        for document_id in ids[:3]
    ]
    for entry in waiting:
        url = API + "/candidates/" + entry["document_id"]
        calls.append(
            (workspace.delete, url, {"If-Match": workspace.get(url).headers["etag"]})
        )
    undo = API + "/registrations/" + batch["registration_id"] + "/undo"
    calls += [
        (workspace.delete, TRASH, confirm_trash(workspace)),
        (workspace.post, undo, {}),
    ]
    with ThreadPoolExecutor(len(calls)) as pool:
        statuses = list(
            pool.map(lambda call: call[0](call[1], headers=call[2]).status_code, calls)
        )
    assert set(statuses[:3]) <= {204, 404}
    assert statuses[3:7] == [204] * 4
    assert statuses[7] in {204, 412}  # A single purge can invalidate the preview.
    assert statuses[8] in {204, 404}
    rows = sql(
        "SELECT count(*) FROM documents WHERE repository_id=$1",
        UUID(repo.split("/")[-1]),
    )
    assert rows[0]["count"] == 3
