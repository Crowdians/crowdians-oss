import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"


def upgrade():
    op.add_column(
        "candidates",
        sa.Column(
            "decision_attempts", sa.Integer(), nullable=False, server_default="0"
        ),
    )
    op.add_column(
        "candidates", sa.Column("decision_attempted_at", sa.DateTime(timezone=True))
    )
    op.execute("""
        UPDATE candidates SET probabilities = NULL
        WHERE probabilities IS NOT NULL
          AND (decision_model IS NULL OR probabilities = 'null'::jsonb)
    """)


def downgrade():
    op.drop_column("candidates", "decision_attempted_at")
    op.drop_column("candidates", "decision_attempts")
