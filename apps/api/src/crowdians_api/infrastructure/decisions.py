import json
from dataclasses import dataclass

import httpx

CRITERIA = {
    "problem": "현재 겪는 장애, 불편, 충족되지 않은 필요",
    "question": "아직 답하거나 확인해야 하는 의문과 미해결 사항",
    "evidence": "다른 판단을 뒷받침하거나 반박하는 사실, 관찰, 이유, 자료",
    "proposal": "아직 채택하지 않은 개선 방향이나 대안",
    "decision": "채택하거나 합의한 선택, 정책, 방침",
    "result": "실행이나 변경 후 실제로 나타난 성과, 검증 결과",
}


@dataclass(frozen=True)
class Recommendation:
    model: str
    choice: str
    probabilities: dict[str, float]
    truncated: bool


def decision_state(title: str, markdown: str) -> tuple[str, bool]:
    def encode(size):
        return json.dumps(
            {"title": title, "markdown": markdown[:size]}, ensure_ascii=False
        )

    low, high = 0, min(len(markdown), 32768)
    while low < high:
        mid = (low + high + 1) // 2
        if len(encode(mid).encode()) <= 32768:
            low = mid
        else:
            high = mid - 1
    return encode(low), low < len(markdown)


class OpenRouterDecisions:
    def __init__(self, settings):
        self.key = settings.openrouter_api_key
        self.model = settings.openrouter_decision_model

    async def decide(self, title: str, markdown: str) -> Recommendation:
        state, truncated = decision_state(title, markdown)
        async with httpx.AsyncClient(timeout=5) as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/decisions",
                headers={"Authorization": f"Bearer {self.key.get_secret_value()}"},
                json={
                    "model": self.model,
                    "provider": {"data_collection": "deny"},
                    "state": state,
                    "questions": {
                        "category": {
                            "type": "choice",
                            "instructions": "제목과 본문이 전달하려는 중심 판단의 유형을 하나 고르세요. 배경 설명보다 글의 목적을 우선하세요. "
                            "정책·설계를 결정하고 구현했다면 커밋 여부와 관계없이 결정(decision), "
                            "측정·실험·검증 결과가 중심이면 결과(result)를 선택하세요.",
                            "criteria": CRITERIA,
                        }
                    },
                },
            )
            response.raise_for_status()
            data = response.json()
        answer = data["answers"]["category"]
        scores = answer["probabilities"]
        # 모델이 고른 유형은 확률이 가장 높은 유형과 다를 수 있다. 원본으로 보관하고 추천은 확률로 정한다.
        choice = answer["choice"]
        if (
            not isinstance(data["model"], str)
            or not data["model"]
            or answer["type"] != "choice"
            or scores.keys() != CRITERIA.keys()
            or not all(type(v) in (int, float) and 0 <= v <= 1 for v in scores.values())
            or abs(sum(scores.values()) - 1) > 0.001
            or choice not in CRITERIA
        ):
            raise ValueError("Invalid decision")
        return Recommendation(data["model"], choice, scores, truncated)
