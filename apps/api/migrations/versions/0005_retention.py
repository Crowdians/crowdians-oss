"""Account lifecycle and retained access events."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade():
    op.add_column(
        "email_accounts",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    # Existing unverified rows have only the last challenge expiry.
    op.execute("""UPDATE email_accounts SET created_at = expires_at - interval '5 minutes'
                  WHERE user_id IS NULL AND expires_at IS NOT NULL""")
    op.create_table(
        "retained_access",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_retained_access_created_at", "retained_access", ["created_at"])


def downgrade():
    op.drop_table("retained_access")
    op.drop_column("email_accounts", "created_at")
