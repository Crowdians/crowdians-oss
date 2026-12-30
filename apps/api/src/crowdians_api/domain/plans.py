from datetime import timedelta
from typing import Literal

Plan = Literal["free", "personal"]
PLANS: tuple[Plan, ...] = ("free", "personal")

# D-115: 사용자가 삭제한 문서의 복원 기간.
DOCUMENT_RESTORE_PERIOD: dict[Plan, timedelta] = {
    "free": timedelta(days=7),
    "personal": timedelta(days=30),
}


def document_restore_period(plan: str) -> timedelta:
    return DOCUMENT_RESTORE_PERIOD.get(plan, DOCUMENT_RESTORE_PERIOD["free"])


STORAGE_LIMIT_BYTES: dict[Plan, int] = {"free": 100_000_000, "personal": 5_000_000_000}
RECORD_ESTIMATE_BYTES = 20_000
# 용량에 세지 않는 커밋과 링크만 가득한 짧은 수정본으로 한도를 피하지 못하게 한다.
MIN_REVISION_BYTES = 1_000

# Free-beta observations only. These thresholds never authorize or block a write.
TRIAL_DOCUMENT_LIMIT = 300
TRIAL_HISTORY_LIMIT = 3
LAUNCH_CONSENT_VERSION = "personal-launch-v1"
DOCUMENT_MILESTONES = (10, 30, 50, TRIAL_DOCUMENT_LIMIT)


def crossed_milestones(current: int, added: int) -> list[int]:
    return [n for n in DOCUMENT_MILESTONES if current - added < n <= current]


def over_limit_count(current: int, added: int) -> int:
    return min(added, max(0, current - TRIAL_DOCUMENT_LIMIT))
