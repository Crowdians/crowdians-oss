import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"


def upgrade():
    op.add_column(
        "users",
        sa.Column("plan", sa.String(), nullable=False, server_default="free"),
    )
    op.create_check_constraint(
        "users_plan_check", "users", "plan IN ('free','personal')"
    )
    op.add_column("documents", sa.Column("restore_until", sa.DateTime(timezone=True)))
    # 이미 삭제된 문서는 삭제 당시 안내한 30일을 지킨다.
    op.execute(
        "UPDATE documents SET restore_until = deleted_at + interval '30 days' "
        "WHERE deleted_at IS NOT NULL"
    )


def downgrade():
    op.drop_column("documents", "restore_until")
    op.drop_constraint("users_plan_check", "users")
    op.drop_column("users", "plan")
