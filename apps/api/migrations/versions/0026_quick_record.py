"""Bind opt-in MCP quick recording to one repository per approval and grant."""

import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

TABLES = ("oauth_requests", "device_approvals", "client_grants")


def upgrade():
    for table in TABLES:
        op.add_column(table, sa.Column("quick_record_repository_id", sa.Uuid()))


def downgrade():
    # Never turn a restricted quick-record grant into a broader write grant.
    op.execute("DELETE FROM oauth_requests WHERE quick_record_repository_id IS NOT NULL")
    op.execute("DELETE FROM device_approvals WHERE quick_record_repository_id IS NOT NULL")
    op.execute("""
        UPDATE client_grants SET revoked_at = coalesce(revoked_at, now())
        WHERE quick_record_repository_id IS NOT NULL
    """)
    for table in reversed(TABLES):
        op.drop_column(table, "quick_record_repository_id")
