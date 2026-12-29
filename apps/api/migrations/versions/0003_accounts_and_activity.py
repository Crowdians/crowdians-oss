"""accounts and activity

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-12 16:48:19.510030

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "email_request_limits",
        sa.Column("key", sa.LargeBinary(), nullable=False),
        sa.Column("until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_index(
        op.f("ix_email_request_limits_until"),
        "email_request_limits",
        ["until"],
        unique=False,
    )
    op.create_table(
        "email_accounts",
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("password_hash", sa.String(), nullable=True),
        sa.Column("challenge_hash", sa.LargeBinary(), nullable=True),
        sa.Column("purpose", sa.String(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resend_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reset_hash", sa.LargeBinary(), nullable=True),
        sa.Column("reset_until", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("email"),
        sa.UniqueConstraint("reset_hash"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_table(
        "github_connections",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.String(), nullable=False),
        sa.Column("login", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_table(
        "profile_images",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_table(
        "registrations",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("changes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("undone_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "github_repositories",
        sa.Column("repository_id", sa.Uuid(), nullable=False),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column("full_name", sa.String(), nullable=False),
        sa.Column("branch", sa.String(), nullable=False),
        sa.Column("commits", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["connection_id"], ["github_connections.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["repository_id"],
            ["repositories.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("repository_id"),
    )
    op.create_table(
        "agent_reads",
        sa.Column("grant_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["grant_id"],
            ["client_grants.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_agent_reads_grant_id"), "agent_reads", ["grant_id"], unique=False
    )
    op.create_table(
        "submission_groups",
        sa.Column("repository_id", sa.Uuid(), nullable=False),
        sa.Column("grant_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("agent", sa.String(), nullable=True),
        sa.Column("commits", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["grant_id"],
            ["client_grants.id"],
        ),
        sa.ForeignKeyConstraint(
            ["repository_id"],
            ["repositories.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_submission_groups_repository_id"),
        "submission_groups",
        ["repository_id"],
        unique=False,
    )
    op.add_column("candidates", sa.Column("group_id", sa.Uuid(), nullable=True))
    op.add_column(
        "candidates",
        sa.Column(
            "review_state", sa.String(), server_default="waiting", nullable=False
        ),
    )
    op.add_column(
        "candidates",
        sa.Column(
            "probabilities", postgresql.JSONB(astext_type=sa.Text()), nullable=True
        ),
    )
    op.create_foreign_key(
        "candidate_group_fk", "candidates", "submission_groups", ["group_id"], ["id"]
    )
    op.add_column("client_grants", sa.Column("client_name", sa.String(), nullable=True))
    op.add_column(
        "client_grants",
        sa.Column("read_count", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "client_grants",
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "client_grants",
        sa.Column("last_record_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("document_revisions", sa.Column("agent", sa.String(), nullable=True))
    op.add_column(
        "document_revisions",
        sa.Column(
            "commits",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )
    op.add_column(
        "document_revisions", sa.Column("registration_id", sa.Uuid(), nullable=True)
    )
    op.add_column(
        "document_revisions",
        sa.Column(
            "links",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )
    op.create_foreign_key(
        "revision_registration_fk",
        "document_revisions",
        "registrations",
        ["registration_id"],
        ["id"],
    )
    op.add_column(
        "repositories",
        sa.Column("visibility", sa.String(), server_default="private", nullable=False),
    )
    op.add_column(
        "repositories", sa.Column("start_document_id", sa.Uuid(), nullable=True)
    )
    op.create_foreign_key(
        "start_document_fk",
        "repositories",
        "documents",
        ["start_document_id"],
        ["id"],
        use_alter=True,
    )
    op.add_column("users", sa.Column("nickname", sa.String(), nullable=True))
    op.add_column("users", sa.Column("birth_date", sa.Date(), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "occupations", postgresql.JSONB(astext_type=sa.Text()), nullable=True
        ),
    )
    op.add_column(
        "users",
        sa.Column("interests", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column("users", sa.Column("recent_experience", sa.String(), nullable=True))
    op.add_column("users", sa.Column("persona_consent", sa.Boolean(), nullable=True))
    op.add_column(
        "users",
        sa.Column("consent_updated_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("users", "consent_updated_at")
    op.drop_column("users", "persona_consent")
    op.drop_column("users", "recent_experience")
    op.drop_column("users", "interests")
    op.drop_column("users", "occupations")
    op.drop_column("users", "birth_date")
    op.drop_column("users", "nickname")
    op.drop_constraint("start_document_fk", "repositories", type_="foreignkey")
    op.drop_column("repositories", "start_document_id")
    op.drop_column("repositories", "visibility")
    op.drop_constraint(
        "revision_registration_fk", "document_revisions", type_="foreignkey"
    )
    op.drop_column("document_revisions", "links")
    op.drop_column("document_revisions", "registration_id")
    op.drop_column("document_revisions", "commits")
    op.drop_column("document_revisions", "agent")
    op.drop_column("client_grants", "last_record_at")
    op.drop_column("client_grants", "last_read_at")
    op.drop_column("client_grants", "read_count")
    op.drop_column("client_grants", "client_name")
    op.drop_constraint("candidate_group_fk", "candidates", type_="foreignkey")
    op.drop_column("candidates", "probabilities")
    op.drop_column("candidates", "review_state")
    op.drop_column("candidates", "group_id")
    op.drop_index(
        op.f("ix_submission_groups_repository_id"), table_name="submission_groups"
    )
    op.drop_table("submission_groups")
    op.drop_index(op.f("ix_agent_reads_grant_id"), table_name="agent_reads")
    op.drop_table("agent_reads")
    op.drop_table("github_repositories")
    op.drop_table("registrations")
    op.drop_table("profile_images")
    op.drop_table("github_connections")
    op.drop_table("email_accounts")
    op.drop_index(
        op.f("ix_email_request_limits_until"), table_name="email_request_limits"
    )
    op.drop_table("email_request_limits")
