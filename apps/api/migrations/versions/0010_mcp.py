import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0010"
down_revision = "0009"


def upgrade():
    op.add_column("document_revisions", sa.Column("mcp_client_name", sa.String()))
    op.execute("""INSERT INTO authorization_clients VALUES
    ('crowdians-claude','mcp','Claude','["https://claude.ai/api/mcp/auth_callback"]')""")
    op.create_table(
        "oauth_requests",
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
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("repository_id", sa.Uuid()),
        sa.Column("scopes", JSONB, nullable=False),
        *(
            sa.Column(key, sa.String(), nullable=False)
            for key in ("redirect_uri", "resource", "challenge", "state")
        ),
        sa.Column("code_hash", sa.LargeBinary(), unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("oauth_requests")
    op.execute(
        "UPDATE client_grants SET client_id=NULL, revoked_at=now() WHERE client_id='crowdians-claude'"
    )
    op.execute("DELETE FROM authorization_clients WHERE id='crowdians-claude'")
    op.drop_column("document_revisions", "mcp_client_name")
