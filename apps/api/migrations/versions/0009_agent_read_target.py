"""Record the target of cross-owner reads. Legacy self-reads remain NULL."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade():
    op.add_column("agent_reads", sa.Column("repository_id", sa.Uuid(), nullable=True))


def downgrade():
    op.drop_column("agent_reads", "repository_id")
