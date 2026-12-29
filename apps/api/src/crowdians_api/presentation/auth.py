import hmac
from base64 import urlsafe_b64encode
from datetime import UTC, datetime, timedelta
from secrets import compare_digest
from typing import Literal
from uuid import UUID

import jwt
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Request,
    Response,
)
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.client_grants import lock_authorizations, visible_grant
from crowdians_api.application.web_sessions import (
    IDLE_LIMIT,
    active_session,
    revoke_web_sessions,
)
from crowdians_api.application.withdrawal import withdraw_account
from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.persistence.database import SessionProvider
from crowdians_api.infrastructure.persistence.models import (
    EmailAccount,
    Grant,
    Identity,
    RefreshToken,
    Repository,
    User,
    WebSession,
)

from .contracts import AUTH_ERRORS, AccountView, Login, error_responses
from .onboarding import SignupProfile
from .pending import (
    PendingView,
    begin_signup,
    clear_signup,
    resolve_signup,
    token_digest,
)
from .session_tokens import (
    issue_session,
    read_access,
    retire_browser_session,
    set_session_cookies,
    signing_key,
)
from .web_security import login_session, recent_account, require_logout_proof


class AccountSettings(AccountView):
    email: str | None
    providers: list[Literal["google", "x", "github"]]
    has_password: bool


def active_user():
    return select(User).where(User.deleted_at.is_(None), User.disabled_at.is_(None))


def require_bff(request: Request, settings: Settings):
    secret = settings.internal_auth_exchange_secret
    if not secret or len(secret.get_secret_value()) < 32:
        raise HTTPException(503, "auth_unconfigured")
    if not compare_digest(
        request.headers.get("x-internal-auth", "").encode(),
        secret.get_secret_value().encode(),
    ):
        raise HTTPException(401, "unauthorized")


def account_dependency(settings: Settings, sessions: SessionProvider):
    async def account(request: Request, db: AsyncSession = Depends(sessions)) -> User:
        require_bff(request, settings)
        try:
            user_id, session_id, reauthenticated = read_access(request, settings)
        except jwt.ExpiredSignatureError:
            # The web gateway normally renews expired access cookies.
            raise HTTPException(401, "unauthorized") from None
        except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError):
            request.state.invalid_web_access = bool(request.cookies.get("accessToken"))
            raise HTTPException(401, "unauthorized") from None
        now = datetime.now(UTC)
        result = await db.execute(
            active_user()
            .add_columns(
                WebSession.last_active_at, WebSession.verified_at, WebSession.device_tag
            )
            .join(WebSession)
            .where(
                User.id == user_id,
                User.profile_complete,
                WebSession.id == session_id,
                *active_session(now),
            )
        )
        row = result.first()
        if not row:
            # The signature is valid, but this is not an authorized session.
            request.state.rejected_session_id = session_id
            request.state.invalid_web_access = True
            raise HTTPException(401, "unauthorized")
        user, last_active, verified, device_tag = row
        # Background polling and refresh-token rotation are not user activity.
        passive = request.url.path in {
            "/api/v1/users/me/session-notice",
            "/api/v1/connections",
            "/api/v1/users/me/analytics/activity",
        } or (
            request.url.path == "/api/v1/users/me"
            and request.method == "GET"
            and request.headers.get("x-web-session-check") == "1"
        )
        if not passive and last_active <= now - timedelta(minutes=1):
            await db.execute(
                update(WebSession)
                .where(
                    WebSession.id == session_id,
                    *active_session(now),
                    WebSession.last_active_at < now,
                )
                .values(last_active_at=now)
            )
            await db.commit()
        request.state.web_verified_at = verified
        request.state.web_reauthenticated = reauthenticated
        request.state.web_device_tag = device_tag
        request.state.web_user_id = user.id
        request.state.web_session_id = session_id
        return user

    return account


def approval_account(account, sessions):
    async def approving(
        request: Request,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ) -> User:
        await lock_authorizations(db, user.id, approving=True)
        # The session may have been revoked while this request waited for reset.
        if not await db.scalar(
            select(WebSession.id).where(
                WebSession.id == request.state.web_session_id,
                WebSession.user_id == user.id,
                *active_session(datetime.now(UTC)),
            )
        ):
            raise HTTPException(401, "unauthorized")
        return user

    return approving


async def client_grant(db: AsyncSession, request: Request, scope: str | None) -> Grant:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "unauthorized")
    grant = await db.scalar(
        select(Grant)
        .join(User, User.id == Grant.user_id)
        .outerjoin(Repository, Repository.id == Grant.repository_id)
        .where(
            visible_grant(),
            User.profile_complete,
            Grant.token_hash == token_digest(token),
            Grant.revoked_at.is_(None),
            Grant.expires_at > datetime.now(UTC),
            User.disabled_at.is_(None),
            User.deleted_at.is_(None),
        )
    )
    if not grant:
        raise HTTPException(401, "unauthorized")
    if scope and scope not in grant.scopes:
        raise HTTPException(403, "insufficient_scope")
    return grant


REFRESH_GRACE = timedelta(seconds=10)


def rotated_refresh(settings, session_id: UUID, generation: int, previous: str) -> str:
    # Reproduce a successor only with the original credential and the server key.
    message = f"crowdians:web-refresh:v1:{session_id}:{generation}:{previous}"
    digest = hmac.digest(signing_key(settings).encode(), message.encode(), "sha384")
    return urlsafe_b64encode(digest).decode("ascii")


async def start_session(db, settings, request, response, user, *, method, signup=False):
    # Acquire the new session's FK lock before locking its predecessor. Remote
    # and account-wide logout also lock the user before the session rows.
    active = await db.scalar(
        select(User.id)
        .where(User.id == user.id, User.disabled_at.is_(None), User.deleted_at.is_(None))
        .with_for_update(read=True, key_share=True)
    )
    if active is None:
        raise HTTPException(403, "inactive_account")
    await retire_browser_session(db, settings, request)
    session = await login_session(db, request, user.id, signup)
    db.add(session)
    await issue_session(db, settings, request, response, session)
    if session.notice_pending:
        request.state.login_notice = (
            session.browser,
            session.platform,
            session.created_at,
        )
    if not signup:
        track(db, user.id, "login_completed", method=method)
    return await profile(user, db)


async def profile(user: User, db: AsyncSession):
    steps = []
    if user.profile_complete:
        steps.append("profile")
    if user.interests is not None:
        steps.append("interests")
    if await db.scalar(
        select(Repository.id)
        .where(Repository.owner_id == user.id, Repository.deleted_at.is_(None))
        .limit(1)
    ):
        steps.append("repository")
    if await db.scalar(
        select(Grant.id)
        .outerjoin(Repository)
        .where(
            Grant.user_id == user.id,
            Grant.client_kind == "cli",
            Grant.revoked_at.is_(None),
            Grant.refresh_until > datetime.now(UTC),
            visible_grant(),
        )
        .limit(1)
    ):
        steps.append("cli")

    return {"onboarding_steps": steps, "id": user.id, "display_name": user.display_name}


def auth_router(
    settings: Settings, sessions: SessionProvider, account, queue_login_notice
):
    recent = recent_account(account)
    router = APIRouter(responses=AUTH_ERRORS)

    @router.get("/auth/onboarding", response_model=PendingView)
    async def pending_status(
        request: Request, response: Response, db: AsyncSession = Depends(sessions)
    ):
        require_bff(request, settings)
        signup = await resolve_signup(request, db)
        response.headers["Cache-Control"] = "no-store"
        return PendingView(expires_at=signup.expires_at)

    @router.delete("/auth/onboarding", status_code=204)
    async def cancel_signup(
        request: Request, response: Response, db: AsyncSession = Depends(sessions)
    ):
        require_bff(request, settings)
        signup = await resolve_signup(request, db, lock=True)
        await db.delete(signup)
        await db.commit()
        clear_signup(response)

    @router.post(
        "/auth/onboarding/complete",
        response_model=AccountView,
        description="X-Internal-Auth 및 일회용 onboardingToken 필요. 필수 프로필 저장과 동시에 계정을 만들고 accessToken·refreshToken을 발급합니다.",
        responses=error_responses(
            {
                401: "unauthorized",
                409: "revision_conflict",
                422: "invalid_request, nickname_required, nickname_length",
            }
        ),
    )
    async def complete_signup(
        body: SignupProfile,
        request: Request,
        response: Response,
        db: AsyncSession = Depends(sessions),
    ):
        require_bff(request, settings)
        signup = await resolve_signup(request, db)
        email = None
        # Lock email first, matching verification and password replacement.
        if signup.provider == "email":
            email = await db.get(EmailAccount, signup.subject, with_for_update=True)
            if not email or not email.password_hash or email.user_id != signup.user_id:
                raise HTTPException(401, "unauthorized")
        signup = await resolve_signup(request, db, lock=True)
        if signup.user_id:
            user = await db.scalar(
                active_user().where(User.id == signup.user_id).with_for_update()
            )
            if not user or user.profile_complete:
                raise HTTPException(401, "unauthorized")
            if not email and not await db.scalar(
                select(Identity.id).where(
                    Identity.provider == signup.provider,
                    Identity.subject == signup.subject,
                    Identity.user_id == user.id,
                )
            ):
                raise HTTPException(401, "unauthorized")
        else:
            user = User()
            db.add(user)
        user.display_name = user.nickname = body.nickname
        user.birth_date = body.birth_date
        user.occupations = body.occupations
        await db.flush()
        if not signup.user_id:
            if email:
                email.user_id = user.id
            else:
                db.add(
                    Identity(
                        provider=signup.provider,
                        subject=signup.subject,
                        user_id=user.id,
                    )
                )
        await db.delete(signup)
        clear_signup(response)
        return await start_session(
            db, settings, request, response, user, method=signup.provider, signup=True
        )

    @router.post(
        "/auth/login",
        response_model=AccountView | PendingView,
        description="BFF에서 OAuth 검증 후 X-Internal-Auth로 호출. 신규·미완료는 30분간 유효한 HttpOnly onboardingToken만 발급. 가입 완료 계정만 웹 세션 발급.",
        responses=error_responses(
            {403: "inactive_account", 409: "revision_conflict", 422: "invalid_request"}
        ),
    )
    async def login(
        body: Login,
        request: Request,
        response: Response,
        tasks: BackgroundTasks,
        db: AsyncSession = Depends(sessions),
    ):
        require_bff(request, settings)
        identity = await db.scalar(
            select(Identity).where(
                Identity.provider == body.provider, Identity.subject == body.subject
            )
        )
        if identity:
            user = await db.scalar(active_user().where(User.id == identity.user_id))
            if not user:
                raise HTTPException(403, "inactive_account")
            if user.profile_complete:
                result = await start_session(
                    db, settings, request, response, user, method=body.provider
                )
                await queue_login_notice(db, settings, request, tasks)
                return result
        await retire_browser_session(db, settings, request)
        return await begin_signup(
            db,
            settings,
            response,
            body.provider,
            body.subject,
            identity.user_id if identity else None,
        )

    async def resolve_refresh(request, db):
        require_bff(request, settings)
        digest = token_digest(request.cookies.get("refreshToken", ""))
        # Password changes lock the session before deleting its refresh tokens.
        # Follow that order and re-read the token after a concurrent rotation.
        session = await db.scalar(
            select(WebSession)
            .join(RefreshToken)
            .where(RefreshToken.token_hash == digest)
            .with_for_update(of=WebSession)
        )
        if not session:
            raise HTTPException(401, "unauthorized")
        token = await db.scalar(
            select(RefreshToken)
            .where(
                RefreshToken.token_hash == digest,
                RefreshToken.session_id == session.id,
            )
            .with_for_update()
        )
        if not token:
            raise HTTPException(401, "unauthorized")
        request.state.web_user_id = session.user_id
        request.state.web_session_id = session.id
        return token, session

    @router.post(
        "/auth/refresh",
        description=(
            "직전 refresh를 교체 후 10초 미만에 다시 보내면 아직 사용되지 않은 "
            "동일한 토큰 쌍을 반환합니다. 그 외 재사용은 세션을 폐기합니다."
        ),
        status_code=204,
        responses=error_responses(
            {401: "unauthorized, invalid_refresh, expired_session, idle_session"}
        ),
    )
    async def refresh(
        request: Request, response: Response, db: AsyncSession = Depends(sessions)
    ):
        token, session = await resolve_refresh(request, db)
        # Sample the database clock after acquiring the session lock, including
        # time spent waiting for a concurrent rotation on another API instance.
        now = await db.scalar(select(func.clock_timestamp()))
        if session.revoked_at or session.expires_at <= now:
            raise HTTPException(401, "invalid_refresh")
        if not await db.scalar(
            active_user().where(User.id == session.user_id, User.profile_complete)
        ):
            session.revoked_at = now
            await db.commit()
            raise HTTPException(401, "invalid_refresh")
        if session.last_active_at <= now - IDLE_LIMIT:
            request.state.idle_timeout = True
            raise HTTPException(401, "idle_session")

        generation = token.generation + 1
        successor = rotated_refresh(
            settings, session.id, generation, request.cookies["refreshToken"]
        )
        digest = token_digest(successor)
        if token.used_at is None:
            token.used_at = now
            db.add(
                RefreshToken(
                    session_id=session.id, generation=generation, token_hash=digest
                )
            )
        elif not (
            timedelta(0) <= now - token.used_at < REFRESH_GRACE
            and await db.scalar(
                select(RefreshToken.id).where(
                    RefreshToken.session_id == session.id,
                    RefreshToken.generation == generation,
                    RefreshToken.used_at.is_(None),
                    RefreshToken.token_hash == digest,
                )
            )
        ):
            session.revoked_at = now
            await db.commit()
            request.state.refresh_reuse = True
            raise HTTPException(401, "invalid_refresh")

        set_session_cookies(settings, response, session, successor, token.used_at, now)
        await db.commit()

    @router.post("/auth/logout", status_code=204)
    async def logout(
        request: Request, response: Response, db: AsyncSession = Depends(sessions)
    ):
        _, session = await resolve_refresh(request, db)
        session.revoked_at = datetime.now(UTC)
        await db.commit()
        response.delete_cookie("accessToken")
        response.delete_cookie("refreshToken", path="/api/v1/auth")

    @router.post(
        "/auth/logout-all",
        status_code=204,
        description="별도 본인 확인 후 10분 동안 모든 웹 세션을 종료할 수 있습니다. CLI·MCP 권한은 유지합니다.",
        responses=error_responses({403: "reauthentication_required"}),
    )
    async def logout_all(
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await require_logout_proof(db, request, user.id)
        await revoke_web_sessions(db, user.id)
        await db.commit()
        response.delete_cookie("accessToken")
        response.delete_cookie("refreshToken", path="/api/v1/auth")

    @router.delete(
        "/users/me",
        status_code=204,
        description="즉시 계정 비활성화 및 모든 세션·연결 폐기. 복구 불가. 30일 경과 후 정리 명령으로 영구 삭제하며 로그인·에이전트 조회 기록은 발생일부터 3개월 보관. BFF는 모든 인증 쿠키를 삭제한다.",
    )
    async def withdraw(
        response: Response,
        user: User = Depends(recent),
        db: AsyncSession = Depends(sessions),
    ):
        await withdraw_account(db, user.id)
        await db.commit()
        response.delete_cookie("accessToken", path="/")
        for name in ("refreshToken", "signupToken", "resetToken"):
            response.delete_cookie(name, path="/api/v1/auth")

    @router.get(
        "/users/me",
        response_model=AccountSettings,
        description="email은 이메일 가입자에 한정합니다. providers는 소셜 로그인만 포함하며 GitHub 저장소 연결은 제외합니다.",
    )
    async def me(
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        email_account = (
            await db.execute(
                select(
                    EmailAccount.email, EmailAccount.password_hash.is_not(None)
                ).where(EmailAccount.user_id == user.id)
            )
        ).first()
        providers = await db.scalars(
            select(Identity.provider)
            .where(
                Identity.user_id == user.id,
                Identity.provider.in_(("google", "x", "github")),
            )
            .distinct()
            .order_by(Identity.provider)
        )
        response.headers["Cache-Control"] = "private, no-store"
        return AccountSettings(
            **await profile(user, db),
            email=email_account[0] if email_account else None,
            has_password=bool(email_account and email_account[1]),
            providers=list(providers),
        )

    return router
