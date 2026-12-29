"""Register Pickle as an MCP device client without a redirect URI."""

from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO authorization_clients (id, kind, name, redirect_uris)
        VALUES ('crowdians-pickle', 'mcp', 'Pickle', '[]')
        ON CONFLICT (id) DO NOTHING
    """)


def downgrade():
    op.execute("DELETE FROM device_approvals WHERE client_id = 'crowdians-pickle'")
    op.execute("""
        UPDATE client_grants SET revoked_at = coalesce(revoked_at, now())
        WHERE client_id = 'crowdians-pickle'
    """)
    # Revoked account and selected grants still require their client ID.
    op.execute("""
        DELETE FROM authorization_clients WHERE id = 'crowdians-pickle'
        AND NOT EXISTS (SELECT 1 FROM client_grants WHERE client_id = 'crowdians-pickle')
    """)
