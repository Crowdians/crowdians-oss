"""Run from the API virtualenv with PostgreSQL tools on PATH."""

import os
from pathlib import Path
import secrets
import socket
import subprocess
from tempfile import TemporaryDirectory
import time

from alembic import command
from alembic.config import Config

apps = Path(__file__).resolve().parents[2]
api = apps / "api"
with TemporaryDirectory(dir="/tmp") as directory:
    os.chdir(directory)
    cluster = directory + "/db"
    subprocess.run(
        ["initdb", "-D", cluster, "-U", "mvp", "-A", "trust", "--no-sync"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    ctl = ["pg_ctl", "-D", cluster, "-w"]
    subprocess.run(
        [
            *ctl,
            "-l",
            directory + "/server.log",
            "-o",
            f"-c listen_addresses='' -k {directory}",
            "start",
        ],
        check=True,
    )
    try:
        dsn = f"postgresql+asyncpg://mvp@/postgres?host={directory}"
        os.environ.update(
            POSTGRES_DSN=dsn,
            POSTGRES_MIGRATION_DSN=dsn,
            INTERNAL_AUTH_EXCHANGE_SECRET=secrets.token_hex(32),
            API_JWT_SECRET=secrets.token_hex(32),
            ENVIRONMENT="development",
            PYTHONPATH=str(api / "src"),
        )
        command.upgrade(Config(str(api / "alembic.ini")), "head")
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
            os.environ["CROWDIANS_API_URL"] = f"http://127.0.0.1:{port}/api/v1"
            fd = listener.fileno()
            server = subprocess.Popen(
                [
                    api / ".venv/bin/uvicorn",
                    "crowdians_api.main:create_app",
                    "--factory",
                    "--fd",
                    str(fd),
                    "--no-access-log",
                ],
                pass_fds=(fd,),
            )
            try:
                for _ in range(100):
                    if server.poll() is not None:
                        raise RuntimeError("API startup failed")
                    if listener.getsockopt(socket.SOL_SOCKET, socket.SO_ACCEPTCONN):
                        break
                    time.sleep(0.1)
                subprocess.run(
                    ["node", "--test", apps / "mcp/test/workspace.mjs"], check=True
                )
            finally:
                server.terminate()
                server.wait()
    finally:
        subprocess.run([*ctl, "-m", "fast", "stop"], check=True)
