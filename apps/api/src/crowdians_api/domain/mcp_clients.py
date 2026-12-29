"""Pinned clients retain their own callback rules alongside validated CIMD clients."""

import re
from typing import Literal

AppKey = Literal["claude", "codex", "antigravity", "grok-bot", "muse", "muse-code"]
APP_KEYS: dict[str, AppKey] = {
    "crowdians-claude": "claude",
    "https://chatgpt.com/oauth/codex/client.json": "codex",
    "https://antigravity.google/oauth/client-metadata.json": "antigravity",
    "https://cursor.com/oauth/mcp-client.json": "grok-bot",
    "crowdians-muse": "muse",
    "crowdians-muse-code": "muse-code",
}


def allowed_callback(client_id: str, registered: list[str], uri: str) -> bool:
    app = APP_KEYS.get(client_id)
    if not app:
        return False
    if app in ("codex", "muse-code"):
        match = re.fullmatch(
            r"http://127[.]0[.]0[.]1(?::([1-9][0-9]{0,4}))?/callback", uri
        )
        return bool(
            match
            and int(match[1] or 80) <= 65535
            and "http://127.0.0.1/callback" in registered
        )
    return uri in registered
