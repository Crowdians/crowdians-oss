"""Tell discarded candidates apart after their rows are erased, and index purge lookups."""

import sqlalchemy as sa
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

# 삭제 요청마다 외래 키 검사가 전체 행을 훑지 않게 한다.
INDEXES = [
    ("submissions", "candidate_id"),
    ("candidates", "group_id"),
    ("document_revisions", "registration_id"),
]


def upgrade():
    op.add_column("deleted_document_ids", sa.Column("reason", sa.String()))
    for table, column in INDEXES:
        op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    for table, column in reversed(INDEXES):
        op.drop_index(f"ix_{table}_{column}", table_name=table)
    op.drop_column("deleted_document_ids", "reason")
