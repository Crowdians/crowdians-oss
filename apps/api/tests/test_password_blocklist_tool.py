"""PYTEST_DONT_REWRITE"""

import gzip
import json
from importlib import import_module
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import httpx
import pytest

from crowdians_api.infrastructure import password_blocklist as runtime


def wheel(version, *, count=3000, notice=b"Fixture license"):
    # The fixture exists in memory only. There is no production or user input.
    data = "\n".join(f"fixture-{i:05d}" for i in range(count)).encode()
    out = BytesIO()
    with ZipFile(out, "w") as archive:
        archive.writestr(
            "django/contrib/auth/common-passwords.txt.gz", gzip.compress(data)
        )
        archive.writestr(f"django-{version}.dist-info/licenses/LICENSE", notice)
    return out.getvalue()


@pytest.fixture
def tool(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "tools"))
    builder = import_module("build_password_blocklist")
    initial = wheel("1.0")
    metadata, data, license_text = builder.build(
        "1.0", builder.digest(initial), initial
    )
    (tmp_path / builder.MANIFEST).write_text(json.dumps(metadata, indent=2) + "\n")
    (tmp_path / builder.TABLE).write_bytes(data)
    (tmp_path / builder.LICENSE).write_bytes(license_text)
    return builder


def registry(tool, version, data, *, issue=None):
    name = f"django-{version}-py3-none-any.whl"
    url = "https://files.pythonhosted.org/packages/ab/cd/ef/" + name
    wheel_data = {
        "filename": name,
        "packagetype": "bdist_wheel",
        "url": url if issue != "host" else url.replace(".org/", ".org.invalid/"),
        "digests": {"sha256": tool.digest(data)},
        "size": len(data),
        "yanked": issue == "withdrawn",
    }

    def respond(request):
        assert request.method == "GET" and not request.content
        if str(request.url) == tool.PYPI:
            return httpx.Response(
                200,
                json={
                    "info": {"name": "Django", "version": version},
                    "urls": [wheel_data],
                },
            )
        assert str(request.url) == url
        if issue == "redirect":
            return httpx.Response(302, headers={"location": "https://example.invalid/"})
        if issue == "checksum":
            return httpx.Response(200, content=bytes(len(data)))
        return httpx.Response(200, content=data)

    return httpx.Client(transport=httpx.MockTransport(respond))


@pytest.mark.parametrize("new_count", [3000, 3001])
def test_check_is_read_only_and_update_writes_only_changed_files(
    tool, tmp_path, new_count
):
    before = tool.snapshot(tmp_path)
    candidate = wheel("1.0.1", count=new_count)
    with registry(tool, "1.0.1", candidate) as client:
        preview = tool.run(tmp_path, client=client)
        assert preview["release_changed"]
        assert preview["passwords_changed"] == (new_count > 3000)
        assert not preview["written"] and tool.snapshot(tmp_path) == before
        updated = tool.run(tmp_path, client=client, approved=preview["wheel_sha256"])
        expected = [tool.TABLE] if new_count > 3000 else []
        assert updated["written"] == expected + [tool.MANIFEST]
        assert updated["eligible"] == new_count
        assert (
            tool.run(tmp_path, client=client, approved=preview["wheel_sha256"])[
                "written"
            ]
            == []
        )
    assert (tmp_path / tool.LICENSE).read_bytes() == before[tool.LICENSE]
    assert tool.digest((tmp_path / tool.TABLE).read_bytes()) == updated["table_sha256"]


@pytest.mark.parametrize(
    "issue",
    [
        "downgrade",
        "preview",
        "withdrawn",
        "host",
        "redirect",
        "checksum",
        "changed",
        "small",
    ],
)
def test_failed_update_preserves_every_local_file(tool, tmp_path, issue):
    before = tool.snapshot(tmp_path)
    version = {"downgrade": "0.9", "preview": "1.1rc1"}.get(issue, "1.1")
    candidate = wheel(version, count=2999 if issue == "small" else 3001)
    approved = "0" * 64 if issue == "changed" else tool.digest(candidate)
    with registry(tool, version, candidate, issue=issue) as client:
        with pytest.raises(tool.UpdateError):
            tool.run(tmp_path, client=client, approved=approved)
    assert tool.snapshot(tmp_path) == before


def test_manifest_write_error_restores_table_and_license(tool, tmp_path, monkeypatch):
    before = tool.snapshot(tmp_path)
    candidate = wheel("1.1", count=3001, notice=b"Updated fixture license")
    replace = tool.replace

    def fail_last(path, content):
        if path.name == tool.MANIFEST:
            raise OSError("write failed")
        replace(path, content)

    monkeypatch.setattr(tool, "replace", fail_last)
    with registry(tool, "1.1", candidate) as client:
        with pytest.raises(OSError):
            tool.run(tmp_path, client=client, approved=tool.digest(candidate))
    assert tool.snapshot(tmp_path) == before
    assert {p.name for p in tmp_path.iterdir()} == set(before)


def test_offline_rebuild_uses_the_pinned_wheel_only(tool, tmp_path):
    data = wheel("1.1", count=3001)
    with registry(tool, "1.1", data) as client:
        tool.run(tmp_path, client=client, approved=tool.digest(data))
    expected = tool.snapshot(tmp_path)
    (tmp_path / tool.TABLE).unlink()
    with pytest.raises(tool.UpdateError):
        tool.run(tmp_path, source=BytesIO(b"other"))
    assert not (tmp_path / tool.TABLE).exists()
    assert tool.run(tmp_path, source=BytesIO(data))["written"] == [tool.TABLE]
    assert tool.snapshot(tmp_path) == expected


@pytest.mark.parametrize("problem", ["missing", "invalid", "count", "minimum"])
def test_runtime_refuses_missing_or_inconsistent_metadata(
    tool, tmp_path, monkeypatch, problem
):
    path = tmp_path / tool.MANIFEST
    if problem == "missing":
        path.unlink()
    elif problem == "invalid":
        path.write_bytes(b"{")
    else:
        meta = json.loads(path.read_bytes())
        meta["entries" if problem == "count" else "eligible"] -= 1
        path.write_text(json.dumps(meta))
    monkeypatch.setattr(runtime, "_MANIFEST", path)
    monkeypatch.setattr(runtime, "_TABLE", tmp_path / tool.TABLE)
    runtime.common_passwords.cache_clear()
    try:
        with pytest.raises(runtime.BlocklistUnavailable):
            runtime.common_passwords()
    finally:
        runtime.common_passwords.cache_clear()
