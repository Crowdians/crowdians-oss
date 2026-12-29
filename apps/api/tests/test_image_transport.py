"""Bounded raw pixels, worker errors, and per-request child lifetime."""

import asyncio
import os
from pathlib import Path

import pytest

from crowdians_api.infrastructure import profile_images
from crowdians_api.infrastructure.image_protocol import (
    INVALID,
    PNG,
    REQUEST,
    RESPONSE,
    ImageWorkerUnavailable,
    InvalidProfileImage,
    read_response,
)
from crowdians_api.presentation.onboarding import _while_connected


@pytest.mark.parametrize(
    "reply",
    [
        b"",
        b"\0\x01",
        RESPONSE.pack(513, 1),
        RESPONSE.pack(1, 0),
        RESPONSE.pack(1, 1) + b"123",
        RESPONSE.pack(1, 1) + b"12345",
        INVALID + b"extra",
    ],
)
def test_worker_protocol_rejects_bad_dimensions_or_length(reply):
    async def run():
        reader = asyncio.StreamReader()
        reader.feed_data(reply)
        reader.feed_eof()
        with pytest.raises((ImageWorkerUnavailable, asyncio.IncompleteReadError)):
            await read_response(reader)

    asyncio.run(run())


@pytest.mark.parametrize("timeout", [True, False])
def test_socket_sends_only_format_and_data_and_closes_on_failure(monkeypatch, timeout):
    content = PNG + b"example"
    written = bytearray()
    closed = []

    class Writer:
        transport = None

        def write(self, data):
            written.extend(data)

        async def drain(self):
            pass

        def abort(self):
            closed.append(True)

    async def connect(_):
        reader = asyncio.StreamReader()
        if not timeout:
            reader.feed_data(INVALID)
            reader.feed_eof()
        writer = Writer()
        writer.transport = writer
        return reader, writer

    monkeypatch.setattr(asyncio, "open_unix_connection", connect)
    monkeypatch.setattr(profile_images, "_WORKER_TIMEOUT", 0.05)
    with pytest.raises(ImageWorkerUnavailable if timeout else InvalidProfileImage):
        asyncio.run(profile_images.profile_png(content, "private_name.png"))
    assert written == REQUEST.pack(b"P", len(content)) + content
    assert closed == [True]


def test_client_disconnect_cancels_its_pending_job():
    events = []

    class Request:
        async def receive(self):
            await asyncio.sleep(0)
            return {"type": "http.disconnect"}

    async def blocked():
        try:
            await asyncio.Event().wait()
        finally:
            events.append("cancelled")

    with pytest.raises(ImageWorkerUnavailable):
        asyncio.run(_while_connected(Request(), blocked()))
    assert events == ["cancelled"]


@pytest.mark.parametrize("reason", ["disconnect", "timeout", "exit"])
def test_supervisor_reaps_child_on_failure(tmp_path, monkeypatch, reason):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1]))
    from image_worker import __main__ as supervisor

    monkeypatch.setattr(supervisor, "ROOT", tmp_path)
    runner = tmp_path / "image_worker"
    runner.mkdir()
    script = (
        "import os, pathlib, time\npathlib.Path('pid').write_text(str(os.getpid()))\n"
    )
    script += "raise SystemExit(2)" if reason == "exit" else "time.sleep(30)"
    (runner / "decode.py").write_text(script)
    marker = tmp_path / "pid"

    async def run():
        reader = asyncio.StreamReader()
        job = asyncio.create_task(supervisor._convert(reader, b"header", b"input"))
        async with asyncio.timeout(5):
            while not (marker.exists() and marker.stat().st_size):
                await asyncio.sleep(0.01)
            if reason == "disconnect":
                reader.feed_eof()
                with pytest.raises(ImageWorkerUnavailable):
                    await job
            elif reason == "timeout":
                with pytest.raises(TimeoutError):
                    await asyncio.wait_for(job, timeout=0.05)
            else:
                with pytest.raises(asyncio.IncompleteReadError):
                    await job

    asyncio.run(run())
    with pytest.raises(ProcessLookupError):
        os.kill(int(marker.read_text()), 0)
