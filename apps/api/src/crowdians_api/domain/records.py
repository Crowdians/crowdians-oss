import json
from enum import StrEnum
from hashlib import sha256

MAX_REVISION_LINKS = 100


class Agent(StrEnum):
    CLAUDE_CODE = "claude-code"
    CODEX = "codex"
    ANTIGRAVITY = "antigravity"
    HUMAN = "human"
    UNKNOWN = "unknown"

    @classmethod
    def stored(cls, value):
        return cls(value) if value in cls else cls.UNKNOWN


class OriginProvider(StrEnum):
    CLAUDE = "claude"
    CODEX = "codex"
    CHATGPT = "chatgpt"
    GEMINI = "gemini"
    CURSOR = "cursor"
    ANTIGRAVITY = "antigravity"
    HUMAN = "human"
    UNKNOWN = "unknown"


class DocumentType(StrEnum):
    PROBLEM = "problem"
    QUESTION = "question"
    EVIDENCE = "evidence"
    PROPOSAL = "proposal"
    DECISION = "decision"
    RESULT = "result"


def content_digest(payload: dict) -> bytes:
    return sha256(
        json.dumps(
            payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
    ).digest()
