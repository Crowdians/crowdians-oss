import base64
import re
from importlib.resources import files

import pytest
from fastapi import FastAPI
from pydantic import ValidationError

from crowdians_api.bootstrap.settings import Settings
from crowdians_api.infrastructure import mail
from crowdians_api.presentation.email_auth import (
    Resend,
    ResetRequest,
    Signup,
    email_router,
)


def test_verification_email():
    for purpose, subject, title in [
        ("signup", "회원가입", "이메일 인증번호를 확인해 주세요"),
        ("password-reset", "비밀번호 재설정", "비밀번호 재설정 인증번호"),
    ]:
        payload = mail.render_code_email(purpose, "012345")
        assert payload == mail.render_code_email(purpose, "012345", "ko")
        assert '<html lang="ko">' in payload["html"]
        english = mail.render_code_email(purpose, "012345", "en")
        assert english["subject"] == (
            "Verify your email for Crowdians"
            if purpose == "signup"
            else "Reset your Crowdians password"
        )
        assert '<html lang="en">' in english["html"]
        assert 'src="cid:crowdians-logo"' in english["html"]
        assert english["attachments"] == payload["attachments"]
        assert ">012345</span>" in english["html"]
        for key in ["subject", "text", "html"]:
            assert not re.search(r"[가-힣]|{{", english[key])
        for key in ["text", "html"]:
            assert "012345" in english[key] and "5 minutes" in english[key]
        assert payload["subject"] == f"Crowdians {subject} 인증"
        assert (
            payload["text"]
            == f"{subject} 인증번호는 012345 입니다. 5분 안에 입력해 주세요."
        )
        assert f"<title>{title}</title>" in payload["html"]
        assert f"{subject} 인증번호 012345" in payload["html"]
        assert ">012345</span>" in payload["html"]
        assert "{{" not in payload["html"]
        assert 'src="cid:crowdians-logo"' in payload["html"]
        (logo,) = payload["attachments"]
        assert logo["filename"] == "logo.png"
        assert logo["content_id"] == "crowdians-logo"
        assert (
            base64.b64decode(logo["content"], validate=True)
            == files(mail.__package__)
            .joinpath("templates", "logo-112.png")
            .read_bytes()
        )
    with pytest.raises(mail.DeliveryUnavailable):
        mail.render_code_email("signup", "01234<")


def test_mail_locale_contract():
    settings = Settings(
        postgres_dsn="postgresql+asyncpg://localhost/unused",
        email_delivery_enabled=False,
    )
    app = FastAPI()
    app.include_router(email_router(settings, lambda: None, lambda: None))
    schema = app.openapi()
    for path, model, extra in [
        ("signup", Signup, {"password": "placeholder"}),
        ("resend", Resend, {"purpose": "signup"}),
        ("password-reset/request", ResetRequest, {}),
    ]:
        body = {"email": "qa@example.org", **extra}
        assert model(**body).locale == "ko"
        assert model(**body, locale="en").locale == "en"
        with pytest.raises(ValidationError):
            model(**body, locale="fr")
        ref = schema["paths"]["/auth/email/" + path]["post"]["requestBody"]["content"][
            "application/json"
        ]["schema"]["$ref"]
        locale = schema["components"]["schemas"][ref.split("/")[-1]]["properties"][
            "locale"
        ]
        assert locale["default"] == "ko" and locale["enum"] == ["ko", "en"]
    verification = schema["components"]["schemas"]["Verification"]["properties"][
        "locale"
    ]
    assert verification["default"] == "ko" and verification["enum"] == ["ko", "en"]
    for name in ("Credentials", "NewPassword"):
        assert "locale" not in schema["components"]["schemas"][name]["properties"]


def test_stage_mail_only_to_allowed_inbox():
    import asyncio
    from unittest.mock import patch

    settings = Settings(
        environment="staging",
        postgres_dsn="postgresql+asyncpg://db/qa",
        email_delivery_enabled=True,
        stage_email_recipients="test@example.org",
        resend_api_key="fake",
        password_reset_from_email="qa@example.org",
    )
    with patch.object(mail.httpx, "AsyncClient") as client:
        with pytest.raises(mail.DeliveryUnavailable):
            asyncio.run(
                mail.send_code(settings, "other@example.org", "signup", "000000")
            )
        client.assert_not_called()
        post = client.return_value.__aenter__.return_value.post
        post.return_value.is_success = True
        asyncio.run(mail.send_code(settings, "test@example.org", "signup", "000000"))
        post.assert_awaited_once()
