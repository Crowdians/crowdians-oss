"""Remove deferred persona consent."""

import sqlalchemy as sa
from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_column("users", "persona_consent")
    op.drop_column("users", "consent_updated_at")


def downgrade():
    op.add_column("users", sa.Column("persona_consent", sa.Boolean(), nullable=True))
    op.add_column(
        "users",
        sa.Column("consent_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
