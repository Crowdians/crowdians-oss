"""Keep pending erasure jobs independent of account retention."""

import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "analytics_deletions",
        sa.Column("distinct_id", sa.String(80), primary_key=True),
        sa.Column("first_accepted_at", sa.DateTime(timezone=True)),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column(
            "next_attempt",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_analytics_deletions_next_attempt", "analytics_deletions", ["next_attempt"]
    )


def downgrade():
    # Match revocation lock order. No new consent can race either check.
    op.execute(
        "LOCK TABLE analytics_consents, analytics_deletions IN ACCESS EXCLUSIVE MODE"
    )
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT FROM analytics_deletions)")):
        raise RuntimeError("Drain pending analytics deletions before downgrade")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT FROM analytics_consents WHERE analytics_id IS NOT NULL)"
        )
    ):
        raise RuntimeError("Erase active analytics IDs before downgrade")
    op.drop_table("analytics_deletions")
