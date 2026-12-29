"""Decode exactly one untrusted photo in a disposable process."""

import resource
import sys
from struct import unpack_from

import pyvips

from crowdians_api.infrastructure.image_protocol import (
    INVALID,
    MAX_PIXELS,
    MAX_SIDE,
    MAX_UPLOAD,
    PNG,
    REQUEST,
    RESPONSE,
    InvalidProfileImage,
    image_format,
)


def _limit_resources() -> None:
    # Linux production child only. The supervisor retains its own wall deadline.
    # Responses use a pipe, so the decoder never needs to grow a regular file.
    limits = ((resource.RLIMIT_CPU, 6), (resource.RLIMIT_NOFILE, 64), (resource.RLIMIT_FSIZE, 0))
    for kind, ceiling in limits:
        soft, hard = resource.getrlimit(kind)
        hard = ceiling if hard == resource.RLIM_INFINITY else min(hard, ceiling)
        soft = hard if soft == resource.RLIM_INFINITY else min(soft, hard)
        resource.setrlimit(kind, (soft, hard))


def _check_static_png(content: bytes) -> None:
    # Reject oversized canvases before the native loader touches any metadata.
    if len(content) < len(PNG) + 25:
        raise InvalidProfileImage
    size, tag, width, height = unpack_from(">I4sII", content, len(PNG))
    if (size, tag) != (13, b"IHDR") or not 1 <= width * height <= MAX_PIXELS:
        raise InvalidProfileImage
    # libvips reads only the first frame of an APNG. Its animation control
    # chunk must precede the first IDAT, and chunk data may contain "acTL".
    offset = len(PNG) + 12 + size
    while offset + 12 <= len(content):
        length, kind = unpack_from(">I4s", content, offset)
        offset += length + 12
        if offset > len(content) or kind == b"acTL":
            raise InvalidProfileImage
        if kind == b"IDAT":
            return
    raise InvalidProfileImage


def decode(kind: bytes, content: bytes) -> bytes:
    if len(content) > MAX_UPLOAD or image_format(content) != kind:
        raise InvalidProfileImage
    if kind == b"P":
        _check_static_png(content)
        load = pyvips.Image.pngload_buffer
    elif kind == b"J":
        load = pyvips.Image.jpegload_buffer
    else:
        # The WebP animation feature flag also covers a one-frame animation.
        if content[12:16] == b"VP8X" and content[20:21] and content[20] & 2:
            raise InvalidProfileImage
        load = pyvips.Image.webpload_buffer
    image = load(content, access="sequential", fail_on="error")
    if image.width * image.height > MAX_PIXELS or image.get_n_pages() != 1:
        raise InvalidProfileImage
    thumbnail = image.thumbnail_image(
        MAX_SIDE, height=MAX_SIDE, size="down", fail_on="error"
    ).colourspace("srgb")
    if not thumbnail.hasalpha():
        thumbnail = thumbnail.addalpha()
    if thumbnail.bands != 4 or not (
        1 <= thumbnail.width <= MAX_SIDE and 1 <= thumbnail.height <= MAX_SIDE
    ):
        raise InvalidProfileImage
    pixels = thumbnail.cast("uchar").write_to_memory()
    return RESPONSE.pack(thumbnail.width, thumbnail.height) + bytes(pixels)


def main():
    if sys.platform == "linux":
        _limit_resources()
    pyvips.concurrency_set(1)
    pyvips.cache_set_max(0)
    kind, length = REQUEST.unpack(sys.stdin.buffer.read(REQUEST.size))
    if not 1 <= length <= MAX_UPLOAD:
        raise InvalidProfileImage
    data = sys.stdin.buffer.read(length + 1)
    if len(data) != length:
        raise InvalidProfileImage
    try:
        reply = decode(kind, data)
    except (InvalidProfileImage, pyvips.Error):
        reply = INVALID
    sys.stdout.buffer.write(reply)


if __name__ == "__main__":
    main()
