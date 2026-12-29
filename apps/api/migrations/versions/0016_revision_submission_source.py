import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"


def upgrade():
    op.add_column("document_revisions", sa.Column("submission_source", sa.String()))
    # 후보는 재제출 시 갱신된다. 과거 수정본에 현재 후보의 출처를 추정해 넣지 않는다.
    op.execute(
        """
        UPDATE document_revisions AS r
        SET submission_source = c.source
        FROM candidates AS c
        WHERE r.id = c.pending_head_id AND r.document_id = c.document_id
          AND c.source IN ('cli', 'mcp')
        """
    )


def downgrade():
    op.drop_column("document_revisions", "submission_source")
