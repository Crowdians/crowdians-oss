"""Validate the upload envelope and encode bounded, uncompressed pixels only."""

import asyncio
import zlib
from pathlib import PurePath
from struct import pack

from .image_protocol import (
    INVALID,
    MAX_UPLOAD,
    PNG,
    REQUEST,
    RESPONSE,
    ImageWorkerUnavailable,
    InvalidProfileImage,
    image_format,
    read_response,
    socket_path,
)

_EXTENSIONS = {".png": b"P", ".jpg": b"J", ".jpeg": b"J", ".webp": b"W"}
_WORKER_TIMEOUT = 10


def _chunk(kind: bytes, data: bytes) -> bytes:
    payload = kind + data
    return pack("!I", len(data)) + payload + pack("!I", zlib.crc32(payload))


def _encode_png(width: int, height: int, pixels: bytes) -> bytes:
    # Non-interlaced RGBA8. Filter 0 for every row. No upload chunks are copied.
    header = pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    stride = width * 4
    rows = b"".join(
        b"\0" + pixels[start : start + stride]
        for start in range(0, len(pixels), stride)
    )
    return (
        PNG
        + _chunk(b"IHDR", header)
        + _chunk(b"IDAT", zlib.compress(rows))
        + _chunk(b"IEND", b"")
    )


async def profile_png(content: bytes, filename: str | None) -> bytes:
    kind = image_format(content)
    if (
        len(content) > MAX_UPLOAD
        or _EXTENSIONS.get(PurePath(filename or "").suffix.lower()) != kind
    ):
        raise InvalidProfileImage

    try:
        async with asyncio.timeout(_WORKER_TIMEOUT):
            reader, writer = await asyncio.open_unix_connection(socket_path())
            try:
                writer.write(REQUEST.pack(kind, len(content)))
                writer.write(content)
                await writer.drain()
                header, pixels = await read_response(reader)
            finally:
                # A disconnected client tells the supervisor to cancel this job.
                writer.transport.abort()
    except (OSError, asyncio.IncompleteReadError) as exc:
        raise ImageWorkerUnavailable from exc
    if header == INVALID:
        raise InvalidProfileImage
    return await asyncio.to_thread(_encode_png, *RESPONSE.unpack(header), pixels)
