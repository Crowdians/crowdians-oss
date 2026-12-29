"""PYTEST_DONT_REWRITE"""

import asyncio
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_hex
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from crowdians_api.application import activity
from crowdians_api.application.plans import change_plan
from crowdians_api.application.retention import purge_expired
from crowdians_api.infrastructure.persistence.models import (
    AgentRead,
    DeletedDocument,
    Document,
    EmailAccount,
    GithubConnection,
    GithubRepository,
    Grant,
    Identity,
    PendingSignup,
    ProfileImage,
    RefreshToken,
    Repository,
    RetainedAccess,
    Revision,
    User,
    WebSession,
)
from crowdians_api.main import create_app
from crowdians_api.presentation import email_auth, workspace
from crowdians_api.presentation.auth import token_digest

API = "/api/v1"
PENDING = API + "/auth/onboarding"
PROFILE = {"nickname": "MyName", "birth_date": "2000-02-29", "occupations": ["founder"]}


def complete(client):
    response = client.post(PENDING + "/complete", json=PROFILE)
    assert response.status_code == 200
    return response.json()


@pytest.fixture(scope="module")
def qa(postgres_url, tmp_path_factory):
    with pytest.MonkeyPatch.context() as env:
        env.chdir(tmp_path_factory.mktemp("retention"))
        internal = token_hex(32)
        for name, value in dict(
            POSTGRES_DSN=postgres_url,
            POSTGRES_MIGRATION_DSN=postgres_url,
            API_JWT_SECRET=token_hex(32),
            INTERNAL_AUTH_EXCHANGE_SECRET=internal,
            EMAIL_DELIVERY_ENABLED="false",
        ).items():
            env.setenv(name, value)
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.upgrade(config, "head")
        command.check(config)
        try:
            yield create_app(), internal
        finally:
            command.downgrade(config, "base")


def client(qa):
    app, key = qa
    return TestClient(app, base_url="https://qa", headers={"X-Internal-Auth": key})


def run_db(operation):
    async def run():
        engine = create_async_engine(os.environ["POSTGRES_DSN"])
        try:
            async with AsyncSession(engine) as db, db.begin():
                return await operation(db)
        finally:
            await engine.dispose()

    return asyncio.run(run())


def test_withdraw(qa, monkeypatch):
    with client(qa) as web:
        identity = {
            "provider": "github",
            "subject": str(uuid4()),
            "display_name": "owner",
        }
        assert web.delete(API + "/users/me").status_code == 401
        web.post(API + "/auth/login", json=identity)
        uid = UUID(complete(web)["id"])
        previous = web.cookies.get("refreshToken")
        web.post(API + "/auth/login", json=identity)
        repo = web.post(API + "/repositories", json={"name": "private"}).json()["id"]
        path = API + "/repositories/" + repo
        web.post(
            path + "/documents",
            json={"title": "doc", "markdown": "body", "type": "result"},
        )
        tokens = []
        for kind in ["cli", "mcp"]:
            grant = web.post(
                path + "/grants",
                json={"client_kind": kind, "scopes": ["documents:read"]},
            ).json()
            tokens.append(grant["token"])
            assert (
                web.get(
                    path + "/documents",
                    headers={"Authorization": "Bearer " + tokens[-1]},
                ).status_code
                == 200
            )

        async def seed(db):
            assert not await db.scalar(select(func.count()).select_from(AgentRead))
            # Historical self-reads still follow the original retention schedule.
            for grant in await db.scalars(select(Grant).where(Grant.user_id == uid)):
                db.add(AgentRead(grant_id=grant.id))
            db.add(
                EmailAccount(
                    user_id=uid, email="withdraw@example.org", password_hash="not-used"
                )
            )
            db.add(ProfileImage(user_id=uid, content=b"avatar"))
            connection = GithubConnection(user_id=uid, account_id="qa", login="qa")
            db.add(connection)
            await db.flush()
            db.add(
                GithubRepository(
                    repository_id=UUID(repo),
                    connection_id=connection.id,
                    full_name="qa/test",
                    branch="main",
                    commits=[],
                    synced_at=datetime.now(UTC),
                )
            )

        run_db(seed)
        assert web.get(API + "/home").json()["agent_reads"]["used"] == 0
        assert web.delete(API + "/users/me/profile/image").status_code == 204
        assert web.get(API + "/users/me/profile/image").status_code == 404
        access = web.cookies.get("accessToken")
        assert web.delete(API + "/users/me").status_code == 204
        assert not web.cookies.get("accessToken")
        assert (
            web.get(
                API + "/users/me", headers={"Cookie": "accessToken=" + access}
            ).status_code
            == 401
        )
        for token in tokens:
            assert (
                web.get(
                    path + "/documents", headers={"Authorization": "Bearer " + token}
                ).status_code
                == 401
            )
        assert (
            web.post(
                API + "/auth/refresh", headers={"Cookie": "refreshToken=" + previous}
            ).status_code
            == 401
        )
        # A withdrawn address receives the public receipt but no recovery code.
        deliver = AsyncMock()
        monkeypatch.setattr(email_auth, "deliver_code", deliver)
        receipt = web.post(
            API + "/auth/email/password-reset/request",
            json={"email": "withdraw@example.org"},
        )
        assert receipt.status_code == 200
        assert receipt.headers["cache-control"] == "no-store"
        assert receipt.json()["expires_in_seconds"] == 300
        assert "resetToken" not in receipt.cookies
        deliver.assert_not_called()
        assert (
            web.post(
                API + "/auth/email/login",
                json={"email": "withdraw@example.org", "password": token_hex(16)},
            ).status_code
            == 401
        )

        async def check(db):
            user = await db.get(User, uid)
            assert user.disabled_at == user.deleted_at and user.deleted_at
            email = await db.get(EmailAccount, "withdraw@example.org")
            assert email.challenge_hash is None and email.reset_hash is None
            for model in [
                GithubRepository,
                GithubConnection,
                Identity,
                RefreshToken,
                PendingSignup,
                ProfileImage,
            ]:
                assert not await db.scalar(select(func.count()).select_from(model))
            for model in [Grant, WebSession]:
                assert (
                    await db.scalar(
                        select(func.count())
                        .select_from(model)
                        .where(model.revoked_at.is_not(None))
                    )
                    == 2
                )
            assert (await purge_expired(db, user.deleted_at + timedelta(days=29)))[
                "users"
            ] == 0
            assert (await purge_expired(db, user.deleted_at + timedelta(days=30)))[
                "users"
            ] == 1
            for model in [
                User,
                Grant,
                WebSession,
                AgentRead,
                EmailAccount,
                Repository,
                Revision,
                Document,
            ]:
                assert not await db.scalar(select(func.count()).select_from(model))
            assert (
                await db.scalar(select(func.count()).select_from(RetainedAccess)) == 4
            )
            await purge_expired(db, datetime.now(UTC) + timedelta(days=95))
            assert not await db.scalar(select(func.count()).select_from(RetainedAccess))

        run_db(check)


def test_cleanup_command(qa):
    with client(qa) as web:
        web.post(
            API + "/auth/login",
            json={"provider": "x", "subject": str(uuid4()), "display_name": "owner"},
        )

        complete(web)

        def repository():
            return web.post(API + "/repositories", json={"name": "repo"}).json()["id"]

        def document(repo, links):
            return web.post(
                API + "/repositories/" + repo + "/documents",
                json={
                    "title": "doc",
                    "markdown": "body",
                    "type": "question",
                    "links": links,
                },
            ).json()["document_id"]

        expired, active = repository(), repository()
        document(expired, [])
        removed = document(active, [])
        kept = document(active, [{"target_document_id": removed}])

        async def seed(db):
            now = datetime.now(UTC)
            await db.execute(
                update(Repository)
                .where(Repository.id == UUID(expired))
                .values(deleted_at=now - timedelta(days=31))
            )
            await db.execute(
                update(Document)
                .where(Document.id == UUID(removed))
                .values(deleted_at=now - timedelta(days=30), restore_until=now)
            )
            for days in [6, 7]:
                db.add(
                    EmailAccount(
                        email=f"test{days}@example.org",
                        created_at=now - timedelta(days=days),
                    )
                )

        run_db(seed)
        for _ in range(2):
            subprocess.run(
                [sys.executable, "-m", "crowdians_api.cleanup", "--apply"], check=True
            )

        async def check(db):
            assert not await db.get(EmailAccount, "test7@example.org")
            assert await db.get(EmailAccount, "test6@example.org")
            assert not await db.get(Repository, UUID(expired))
            assert not await db.get(Document, UUID(removed))
            marker = await db.get(DeletedDocument, UUID(removed))
            assert marker.repository_id == UUID(active)
            assert 364 <= (marker.expires_at - datetime.now(UTC)).days <= 366
            assert await db.get(Document, UUID(kept))
            assert (
                await db.scalar(
                    select(Revision).where(Revision.document_id == UUID(kept))
                )
            ).links == []

        run_db(check)
        assert web.get(API + "/users/me").status_code == 200
        paths = web.get("/openapi.json").json()["paths"]
        for route in ["/users/me", "/users/me/profile/image"]:
            assert "204" in paths[API + route]["delete"]["responses"]


def test_document_restore_period_follows_plan(qa):
    with client(qa) as web:
        web.post(
            API + "/auth/login",
            json={"provider": "x", "subject": str(uuid4()), "display_name": "owner"},
        )
        complete(web)
        repo = web.post(API + "/repositories", json={"name": "plan"}).json()["id"]
        trash = API + "/repositories/" + repo + "/deleted-documents"

        def delete_document():
            created = web.post(
                API + "/repositories/" + repo + "/documents",
                json={"title": "doc", "markdown": "body", "type": "question"},
            )
            assert web.delete(
                API + "/documents/" + created.json()["document_id"],
                headers={"If-Match": created.headers["etag"]},
            ).is_success
            return UUID(created.json()["document_id"])

        def period(item):
            deleted = datetime.fromisoformat(item["deleted_at"])
            return datetime.fromisoformat(item["expires_at"]) - deleted

        free_doc = delete_document()
        (item,) = web.get(trash).json()
        assert period(item) == timedelta(days=7)

        async def owner_id(db):
            return await db.scalar(
                select(Repository.owner_id).where(Repository.id == UUID(repo))
            )

        owner = run_db(owner_id)

        async def upgrade(db):
            await change_plan(db, owner, "personal", datetime.now(UTC))

        run_db(upgrade)
        # 상향: 기존 대기 문서도 삭제 시점부터 30일로 늘어난다.
        assert period(web.get(trash).json()[0]) == timedelta(days=30)
        paid_doc = delete_document()
        assert {period(i) for i in web.get(trash).json()} == {timedelta(days=30)}

        async def downgrade(db):
            now = datetime.now(UTC)
            # 남은 기간이 7일보다 짧으면 유지하고, 길면 하향 시점부터 7일로 줄인다.
            await db.execute(
                update(Document)
                .where(Document.id == free_doc)
                .values(
                    deleted_at=now - timedelta(days=25),
                    restore_until=now + timedelta(days=5),
                )
            )
            await change_plan(db, owner, "free", now)
            docs = {
                doc.id: doc.restore_until - now
                for doc in await db.scalars(
                    select(Document).where(Document.id.in_([free_doc, paid_doc]))
                )
            }
            assert docs == {free_doc: timedelta(days=5), paid_doc: timedelta(days=7)}
            with pytest.raises(ValueError):
                await change_plan(db, owner, "team", now)

        run_db(downgrade)

        async def purge(db):
            later = datetime.now(UTC) + timedelta(days=6)
            await purge_expired(db, later)
            assert not await db.get(Document, free_doc)
            assert await db.get(Document, paid_doc)

        run_db(purge)
        assert [i["document_id"] for i in web.get(trash).json()] == [str(paid_doc)]


def test_pending_lifecycle(qa):
    identity = {
        "provider": "google",
        "subject": str(uuid4()),
        "display_name": "ignored",
    }

    async def counts(db):
        return [
            await db.scalar(select(func.count()).select_from(model))
            for model in (User, Identity, WebSession)
        ]

    async def expire(db):
        await db.execute(
            update(PendingSignup)
            .where(PendingSignup.subject == identity["subject"])
            .values(expires_at=datetime.now(UTC))
        )

    with client(qa) as web:
        before = run_db(counts)

        def begin():
            result = web.post(API + "/auth/login", json=identity)
            assert result.json()["onboarding_required"]
            assert web.get(PENDING).json() == result.json()
            assert not web.cookies.get("accessToken") and not web.cookies.get(
                "refreshToken"
            )
            return {"Cookie": "onboardingToken=" + web.cookies.get("onboardingToken")}

        first = begin()
        assert web.get(API + "/users/me").status_code == 401
        assert web.get(API + "/repositories").status_code == 401
        assert web.post(API + "/auth/refresh").status_code == 401
        assert web.delete(PENDING).status_code == 204
        assert web.get(PENDING, headers=first).status_code == 401
        begin()
        run_db(expire)
        assert web.post(PENDING + "/complete", json=PROFILE).status_code == 401
        previous = begin()
        current = begin()
        assert web.get(PENDING, headers=previous).status_code == 401
        for field in ("nickname", "birth_date"):
            assert (
                web.post(
                    PENDING + "/complete",
                    json={k: v for k, v in PROFILE.items() if k != field},
                ).status_code
                == 422
            )
        assert run_db(counts) == before
        assert complete(web)["display_name"] == PROFILE["nickname"]
        assert not web.cookies.get("onboardingToken")
        assert (
            web.post(PENDING + "/complete", json=PROFILE, headers=current).status_code
            == 401
        )
        assert run_db(counts) == [n + 1 for n in before]


def test_legacy_pending_recovery_and_cleanup(qa):
    subject = str(uuid4())
    now = datetime.now(UTC)

    async def seed(db):
        keep = User(display_name="legacy")
        expired = User(display_name="expired", created_at=now - timedelta(days=7))
        db.add_all([keep, expired])
        await db.flush()
        db.add(Identity(user_id=keep.id, provider="google", subject=subject))
        return keep.id, expired.id

    keep, expired = run_db(seed)

    async def cleanup(db):
        await purge_expired(db, now)
        assert not await db.get(User, expired)
        assert await db.get(User, keep)

    with client(qa) as web:
        result = web.post(
            API + "/auth/login", json={"provider": "google", "subject": subject}
        )
        assert result.json()["onboarding_required"]
        assert web.get(API + "/users/me").status_code == 401
        run_db(cleanup)
        assert complete(web)["id"] == str(keep)


def test_cross_owner_weekly_usage(qa, monkeypatch):
    class Clock(datetime):
        instant = datetime(2027, 1, 3, 14, 59, 59, tzinfo=UTC)

        @classmethod
        def now(cls, tz=None):
            return cls.instant.astimezone(tz)

    monkeypatch.setattr(activity, "datetime", Clock)
    with client(qa) as web:
        web.post(
            API + "/auth/login", json={"provider": "google", "subject": str(uuid4())}
        )
        user_id = UUID(complete(web)["id"])

        def create_repo(name):
            return web.post(API + "/repositories", json={"name": name}).json()["id"]

        def document(repo):
            return web.post(
                API + f"/repositories/{repo}/documents",
                json={"title": "test", "type": "question", "markdown": "note"},
            ).json()["document_id"]

        own = create_repo("own")
        own_doc = document(own)
        target = create_repo("target")
        shared_doc = document(target)

        def grant(repo, kind):
            result = web.post(
                API + f"/repositories/{repo}/grants",
                json={"client_kind": kind, "scopes": ["documents:read"]},
            ).json()
            return {"Authorization": "Bearer " + result["token"]}

        personal = grant(own, "cli")
        shared = [grant(target, kind) for kind in ("cli", "mcp")]

        async def transfer(db):
            owner = User(display_name="other")
            db.add(owner)
            await db.flush()
            repo = await db.get(Repository, UUID(target))
            repo.owner_id = owner.id
            return owner.id

        other = run_db(transfer)
        search = API + f"/repositories/{target}/search"
        read = API + "/documents/" + shared_doc
        assert web.get(search, headers=shared[0]).status_code == 401

        # Only the fixture authorizes the two foreign grants. Production access
        # checks still reject them; use the real reader, transaction and counters.
        normal_grant = workspace.client_grant
        normal_repo = workspace.client_repository
        normal_doc = workspace.find_document

        async def authorized(db, request, scope):
            auth = request.headers["authorization"]
            if auth in [item["Authorization"] for item in shared]:
                return await db.scalar(
                    select(Grant).where(
                        Grant.token_hash == token_digest(auth.split()[1]),
                        Grant.user_id == user_id,
                        Grant.repository_id == UUID(target),
                    )
                )
            return await normal_grant(db, request, scope)

        async def resolve_repo(db, grant, repo, *args):
            if repo == UUID(target) and grant.repository_id == repo:
                return await workspace.owned_repository(db, other, repo, *args)
            return await normal_repo(db, grant, repo, *args)

        async def resolve_doc(db, owner, doc, **kwargs):
            return await normal_doc(
                db, other if doc == UUID(shared_doc) else owner, doc, **kwargs
            )

        monkeypatch.setattr(workspace, "client_grant", authorized)
        monkeypatch.setattr(workspace, "client_repository", resolve_repo)
        monkeypatch.setattr(workspace, "find_document", resolve_doc)

        def usage():
            return web.get(API + "/home").json()["agent_reads"]

        assert web.get(search, headers=shared[0]).status_code == 200
        Clock.instant = datetime(2027, 1, 3, 15, tzinfo=UTC)
        assert usage()["used"] == 0
        assert usage()["period_start"] == "2027-01-03T15:00:00Z"
        assert web.get(read, headers=shared[1]).status_code == 200
        assert usage()["used"] == 0
        assert (
            web.get(search, params={"q": "   "}, headers=shared[0]).status_code == 200
        )
        assert usage()["used"] == 0
        duplicate = {**shared[0], "Idempotency-Key": str(uuid4())}
        for _ in range(2):
            assert web.get(search, headers=duplicate).status_code == 200
        for i in range(18):
            assert web.get(search, headers=shared[i % 2]).status_code == 200
        assert usage()["used"] == 19

        def attempt(i):
            return web.get(search, headers=shared[i])

        with ThreadPoolExecutor(2) as pool:
            pair = list(pool.map(attempt, range(2)))
        assert sorted(r.status_code for r in pair) == [200, 429]
        for i in range(2):
            result = attempt(i)
            assert result.status_code == 429
            error = result.json()["error"]
            assert error["code"] == "shared_read_limit_exceeded"
            assert error["limit"] == error["used"] == 20
            assert error["reset_at"] == "2027-01-10T15:00:00Z"
        assert web.get(read, headers=shared[1]).status_code == 429
        for _ in range(21):
            assert (
                web.get(API + "/documents/" + own_doc, headers=personal).status_code
                == 200
            )
        assert (
            web.get(API + f"/repositories/{own}/search", headers=personal).status_code
            == 200
        )
        assert usage()["used"] == 20

        async def counts(db):
            rows = (
                await db.scalars(select(Grant).where(Grant.user_id == user_id))
            ).all()
            assert (
                sum(g.read_count for g in rows if g.repository_id == UUID(target)) == 24
            )
            assert sum(g.read_count for g in rows if g.repository_id == UUID(own)) == 22
            assert (
                await db.scalar(
                    select(func.count())
                    .select_from(AgentRead)
                    .where(AgentRead.repository_id == UUID(target))
                )
                == 21
            )

        run_db(counts)
        Clock.instant = datetime(2027, 1, 10, 15, tzinfo=UTC)
        assert attempt(0).status_code == 200
        assert usage()["used"] == 1
