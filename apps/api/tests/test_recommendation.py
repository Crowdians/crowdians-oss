import pytest

from crowdians_api.domain.recommendation import recommend


@pytest.mark.parametrize(
    ("probabilities", "expected"),
    [
        (None, (None, None)),
        ({}, (None, None)),
        ({"proposal": 0.83, "decision": 0.17}, ("proposal", None)),
        # 차이가 0.005면 동률, 0.005001이면 아니다.
        ({"proposal": 0.5, "decision": 0.495, "evidence": 0.005}, ("decision", "tie")),
        ({"proposal": 0.5, "decision": 0.494999}, ("proposal", None)),
        # 0.40은 확신이 낮지 않고 0.399999부터 낮다.
        ({"question": 0.4, "problem": 0.3, "result": 0.3}, ("question", None)),
        ({"question": 0.399999, "problem": 0.3, "result": 0.3}, ("question", "low")),
        # 낮은 확신과 동률이 겹치면 순서를 적용하고 낮은 확신으로 알린다.
        ({"evidence": 0.35, "problem": 0.35, "result": 0.3}, ("problem", "low")),
        (
            {"evidence": 0.25, "question": 0.25, "result": 0.25, "proposal": 0.25},
            ("result", "low"),
        ),
    ],
)
def test_recommend(probabilities, expected):
    assert recommend(probabilities) == expected
