"""Single-slot Unix socket supervisor. Only the per-upload child parses images."""

import asyncio
import os
import sys
from contextlib import suppress
from functools import partial
from pathlib import Path

from crowdians_api.infrastructure.image_protocol import (
    MAX_UPLOAD,
    REQUEST,
    ImageWorkerUnavailable,
    read_response,
    socket_path,
)

JOB_TIMEOUT = 8
ROOT = Path(__file__).resolve().parents[1]


async def _exchange(process, header, content):
    process.stdin.write(header)
    process.stdin.write(content)
    await process.stdin.drain()
    process.stdin.close()
    response = await read_response(process.stdout)
    if await process.wait() != 0:
        raise ImageWorkerUnavailable
    return response


async def _convert(reader, header, content):
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-B",
        "-m",
        "image_worker.decode",
        cwd=ROOT,
        env={"PYTHONPATH": str(ROOT / "src")},
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        close_fds=True,
    )
    result = asyncio.create_task(_exchange(process, header, content))
    disconnected = asyncio.create_task(reader.read(1))
    try:
        done, _ = await asyncio.wait(
            (result, disconnected), return_when=asyncio.FIRST_COMPLETED
        )
        if disconnected in done:
            # An early EOF or any extra input invalidates this one-use connection.
            raise ImageWorkerUnavailable
        return result.result()
    finally:
        for task in (result, disconnected):
            task.cancel()
        if process.returncode is None:
            with suppress(ProcessLookupError):
                process.kill()
        await asyncio.gather(result, disconnected, return_exceptions=True)
        # A full stdout pipe can otherwise prevent wait() from completing.
        while await process.stdout.read(65536):
            pass
        await process.wait()


async def handle(slot, reader, writer):
    try:
        async with asyncio.timeout(JOB_TIMEOUT):
            header = await reader.readexactly(REQUEST.size)
            kind, length = REQUEST.unpack(header)
            if kind not in (b"P", b"J", b"W") or not 1 <= length <= MAX_UPLOAD:
                return
            # The API may have handed off the next request while a cancelled
            # child is being reaped. Wait for it within the same deadline.
            async with slot:
                content = await reader.readexactly(length)
                response, pixels = await _convert(reader, header, content)
            writer.write(response)
            # Invalid images have a header only. Never queue an empty buffer.
            if pixels:
                writer.write(pixels)
            await writer.drain()
    except (OSError, asyncio.IncompleteReadError, ImageWorkerUnavailable):
        # An empty response is an availability failure, never a valid upload.
        pass
    finally:
        writer.close()


async def serve():
    path = Path(socket_path())
    if path.is_socket():
        path.unlink()
    os.umask(0o177)
    handler = partial(handle, asyncio.Lock())
    async with await asyncio.start_unix_server(handler, path, backlog=1) as server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(serve())
