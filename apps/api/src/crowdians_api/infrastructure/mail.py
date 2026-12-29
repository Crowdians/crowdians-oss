import base64
import html
import re
import sys
from datetime import UTC, datetime
from importlib.resources import files

import httpx

from crowdians_api.bootstrap.settings import Settings

_TEMPLATES = files(__package__).joinpath("templates")
_TEMPLATE = _TEMPLATES.joinpath("email-code.html").read_text(encoding="utf-8")
_LOGO_ID = "crowdians-logo"
_LOGO_CONTENT = base64.b64encode(
    _TEMPLATES.joinpath("logo-112.png").read_bytes()
).decode("ascii")
_KOREAN = {
    "signup": (
        "회원가입",
        "이메일 인증번호를 확인해 주세요",
        "Crowdians에 가입해 주셔서 감사합니다. 아래 인증번호를 입력하면 가입이 완료됩니다.",
        "본인이 요청하지 않았다면 이 메일은 무시하셔도 됩니다. 인증번호를 입력하기 전까지 계정은 만들어지지 않습니다.",
    ),
    "password-reset": (
        "비밀번호 재설정",
        "비밀번호 재설정 인증번호",
        "비밀번호 재설정을 요청하셨습니다. 아래 인증번호를 입력한 뒤 새 비밀번호를 설정해 주세요.",
        "본인이 요청하지 않았다면 이 메일은 무시하셔도 됩니다. 비밀번호는 변경되지 않으며, 계정이 걱정되시면 비밀번호를 바꿔 주세요.",
    ),
}


_ENGLISH = {
    "signup": (
        "Verify your email for Crowdians",
        "Verify your email address",
        "Thanks for signing up for Crowdians. Enter the code below to finish creating your account.",
        "If you didn’t sign up for Crowdians, you can ignore this email. No account will be created unless you enter the code.",
    ),
    "password-reset": (
        "Reset your Crowdians password",
        "Reset your password",
        "We received a request to reset your Crowdians password. Enter the code below to choose a new password.",
        "If you didn’t request a password reset, you can ignore this email. Your password hasn’t changed.",
    ),
}


class DeliveryUnavailable(Exception):
    pass


def render_code_email(purpose: str, code: str, locale: str = "ko") -> dict:
    if (
        locale not in ("ko", "en")
        or purpose not in _KOREAN
        or not re.fullmatch(r"[0-9]{6}", code)
    ):
        raise DeliveryUnavailable
    if locale == "en":
        subject, title, lead, ignore = _ENGLISH[purpose]
        preheader = f"Your Crowdians verification code is {code}."
        expiry_intro = "This code expires in"
        expiry_duration = "5 minutes"
        expiry_end = ". Enter it on the Crowdians verification screen."
        footer = "Please don’t reply to this email or share your code with anyone."
        text = f"{lead}\n\n{code}\n\n{expiry_intro} {expiry_duration}{expiry_end}\n\n{ignore}\n\n{footer}"
    else:
        action, title, lead, ignore = _KOREAN[purpose]
        subject = f"Crowdians {action} 인증"
        preheader = f"{action} 인증번호 {code}"
        expiry_intro = "인증번호는"
        expiry_duration = "5분 동안"
        expiry_end = " 유효합니다. Crowdians 화면의 입력란에 번호를 입력해 주세요."
        footer = "본 메일은 발신 전용입니다. 인증번호는 누구에게도 알려 주지 마세요."
        text = f"{action} 인증번호는 {code} 입니다. 5분 안에 입력해 주세요."
    values = {
        "locale": locale,
        "logo_src": f"cid:{_LOGO_ID}",
        "title": title,
        "preheader": preheader,
        "lead": lead,
        "code": code,
        "ignore": ignore,
        "expiry_intro": expiry_intro,
        "expiry_duration": expiry_duration,
        "expiry_end": expiry_end,
        "footer": footer,
    }
    rendered = re.sub(
        r"{{(\w+)}}", lambda match: html.escape(values[match[1]]), _TEMPLATE
    )
    return {
        "subject": subject,
        "html": rendered,
        "text": text,
        "attachments": [
            {"content": _LOGO_CONTENT, "filename": "logo.png", "content_id": _LOGO_ID}
        ],
    }


async def send_code(
    settings: Settings, email: str, purpose: str, code: str, locale: str = "ko"
):
    await _deliver(settings, email, render_code_email(purpose, code, locale))


async def send_login_notice(
    settings: Settings,
    email: str,
    browser: str | None,
    platform: str | None,
    at: datetime,
    locale: str,
):
    timestamp = at.astimezone(UTC).strftime("%Y-%m-%d %H:%M UTC")
    device = " · ".join(part for part in (browser, platform, timestamp) if part)
    if locale == "en":
        subject = "New browser sign-in to Crowdians"
        advice = "If this wasn’t you, open Settings → Account in Crowdians, sign out the unfamiliar session and change your password."
    else:
        subject = "새 브라우저에서 Crowdians에 로그인했어요"
        advice = "본인이 아니라면 Crowdians의 설정 → 계정에서 모르는 기기를 로그아웃하고 비밀번호를 변경해 주세요."
    try:
        await _deliver(
            settings,
            email,
            {"subject": subject, "text": f"{subject}\n\n{device}\n\n{advice}"},
        )
    except DeliveryUnavailable:
        # The in-app alert remains available even when email is unavailable.
        print("security_notice:delivery_failed", file=sys.stderr, flush=True)


async def _deliver(settings: Settings, email: str, content: dict):
    if (
        not settings.email_delivery_enabled
        or (
            settings.environment == "staging"
            and email.casefold()
            not in {
                value.strip().casefold()
                for value in settings.stage_email_recipients.split(",")
                if value.strip()
            }
        )
        or not settings.resend_api_key
        or not settings.password_reset_from_email
    ):
        raise DeliveryUnavailable
    try:
        async with httpx.AsyncClient(timeout=8, trust_env=False) as client:
            response = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": "Bearer "
                    + settings.resend_api_key.get_secret_value()
                },
                json={
                    "from": settings.password_reset_from_email,
                    "to": [email],
                    **content,
                },
            )
            if not response.is_success:
                raise DeliveryUnavailable
    except httpx.HTTPError:
        raise DeliveryUnavailable from None
