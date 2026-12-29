import re
from collections.abc import Set
from hashlib import sha256
from unicodedata import normalize

# Only the full value can match, so a passphrase may mention the service.
_SERVICE_NAME = re.compile(
    r"[\d\W_]{0,8}(?:crowdians(?:\.com)?|크라우디언스)[\d\W_]{0,8}"
)


def comparison_value(password: str) -> str:
    # This form is for blocklist matching only, never for storage or sign-in.
    return normalize("NFKC", password).strip().casefold()


def password_blocked(password: str, fingerprints: Set[bytes]) -> bool:
    candidate = comparison_value(password)
    return (
        _SERVICE_NAME.fullmatch(candidate) is not None
        or sha256(candidate.encode()).digest() in fingerprints
    )
