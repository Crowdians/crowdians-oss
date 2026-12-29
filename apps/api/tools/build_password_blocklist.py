"""Check Django's published rejection data or rebuild from a pinned wheel on stdin."""

import argparse
import gzip
import json
import re
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import BadZipFile, ZipFile

import httpx

from crowdians_api.domain.password_policy import comparison_value

DESTINATION = Path(__file__).resolve().parents[1] / "src/crowdians_api/infrastructure"
PYPI = "https://pypi.org/pypi/django/json"
MAX_WHEEL = 12 * 1024 * 1024
MAX_LIST = 2 * 1024 * 1024
TABLE = "common_passwords.bin"
LICENSE = "common_passwords.LICENSE"
MANIFEST = "common_passwords.json"


class UpdateError(ValueError):
    """A diagnostic that is safe to show without exposing source data."""


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


def version_key(version: str):
    if not re.fullmatch(r"[0-9]+\.[0-9]+(?:\.[0-9]+)?", version):
        raise UpdateError("Expected a stable Django release.")
    parts = [int(part) for part in version.split(".")]
    return (*parts, 0)[:3]


def download(client, url, limit):
    data = bytearray()
    with client.stream("GET", url, headers={"Accept-Encoding": "identity"}) as response:
        if response.status_code != 200:
            raise UpdateError("Unexpected HTTP status.")
        for chunk in response.iter_bytes(chunk_size=65536):
            if len(data) + len(chunk) > limit:
                raise UpdateError("Download exceeds the size limit.")
            data.extend(chunk)
    return bytes(data)


def latest(client, current, approved):
    project = json.loads(download(client, PYPI, 2 * 1024 * 1024))
    version = project["info"]["version"]
    if project["info"]["name"] != "Django" or project["info"].get("yanked"):
        raise UpdateError("Unexpected project or withdrawn release.")
    if version_key(version) < version_key(current["django_version"]):
        raise UpdateError("Refusing a downgrade.")
    filename = f"django-{version}-py3-none-any.whl"
    candidates = [
        item
        for item in project["urls"]
        if item["packagetype"] == "bdist_wheel"
        and item["filename"] == filename
        and item["yanked"] is False
    ]
    if len(candidates) != 1:
        raise UpdateError("No unique active Django wheel for the latest release.")
    wheel = candidates[0]
    url = wheel["url"]
    if not re.fullmatch(
        r"https://files\.pythonhosted\.org/packages/(?:[0-9a-f]+/){3}"
        + re.escape(filename),
        url,
    ):
        raise UpdateError("Unexpected wheel URL.")
    checksum = wheel["digests"]["sha256"]
    if approved is not None and checksum != approved:
        raise UpdateError("The selected wheel changed. Run --check again.")
    if version == current["django_version"] and checksum != current["wheel_sha256"]:
        raise UpdateError("The pinned release has a different checksum.")
    if not 0 < wheel["size"] <= MAX_WHEEL:
        raise UpdateError("Invalid wheel size.")
    data = download(client, url, wheel["size"])
    if len(data) != wheel["size"]:
        raise UpdateError("Incomplete wheel download.")
    return version, checksum, data


def build(version, checksum, wheel):
    if digest(wheel) != checksum:
        raise UpdateError("Unexpected wheel checksum.")
    with ZipFile(BytesIO(wheel)) as archive:
        source = archive.getinfo("django/contrib/auth/common-passwords.txt.gz")
        if source.file_size > MAX_LIST:
            raise UpdateError("Compressed list exceeds the size limit.")
        with archive.open(source) as compressed:
            with gzip.GzipFile(fileobj=compressed) as stream:
                data = stream.read(MAX_LIST + 1)
        with archive.open(f"django-{version}.dist-info/licenses/LICENSE") as notice:
            license_text = notice.read(65537)
    if len(data) > MAX_LIST or not license_text.strip() or len(license_text) > 65536:
        raise UpdateError("Invalid rejection data or license.")
    entries = {comparison_value(line) for line in data.decode("utf-8").splitlines()}
    entries.discard("")
    eligible = sum(8 <= len(value) <= 256 for value in entries)
    if eligible < 3000:
        raise UpdateError("Insufficient entries within the supported password length.")
    table = b"".join(sorted(sha256(value.encode()).digest() for value in entries))
    manifest = {
        "django_version": version,
        "wheel_sha256": checksum,
        "table_sha256": digest(table),
        "license_sha256": digest(license_text),
        "entries": len(entries),
        "eligible": eligible,
    }
    return manifest, table, license_text


def replace(path, content):
    stream = NamedTemporaryFile(dir=path.parent, delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            stream.write(content)
        temp.chmod(0o644)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def snapshot(directory):
    return {
        name: path.read_bytes() if (path := directory / name).is_file() else None
        for name in (TABLE, LICENSE, MANIFEST)
    }


def save(directory, files, original):
    # Publish the checksum last. An interrupted update cannot authorize a
    # partially written table. Restore the old files on a normal I/O failure.
    if snapshot(directory) != original:
        raise UpdateError("Local data changed during update.")
    changed = []
    try:
        for name, content in files.items():
            if content == original[name]:
                continue
            path = directory / name
            replace(path, content)
            changed.append(name)
    except (OSError, ValueError):
        for name in reversed(changed):
            path = directory / name
            if path.read_bytes() == files[name]:
                if original[name] is None:
                    path.unlink()
                else:
                    replace(path, original[name])
        raise


def run(directory, *, client=None, approved=None, source=None):
    original = snapshot(directory)
    if not original[MANIFEST]:
        raise UpdateError("Restore the pinned manifest first.")
    current = json.loads(original[MANIFEST])
    if client is None:
        version, checksum = current["django_version"], current["wheel_sha256"]
        wheel = source.read(MAX_WHEEL + 1)
    else:
        if (
            digest(original[TABLE] or b"") != current["table_sha256"]
            or digest(original[LICENSE] or b"") != current["license_sha256"]
        ):
            raise UpdateError("Local files do not match their manifest.")
        version, checksum, wheel = latest(client, current, approved)
    manifest, table, notice = build(version, checksum, wheel)
    if version == current["django_version"] and current != manifest:
        raise UpdateError("Rebuilding the pinned release changed the manifest.")
    files = {
        TABLE: table,
        LICENSE: notice,
        MANIFEST: (json.dumps(manifest, indent=2) + "\n").encode(),
    }
    changed = [name for name in files if files[name] != original[name]]
    apply = client is None or approved is not None
    if apply and changed:
        save(directory, files, original)
    return {
        "previous_version": current["django_version"],
        "release_changed": version != current["django_version"],
        "passwords_changed": TABLE in changed,
        "license_changed": LICENSE in changed,
        "written": changed if apply else [],
        **manifest,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options = parser.add_mutually_exclusive_group()
    options.add_argument(
        "--check", action="store_true", help="Compare PyPI without writing"
    )
    options.add_argument(
        "--update", metavar="WHEEL_SHA256", help="Apply the checked wheel"
    )
    args = parser.parse_args()
    try:
        if args.check or args.update is not None:
            with httpx.Client(
                timeout=20, follow_redirects=False, trust_env=False
            ) as client:
                report = run(DESTINATION, client=client, approved=args.update)
        else:
            report = run(DESTINATION, source=sys.stdin.buffer)
    except UpdateError as error:
        sys.exit(str(error))
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        EOFError,
        BadZipFile,
        httpx.HTTPError,
    ) as error:
        # Do not include wheel contents, input lines or request details in errors.
        sys.exit(
            f"Blocklist operation failed ({type(error).__name__}). Verify the files and run --check."
        )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
