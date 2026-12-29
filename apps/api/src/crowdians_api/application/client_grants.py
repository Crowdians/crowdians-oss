"""Grant lifecycle independent of the browser authorization flow."""

from base64 import urlsafe_b64encode
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import compare_digest, token_urlsafe
from uuid import UUID

from sqlalchemy import delete, select, text, update

from crowdians_api.infrastructure.persistence.models import (
    ClientRefreshToken,
    DeviceApproval,
    Grant,
    GrantRepository,
    OAuthCodeReceipt,
    OAuthRequest,
    Repository,
    User,
)


def digest(value):
    return sha256(value.encode()).digest()


def permitted(requested, approved):
    return bool(approved) and set(approved) <= set(requested)


async def eligible(db, user_id, repository_id):
    if repository_id is None:
        return await db.scalar(
            select(User)
            .where(
                User.id == user_id,
                User.deleted_at.is_(None),
                User.disabled_at.is_(None),
                User.profile_complete,
            )
            .with_for_update()
        )
    return await db.scalar(
        select(Repository)
        .join(User, User.id == Repository.owner_id)
        .where(
            Repository.id == repository_id,
            Repository.owner_id == user_id,
            Repository.deleted_at.is_(None),
            User.deleted_at.is_(None),
            User.disabled_at.is_(None),
            User.profile_complete,
        )
        .with_for_update()
    )


async def lock_authorizations(db, user_id, *, approving=False):
    """Serialize credential changes with new browser approvals across API processes."""
    lock = "pg_advisory_xact_lock_shared" if approving else "pg_advisory_xact_lock"
    await db.execute(
        text(f"SELECT {lock}(17392009, hashtext(:owner))"), {"owner": str(user_id)}
    )


async def revoke_password_grants(db, user_id):
    # Issuers lock the approval until exchange commits. Consume these rows before
    # scanning grants so that an in-flight exchange is included in the revocation.
    await db.execute(delete(DeviceApproval).where(DeviceApproval.user_id == user_id))
    await db.execute(delete(OAuthRequest).where(OAuthRequest.user_id == user_id))
    await db.execute(
        update(Grant)
        .where(Grant.user_id == user_id, Grant.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    owned = select(Grant.id).where(Grant.user_id == user_id)
    await db.execute(
        delete(ClientRefreshToken).where(ClientRefreshToken.grant_id.in_(owned))
    )


def visible_grant():
    return (Grant.repository_scope != "repository") | (
        (Repository.id.is_not(None))
        & (Repository.owner_id == Grant.user_id)
        & Repository.deleted_at.is_(None)
    )


class InvalidAuthorizationCode(ValueError):
    pass


async def redeem_code(db, client, *, code, verifier, redirect_uri, resource):
    code_hash = digest(code)
    challenge = urlsafe_b64encode(digest(verifier)).decode().rstrip("=")
    approval = await db.scalar(
        select(OAuthRequest)
        .where(OAuthRequest.code_hash == code_hash)
        .with_for_update()
    )
    # A concurrent exchange may have deleted the locked row. A new statement
    # sees its committed receipt under PostgreSQL READ COMMITTED.
    proof = approval or await db.get(OAuthCodeReceipt, code_hash)
    now = datetime.now(UTC)
    if (
        not proof
        or proof.expires_at <= now
        or proof.resource != resource
        or proof.redirect_uri != redirect_uri
        or not compare_digest(proof.challenge, challenge)
    ):
        raise InvalidAuthorizationCode
    if not approval:
        # Revocation also covers the latest rotated access and refresh tokens.
        await db.execute(
            update(Grant)
            .where(
                Grant.id == proof.grant_id,
                Grant.client_id == client.id,
                Grant.client_kind == client.kind,
                Grant.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        raise InvalidAuthorizationCode
    if approval.client_id != client.id or not approval.user_id:
        raise InvalidAuthorizationCode
    data = await issue(db, client, approval)
    if data:
        db.add(
            OAuthCodeReceipt(
                code_hash=code_hash,
                grant_id=data["grant_id"],
                resource=resource,
                redirect_uri=redirect_uri,
                challenge=challenge,
                expires_at=approval.expires_at,
            )
        )
    await db.delete(approval)
    return data


async def lock_owned_targets(db, user_id, targets):
    if not targets:
        return True
    locked = await db.scalars(
        select(Repository.id)
        .where(
            Repository.owner_id == user_id,
            Repository.deleted_at.is_(None),
            Repository.id.in_(targets),
        )
        .order_by(Repository.id)
        .with_for_update()
    )
    return list(locked) == sorted(targets)


async def issue(db, client, approval):
    user_id, repository_id, scopes = (
        approval.user_id,
        approval.repository_id,
        approval.scopes,
    )
    selected = sorted(UUID(i) for i in approval.repository_ids)
    if approval.repository_scope == "repository" and not repository_id:
        return None
    if (approval.repository_scope == "selected") != bool(selected):
        return None
    if "repositories:create" in scopes and approval.repository_scope != "account":
        return None
    if not await eligible(db, user_id, repository_id):
        return None
    quick = approval.quick_record_repository_id
    if quick is not None and (
        client.kind != "mcp"
        or "candidates:submit" not in scopes
        or approval.repository_scope == "repository"
        or (selected and quick not in selected)
    ):
        return None
    targets = selected or ([quick] if quick is not None else [])
    if not await lock_owned_targets(db, user_id, targets):
        return None
    now = datetime.now(UTC)
    grant = Grant(
        repository_scope=approval.repository_scope,
        quick_record_repository_id=quick,
        user_id=user_id,
        repository_id=repository_id,
        scopes=scopes,
        client_kind=client.kind,
        client_name=client.name,
        client_id=client.id,
        refresh_until=now + timedelta(days=30),
    )
    db.add(grant)
    tokens = await rotate(db, grant, now)
    db.add_all(
        GrantRepository(grant_id=grant.id, repository_id=rid) for rid in selected
    )
    return tokens


async def rotate(db, grant, now):
    access, refresh = token_urlsafe(48), token_urlsafe(48)
    grant.token_hash = digest(access)
    grant.expires_at = min(now + timedelta(minutes=15), grant.refresh_until)
    await db.flush()
    db.add(ClientRefreshToken(grant_id=grant.id, token_hash=digest(refresh)))
    return dict(
        access_token=access,
        refresh_token=refresh,
        token_type="Bearer",
        expires_in=int((grant.expires_at - now).total_seconds()),
        refresh_expires_at=grant.refresh_until,
        grant_id=grant.id,
        repository_id=grant.repository_id,
        repository_scope=grant.repository_scope,
        user_id=grant.user_id,
        scopes=grant.scopes,
    )


async def exchange(db, client_id, secret):
    # Acquire the same account/repository locks as deletion before locking
    # the grant. Re-read the credential under lock to detect simultaneous reuse.
    key = digest(secret)
    query = (
        select(Grant, ClientRefreshToken)
        .join(ClientRefreshToken)
        .where(ClientRefreshToken.token_hash == key, Grant.client_id == client_id)
    )
    ids = (
        await db.execute(query.with_only_columns(Grant.user_id, Grant.repository_id))
    ).first()
    if not ids or not await eligible(db, *ids):
        return None
    row = (await db.execute(query.with_for_update())).first()
    if not row:
        return None
    grant, credential = row
    now = datetime.now(UTC)
    if grant.revoked_at or grant.refresh_until <= now + timedelta(seconds=1):
        return None
    if credential.used_at:
        grant.revoked_at = now
        return None
    credential.used_at = now
    return await rotate(db, grant, now)


async def revoke(db, kind, token):
    key = digest(token)
    grant = await db.scalar(
        select(Grant)
        .where(
            Grant.client_kind == kind,
            (Grant.token_hash == key)
            | Grant.id.in_(
                select(ClientRefreshToken.grant_id).where(
                    ClientRefreshToken.token_hash == key
                )
            ),
        )
        .with_for_update()
    )
    if grant and not grant.revoked_at:
        grant.revoked_at = datetime.now(UTC)
