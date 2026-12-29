"""Keep pseudonymous web security events separately from product analytics."""

import sqlalchemy as sa
from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("operation", sa.String(32), nullable=False),
        sa.Column("status", sa.Integer(), nullable=False),
        sa.Column("actor_tag", sa.LargeBinary()),
        sa.Column("session_tag", sa.LargeBinary()),
        sa.Column("target_tag", sa.LargeBinary()),
    )
    op.create_index("ix_security_events_created_at", "security_events", ["created_at"])


def downgrade():
    op.drop_table("security_events")
