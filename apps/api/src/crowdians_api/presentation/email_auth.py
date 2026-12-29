import asyncio
import hmac
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from ipaddress import ip_address, ip_network
from math import ceil
from secrets import randbelow, token_urlsafe
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Request,
    Response,
)
from pydantic import BaseModel, EmailStr, Field, SecretStr, field_validator
from sqlalchemy import case, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.application.client_grants import (
    lock_authorizations,
    revoke_password_grants,
)
from crowdians_api.application.web_sessions import revoke_web_sessions
from crowdians_api.domain.password_policy import password_blocked
from crowdians_api.infrastructure import mail
from crowdians_api.infrastructure.password_blocklist import (
    BlocklistUnavailable,
    common_passwords,
)
from crowdians_api.infrastructure.persistence.models import (
    EmailAccount,
    RequestLimit,
    User,
)

from .auth import active_user, require_bff, start_session, token_digest
from .contracts import AccountView, Payload, error_responses
from .pending import PendingView, begin_signup, invalidate_email_signup
from .security_audit import note_email_attempt
from .session_tokens import retire_browser_session, rotate_after_proof, signing_key
from .web_security import current_locked


class Address(Payload):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def bare_address(cls, value):
        if not isinstance(value, str) or "<" in value or ">" in value:
            raise ValueError()
        return value.strip().lower()


class NewPassword(Payload):
    password: SecretStr = Field(min_length=8, max_length=256)


class PasswordProof(Payload):
    password: SecretStr = Field(min_length=1, max_length=256)


class PasswordChange(Payload):
    current_password: SecretStr = Field(min_length=1, max_length=256)
    new_password: SecretStr = Field(min_length=8, max_length=256)


class Credentials(Address, NewPassword):
    pass


class Challenge(Address):
    purpose: Literal["signup", "password-reset"]


class MailLanguage(Payload):
    locale: Literal["ko", "en"] = Field(
        default="ko",
        description="이번 발송에만 적용되는 언어입니다. 재발송도 생략하면 한국어로 발송합니다.",
    )


class Signup(Credentials, MailLanguage):
    pass


class ResetRequest(Address, MailLanguage):
    pass


class Resend(Challenge, MailLanguage):
    pass


class Verification(Challenge):
    locale: Literal["ko", "en"] = Field(
        default="ko",
        description="호환용 언어 설정. 표시명은 온보딩에서 입력한 닉네임을 사용합니다.",
    )
    code: str = Field(pattern=r"^[0-9]{6}$", repr=False)


class Delivery(BaseModel):
    email: str
    expires_at: datetime
    resend_at: datetime
    expires_in_seconds: int
    resend_in_seconds: int


class VerifiedReset(BaseModel):
    verified: Literal[True]


# One API process per container. Bound native Argon2 memory even if a caller
# disconnects while its thread is still hashing. Leave the shared pool alone.
_password_workers = ThreadPoolExecutor(max_workers=2, thread_name_prefix="argon2")
hasher = PasswordHasher()
dummy_hash = hasher.hash(token_urlsafe(32))
reset_path = "/api/v1/auth"


PASSWORD_ERRORS = error_responses(
    {
        422: "invalid_request, password_blocked",
        503: "auth_unconfigured, password_policy_unavailable",
    }
)


def require_new_password(password: SecretStr) -> None:
    # Login shares the credentials schema and must still accept legacy passwords.
    try:
        known = common_passwords()
    except BlocklistUnavailable:
        raise HTTPException(503, "password_policy_unavailable") from None
    if password_blocked(password.get_secret_value(), known):
        raise HTTPException(422, "password_blocked")


async def password_work(function, *args):
    return await asyncio.get_running_loop().run_in_executor(
        _password_workers, function, *args
    )


def client_ip(request):
    return request.headers.get("x-client-ip") or (
        request.client.host if request.client else "unknown"
    )


async def count_request(db, label, period):
    now = datetime.now(UTC)
    query = insert(RequestLimit).values(
        key=token_digest(label), until=now + period, count=1
    )
    # Expired rows can remain when another transaction has locked them.
    expired = RequestLimit.until <= now
    query = query.on_conflict_do_update(
        index_elements=["key"],
        set_={
            "count": case((expired, 1), else_=RequestLimit.count + 1),
            "until": case((expired, query.excluded.until), else_=RequestLimit.until),
        },
    ).returning(RequestLimit.count, RequestLimit.until)
    return (await db.execute(query)).one()


async def throttle(db, request, identifier, *, action="login"):
    # Skip reserved counters still in use by other requests.
    expired = (
        select(RequestLimit.key)
        .where(RequestLimit.until <= datetime.now(UTC))
        .with_for_update(skip_locked=True)
    )
    await db.execute(delete(RequestLimit).where(RequestLimit.key.in_(expired)))
    # Release these locks first. Parallel requests could each hold a row the other needs.
    await db.commit()
    # No shared ten-minute budget between sign-in, recovery and signup.
    per_account = 5 if action in {"password-change", "reauth"} else 15
    # Keep existing sign-in counters across a rolling release.
    prefix = "" if action == "login" else f"{action}:"
    for label, limit in [
        (f"{prefix}ip:{client_ip(request)}", 60),
        (f"{prefix}email:{identifier}", per_account),
    ]:
        count, _ = await count_request(db, label, timedelta(minutes=10))
        if count > limit:
            await db.commit()
            raise HTTPException(429, "rate_limited")
    await db.commit()


# Daily limits are (label, limit, error code) and run for 24 hours from the first use.
def reset_failures(email):
    # New codes reset the per-code attempts, so guesses are also counted per account.
    return f"reset-failures:{email}", 10, "reset_limited"


def mail_limits(request, email):
    # The mail provider caps the whole service per day, so one person must not use it up.
    limits = [(f"mail:{email}", 5, "mail_limited")]
    try:
        ip = ip_address(client_ip(request))
    except ValueError:
        return limits
    ip = getattr(ip, "ipv4_mapped", None) or ip
    # An unknown or internal address would make unrelated users share one limit.
    if ip.is_global:
        # A single IPv6 user usually controls a whole /64.
        network = ip_network((ip, 64), strict=False) if ip.version == 6 else ip
        limits.append((f"mail-ip:{network}", 20, "mail_limited"))
    return limits


def reject_daily(blocked):
    if blocked:
        # Retrying helps only after the last of the active limits has expired.
        until, code = max(blocked)
        seconds = ceil((until - datetime.now(UTC)).total_seconds())
        raise HTTPException(429, code, headers={"Retry-After": str(max(1, seconds))})


async def check_daily(db, limits):
    blocked = []
    for label, limit, code in limits:
        until = await db.scalar(
            select(RequestLimit.until).where(
                RequestLimit.key == token_digest(label),
                RequestLimit.until > datetime.now(UTC),
                RequestLimit.count >= limit,
            )
        )
        if until:
            blocked.append((until, code))
    reject_daily(blocked)


async def lock_mail(db, limits):
    # Serialize even the first receipt when there is no existing row to lock.
    for label, _, _ in limits:
        key = int.from_bytes(token_digest(label)[:8], signed=True)
        if not await db.scalar(select(func.pg_try_advisory_xact_lock(key))):
            raise HTTPException(429, "rate_limited")


async def reserve_mail(db, limits):
    blocked = []
    for label, limit, code in limits:
        count, until = await count_request(db, label, timedelta(hours=24))
        if count > limit:
            blocked.append((until, code))
    reject_daily(blocked)


async def queue_login_notice(db, settings, request, tasks):
    notice = getattr(request.state, "login_notice", None)
    if not notice or not settings.email_delivery_enabled:
        return
    email = await db.scalar(
        select(EmailAccount.email).where(
            EmailAccount.user_id == request.state.web_user_id
        )
    )
    if not email:
        return
    # Independent quotas must never block sign-in, signup or password reset.
    limits = [
        (f"login-notice:{key}", limit, code)
        for key, limit, code in mail_limits(request, email)
    ]
    try:
        await lock_mail(db, limits)
        await reserve_mail(db, limits)
    except HTTPException as exc:
        await db.rollback()
        if exc.status_code != 429:
            raise
        return
    # Reserve the attempt and release the DB connection before scheduling delivery.
    await db.commit()
    tasks.add_task(
        mail.send_login_notice,
        settings,
        email,
        *notice,
        request.headers.get("x-web-locale", "ko"),
    )


async def throttle_email(db, request, email, purpose, daily):
    try:
        await throttle(db, request, email, action=purpose)
    except HTTPException:
        # Report the longer wait when both limits apply.
        await check_daily(db, daily)
        raise


def challenge_hash(settings, email, purpose, code):
    return hmac.digest(
        signing_key(settings).encode(),
        f"email:{purpose}:{email}:{code}".encode(),
        "sha256",
    )


def signup_token_matches(record: EmailAccount, request: Request) -> bool:
    return isinstance(record.reset_hash, bytes) and hmac.compare_digest(
        record.reset_hash, token_digest(request.cookies.get("signupToken", ""))
    )


def receipt_key(email, purpose):
    return token_digest(f"email-receipt:{purpose}:{email}")


def binding_key(email, binding):
    return token_digest(f"signup-receipt:{email}:{binding}")


def current_binding_key(email):
    return token_digest(f"signup-current:{email}")


async def current_binding(db, email, binding, now):
    if not binding:
        return False
    # A superseded cookie must not replace the public receipt or use up
    # another browser's attempts. A binding alone never authenticates a user.
    current = await db.get(RequestLimit, current_binding_key(email))
    proof = await db.get(RequestLimit, binding_key(email, binding))
    return bool(current and proof and current.until == proof.until > now)


async def bind_signup(db, email, binding, now):
    until = now + timedelta(minutes=30)
    marker = insert(RequestLimit).values(
        key=current_binding_key(email), count=1, until=until
    )
    await db.execute(
        marker.on_conflict_do_update(
            index_elements=["key"], set_={"until": marker.excluded.until}
        )
    )
    db.add(RequestLimit(key=binding_key(email, binding), count=1, until=until))


def delivery(email, expires, now):
    resend = expires - timedelta(minutes=4)
    return Delivery(
        email=email,
        expires_at=expires,
        resend_at=resend,
        expires_in_seconds=ceil((expires - now).total_seconds()),
        resend_in_seconds=ceil((resend - now).total_seconds()),
    )


async def deliver_code(settings, email, purpose, code, locale):
    # Never expose recipient eligibility through provider latency or failures.
    try:
        await mail.send_code(settings, email, purpose, code, locale=locale)
    except mail.DeliveryUnavailable:
        print("auth_code:delivery_failed", file=sys.stderr, flush=True)


def email_router(settings, sessions, account):
    def internal(request: Request):
        require_bff(request, settings)

    router = APIRouter(
        prefix="/auth/email",
        dependencies=[Depends(internal)],
        responses=error_responses(
            {
                401: "unauthorized, invalid_credentials, invalid_reset",
                422: "invalid_request, code_mismatch, code_expired",
                429: "rate_limited, resend_cooldown, reset_limited, mail_limited",
                503: "auth_unconfigured",
            }
        ),
    )

    async def send(db, request, response, tasks, email, purpose, locale, password=None):
        failures = [reset_failures(email)] if purpose == "password-reset" else []
        mails = mail_limits(request, email)
        await throttle_email(db, request, email, purpose, failures + mails)
        # Admit requests identically even when no account can receive a code.
        # The public receipt has no proof value. Only EmailAccount can validate an OTP.
        await lock_mail(db, mails)
        now = datetime.now(UTC)
        key = receipt_key(email, purpose)
        receipt = await db.get(RequestLimit, key, with_for_update=True)
        await check_daily(db, failures)
        binding = request.cookies.get("signupToken", "")
        bound = purpose == "signup" and await current_binding(db, email, binding, now)
        response.headers["Cache-Control"] = "no-store"
        if receipt and receipt.until > now + timedelta(minutes=4):
            prior = delivery(email, receipt.until, now)
            if not (password and bound):
                raise HTTPException(
                    429,
                    "resend_cooldown",
                    headers={"Retry-After": str(prior.resend_in_seconds)},
                )
            # Reopening the same form must not consume a second delivery.
            replacement = await password_work(hasher.hash, password.get_secret_value())
            record = await db.get(EmailAccount, email, with_for_update=True)
            if (
                record
                and not record.user_id
                and record.purpose == "signup"
                and record.challenge_hash
                and record.expires_at == prior.expires_at
                and signup_token_matches(record, request)
            ):
                record.password_hash = replacement
                await db.commit()
            return prior
        if purpose == "signup" and not password and not bound:
            raise HTTPException(401, "unauthorized")

        await reserve_mail(db, mails)
        expires = now + timedelta(minutes=5)
        if receipt:
            receipt.count = 0
            receipt.until = expires
        else:
            db.add(RequestLimit(key=key, count=0, until=expires))
        if password:
            replacement = await password_work(hasher.hash, password.get_secret_value())
            await db.execute(
                insert(EmailAccount).values(email=email).on_conflict_do_nothing()
            )
            binding = token_urlsafe(32)
            await bind_signup(db, email, binding, now)
            response.set_cookie(
                "signupToken",
                binding,
                httponly=True,
                secure=secure,
                path=reset_path,
                max_age=1800,
                samesite="lax",
            )

        record = await db.get(EmailAccount, email, with_for_update=True)
        if purpose == "signup":
            eligible = bool(
                record
                and not record.user_id
                and (password or signup_token_matches(record, request))
            )
        else:
            eligible = bool(
                record
                and record.user_id
                and record.password_hash
                and await db.scalar(active_user().where(User.id == record.user_id))
            )
        if eligible:
            if password:
                await invalidate_email_signup(db, email)
                record.created_at = now
                record.password_hash = replacement
                record.reset_hash = token_digest(binding)
            code = f"{randbelow(1000000):06d}"
            record.challenge_hash = challenge_hash(settings, email, purpose, code)
            record.purpose = purpose
            record.attempts = 0
            record.expires_at = expires
            record.resend_at = now + timedelta(seconds=60)
        await db.commit()
        if eligible:
            tasks.add_task(deliver_code, settings, email, purpose, code, locale)
        return delivery(email, expires, now)

    secure = settings.cookie_secure or settings.environment.lower().strip() in {
        "production",
        "prod",
    }

    @router.post(
        "/signup",
        response_model=Delivery,
        description="가입 확인까지 signupToken HttpOnly 쿠키를 유지한다.",
        responses=PASSWORD_ERRORS,
    )
    async def signup(
        body: Signup,
        request: Request,
        response: Response,
        tasks: BackgroundTasks,
        db: AsyncSession = Depends(sessions),
    ):
        require_new_password(body.password)
        return await send(
            db,
            request,
            response,
            tasks,
            body.email,
            "signup",
            body.locale,
            body.password,
        )

    @router.post("/resend", response_model=Delivery)
    async def resend(
        body: Resend,
        request: Request,
        response: Response,
        tasks: BackgroundTasks,
        db: AsyncSession = Depends(sessions),
    ):
        return await send(
            db, request, response, tasks, body.email, body.purpose, body.locale
        )

    @router.post("/password-reset/request", response_model=Delivery)
    async def request_reset(
        body: ResetRequest,
        request: Request,
        response: Response,
        tasks: BackgroundTasks,
        db: AsyncSession = Depends(sessions),
    ):
        return await send(
            db, request, response, tasks, body.email, "password-reset", body.locale
        )

    @router.post(
        "/verify",
        response_model=PendingView | VerifiedReset,
        description="가입은 30분간 유효한 HttpOnly onboardingToken만 발급, 재설정은 10분간 유효한 일회용 HttpOnly resetToken 발급. 재설정 코드를 24시간 동안 10회 틀리면 확인과 재발송을 제한",
    )
    async def verify(
        body: Verification,
        request: Request,
        response: Response,
        db: AsyncSession = Depends(sessions),
    ):
        note_email_attempt(request, settings, body.email)
        failures = (
            [reset_failures(body.email)] if body.purpose == "password-reset" else []
        )
        await throttle_email(db, request, body.email, body.purpose, failures)
        # Keep the same lock order as send. Failed attempts against an unfulfillable
        # receipt have the same public errors and quotas as attempts against a code.
        receipt = await db.get(
            RequestLimit, receipt_key(body.email, body.purpose), with_for_update=True
        )
        record = await db.get(EmailAccount, body.email, with_for_update=True)
        await check_daily(db, failures)
        now = datetime.now(UTC)
        sent = (
            record
            and record.challenge_hash
            and record.purpose == body.purpose
            and record.expires_at
            and record.expires_at > now
        )
        pending = receipt and receipt.until > now
        if not sent and not pending:
            raise HTTPException(422, "code_expired")
        # A pre-release challenge may not have a receipt. For all new requests
        # the externally visible attempt count comes only from the receipt.
        attempts = receipt.count if pending else record.attempts
        if attempts >= 5:
            request.state.verification_failed = True
            raise HTTPException(422, "code_expired")
        if body.purpose == "signup":
            if pending and not await current_binding(
                db, body.email, request.cookies.get("signupToken", ""), now
            ):
                request.state.verification_failed = True
                raise HTTPException(422, "code_mismatch")
            if sent and not signup_token_matches(record, request):
                request.state.verification_failed = True
                raise HTTPException(422, "code_mismatch")
        matches = (
            sent
            and record.attempts < 5
            and hmac.compare_digest(
                record.challenge_hash,
                challenge_hash(settings, body.email, body.purpose, body.code),
            )
        )
        if not matches:
            if sent and record.attempts < 5:
                record.attempts += 1
            if pending:
                receipt.count += 1
            for label, _, _ in failures:
                await count_request(db, label, timedelta(hours=24))
            await db.commit()
            request.state.verification_failed = True
            raise HTTPException(422, "code_mismatch")
        if receipt:
            await db.delete(receipt)
        record.challenge_hash = None
        record.resend_at = None
        if body.purpose == "signup":
            record.reset_hash = None
            response.delete_cookie("signupToken", path=reset_path)
            await retire_browser_session(db, settings, request)
            return await begin_signup(db, settings, response, "email", body.email)
        token = token_urlsafe(48)
        record.reset_hash = token_digest(token)
        record.reset_until = now + timedelta(minutes=10)
        response.set_cookie(
            "resetToken",
            token,
            httponly=True,
            secure=secure,
            path=reset_path,
            max_age=600,
            samesite="lax",
        )
        response.headers["Cache-Control"] = "no-store"
        await db.commit()
        return {"verified": True}

    @router.post("/password-reset/confirm", status_code=204, responses=PASSWORD_ERRORS)
    async def reset(
        body: NewPassword,
        request: Request,
        response: Response,
        db: AsyncSession = Depends(sessions),
    ):
        record = await db.scalar(
            select(EmailAccount)
            .where(
                EmailAccount.reset_hash
                == token_digest(request.cookies.get("resetToken", ""))
            )
            .with_for_update()
        )
        now = datetime.now(UTC)
        if (
            not record
            or not record.user_id
            or not record.reset_until
            or record.reset_until <= now
        ):
            raise HTTPException(401, "invalid_reset")
        require_new_password(body.password)
        await invalidate_email_signup(db, record.email)
        record.password_hash = await password_work(
            hasher.hash, body.password.get_secret_value()
        )
        record.reset_hash = record.challenge_hash = record.reset_until = None
        record.expires_at = record.resend_at = record.purpose = None
        record.attempts = 0
        await lock_authorizations(db, record.user_id)
        await revoke_web_sessions(db, record.user_id)
        await revoke_password_grants(db, record.user_id)
        await db.commit()
        request.state.web_user_id = record.user_id
        response.delete_cookie("resetToken", path=reset_path)

    @router.post(
        "/password/change",
        status_code=204,
        description="현재 비밀번호 확인 후 현재 웹 세션만 유지하고 CLI·MCP 연결과 승인 코드를 폐기합니다. 10분당 계정 5회·IP 60회 제한.",
        responses=PASSWORD_ERRORS | error_responses(
            {
                403: "password_unavailable, invalid_current_password",
                429: "rate_limited",
            }
        ),
    )
    async def change_password(
        body: PasswordChange,
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await throttle(db, request, user.id, action="password-change")
        record = await db.scalar(
            select(EmailAccount)
            .where(EmailAccount.user_id == user.id)
            .with_for_update()
        )
        if not record or not record.password_hash:
            raise HTTPException(403, "password_unavailable")
        # A remote logout can revoke this browser while we wait. Check again
        # under the same account lock before reading or changing session rows.
        await lock_authorizations(db, user.id)
        current = await current_locked(db, request, user.id)
        try:
            await password_work(
                hasher.verify,
                record.password_hash,
                body.current_password.get_secret_value(),
            )
        except VerifyMismatchError:
            raise HTTPException(403, "invalid_current_password") from None
        require_new_password(body.new_password)
        record.password_hash = await password_work(
            hasher.hash, body.new_password.get_secret_value()
        )
        record.challenge_hash = record.reset_hash = record.reset_until = None
        record.expires_at = record.resend_at = record.purpose = None
        record.attempts = 0
        await revoke_web_sessions(db, user.id, keep_session_id=current.id)
        await revoke_password_grants(db, user.id)
        await db.commit()
        response.delete_cookie("resetToken", path=reset_path)

    @router.post("/reauthenticate", status_code=204)
    async def reauthenticate(
        body: PasswordProof,
        request: Request,
        response: Response,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        await throttle(db, request, user.id, action="reauth")
        record = await db.scalar(
            select(EmailAccount)
            .where(EmailAccount.user_id == user.id)
            .with_for_update()
        )
        if not record or not record.password_hash:
            raise HTTPException(403, "password_unavailable")
        try:
            await password_work(
                hasher.verify, record.password_hash, body.password.get_secret_value()
            )
        except VerifyMismatchError:
            raise HTTPException(403, "invalid_current_password") from None
        session = await current_locked(db, request, user.id)
        await rotate_after_proof(db, settings, request, response, session)

    @router.post("/login", response_model=AccountView | PendingView)
    async def login(
        body: Credentials,
        request: Request,
        response: Response,
        tasks: BackgroundTasks,
        db: AsyncSession = Depends(sessions),
    ):
        note_email_attempt(request, settings, body.email)
        await throttle(db, request, body.email)
        record = await db.get(EmailAccount, body.email, with_for_update=True)
        try:
            await password_work(
                hasher.verify,
                record.password_hash
                if record and record.user_id and record.password_hash
                else dummy_hash,
                body.password.get_secret_value(),
            )
        except VerifyMismatchError:
            raise HTTPException(401, "invalid_credentials") from None
        user = (
            await db.scalar(active_user().where(User.id == record.user_id))
            if record
            else None
        )
        if not user:
            raise HTTPException(401, "invalid_credentials")
        if not user.profile_complete:
            await retire_browser_session(db, settings, request)
            return await begin_signup(
                db, settings, response, "email", record.email, user.id
            )
        result = await start_session(
            db, settings, request, response, user, method="email"
        )
        await queue_login_notice(db, settings, request, tasks)
        return result

    return router
