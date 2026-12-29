"""Record web security events without inspecting request or response bodies."""

import asyncio
import hmac
import sys
from uuid import UUID

from sqlalchemy import insert

from crowdians_api.infrastructure.persistence.models import SecurityEvent

# Match router templates only. Never persist raw paths, queries, headers or errors.
READS = {
    "/users/me": "account",
    "/users/me/profile": "profile",
    "/users/me/sessions": "web_sessions",
    "/users/me/profile/image": "profile_image",
    "/users/me/interests": "interests",
    "/users/me/deleted-content": "deleted_content",
    "/home": "home",
    "/documents": "documents",
    "/search": "search",
    "/documents/{document_id}": "document",
    "/documents/{document_id}/backlinks": "backlinks",
    "/documents/{document_id}/revisions": "history",
    "/documents/{document_id}/revisions/{revision_id}": "revision",
    "/repositories": "repositories",
    "/repositories/{repository_id}": "repository",
    "/repositories/{repository_id}/documents": "documents",
    "/repositories/{repository_id}/search": "search",
    "/repositories/{repository_id}/overview": "overview",
    "/repositories/{repository_id}/graph": "graph",
    "/repositories/{repository_id}/timeline": "timeline",
    "/repositories/{repository_id}/deleted-documents": "deleted_documents",
    "/repositories/{repository_id}/candidates": "candidates",
    "/candidates/{candidate_id}": "candidate",
    "/submissions": "submissions",
    "/submissions/{submission_id}": "submission",
    "/connections": "connections",
    "/connections/github/repositories": "github_repositories",
    "/connections/github/repositories/{repository_id}": "github_repository",
}
AUTH = {
    "/auth/reauth/complete": "social_reauth",
    "/auth/email/reauthenticate": "password_reauth",
    "/auth/login": "social_login",
    "/auth/email/login": "email_login",
    "/auth/email/verify": "email_verify",
    "/auth/email/password/change": "password_change",
    "/auth/email/password-reset/confirm": "password_reset",
    "/auth/onboarding/complete": "signup",
    "/auth/refresh": "refresh",
    "/auth/logout": "logout",
    "/auth/logout-all": "logout_all",
}


def audit_key(settings):
    secret = settings.api_jwt_secret
    if not secret:
        return None
    return hmac.digest(
        secret.get_secret_value().encode(), b"crowdians:web-audit:v1", "sha256"
    )


def tag(key, namespace, value):
    if not key or value is None:
        return None
    return hmac.digest(key, f"{namespace}:{value}".encode(), "sha256")[:16]


def note_email_attempt(request, settings, email):
    # The normalized address never becomes part of the audit state.
    request.state.attempt_tag = tag(audit_key(settings), "email", email)


def event_for(scope, status, key):
    state = scope.get("state", {})
    path = getattr(scope.get("route"), "path", "").removeprefix("/api/v1")
    method = scope["method"]
    operation = AUTH.get(path) if method == "POST" else None
    if state.get("refresh_reuse"):
        kind, operation = "refresh_reuse", "refresh"
    elif state.get("idle_timeout"):
        kind, operation = "session", "idle_timeout"
    elif method == "DELETE" and path == "/users/me/sessions/{handle}" and status == 204:
        kind, operation = "session", "session_revoked"
    elif operation:
        if status in (401, 403, 429) or state.get("verification_failed"):
            kind = "auth_failure"
        elif 200 <= status < 300:
            if operation in ("email_login", "social_login") and not state.get(
                "web_session_id"
            ):
                return None  # Pending onboarding has not issued a session.
            kind = "verification" if operation == "email_verify" else "session"
            if state.get("login_notice"):
                kind = "new_device"
        else:
            return None
    elif state.get("invalid_web_access"):
        kind, operation = "auth_failure", "access"
    elif method == "GET" and path in READS and state.get("web_session_id"):
        operation = READS[path]
        if status == 200:
            kind = "read"
        elif status in (403, 404):
            kind = "denied"
        else:
            return None
    else:
        return None

    target = None
    for name in (
        "handle",
        "revision_id",
        "document_id",
        "candidate_id",
        "submission_id",
        "repository_id",
    ):
        value = scope.get("path_params", {}).get(name)
        if value is not None:
            try:
                target = tag(key, name, UUID(str(value)))
            except ValueError:
                pass
            break
    return {
        "kind": kind,
        "operation": operation,
        "status": status,
        "actor_tag": tag(key, "user", state.get("web_user_id"))
        or state.get("attempt_tag"),
        "session_tag": tag(
            key,
            "session",
            state.get("web_session_id") or state.get("rejected_session_id"),
        ),
        "target_tag": target,
    }


class SecurityAudit:
    def __init__(self, app, engine, settings):
        self.app = app
        self.engine = engine
        self.key = audit_key(settings)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        status = 500

        async def observe(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, observe)
        finally:
            # Request transactions (including rejected logins) have closed. A
            # failed audit write must never roll back a committed revocation.
            try:
                event = event_for(scope, status, self.key)
                if event:
                    async with asyncio.timeout(2), self.engine.begin() as db:
                        await db.execute(insert(SecurityEvent).values(**event))
            except Exception:
                # Only a fixed marker may fall back to the container log.
                print(
                    "security_audit:refresh_reuse_write_failed"
                    if scope.get("state", {}).get("refresh_reuse")
                    else "security_audit:write_failed",
                    file=sys.stderr,
                    flush=True,
                )
