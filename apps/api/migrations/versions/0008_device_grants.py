"""Public client registry, device approvals and rotating grant credentials."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0008"
down_revision = "0007"


def upgrade():
    op.create_table(
        "authorization_clients",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("redirect_uris", JSONB, nullable=False),
    )
    op.execute(
        "INSERT INTO authorization_clients VALUES ('crowdians-cli','cli','Crowdians CLI','[]')"
    )
    op.add_column(
        "client_grants",
        sa.Column(
            "client_id",
            sa.String(),
            sa.ForeignKey("authorization_clients.id", name="grant_client_fk"),
        ),
    )
    op.add_column(
        "client_grants", sa.Column("refresh_until", sa.DateTime(timezone=True))
    )
    op.create_table(
        "client_refresh_tokens",
        sa.Column("token_hash", sa.LargeBinary(), primary_key=True),
        sa.Column(
            "grant_id",
            sa.Uuid(),
            sa.ForeignKey("client_grants.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("used_at", sa.DateTime(timezone=True)),
    )
    op.create_index(
        "ix_client_refresh_tokens_grant_id", "client_refresh_tokens", ["grant_id"]
    )
    op.create_table(
        "device_approvals",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "client_id",
            sa.String(),
            sa.ForeignKey("authorization_clients.id"),
            nullable=False,
        ),
        sa.Column("device_hash", sa.LargeBinary(), unique=True, nullable=False),
        sa.Column("code_hash", sa.LargeBinary(), unique=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("repository_id", sa.Uuid()),
        sa.Column("scopes", JSONB, nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("next_poll", sa.DateTime(timezone=True), nullable=False),
        sa.Column("interval", sa.Integer(), nullable=False),
    )


def downgrade():
    op.execute(
        "UPDATE client_grants SET revoked_at=now() WHERE client_id IS NOT NULL AND revoked_at IS NULL"
    )
    op.drop_table("device_approvals")
    op.drop_table("client_refresh_tokens")
    op.drop_column("client_grants", "refresh_until")
    op.drop_column("client_grants", "client_id")
    op.drop_table("authorization_clients")
