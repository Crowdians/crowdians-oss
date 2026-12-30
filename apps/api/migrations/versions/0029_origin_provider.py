"""Keep the user-specified origin separate from the recording agent."""

import sqlalchemy as sa
from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("document_revisions", sa.Column("origin_provider", sa.String(), nullable=True))


def downgrade():
    op.drop_column("document_revisions", "origin_provider")
