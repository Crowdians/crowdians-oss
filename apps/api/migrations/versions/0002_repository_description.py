"""Optional repository description."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    op.add_column(
        "repositories", sa.Column("description", sa.String(500), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("repositories", "description")
