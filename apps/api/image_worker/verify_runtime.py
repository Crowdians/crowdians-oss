"""Check the final Linux filesystem, interpreter and loaded codec libraries."""

import hashlib
import json
import sys
from importlib import import_module
from importlib.metadata import distributions
from importlib.util import find_spec
from pathlib import Path

from image_worker.decode import pyvips

PYTHON_VERSION = (3, 14, 11)
PYTHON_LIBRARY = Path("/usr/local/lib/libpython3.14.so.1.0")
# Ubuntu 26.04 USN-9276-1, USN-9720-1 and USN-9925-1, cumulatively.
EXPAT_VERSION = "2.7.4-1ubuntu0.6"
# Hashes of the actual shared objects from the signed Ubuntu amd64 snapshot.
EXPAT_SHA256 = "3f225244a92a283a88c531607a7c58599334bee937f94de1b66c95683d92b908"
JPEG_VERSION = "2.1.5-4ubuntu4"
JPEG_SHA256 = "90a1eebead4d7c1abc46cf9c66c5392c60fc2c16f038af20fc7efbd0d8dd427f"


def package_files(dpkg: Path, package: str, version: str) -> set[str]:
    # The build exports unmodified status records and only the files it ships.
    records = (dpkg / "status").read_text().split("\n\n")
    matches = [
        set(entry.splitlines())
        for entry in records
        if entry.startswith(f"Package: {package}\n")
    ]
    expected = {
        "Status: install ok installed",
        "Architecture: amd64",
        f"Version: {version}",
    }
    if len(matches) != 1 or not expected <= matches[0]:
        raise RuntimeError(f"Expected the pinned amd64 Ubuntu {package} package")
    return set((dpkg / f"info/{package}:amd64.list").read_text().splitlines())


def check_library(paths: set[Path], owned: set[str], expected_hash: str) -> Path:
    if len(paths) != 1:
        raise RuntimeError(f"Expected a single package-owned library, got {paths}")
    (path,) = paths
    if str(path) not in owned:
        raise RuntimeError(f"Expected a package-owned library, got {path}")
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected_hash:
        raise RuntimeError(
            f"Loaded {path.name} differs from the approved Ubuntu package"
        )
    return path


def check_modules():
    # find_spec also catches built-in modules, even without an extension file.
    blocked = (
        "xml",
        "xmlrpc",
        "pyexpat",
        "_elementtree",
        "http",
        "imaplib",
        "poplib",
        "tarfile",
        "ssl",
        "_sqlite3",
        "_ssl",
        "_hashlib",
        "pip",
    )
    unexpected = [name for name in blocked if find_spec(name) is not None]
    if unexpected:
        raise RuntimeError(f"Unexpected Python modules: {unexpected}")


def main():
    if sys.implementation.name != "cpython" or sys.version_info[:3] != PYTHON_VERSION:
        raise RuntimeError("Unexpected Python patch release")
    # Check the supervisor's imports as well as the decoder's without starting a socket.
    import_module("image_worker.__main__")
    check_modules()
    dpkg = Path("/var/lib/dpkg")
    if {file.name for file in Path("/usr/local/bin").iterdir()} != {
        "python3",
        "python3.14",
    }:
        raise RuntimeError("Unexpected runtime command")
    if any(Path("/usr/bin").glob("*")):
        raise RuntimeError("Unexpected distribution commands")
    for path in Path("/usr").rglob("*"):
        if path.is_symlink() and not path.exists():
            raise RuntimeError(f"Dangling runtime symlink: {path}")
    mapped = {
        Path(line.split(maxsplit=5)[5])
        for line in Path("/proc/self/maps").read_text().splitlines()
        if "/" in line
    }
    expat = check_library(
        {path for path in mapped if path.name.startswith("libexpat")},
        package_files(dpkg, "libexpat1", EXPAT_VERSION),
        EXPAT_SHA256,
    )
    jpeg = check_library(
        {path for path in mapped if path.name.startswith("libjpeg.")},
        package_files(dpkg, "libjpeg-turbo8", JPEG_VERSION),
        JPEG_SHA256,
    )
    vips = {path for path in mapped if path.name.startswith("libvips")}
    python = {path for path in mapped if path.name.startswith("libpython")}
    if python != {PYTHON_LIBRARY}:
        raise RuntimeError(f"Unexpected Python library: {python}")
    hashes = {
        str(path): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in sorted(vips | python | {Path(sys.executable).resolve()})
    }
    hashes[str(expat)] = EXPAT_SHA256
    hashes[str(jpeg)] = JPEG_SHA256
    if vips != {Path("/usr/local/lib/libvips.so.42")} or not pyvips.API_mode:
        raise RuntimeError(f"Unexpected libvips build or binding: {vips}")
    if any(
        dist.name.lower().replace("_", "-") == "pyvips-binary"
        for dist in distributions()
    ):
        raise RuntimeError("Bundled pyvips-binary detected")
    denied = (
        "libxml2",
        "libssl.",
        "libcrypto.",
        "libsqlite3.",
        "libstdc++.",
        "libacl.",
    )
    if any(path.name.startswith(denied) for path in Path("/usr").rglob("*.so*")):
        raise RuntimeError("Unexpected library in decoder filesystem")
    if any(path.name.startswith(denied) for path in mapped):
        raise RuntimeError("Unexpected library loaded by decoder")
    print(
        json.dumps(
            {
                "python": sys.version.split()[0],
                "libexpat1": EXPAT_VERSION,
                "libjpeg-turbo8": JPEG_VERSION,
                "libvips": ".".join(str(pyvips.version(i)) for i in range(3)),
                "sha256": hashes,
            }
        )
    )


if __name__ == "__main__":
    main()
