from typing import Literal

Occupation = Literal[
    "aspiring_founder",
    "frontend_dev",
    "backend_dev",
    "founder",
    "freelancer",
    "design",
    "planning",
    "marketing",
    "data_analysis",
    "creator",
    "student",
    "other",
]
SuggestedInterest = Literal[
    "ai",
    "dev_tools",
    "saas",
    "ideas",
    "startup",
    "design",
    "education",
    "marketing",
    "finance",
    "video",
    "image",
    "healthcare",
    "commerce",
    "content",
    "social",
    "hardware",
    "news",
    "sports",
    "creation",
    "art",
]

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


def occupation_codes(values):
    if not isinstance(values, list):
        return values
    return [
        OCCUPATION_CODES.get(value, value) if isinstance(value, str) else value
        for value in values
    ]


def interest_codes(values: list[str]) -> list[str]:
    return list(dict.fromkeys(INTEREST_CODES.get(value, value) for value in values))
