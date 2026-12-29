"""Allow multiple GitHub repositories without replacing existing bindings."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"

table = "github_repositories"
single = "github_repositories_repository_id_key"
multiple = "uq_github_repository_full_name"


def upgrade() -> None:
    op.create_index(
        multiple, table, ["repository_id", sa.text("lower(full_name)")], unique=True
    )
    op.drop_constraint(single, table, type_="unique")


def downgrade() -> None:
    # Fail atomically if any workspace still has multiple bindings.
    op.create_unique_constraint(single, table, ["repository_id"])
    op.drop_index(multiple, table_name=table)
