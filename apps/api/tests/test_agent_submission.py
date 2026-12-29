from datetime import UTC, datetime
from uuid import uuid4

import pytest
from pydantic import ValidationError

from crowdians_api.presentation.contracts import SubmissionInput


def test_antigravity_submission_keeps_known_agent_boundary():
    head = uuid4()
    payload = {
        "agent": "antigravity",
        "document_id": uuid4(),
        "head_id": head,
        "base_head_id": None,
        "revisions": [
            {
                "id": head,
                "parent_id": None,
                "saved_at": datetime.now(UTC),
                "title": "Decision",
                "markdown": "Summary",
            }
        ],
    }
    assert SubmissionInput.model_validate(payload).agent == "antigravity"
    for value in ("codex", "claude-code", "unknown", "human"):
        assert (
            SubmissionInput.model_validate({**payload, "agent": value}).agent == value
        )
    with pytest.raises(ValidationError):
        SubmissionInput.model_validate({**payload, "agent": "instance-01"})
