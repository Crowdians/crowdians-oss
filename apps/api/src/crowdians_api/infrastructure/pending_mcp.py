"""One-shot CIMD requests. Requires a dedicated, non-persistent Redis database."""

import asyncio
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, SecretStr
from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff
from redis.exceptions import RedisError

_CREATE = """
if redis.call('DBSIZE') >= 4096 then return 0 end
return redis.call('SET', KEYS[1], ARGV[1], 'EX', 600, 'NX')
"""
_CONSUME = """
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])
"""


class PendingUnavailable(Exception):
    pass


class PendingRequest(BaseModel):
    client_id: str
    redirect_uri: str
    resource: str
    challenge: str
    state: str
    scopes: list[str]
    expires_at: datetime


class PendingStore:
    def __init__(self, url: SecretStr | None):
        self.url = url
        self.client: Redis | None = None

    async def close(self):
        if self.client:
            await self.client.aclose()

    async def _execute(self, request_id: UUID, script=None, value=None):
        if not self.url:
            raise PendingUnavailable
        key = f"cimd:pending:{request_id}"
        try:
            async with asyncio.timeout(0.5):
                if self.client is None:
                    self.client = Redis.from_url(
                        self.url.get_secret_value(),
                        retry=Retry(NoBackoff(), 0),
                        max_connections=32,
                        socket_connect_timeout=0.4,
                        socket_timeout=0.4,
                        protocol=2,
                    )
                if script:
                    return await self.client.eval(script, 1, key, value)
                return await self.client.get(key)
        except (RedisError, OSError, ValueError) as exc:
            raise PendingUnavailable from exc

    async def save(self, request_id: UUID, request: PendingRequest):
        data = request.model_dump_json().encode()
        if len(data) > 16384 or not await self._execute(request_id, _CREATE, data):
            raise PendingUnavailable

    async def read(self, request_id: UUID):
        return await self._execute(request_id)

    async def consume(self, request_id: UUID, original: bytes):
        return await self._execute(request_id, _CONSUME, original)
