"""One optional personal plan launch email per account."""

import sqlalchemy as sa
from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "plan_launch_notices",
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("consent_version", sa.String(32), nullable=False),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_plan_launch_notices_expires_at", "plan_launch_notices", ["expires_at"]
    )


def downgrade():
    # No write can slip in after the check and be dropped in the same transaction.
    op.execute("LOCK TABLE plan_launch_notices IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT FROM plan_launch_notices) THEN
                RAISE EXCEPTION 'Launch notices exist. Keep 0028 and deploy a compatible image.';
            END IF;
        END $$;
    """)
    op.drop_table("plan_launch_notices")
