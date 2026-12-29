"""Register the public Muse connector separately from Muse Code."""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO authorization_clients (id, kind, name, redirect_uris)
        VALUES ('crowdians-muse', 'mcp', 'Muse',
                '["https://muse.ai/api/hatch/oauth/callback",
                  "https://agent.meta.ai/api/hatch/oauth/callback"]')
        ON CONFLICT (id) DO UPDATE SET redirect_uris = EXCLUDED.redirect_uris
    """)


def downgrade():
    op.execute("DELETE FROM oauth_requests WHERE client_id = 'crowdians-muse'")
    op.execute("""
        UPDATE client_grants SET revoked_at = coalesce(revoked_at, now())
        WHERE client_id = 'crowdians-muse'
    """)
    # Account and selected grants require a client ID even after revocation.
    op.execute("""
        UPDATE authorization_clients SET redirect_uris = '[]' WHERE id = 'crowdians-muse'
    """)
    op.execute("""
        DELETE FROM authorization_clients WHERE id = 'crowdians-muse'
        AND NOT EXISTS (SELECT 1 FROM client_grants WHERE client_id = 'crowdians-muse')
    """)
