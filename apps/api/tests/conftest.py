import os
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest


@pytest.fixture(scope="module")
def postgres_url():
    with TemporaryDirectory(dir="/tmp") as directory:
        cluster = f"{directory}/cluster"
        subprocess.run(
            ["initdb", "-D", cluster, "-U", "mvp", "-A", "trust", "--no-sync"],
            check=True,
        )
        control = ["pg_ctl", "-D", cluster, "-w"]
        subprocess.run(
            [
                *control,
                "-l",
                f"{directory}/server.log",
                "-o",
                f"-c listen_addresses='' -k {directory}",
                "start",
            ],
            check=True,
        )
        try:
            yield f"postgresql+asyncpg://mvp@/postgres?host={directory}"
        finally:
            subprocess.run([*control, "-m", "fast", "stop"], check=True)


@pytest.fixture(scope="session")
def image_worker():
    # Use a short path on macOS and never inherit API settings in the decoder.
    root = Path(__file__).resolve().parents[1]
    with (
        TemporaryDirectory(dir="/tmp") as directory,
        pytest.MonkeyPatch.context() as patch,
    ):
        path = Path(directory) / "worker.sock"
        patch.setenv("PROFILE_IMAGE_SOCKET", str(path))
        python = os.environ.get("IMAGE_TEST_PYTHON", sys.executable)
        process = subprocess.Popen(
            [python, "-B", "-m", "image_worker"],
            cwd=root,
            env={"PYTHONPATH": str(root / "src"), "PROFILE_IMAGE_SOCKET": str(path)},
        )
        try:
            for _ in range(250):
                if path.is_socket():
                    break
                assert process.poll() is None, "Photo worker failed to start"
                time.sleep(0.02)
            assert path.is_socket()
            yield path
        finally:
            process.terminate()
            process.wait(timeout=5)
