from datetime import UTC, datetime

from sqlalchemy import delete, select, update

from crowdians_api.infrastructure.analytics_deletion import revoke_ids
from crowdians_api.infrastructure.persistence.models import (
    EmailAccount,
    GithubConnection,
    Grant,
    Identity,
    PlanLaunchNotice,
    RefreshToken,
    User,
    WebSession,
)


async def withdraw_account(db, user_id):
    now = datetime.now(UTC)
    # Lock credentials in the same order as email login and password reset.
    await db.execute(
        update(EmailAccount)
        .where(EmailAccount.user_id == user_id)
        .values(
            password_hash=None,
            challenge_hash=None,
            reset_hash=None,
            reset_until=None,
            purpose=None,
            resend_at=None,
            expires_at=None,
        )
    )
    await db.execute(
        update(User)
        .where(User.id == user_id, User.deleted_at.is_(None))
        .values(
            disabled_at=now,
            deleted_at=now,
        )
    )
    await revoke_ids(db, user_id)
    await db.execute(delete(PlanLaunchNotice).where(PlanLaunchNotice.user_id == user_id))
    await db.execute(
        update(WebSession)
        .where(WebSession.user_id == user_id, WebSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    sessions = select(WebSession.id).where(WebSession.user_id == user_id)
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id.in_(sessions)))
    await db.execute(
        update(Grant)
        .where(Grant.user_id == user_id, Grant.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.execute(delete(Identity).where(Identity.user_id == user_id))
    await db.execute(
        delete(GithubConnection).where(GithubConnection.user_id == user_id)
    )
