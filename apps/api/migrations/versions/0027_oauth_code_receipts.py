"""Bind spent authorization codes to their grants until the original expiry."""

import sqlalchemy as sa
from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "oauth_code_receipts",
        sa.Column("code_hash", sa.LargeBinary(), primary_key=True),
        sa.Column(
            "grant_id",
            sa.Uuid(),
            sa.ForeignKey("client_grants.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("redirect_uri", sa.String(), nullable=False),
        sa.Column("resource", sa.String(), nullable=False),
        sa.Column("challenge", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    # The original request was deleted on exchange. Never restore a spent code.
    op.drop_table("oauth_code_receipts")
