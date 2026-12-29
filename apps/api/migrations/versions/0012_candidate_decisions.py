import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"


def upgrade():
    op.add_column("candidates", sa.Column("decision_choice", sa.String()))
    op.add_column("candidates", sa.Column("decision_model", sa.String()))
    op.add_column("candidates", sa.Column("decision_at", sa.DateTime(timezone=True)))
    op.add_column("candidates", sa.Column("decision_truncated", sa.Boolean()))


def downgrade():
    for name in (
        "decision_truncated",
        "decision_at",
        "decision_model",
        "decision_choice",
    ):
        op.drop_column("candidates", name)
