"""Normalize known occupation and interest labels, retaining custom tags."""

import json

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"

OCCUPATION_CODES = {
    "창업 준비 중": "aspiring_founder",
    "프론트엔드 개발": "frontend_dev",
    "백엔드 개발": "backend_dev",
    "창업": "founder",
    "프리랜서": "freelancer",
    "디자인": "design",
    "기획": "planning",
    "마케팅": "marketing",
    "데이터 분석": "data_analysis",
    "크리에이터": "creator",
    "학생": "student",
    "기타": "other",
}
INTEREST_CODES = {
    "AI": "ai",
    "개발 도구": "dev_tools",
    "SaaS": "saas",
    "아이디어": "ideas",
    "창업": "startup",
    "디자인": "design",
    "교육": "education",
    "마케팅": "marketing",
    "금융": "finance",
    "영상": "video",
    "이미지": "image",
    "헬스케어": "healthcare",
    "커머스": "commerce",
    "콘텐츠": "content",
    "소셜": "social",
    "하드웨어": "hardware",
    "뉴스": "news",
    "스포츠": "sports",
    "창작": "creation",
    "예술": "art",
}


def _convert(column, mapping):
    # Only the two fixed column names below are interpolated.
    statement = sa.text(f"""
        WITH normalized AS (
            SELECT u.id, COALESCE(CAST(:mapping AS jsonb) ->> tag, tag) AS value,
                   min(position) AS first_position
            FROM users u
            CROSS JOIN LATERAL jsonb_array_elements_text(
                CASE WHEN jsonb_typeof(u.{column}) = 'array' THEN u.{column} ELSE '[]'::jsonb END
            ) WITH ORDINALITY AS tags(tag, position)
            GROUP BY u.id, 2
        ), converted AS (
            SELECT id, jsonb_agg(value ORDER BY first_position) AS values_json
            FROM normalized GROUP BY id
        )
        UPDATE users u SET {column} = c.values_json
        FROM converted c WHERE u.id = c.id AND u.{column} IS DISTINCT FROM c.values_json
    """)
    op.execute(
        statement.bindparams(
            sa.bindparam("mapping", value=json.dumps(mapping, ensure_ascii=False))
        )
    )


def upgrade():
    _convert("occupations", OCCUPATION_CODES)
    _convert("interests", INTEREST_CODES)


def downgrade():
    _convert("occupations", {code: label for label, code in OCCUPATION_CODES.items()})
    _convert("interests", {code: label for label, code in INTEREST_CODES.items()})
