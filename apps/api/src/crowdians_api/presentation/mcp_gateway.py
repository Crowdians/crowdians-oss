import hmac
import time
from ipaddress import ip_address

from fastapi import HTTPException, Request


def source_ip(request: Request, key: str, pinned: bool) -> str:
    fields = [
        request.headers.getlist("x-mcp-" + name) for name in ("ip", "time", "signature")
    ]
    if not any(fields) and pinned and request.client:
        return request.client.host
    if any(len(values) != 1 for values in fields):
        raise HTTPException(400, "invalid_request")
    ip, timestamp, signature = (values[0] for values in fields)
    try:
        address = ip_address(ip)
        if (
            len(timestamp) > 10
            or not timestamp.isascii()
            or not timestamp.isdecimal()
            or abs(time.time() - int(timestamp)) > 30
        ):
            raise ValueError
        query = request.scope["query_string"].decode("ascii")
        target = request.url.path + ("?" + query if query else "")
        message = (
            f"crowdians:mcp:oauth-ip:v1\n{timestamp}\n{ip}\n{request.method}\n{target}"
        )
        expected = hmac.digest(key.encode(), message.encode("ascii"), "sha256").hex()
        if not signature.isascii() or not hmac.compare_digest(expected, signature):
            raise ValueError
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    return str(address)
