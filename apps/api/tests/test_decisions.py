import asyncio
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from crowdians_api.infrastructure import decisions

SCORES = {
    "problem": 0.02,
    "question": 0.02,
    "evidence": 0.04,
    "proposal": 0.48,
    "decision": 0.44,
    "result": 0.0,
}


def decide(monkeypatch, **answer):
    body = {
        "model": "fake-v1",
        "answers": {
            "category": {
                "type": "choice",
                "choice": "proposal",
                "probabilities": SCORES,
                **answer,
            }
        },
    }
    transport = httpx.MockTransport(lambda _: httpx.Response(200, json=body))
    client = httpx.AsyncClient
    monkeypatch.setattr(
        decisions.httpx,
        "AsyncClient",
        lambda **options: client(transport=transport, **options),
    )
    settings = SimpleNamespace(
        openrouter_api_key=SecretStr("fake"), openrouter_decision_model="fake"
    )
    return asyncio.run(decisions.OpenRouterDecisions(settings).decide("제목", "본문"))


@pytest.mark.parametrize("choice", ["proposal", "decision"])
def test_keeps_model_choice(monkeypatch, choice):
    result = decide(monkeypatch, choice=choice)
    assert (result.choice, result.probabilities) == (choice, SCORES)


@pytest.mark.parametrize(
    "answer",
    [
        {"choice": "unknown"},
        {"type": "text"},
        {"probabilities": {"proposal": 1.0}},
        {"probabilities": {**SCORES, "result": 0.5}},
        {"probabilities": {**SCORES, "result": -0.1}},
    ],
)
def test_rejects_invalid_answer(monkeypatch, answer):
    with pytest.raises(ValueError, match="Invalid decision"):
        decide(monkeypatch, **answer)
