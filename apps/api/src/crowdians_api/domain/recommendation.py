from decimal import Decimal
from typing import Literal, NamedTuple

from .records import DocumentType

# D-109: 최고 확률과의 차이가 TIE 이하인 유형이 여럿이면 이 순서로 하나를 고른다.
PRIORITY = (
    DocumentType.DECISION,
    DocumentType.RESULT,
    DocumentType.PROPOSAL,
    DocumentType.QUESTION,
    DocumentType.PROBLEM,
    DocumentType.EVIDENCE,
)
TIE = Decimal("0.005")
LOW = Decimal("0.40")

DecisionWarning = Literal["low", "tie"]


class TypeSuggestion(NamedTuple):
    choice: DocumentType | None
    warning: DecisionWarning | None


def recommend(probabilities: dict[str, float] | None) -> TypeSuggestion:
    # 부동소수점 오차로 경계값 판정이 흔들리지 않게 소수점 6자리로 맞춘다.
    scores = {
        kind: Decimal(str(round(probabilities[kind], 6)))
        for kind in PRIORITY
        if probabilities and probabilities.get(kind)
    }
    if not scores:
        return TypeSuggestion(None, None)
    highest = max(scores.values())
    tied = [kind for kind, score in scores.items() if highest - score <= TIE]
    if highest < LOW:
        return TypeSuggestion(tied[0], "low")
    return TypeSuggestion(tied[0], "tie" if len(tied) > 1 else None)
