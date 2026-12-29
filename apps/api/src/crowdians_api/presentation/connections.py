from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import Field, SecretStr
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.activity import catalog, summary
from crowdians_api.application.client_grants import lock_owned_targets, visible_grant
from crowdians_api.application.workspace import owned_repository
from crowdians_api.domain.mcp_clients import APP_KEYS
from crowdians_api.infrastructure import github
from crowdians_api.infrastructure.persistence.models import (
    GithubConnection,
    GithubRepository,
    Grant,
    GrantRepository,
    Repository,
    User,
)

from . import views
from .contracts import Payload

FULL_NAME = r"^[a-zA-Z0-9_-]+/[a-zA-Z0-9_][a-zA-Z0-9_.-]*$"


class ClientSettings(Payload):
    repository_scope: Literal["account", "selected"] | None = None
    repository_ids: list[UUID] | None = None
    quick_record_repository_id: UUID | None = None


def requires_repository(grant, mode):
    return (
        grant.client_kind == "mcp"
        and grant.client_id not in APP_KEYS
        and grant.repository_scope != "account"
        and mode == "account"
    )


async def resolve_settings(db, grant, user_id, body):
    if (
        not grant
        or grant.user_id != user_id
        or grant.client_kind not in ("mcp", "cli")
        or not grant.client_id
        or grant.revoked_at is not None
        or (grant.refresh_until or grant.expires_at) <= datetime.now(UTC)
    ):
        raise HTTPException(404, "not_found")

    fields = body.model_fields_set
    if grant.client_kind == "cli" and "quick_record_repository_id" in fields:
        raise HTTPException(400, "invalid_repository_scope")
    if not fields or any(
        field in fields and getattr(body, field) is None
        for field in ("repository_scope", "repository_ids")
    ):
        raise HTTPException(400, "invalid_repository_scope")
    mode = body.repository_scope or grant.repository_scope
    ids = body.repository_ids or []
    if mode == "selected" and body.repository_ids is None:
        ids = list(
            await db.scalars(
                select(GrantRepository.repository_id).where(
                    GrantRepository.grant_id == grant.id
                )
            )
        )
    if (
        mode not in ("account", "selected")
        or (mode == "selected") != bool(ids)
        or len(set(ids)) != len(ids)
    ):
        raise HTTPException(400, "invalid_repository_scope")

    quick = grant.quick_record_repository_id
    if "quick_record_repository_id" in fields:
        quick = body.quick_record_repository_id
    if quick is not None:
        if "candidates:submit" not in grant.scopes:
            raise HTTPException(403, "invalid_scope")
        # Removing a binding enables ordinary submissions. Require explicit consent.
        if mode == "selected" and quick not in ids:
            raise HTTPException(400, "invalid_repository_scope")
    return mode, ids, quick


class GithubSelection(Payload):
    full_name: str = Field(pattern=FULL_NAME)
    branch: str = Field(min_length=1, max_length=255)


def connections_router(settings, sessions, account):
    router = APIRouter(prefix="/connections")

    async def connection(
        user: User = Depends(account), db: AsyncSession = Depends(sessions)
    ):
        return await db.scalar(
            select(GithubConnection).where(GithubConnection.user_id == user.id)
        )

    async def identity(
        token: Annotated[SecretStr, Header(alias="X-GitHub-Token")],
        user: User = Depends(account),
    ):
        value = token.get_secret_value()
        info = await github.metadata(value, "/user")
        return str(info["id"]), info["login"], value

    async def authorized(identity_info=Depends(identity), linked=Depends(connection)):
        if not linked or identity_info[0] != linked.account_id:
            raise HTTPException(403, "github_account_mismatch")
        return identity_info[2]

    @router.patch("/clients/{grant_id}", status_code=204)
    async def update_client(
        grant_id: UUID,
        body: ClientSettings,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await db.get(Grant, grant_id)
        mode, ids, quick = await resolve_settings(db, grant, user.id, body)
        targets = ids or ([quick] if quick else [])
        # An unverified app needs at least one live repository for account access.
        if requires_repository(grant, mode) and not targets:
            witness = await db.scalar(
                select(Repository.id)
                .where(Repository.owner_id == user.id, Repository.deleted_at.is_(None))
                .order_by(Repository.id)
                .limit(1)
            )
            if not witness:
                raise HTTPException(400, "invalid_repository_scope")
            targets = [witness]
        if not await lock_owned_targets(db, user.id, targets):
            raise HTTPException(404, "not_found")

        # Never acquire another repository lock after locking the grant.
        grant = await db.get(
            Grant, grant_id, with_for_update=True, populate_existing=True
        )
        mode, ids, quick = await resolve_settings(db, grant, user.id, body)
        if not set(ids or ([quick] if quick else [])).issubset(targets) or (
            requires_repository(grant, mode) and not targets
        ):
            raise HTTPException(409, "connection_changed")
        fields = body.model_fields_set
        if fields.intersection({"repository_scope", "repository_ids"}):
            await db.execute(
                delete(GrantRepository).where(GrantRepository.grant_id == grant.id)
            )
            db.add_all(
                GrantRepository(grant_id=grant.id, repository_id=rid) for rid in ids
            )
            grant.repository_id = None
            grant.repository_scope = mode
            if mode == "selected":
                grant.scopes = [s for s in grant.scopes if s != "repositories:create"]
        grant.quick_record_repository_id = quick
        await db.commit()

    @router.delete("/clients/{grant_id}", status_code=204)
    async def disconnect_client(
        grant_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        grant = await db.get(Grant, grant_id, with_for_update=True)
        if not grant or grant.user_id != user.id:
            raise HTTPException(404, "not_found")
        grant.revoked_at = datetime.now(UTC)
        await db.commit()

    @router.get("", response_model=views.Connections)
    async def connections(
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
        linked=Depends(connection),
    ):
        grants = await db.scalars(
            select(Grant)
            .outerjoin(Repository)
            .where(
                Grant.user_id == user.id,
                visible_grant(),
                func.coalesce(Grant.refresh_until, Grant.expires_at)
                > datetime.now(UTC),
                Grant.revoked_at.is_(None),
            )
        )
        grants = list(grants)
        selected = {}
        ids = [g.id for g in grants if g.repository_scope == "selected"]
        if ids:
            for gid, rid in await db.execute(
                select(GrantRepository.grant_id, Repository.id)
                .join(Repository)
                .where(
                    GrantRepository.grant_id.in_(ids),
                    Repository.owner_id == user.id,
                    Repository.deleted_at.is_(None),
                )
                .order_by(Repository.id)
            ):
                selected.setdefault(gid, []).append(rid)
        return dict(
            mcp_server_url=settings.mcp_server_url,
            github_login=linked.login if linked else None,
            clients=[
                dict(
                    id=g.id,
                    created_at=g.created_at,
                    renewable=g.refresh_until is not None,
                    expires_at=g.refresh_until or g.expires_at,
                    verified=g.client_id in APP_KEYS,
                    app_key=APP_KEYS.get(g.client_id),
                    name=g.client_name or g.client_kind,
                    client_kind=g.client_kind,
                    repository_id=g.repository_id,
                    repository_scope=g.repository_scope,
                    repository_ids=selected.get(g.id, []),
                    quick_record_repository_id=g.quick_record_repository_id,
                    scopes=g.scopes,
                    last_record_at=g.last_record_at,
                    last_read_at=g.last_read_at,
                    read_count=g.read_count,
                )
                for g in grants
            ],
            guides=[
                {
                    "app": name,
                    "transport": "streamable-http",
                    "server_url": settings.mcp_server_url,
                }
                for name in (
                    "Claude",
                    "ChatGPT",
                    "Codex",
                    "Antigravity",
                    "Grok Bot / Cursor",
                )
            ],
        )

    @router.put(
        "/github",
        description="OAuth는 BFF에서 수행. X-GitHub-Token은 서버에서만 전달. 계정 교체 시 이전 저장소 연결 해제.",
    )
    async def connect(
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
        info=Depends(identity),
        linked=Depends(connection),
    ):
        if linked and linked.account_id != info[0]:
            await db.delete(linked)
            await db.flush()
            linked = None
        if not linked:
            linked = GithubConnection(user_id=user.id, account_id=info[0])
            db.add(linked)
        linked.login = info[1]
        await db.commit()
        return {"login": linked.login}

    @router.delete("/github", status_code=204)
    async def disconnect(
        db: AsyncSession = Depends(sessions), linked=Depends(connection)
    ):
        if linked:
            await db.delete(linked)
        await db.commit()

    @router.get("/github/repositories")
    async def repositories(page: int = Query(1, ge=1), token=Depends(authorized)):
        rows = await github.metadata(
            token, "/user/repos", {"per_page": 50, "page": page}
        )
        return [
            {"full_name": r["full_name"], "default_branch": r["default_branch"]}
            for r in rows
        ]

    async def owned_id(
        repository_id: UUID,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await owned_repository(db, user.id, repository_id)
        return repository_id

    @router.put(
        "/github/repositories/{repository_id}",
        response_model=views.GithubSync,
        description="full_name 기준 추가 또는 재동기화. 대소문자를 구분하지 않으며 다른 연결은 유지한다.",
    )
    async def sync(
        body: GithubSelection,
        repository_id: UUID = Depends(owned_id),
        db: AsyncSession = Depends(sessions),
        token=Depends(authorized),
        linked=Depends(connection),
    ):
        rows = await github.metadata(
            token,
            "/repos/" + body.full_name + "/commits",
            {"sha": body.branch, "per_page": 30},
        )
        commits = [
            dict(
                commit_id=r["sha"],
                short_id=r["sha"][:8],
                title=r["commit"]["message"].partition("\n")[0][:500],
                date=r["commit"]["committer"]["date"],
            )
            for r in rows
        ]
        synced_at = datetime.now(UTC)
        values = dict(
            connection_id=linked.id,
            full_name=body.full_name,
            branch=body.branch,
            commits=commits,
            synced_at=synced_at,
        )
        statement = insert(GithubRepository).values(
            repository_id=repository_id, **values
        )
        await db.execute(
            statement.on_conflict_do_update(
                index_elements=[
                    GithubRepository.repository_id,
                    func.lower(GithubRepository.full_name),
                ],
                set_=values,
            )
        )
        await db.commit()
        return {"synced_at": synced_at}

    @router.get(
        "/github/repositories/{repository_id}",
        response_model=views.GithubStatus,
        description="모든 연결과 커밋 시각 내림차순 최근 30건. 연결이 없으면 두 배열 모두 비어 있다.",
    )
    async def status(
        repository_id: UUID = Depends(owned_id),
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        bindings = (
            await db.scalars(
                select(GithubRepository)
                .where(GithubRepository.repository_id == repository_id)
                .order_by(GithubRepository.full_name)
            )
        ).all()
        repositories = [
            views.GithubBinding.model_validate(repo, from_attributes=True)
            for repo in bindings
        ]
        commits = [
            {**commit, "repository_full_name": repo.full_name}
            for repo in bindings
            for commit in repo.commits
        ]
        commits.sort(
            key=lambda item: datetime.fromisoformat(item["date"]), reverse=True
        )
        if not commits:
            return {"repositories": repositories, "commits": []}
        entries, _ = await catalog(db, user.id)
        by_sha = {}
        for entry in entries.values():
            if entry["repository_id"] != repository_id:
                continue
            for link in entry["commits"]:
                url = link.get("github_repository_url")
                name = url.removeprefix("https://github.com/").lower() if url else None
                by_sha.setdefault(link["commit_id"], []).append((name, entry))
        for commit in commits[:30]:
            matching = {
                entry["revision_id"]: summary(entry)
                for name, entry in by_sha.get(commit["commit_id"], [])
                if not name or name == commit["repository_full_name"].lower()
            }
            commit["documents"] = list(matching.values())
        return {"repositories": repositories, "commits": commits[:30]}

    @router.delete(
        "/github/repositories/{repository_id}",
        status_code=204,
        description="지정한 full_name 연결만 해제한다. 이미 해제된 경우에도 204.",
    )
    async def unlink(
        full_name: Annotated[str, Query(pattern=FULL_NAME)],
        repository_id: UUID = Depends(owned_id),
        db: AsyncSession = Depends(sessions),
    ):
        await db.execute(
            delete(GithubRepository).where(
                GithubRepository.repository_id == repository_id,
                func.lower(GithubRepository.full_name) == full_name.lower(),
            )
        )
        await db.commit()

    return router
