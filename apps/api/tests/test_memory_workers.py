import asyncio
import threading
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest
from fastapi import HTTPException

from crowdians_api.infrastructure.image_protocol import (
    REQUEST,
    RESPONSE,
    ImageWorkerUnavailable,
    read_response,
)
from crowdians_api.presentation import email_auth, onboarding


def test_password_work_is_bounded_after_cancellation():
    limit = 2
    release = threading.Event()
    lock = threading.Lock()
    started = 0
    full = threading.Event()
    excess = threading.Event()

    def hold(value):
        nonlocal started
        with lock:
            started += 1
            if started == limit:
                full.set()
            if started > limit:
                excess.set()
        assert release.wait(5)
        return value

    async def submit():
        return await email_auth.password_work(hold, b"fixture")

    async def check():
        tasks = [asyncio.create_task(submit()) for _ in range(limit)]
        try:
            assert await asyncio.to_thread(full.wait, 2)
            tasks[0].cancel()
            with pytest.raises(asyncio.CancelledError):
                await tasks[0]
            tasks.append(asyncio.create_task(submit()))
            assert not await asyncio.to_thread(excess.wait, 0.1)
        finally:
            release.set()
            await asyncio.gather(*tasks, return_exceptions=True)
        assert all(t.result() == b"fixture" for t in tasks[1:])

    asyncio.run(check())


def test_next_photo_waits_for_cancelled_child_cleanup(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1]))
    from image_worker import __main__ as supervisor

    async def run(path):
        slot = asyncio.Lock()
        started = asyncio.Event()
        cleaning = asyncio.Event()
        release = asyncio.Event()
        second_connected = asyncio.Event()
        order = []

        async def convert(reader, header, content):
            if content == b"a":
                started.set()
                assert await reader.read(1) == b""
                cleaning.set()
                await release.wait()
                order.append("reaped")
                raise ImageWorkerUnavailable
            order.append("converted")
            return RESPONSE.pack(1, 1), b"rgba"

        async def handle(reader, writer):
            if cleaning.is_set():
                second_connected.set()
            await supervisor.handle(slot, reader, writer)

        monkeypatch.setattr(supervisor, "_convert", convert)
        async with await asyncio.start_unix_server(handle, path):
            async with asyncio.timeout(3):
                _, first = await asyncio.open_unix_connection(path)
                first.write(REQUEST.pack(b"P", 1) + b"a")
                await started.wait()
                first.close()
                await cleaning.wait()
                reader, second = await asyncio.open_unix_connection(path)
                try:
                    second.write(REQUEST.pack(b"P", 1) + b"b")
                    await second_connected.wait()
                    assert slot.locked()
                    release.set()
                    assert await read_response(reader) == (RESPONSE.pack(1, 1), b"rgba")
                    assert order == ["reaped", "converted"]
                finally:
                    second.close()

    with TemporaryDirectory(dir="/tmp") as directory:
        asyncio.run(run(Path(directory) / "worker.sock"))


def test_api_allows_one_conversion_and_two_waiters(monkeypatch):
    async def run():
        started = []
        release = asyncio.Event()

        async def convert(file):
            started.append(file)
            await release.wait()
            raise HTTPException(415, "invalid_image")

        class Connected:
            def __init__(self):
                self.ready = asyncio.Event()

            async def receive(self):
                self.ready.set()
                await asyncio.Event().wait()

        monkeypatch.setattr(onboarding, "normalize_upload", convert)
        router = onboarding.onboarding_router(lambda: None, lambda: None)
        upload = next(
            r.endpoint
            for r in router.routes
            if r.path.endswith("/profile/image") and "POST" in r.methods
        )
        waiting = []
        async with asyncio.timeout(3):
            for index in range(3):
                request = Connected()
                waiting.append(asyncio.create_task(upload(request, index)))
                await request.ready.wait()
            assert started == [0]
            with pytest.raises(HTTPException) as error:
                await upload(Connected(), 3)
            assert error.value.status_code == 503
            release.set()
            for task in waiting:
                with pytest.raises(HTTPException) as error:
                    await task
                assert error.value.status_code == 415
            assert started == [0, 1, 2]

    asyncio.run(run())
