"""Keep consent history separate from account and session identifiers."""

import sqlalchemy as sa
from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "analytics_consents",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("collection", sa.Boolean, nullable=False),
        sa.Column("transfer", sa.Boolean, nullable=False),
        sa.Column("version", sa.String, nullable=False),
        sa.Column("analytics_id", sa.Uuid),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.clock_timestamp(),
        ),
    )
    op.create_index("analytics_consent_latest", "analytics_consents", ["user_id", "id"])


def downgrade():
    op.execute("LOCK TABLE analytics_consents IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT FROM analytics_consents WHERE analytics_id IS NOT NULL)"
        )
    ):
        raise RuntimeError("Erase active analytics IDs before downgrade")
    op.drop_table("analytics_consents")
