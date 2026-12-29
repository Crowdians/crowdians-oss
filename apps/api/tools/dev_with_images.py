"""Run the local API and its private photo worker together."""

import argparse
import asyncio
import os
import signal
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from crowdians_api.infrastructure.image_protocol import ImageWorkerUnavailable
from crowdians_api.infrastructure.profile_images import _encode_png, profile_png

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def child(*args, env):
    process = subprocess.Popen([sys.executable, "-B", "-m", *args], cwd=ROOT, env=env)
    try:
        yield process
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def check_worker(worker, path):
    deadline = time.monotonic() + 5
    while not path.is_socket():
        if worker.poll() is not None or time.monotonic() >= deadline:
            raise SystemExit("사진 변환기 소켓을 열지 못했습니다.")
        time.sleep(0.05)
    # Only the per-request decoder imports pyvips. A listening socket isn't enough.
    sample = _encode_png(1, 1, b"\x00\x00\x00\xff")
    try:
        asyncio.run(profile_png(sample, "check.png"))
    except (ImageWorkerUnavailable, TimeoutError, ValueError):
        raise SystemExit(
            "사진 변환 실패. 현재 Python의 pyvips와 시스템 libvips를 확인하세요. "
            "apps/api/README.md의 로컬 사진 실행 절차를 참고하세요."
        ) from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if os.getenv("ENVIRONMENT", "development").strip().lower() in {
        "prod",
        "production",
    }:
        parser.error("로컬 개발 환경에서만 실행하세요.")

    # macOS limits socket path length. Use a short, private directory per run.
    with TemporaryDirectory(prefix="crowdians-photo-", dir="/tmp") as directory:
        path = Path(directory) / "worker.sock"
        os.environ["PROFILE_IMAGE_SOCKET"] = str(path)
        worker_env = {
            "PYTHONPATH": str(ROOT / "src"),
            "PROFILE_IMAGE_SOCKET": str(path),
        }
        with child("image_worker", env=worker_env) as worker:
            check_worker(worker, path)
            with child(
                "uvicorn",
                "crowdians_api.main:create_app",
                "--factory",
                "--host",
                "127.0.0.1",
                "--port",
                str(args.port),
                "--no-access-log",
                env=os.environ,
            ) as api:
                while api.poll() is None:
                    if worker.poll() is not None:
                        raise SystemExit(
                            "사진 변환기가 중단되어 로컬 API를 종료합니다."
                        )
                    time.sleep(0.25)
                return api.returncode


def shutdown(signum, frame):
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGHUP, shutdown)
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
