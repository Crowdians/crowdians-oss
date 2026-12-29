import json
from functools import cache
from hashlib import sha256
from pathlib import Path

_TABLE = Path(__file__).with_name("common_passwords.bin")
_MANIFEST = _TABLE.with_suffix(".json")


class BlocklistUnavailable(Exception):
    pass


@cache
def common_passwords() -> frozenset[bytes]:
    # Cache only the public rejection set. Never cache submitted passwords.
    try:
        manifest = json.loads(_MANIFEST.read_bytes())
        data = _TABLE.read_bytes()
    except (OSError, ValueError) as error:
        raise BlocklistUnavailable from error
    if (
        not isinstance(manifest, dict)
        or sha256(data).hexdigest() != manifest.get("table_sha256")
        or len(data) % 32
        or len(data) // 32 != manifest.get("entries")
        or not isinstance(manifest.get("eligible"), int)
        or not 3000 <= manifest["eligible"] <= manifest["entries"]
    ):
        raise BlocklistUnavailable
    return frozenset(data[i : i + 32] for i in range(0, len(data), 32))
