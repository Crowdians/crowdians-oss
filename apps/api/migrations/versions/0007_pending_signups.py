"""Keep pending registrations separate from authenticated accounts."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    # Pre-policy sessions must not become valid again after profile completion.
    incomplete = """SELECT id FROM users WHERE deleted_at IS NULL AND
        (coalesce(nickname, '') = '' OR birth_date IS NULL OR
         jsonb_typeof(occupations) IS DISTINCT FROM 'array' OR occupations = '[]'::jsonb)"""
    for table in ("web_sessions", "client_grants"):
        op.execute(
            f"UPDATE {table} SET revoked_at = now() WHERE revoked_at IS NULL AND user_id IN ({incomplete})"
        )
    op.execute(
        f"DELETE FROM refresh_tokens WHERE session_id IN (SELECT id FROM web_sessions WHERE user_id IN ({incomplete}))"
    )
    op.create_table(
        "pending_signups",
        sa.Column("token_hash", sa.LargeBinary(), primary_key=True),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("subject", sa.String(), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("provider", "subject"),
    )


def downgrade():
    op.drop_table("pending_signups")
