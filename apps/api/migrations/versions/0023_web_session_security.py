"""Browser recognition, session activity and recent authentication."""

import sqlalchemy as sa
from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "web_sessions",
        sa.Column(
            "handle",
            sa.Uuid(),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
    )
    op.create_unique_constraint("uq_web_session_handle", "web_sessions", ["handle"])
    op.add_column("web_sessions", sa.Column("device_tag", sa.LargeBinary()))
    op.add_column(
        "web_sessions",
        sa.Column(
            "device_forgotten", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
    )
    op.add_column("web_sessions", sa.Column("browser", sa.String(24)))
    op.add_column("web_sessions", sa.Column("platform", sa.String(24)))
    op.add_column(
        "web_sessions",
        sa.Column(
            "notice_pending", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
    )
    op.add_column(
        "web_sessions",
        sa.Column(
            "last_active_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.add_column("web_sessions", sa.Column("verified_at", sa.DateTime(timezone=True)))
    op.add_column("web_sessions", sa.Column("reauth_hash", sa.LargeBinary()))
    op.add_column("web_sessions", sa.Column("reauth_until", sa.DateTime(timezone=True)))
    # Only a login or refresh is known for pre-migration sessions. Never grant
    # fresh authentication merely because the schema was upgraded.
    op.execute("""
        UPDATE web_sessions s SET last_active_at = greatest(s.created_at,
            (SELECT max(used_at) FROM refresh_tokens WHERE session_id = s.id))
    """)


def downgrade():
    op.drop_constraint("uq_web_session_handle", "web_sessions", type_="unique")
    for name in (
        "reauth_until",
        "reauth_hash",
        "verified_at",
        "last_active_at",
        "notice_pending",
        "platform",
        "browser",
        "device_forgotten",
        "device_tag",
        "handle",
    ):
        op.drop_column("web_sessions", name)
