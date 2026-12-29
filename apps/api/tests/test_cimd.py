import asyncio
import socket
import threading

import pytest

from crowdians_api.infrastructure import cimd


@pytest.mark.parametrize(
    "url",
    [
        "http://bot.example/client",
        "https://127.0.0.1/client",
        "https://bot.example/",
        "https://bot.example:8080/client",
        "https://user@bot.example/client",
        "https://bot.example/client#fragment",
        "https://bot.example/%2e%2e/client",
    ],
)
def test_invalid_address(url):
    with pytest.raises(ValueError):
        cimd.public_host(url)


def test_mixed_dns_answers(monkeypatch):
    async def run():
        def dns(*args, **kwargs):
            return [(0, 0, 0, "", (ip, 443)) for ip in ["8.8.8.8", "127.0.0.1"]]

        monkeypatch.setattr(socket, "getaddrinfo", dns)
        with pytest.raises(ValueError):
            await cimd.resolve("bot.example")

    asyncio.run(run())


def test_pinned_fetch(monkeypatch):
    import httpx

    async def resolve(host):
        assert host == "bot.example"
        return "8.8.8.8"

    async def handle(request):
        assert request.url.host == "8.8.8.8"
        assert (
            request.extensions["sni_hostname"]
            == request.headers["host"]
            == "bot.example"
        )
        return httpx.Response(
            200,
            headers={"content-type": "application/json"},
            stream=httpx.ByteStream(b"{}"),
        )

    client = httpx.AsyncClient
    monkeypatch.setattr(cimd, "resolve", resolve)
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: client(transport=httpx.MockTransport(handle), **kw),
    )
    assert asyncio.run(cimd.fetch("https://bot.example/client", "bot.example")) == b"{}"


@pytest.mark.parametrize("port", ["", ":1", ":65535", ":0", ":65536", ":080"])
def test_loopback(port):
    valid = port in ("", ":1", ":65535")
    assert bool(cimd.loopback_path("http://127.0.0.1" + port + "/finish")) == valid


@pytest.mark.parametrize(
    "uri",
    [
        "http://localhost/callback",
        "http://127.0.0.1/",
        "http://127.0.0.1/a/../return",
        "http://127.0.0.1/cb?query",
        "http://127.0.0.1/cb#part",
    ],
)
def test_invalid_loopback(uri):
    assert not cimd.loopback_path(uri)


@pytest.mark.parametrize(
    "size,status", [(32768, 200), (32769, 200), (1, 302), (1, 503), (1, 429)]
)
def test_fetch_limits(monkeypatch, size, status):
    import httpx

    async def resolve(host):
        return "8.8.8.8"

    async def handle(request):
        return httpx.Response(
            status,
            headers={
                "content-type": "application/json",
                "location": "https://else.example/x",
            },
            stream=httpx.ByteStream(b"x" * size),
        )

    client = httpx.AsyncClient
    monkeypatch.setattr(cimd, "resolve", resolve)
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: client(transport=httpx.MockTransport(handle), **kw),
    )
    fetch = cimd.fetch("https://bot.example/a", "bot.example")
    if status in (503, 429):
        with pytest.raises(cimd.MetadataUnavailable):
            asyncio.run(fetch)
    elif size == 32768:
        assert len(asyncio.run(fetch)) == size
    else:
        with pytest.raises(ValueError):
            asyncio.run(fetch)


def test_dns_deadline_and_capacity(monkeypatch):
    async def run():
        release = threading.Event()
        slots = asyncio.Semaphore(1)
        monkeypatch.setattr(cimd, "_dns_slots", slots)
        workers = []

        def slow(*args, **kwargs):
            workers.append(threading.current_thread().name)
            release.wait(6)
            return []

        monkeypatch.setattr(socket, "getaddrinfo", slow)
        now = asyncio.get_running_loop().time
        start = now()
        try:
            with pytest.raises(cimd.MetadataUnavailable):
                await cimd.callbacks(
                    "https://bot.example/id", "https://bot.example/return"
                )
            assert 2.9 < now() - start < 5
            assert workers[0].startswith("cimd-dns")
            assert slots.locked()
            with pytest.raises(cimd.MetadataUnavailable):
                await cimd.resolve("bot.example")
        finally:
            release.set()
        await asyncio.wait_for(slots.acquire(), 1)

    asyncio.run(run())


def test_temporary_lookup_failures(monkeypatch):
    def offline(*args, **kwargs):
        raise socket.gaierror

    monkeypatch.setattr(socket, "getaddrinfo", offline)
    for limit in (0, 1):
        monkeypatch.setattr(cimd, "_fetch_slots", asyncio.Semaphore(limit))
        with pytest.raises(cimd.MetadataUnavailable):
            asyncio.run(
                cimd.callbacks("https://bot.example/id", "https://bot.example/return")
            )
