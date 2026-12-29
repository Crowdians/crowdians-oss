import asyncio
from base64 import b64decode
from io import BytesIO

import pytest
import pyvips
from fastapi import HTTPException, UploadFile

from crowdians_api.presentation.onboarding import normalize_upload

pytestmark = pytest.mark.usefixtures("image_worker")


def normalize_image(data, filename):
    with BytesIO(data) as stream:
        return asyncio.run(normalize_upload(UploadFile(file=stream, filename=filename)))


@pytest.mark.parametrize("extension", [".png", ".jpg", ".webp"])
def test_profile_image_normalizes_to_rgba_png(extension):
    # Lossy WebP changes the source pixel before the upload is even processed.
    options = {"lossless": True} if extension == ".webp" else {}
    raw = pyvips.Image.black(640, 320, bands=3).write_to_buffer(extension, **options)
    result = pyvips.Image.pngload_buffer(normalize_image(raw, "photo" + extension))
    assert (result.width, result.height) == (512, 256)
    assert result.getpoint(0, 0) == [0, 0, 0, 255]


def test_profile_image_rotates_before_stripping_metadata():
    image = pyvips.Image.black(8, 6, bands=3)
    image.set_type(pyvips.GValue.gint_type, "orientation", 6)
    image.set_type(pyvips.GValue.gstr_type, "exif-ifd0-ImageDescription", "private-tag")
    raw = image.jpegsave_buffer()
    assert b"private-tag" in raw
    png = normalize_image(raw, "photo.JPEG")
    result = pyvips.Image.pngload_buffer(png)
    assert (result.width, result.height) == (6, 8)
    assert not result.get_typeof("orientation")
    assert b"private-tag" not in png


def test_small_avatar_keeps_transparency_and_dimensions():
    image = pyvips.Image.black(7, 4).new_from_image([10, 40, 70, 100])
    png = normalize_image(image.pngsave_buffer(), "photo.PNG")
    result = pyvips.Image.pngload_buffer(png)
    assert (result.width, result.height) == (7, 4)
    assert result.getpoint(0, 0) == [10, 40, 70, 100]


def assert_invalid(raw, filename="photo.png"):
    with pytest.raises(HTTPException) as error:
        normalize_image(raw, filename)
    assert error.value.status_code == 415
    assert error.value.detail == "invalid_image"


# Static samples keep the rejection cases independent of optional encoders.
@pytest.mark.parametrize(
    "sample, filename",
    [
        pytest.param(
            "SUkqAAgAAAAJAAABBAABAAAAAQAAAAEBBAABAAAAAQAAAAIBAwABAAAACAAAAAMBAwABAAAA"
            "AQAAAAYBAwABAAAAAQAAABEBBAABAAAAegAAABYBBAABAAAAAQAAABcBBAABAAAAAQAAABwB"
            "AwABAAAAAQAAAAAAAAAA",
            "photo.png",
            id="tiff",
        ),
        pytest.param(
            "R0lGODdhAQABAIEAAAAAAAAAAAAAAAAAACwAAAAAAQABAAAIBAABBAQAOw==",
            "photo.png",
            id="gif",
        ),
        pytest.param(
            "Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAADEDgAAxA4AAAAAAAAA"
            "AAAAAAD/AA==",
            "photo.png",
            id="bmp",
        ),
        pytest.param(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACGFjVEwAAAACAAAAAPON"
            "k3AAAAAaZmNUTAAAAAAAAAABAAAAAQAAAAAAAAAAAAEACgAAWn8w0AAAAAxJREFUeJxj"
            "+M/AAAADAQEAyf6S7wAAABpmY1RMAAAAAQAAAAEAAAABAAAAAAAAAAAAAQAKAADBDNoE"
            "AAAAEGZkQVQAAAACeJxjYGD4DwABAwEAaL/t9AAAAABJRU5ErkJggg==",
            "photo.png",
            id="animated-png",
        ),
        pytest.param(
            "UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAAAAAAAAABBTk1GSgAA"
            "AAAAAAAAAAAAAAAAAGQAAAJWUDggMgAAADABAJ0BKgEAAQABQCYloAADcAD+8ut///mw"
            "P/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAAAAAAAAABkAAAAVlA4"
            "IC4AAAA0AQCdASoBAAEAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA",
            "photo.webp",
            id="animated-webp",
        ),
    ],
)
def test_profile_image_rejects_unsupported_formats_and_animations(sample, filename):
    assert_invalid(b64decode(sample, validate=True), filename)


def test_profile_image_rejects_more_than_16_megapixels():
    assert_invalid(pyvips.Image.black(4001, 4000).pngsave_buffer())


def test_upload_over_five_mib_is_rejected_before_decoding():
    with BytesIO(b"x" * (5 * 1024 * 1024 + 1)) as stream:
        with pytest.raises(HTTPException) as error:
            asyncio.run(normalize_upload(UploadFile(file=stream)))
    assert error.value.status_code == 413
    assert error.value.detail == "image_too_large"


@pytest.mark.parametrize(
    "raw, filename",
    [
        (b"\x89PNG\r\n\x1a\n", "photo.png"),
        (b"\xff\xd8\xff", "photo.jpg"),
        (b"RIFF0000WEBP", "photo.webp"),
    ],
)
def test_invalid_data_with_supported_signature_is_rejected(raw, filename):
    assert_invalid(raw, filename)


@pytest.mark.parametrize(
    "format_, filename",
    [
        (".png", "photo.jpg"),
        (".jpg", "photo.webp"),
        (".webp", "photo.png"),
        (".png", "photo.png.txt"),
        (".png", "photo"),
        (".png", None),
    ],
)
def test_upload_requires_matching_extension(format_, filename):
    raw = pyvips.Image.black(2, 2, bands=3).write_to_buffer(format_)
    with BytesIO(raw) as stream, pytest.raises(HTTPException) as error:
        asyncio.run(normalize_upload(UploadFile(file=stream, filename=filename)))
    assert error.value.status_code == 415
    assert error.value.detail == "invalid_image"


def test_largest_result_is_an_independently_decodable_png():
    source = pyvips.Image.xyz(512, 512).cast("uchar")
    source = source.bandjoin([77, 200]).copy(interpretation="srgb")
    result = normalize_image(source.pngsave_buffer(), "photo.png")
    decoded = pyvips.Image.pngload_buffer(result, fail_on="warning")
    assert (decoded.width, decoded.height, decoded.bands) == (512, 512, 4)
    assert bytes(decoded.write_to_memory()) == bytes(source.write_to_memory())
