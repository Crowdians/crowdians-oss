"""One upload per private socket. Never send filenames, identifiers or metadata back."""

import os
from struct import Struct

MAX_UPLOAD = 5 * 1024 * 1024
MAX_SIDE = 512
MAX_PIXELS = 16_000_000
PNG = b"\x89PNG\r\n\x1a\n"
REQUEST = Struct("!cI")  # format and byte length
RESPONSE = Struct("!HH")  # width and height, then tightly packed RGBA8
INVALID = RESPONSE.pack(0, 0)


def socket_path():
    return os.environ.get("PROFILE_IMAGE_SOCKET", "/run/profile-images/worker.sock")


class InvalidProfileImage(ValueError):
    pass


class ImageWorkerUnavailable(Exception):
    pass


def image_format(content: bytes) -> bytes:
    if content.startswith(PNG):
        return b"P"
    if content.startswith(b"\xff\xd8\xff"):
        return b"J"
    if content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        return b"W"
    raise InvalidProfileImage


async def read_response(reader):
    header = await reader.readexactly(RESPONSE.size)
    width, height = RESPONSE.unpack(header)
    if header == INVALID:
        pixels = b""
    elif 1 <= width <= MAX_SIDE and 1 <= height <= MAX_SIDE:
        pixels = await reader.readexactly(width * height * 4)
    else:
        raise ImageWorkerUnavailable
    # EOF is part of the frame. Reject trailing data, including on error responses.
    if await reader.read(1):
        raise ImageWorkerUnavailable
    return header, pixels
