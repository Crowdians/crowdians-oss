from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class Record(Base):
    __abstract__ = True
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class User(Record):
    __tablename__ = "users"
    display_name: Mapped[str]
    nickname: Mapped[str | None]
    birth_date: Mapped[date | None]
    occupations: Mapped[list[str] | None] = mapped_column(JSONB)
    interests: Mapped[list[str] | None] = mapped_column(JSONB)
    recent_experience: Mapped[str | None]
    disabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    plan: Mapped[str] = mapped_column(server_default="free")
    __table_args__ = (
        CheckConstraint("plan IN ('free','personal')", name="users_plan_check"),
    )

    @hybrid_property
    def profile_complete(self):
        return bool(self.nickname and self.birth_date)

    @profile_complete.inplace.expression
    @classmethod
    def _profile_complete(cls):
        return (
            cls.nickname.is_not(None)
            & (cls.nickname != "")
            & cls.birth_date.is_not(None)
        )


class Identity(Record):
    __tablename__ = "auth_identities"
    __table_args__ = (UniqueConstraint("provider", "subject"),)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    provider: Mapped[str]
    subject: Mapped[str]


class WebSession(Record):
    __tablename__ = "web_sessions"
    __table_args__ = (UniqueConstraint("handle", name="uq_web_session_handle"),)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The public handle is unrelated to the authentication cookie's sid.
    handle: Mapped[UUID] = mapped_column(server_default=func.gen_random_uuid())
    device_tag: Mapped[bytes | None]
    device_forgotten: Mapped[bool] = mapped_column(server_default="false")
    browser: Mapped[str | None] = mapped_column(String(24))
    platform: Mapped[str | None] = mapped_column(String(24))
    notice_pending: Mapped[bool] = mapped_column(server_default="false")
    last_active_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reauth_hash: Mapped[bytes | None]
    reauth_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SecurityEvent(Record):
    """Web audit trail. No credentials, free-form payloads or account foreign keys."""

    __tablename__ = "security_events"
    __table_args__ = (Index("ix_security_events_created_at", "created_at"),)
    kind: Mapped[str] = mapped_column(String(24))
    operation: Mapped[str] = mapped_column(String(32))
    status: Mapped[int]
    actor_tag: Mapped[bytes | None]
    session_tag: Mapped[bytes | None]
    target_tag: Mapped[bytes | None]


class RefreshToken(Record):
    __tablename__ = "refresh_tokens"
    __table_args__ = (UniqueConstraint("session_id", "generation"),)
    session_id: Mapped[UUID] = mapped_column(ForeignKey("web_sessions.id"))
    generation: Mapped[int]
    token_hash: Mapped[bytes] = mapped_column(unique=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Repository(Record):
    __tablename__ = "repositories"
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str]
    visibility: Mapped[str] = mapped_column(server_default="private")
    start_document_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("documents.id", use_alter=True, name="start_document_fk")
    )
    description: Mapped[str | None] = mapped_column(String(500))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class GrantRepository(Base):
    __tablename__ = "grant_repositories"
    grant_id: Mapped[UUID] = mapped_column(
        ForeignKey("client_grants.id", ondelete="CASCADE"), primary_key=True
    )
    repository_id: Mapped[UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), primary_key=True
    )


class Grant(Record):
    __table_args__ = (
        CheckConstraint(
            "(repository_scope = 'repository' AND repository_id IS NOT NULL) OR "
            "(repository_scope IN ('account','selected') AND repository_id IS NULL AND client_id IS NOT NULL)",
            name="grant_repository_scope",
        ),
    )
    repository_scope: Mapped[str] = mapped_column(server_default="repository")
    # Keep this binding after repository deletion. Clearing it would enable
    # ordinary submissions to other repositories without a new approval.
    quick_record_repository_id: Mapped[UUID | None]
    __tablename__ = "client_grants"
    client_id: Mapped[str | None] = mapped_column(
        ForeignKey("authorization_clients.id", name="grant_client_fk")
    )
    refresh_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    repository_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("repositories.id"), index=True
    )
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    client_kind: Mapped[str]
    client_name: Mapped[str | None]
    read_count: Mapped[int] = mapped_column(server_default="0")
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_record_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    scopes: Mapped[list[str]] = mapped_column(JSONB)
    token_hash: Mapped[bytes] = mapped_column(unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Document(Record):
    __tablename__ = "documents"
    repository_id: Mapped[UUID] = mapped_column(
        ForeignKey("repositories.id"), index=True
    )
    registered_head_id: Mapped[UUID | None]
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    restore_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        ForeignKeyConstraint(
            ["id", "registered_head_id"],
            ["document_revisions.document_id", "document_revisions.id"],
            name="registered_head_fk",
            use_alter=True,
        ),
    )


class Revision(Record):
    origin_provider: Mapped[str | None]
    submission_source: Mapped[str | None]
    mcp_app_key: Mapped[str | None]
    mcp_client_name: Mapped[str | None]
    __tablename__ = "document_revisions"
    document_id: Mapped[UUID] = mapped_column(ForeignKey("documents.id"), index=True)
    parent_id: Mapped[UUID | None]
    title: Mapped[str]
    markdown: Mapped[str]
    agent: Mapped[str | None]
    commits: Mapped[list[dict]] = mapped_column(JSONB, server_default="[]")
    registration_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("registrations.id"), index=True
    )
    links: Mapped[list[dict]] = mapped_column(JSONB, server_default="[]")
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    registered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    final_type: Mapped[str | None]
    digest: Mapped[bytes]
    __table_args__ = (
        UniqueConstraint("document_id", "id"),
        ForeignKeyConstraint(
            ["document_id", "parent_id"],
            ["document_revisions.document_id", "document_revisions.id"],
        ),
    )


class Candidate(Base):
    __tablename__ = "candidates"
    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("documents.id"), primary_key=True
    )
    group_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("submission_groups.id"), index=True
    )
    review_state: Mapped[str] = mapped_column(server_default="waiting")
    probabilities: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    decision_attempts: Mapped[int] = mapped_column(server_default="0")
    decision_attempted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    decision_choice: Mapped[str | None]
    decision_model: Mapped[str | None]
    decision_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_truncated: Mapped[bool | None]
    pending_head_id: Mapped[UUID]
    base_head_id: Mapped[UUID | None]
    source: Mapped[str]
    state: Mapped[str]
    version: Mapped[int]
    selected_type: Mapped[str | None]
    __table_args__ = (
        ForeignKeyConstraint(
            ["document_id", "pending_head_id"],
            ["document_revisions.document_id", "document_revisions.id"],
        ),
    )


class Submission(Record):
    __tablename__ = "submissions"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    candidate_id: Mapped[UUID] = mapped_column(
        ForeignKey("candidates.document_id"), index=True
    )
    request_key: Mapped[UUID]
    digest: Mapped[bytes]
    receipt: Mapped[dict] = mapped_column(JSONB)
    __table_args__ = (UniqueConstraint("user_id", "request_key"),)


class ProfileImage(Record):
    __tablename__ = "profile_images"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), unique=True)
    content: Mapped[bytes]


class EmailAccount(Base):
    __tablename__ = "email_accounts"
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    email: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), unique=True)
    password_hash: Mapped[str | None]
    challenge_hash: Mapped[bytes | None]
    purpose: Mapped[str | None]
    attempts: Mapped[int] = mapped_column(default=0)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resend_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reset_hash: Mapped[bytes | None] = mapped_column(unique=True)
    reset_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RequestLimit(Base):
    __tablename__ = "email_request_limits"
    key: Mapped[bytes] = mapped_column(primary_key=True)
    until: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    count: Mapped[int]


class SubmissionGroup(Record):
    __tablename__ = "submission_groups"
    repository_id: Mapped[UUID] = mapped_column(
        ForeignKey("repositories.id"), index=True
    )
    grant_id: Mapped[UUID] = mapped_column(ForeignKey("client_grants.id"))
    title: Mapped[str]
    agent: Mapped[str | None]
    commits: Mapped[list[dict]] = mapped_column(JSONB)


class Registration(Record):
    __tablename__ = "registrations"
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    changes: Mapped[list[dict]] = mapped_column(JSONB)
    undone_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AgentRead(Record):
    __tablename__ = "agent_reads"
    # Snapshot, independent of target deletion. NULL marks pre-0009 self-reads.
    repository_id: Mapped[UUID | None]
    grant_id: Mapped[UUID] = mapped_column(ForeignKey("client_grants.id"), index=True)


class GithubConnection(Record):
    __tablename__ = "github_connections"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), unique=True)
    account_id: Mapped[str]
    login: Mapped[str]


class GithubRepository(Record):
    __tablename__ = "github_repositories"
    repository_id: Mapped[UUID] = mapped_column(ForeignKey("repositories.id"))
    connection_id: Mapped[UUID] = mapped_column(
        ForeignKey("github_connections.id", ondelete="CASCADE")
    )
    full_name: Mapped[str]
    branch: Mapped[str]
    commits: Mapped[list[dict]] = mapped_column(JSONB)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


Index(
    "uq_github_repository_full_name",
    GithubRepository.repository_id,
    func.lower(GithubRepository.full_name),
    unique=True,
)


class RetainedAccess(Record):
    """No FK to the erased account. Only the original event ID, actor and time survive."""

    __tablename__ = "retained_access"
    __table_args__ = (Index("ix_retained_access_created_at", "created_at"),)
    user_id: Mapped[UUID]
    kind: Mapped[str]


class PendingSignup(Base):
    __tablename__ = "pending_signups"
    __table_args__ = (UniqueConstraint("provider", "subject"),)
    token_hash: Mapped[bytes] = mapped_column(primary_key=True)
    provider: Mapped[str]
    subject: Mapped[str]
    user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AuthorizationClient(Base):
    __tablename__ = "authorization_clients"
    id: Mapped[str] = mapped_column(primary_key=True)
    kind: Mapped[str]
    name: Mapped[str]
    redirect_uris: Mapped[list[str]] = mapped_column(JSONB)


class ClientRefreshToken(Base):
    __tablename__ = "client_refresh_tokens"
    token_hash: Mapped[bytes] = mapped_column(primary_key=True)
    grant_id: Mapped[UUID] = mapped_column(
        ForeignKey("client_grants.id", ondelete="CASCADE"), index=True
    )
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeviceApproval(Record):
    __tablename__ = "device_approvals"
    client_id: Mapped[str] = mapped_column(ForeignKey("authorization_clients.id"))
    device_hash: Mapped[bytes] = mapped_column(unique=True)
    code_hash: Mapped[bytes] = mapped_column(unique=True)
    user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    repository_id: Mapped[UUID | None]
    quick_record_repository_id: Mapped[UUID | None]
    repository_scope: Mapped[str] = mapped_column(server_default="repository")
    repository_ids: Mapped[list[str]] = mapped_column(JSONB, server_default="[]")
    scopes: Mapped[list[str]] = mapped_column(JSONB)
    status: Mapped[str]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    next_poll: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    interval: Mapped[int]


class OAuthRequest(Record):
    __tablename__ = "oauth_requests"
    client_id: Mapped[str] = mapped_column(ForeignKey("authorization_clients.id"))
    user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    repository_id: Mapped[UUID | None]
    quick_record_repository_id: Mapped[UUID | None]
    repository_scope: Mapped[str] = mapped_column(server_default="repository")
    repository_ids: Mapped[list[str]] = mapped_column(JSONB, server_default="[]")
    scopes: Mapped[list[str]] = mapped_column(JSONB)
    redirect_uri: Mapped[str]
    resource: Mapped[str]
    challenge: Mapped[str]
    state: Mapped[str]
    code_hash: Mapped[bytes | None] = mapped_column(unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class OAuthCodeReceipt(Base):
    __tablename__ = "oauth_code_receipts"
    code_hash: Mapped[bytes] = mapped_column(primary_key=True)
    grant_id: Mapped[UUID] = mapped_column(
        ForeignKey("client_grants.id", ondelete="CASCADE"), unique=True
    )
    redirect_uri: Mapped[str]
    resource: Mapped[str]
    challenge: Mapped[str]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DeletedDocument(Base):
    __tablename__ = "deleted_document_ids"
    document_id: Mapped[UUID] = mapped_column(primary_key=True)
    repository_id: Mapped[UUID]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str | None]


class PlanLaunchNotice(Base):
    """Only present while both launch-specific permissions have been granted."""

    __tablename__ = "plan_launch_notices"
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    email: Mapped[str] = mapped_column(String(254))
    consent_version: Mapped[str] = mapped_column(String(32))
    consented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class AnalyticsConsent(Base):
    __tablename__ = "analytics_consents"
    __table_args__ = (Index("analytics_consent_latest", "user_id", "id"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    collection: Mapped[bool]
    transfer: Mapped[bool]
    version: Mapped[str]
    analytics_id: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class AnalyticsDeletion(Base):
    __tablename__ = "analytics_deletions"
    distinct_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    attempts: Mapped[int] = mapped_column(server_default="0")
    first_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    next_attempt: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
