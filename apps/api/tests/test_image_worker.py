import hashlib
from struct import pack
from types import SimpleNamespace

import pytest

from crowdians_api.infrastructure.image_protocol import PNG, InvalidProfileImage
from image_worker import decode, verify_runtime


@pytest.mark.parametrize(
    "module", ["xml", "xmlrpc", "pyexpat", "_elementtree", "poplib", "tarfile", "http"]
)
def test_runtime_rejects_disallowed_modules_even_when_built_in(monkeypatch, module):
    def find_spec(name):
        return SimpleNamespace(origin="built-in") if name == module else None

    monkeypatch.setattr(verify_runtime, "find_spec", find_spec)
    with pytest.raises(RuntimeError, match=module):
        verify_runtime.check_modules()


@pytest.mark.parametrize(
    "tag, size, width, height",
    [
        (b"IHDR", 13, 4001, 4000),
        (b"IHDR", 13, 0, 1),
        (b"IHDR", 12, 1, 1),
        (b"IDAT", 13, 1, 1),
    ],
)
def test_bad_canvas_never_reaches_png_loader(monkeypatch, tag, size, width, height):
    def unexpected_load(*args, **kwargs):
        pytest.fail("The PNG canvas must be checked before calling libvips")

    monkeypatch.setattr(
        decode,
        "pyvips",
        SimpleNamespace(
            Image=SimpleNamespace(pngload_buffer=unexpected_load),
        ),
    )
    header = pack(">I4sII5x4x", size, tag, width, height)
    with pytest.raises(InvalidProfileImage):
        decode.decode(b"P", PNG + header + pack(">I4s4x", 0, b"IDAT"))


def test_decoder_only_tightens_inherited_limits(monkeypatch):
    limits = {"cpu": (2, 4), "files": (-1, -1), "size": (1024, 2048)}
    monkeypatch.setattr(
        decode,
        "resource",
        SimpleNamespace(
            RLIM_INFINITY=-1,
            RLIMIT_CPU="cpu",
            RLIMIT_NOFILE="files",
            RLIMIT_FSIZE="size",
            getrlimit=limits.__getitem__,
            setrlimit=limits.__setitem__,
        ),
    )
    decode._limit_resources()
    assert limits == {"cpu": (2, 4), "files": (64, 64), "size": (0, 0)}


@pytest.mark.parametrize(
    "package, version",
    [
        ("libexpat1", verify_runtime.EXPAT_VERSION),
        ("libjpeg-turbo8", verify_runtime.JPEG_VERSION),
    ],
)
def test_codec_ownership_requires_one_pinned_record(tmp_path, package, version):
    record = (
        f"Package: {package}\nStatus: install ok installed\n"
        f"Architecture: amd64\nVersion: {version}\n"
    )
    (tmp_path / "info").mkdir()
    (tmp_path / f"info/{package}:amd64.list").write_text("/lib/example.so\n")
    status = tmp_path / "status"
    status.write_text(record)
    assert verify_runtime.package_files(tmp_path, package, version) == {
        "/lib/example.so"
    }
    with pytest.raises(RuntimeError, match="pinned"):
        verify_runtime.package_files(tmp_path, package, "wrong-version")
    status.write_text(record + "\n" + record)
    with pytest.raises(RuntimeError, match="pinned"):
        verify_runtime.package_files(tmp_path, package, version)


def test_library_requires_exactly_one_owned_file_with_the_approved_hash(tmp_path):
    library = tmp_path / "libjpeg.so.8"
    library.write_bytes(b"sample")
    expected = hashlib.sha256(b"sample").hexdigest()
    owned = {str(library)}
    assert verify_runtime.check_library({library}, owned, expected) == library
    with pytest.raises(RuntimeError, match="package-owned"):
        verify_runtime.check_library({library}, set(), expected)
    with pytest.raises(RuntimeError, match="single"):
        verify_runtime.check_library({library, tmp_path / "other.so"}, owned, expected)
    library.write_bytes(b"changed")
    with pytest.raises(RuntimeError, match="differs"):
        verify_runtime.check_library({library}, owned, expected)
