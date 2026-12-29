import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0015"
down_revision = "0014"


def upgrade():
    for table in ("client_grants", "device_approvals", "oauth_requests"):
        op.add_column(
            table,
            sa.Column(
                "repository_scope",
                sa.String(),
                nullable=False,
                server_default="repository",
            ),
        )
        if table != "client_grants":
            op.add_column(
                table,
                sa.Column(
                    "repository_ids", JSONB(), nullable=False, server_default="[]"
                ),
            )
    op.alter_column("client_grants", "repository_id", nullable=True)
    op.create_check_constraint(
        "grant_repository_scope",
        "client_grants",
        "(repository_scope = 'repository' AND repository_id IS NOT NULL) OR "
        "(repository_scope IN ('account','selected') AND repository_id IS NULL AND client_id IS NOT NULL)",
    )
    op.create_table(
        "grant_repositories",
        sa.Column(
            "grant_id",
            sa.UUID,
            sa.ForeignKey("client_grants.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "repository_id",
            sa.UUID,
            sa.ForeignKey("repositories.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )


def downgrade():
    # Never convert a broad credential into an arbitrary legacy binding.
    op.execute("DELETE FROM client_grants WHERE repository_id IS NULL")
    op.drop_table("grant_repositories")
    op.drop_constraint("grant_repository_scope", "client_grants")
    op.alter_column("client_grants", "repository_id", nullable=False)
    for table in ("client_grants", "device_approvals", "oauth_requests"):
        if table != "client_grants":
            op.execute(f"DELETE FROM {table} WHERE repository_scope != 'repository'")
            op.drop_column(table, "repository_ids")
        op.drop_column(table, "repository_scope")
