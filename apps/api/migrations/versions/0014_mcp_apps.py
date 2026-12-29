import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"

CLIENTS = [
    (
        "https://chatgpt.com/oauth/codex/client.json",
        "Codex",
        "http://127.0.0.1/callback",
    ),
    (
        "https://antigravity.google/oauth/client-metadata.json",
        "Antigravity",
        "https://antigravity.google/oauth-callback",
    ),
    (
        "https://cursor.com/oauth/mcp-client.json",
        "Grok Bot / Cursor",
        "https://www.cursor.com/agents/mcp/oauth/callback",
    ),
    ("crowdians-muse-code", "Muse Code", "http://127.0.0.1/callback"),
]


def upgrade():
    op.add_column("document_revisions", sa.Column("mcp_app_key", sa.String()))
    clients = sa.table(
        "authorization_clients",
        sa.column("id", sa.String()),
        sa.column("kind", sa.String()),
        sa.column("name", sa.String()),
        sa.column("redirect_uris", sa.JSON()),
    )
    op.bulk_insert(
        clients,
        [
            dict(id=key, kind="mcp", name=name, redirect_uris=[uri])
            for key, name, uri in CLIENTS
        ],
    )


def downgrade():
    for key, _, _ in CLIENTS:
        for statement in (
            "DELETE FROM oauth_requests WHERE client_id=:key",
            "UPDATE client_grants SET client_id=NULL, revoked_at=now() WHERE client_id=:key",
            "DELETE FROM authorization_clients WHERE id=:key",
        ):
            op.get_bind().execute(sa.text(statement), {"key": key})
    op.drop_column("document_revisions", "mcp_app_key")
