"""Capture a real, ephemeral board containing fictional data only."""

import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from tests.seed import seed
from dreamwork.store import Store
from dreamwork.models import Offer, Project

os.umask(0o077)
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp) / "demo"
    seed(folder)
    store = Store(folder / "pilot.sqlite3")

    def who(label):
        return store.authenticate((folder / (label + ".key")).read_text().strip())

    host = who("max")
    store.shared_project(host, Project(name="Companion", repository="example/Companion"))
    store.shared_project(host, Project(name="Atlas", repository="example/Atlas"))
    store.offer(
        who("sam"),
        Offer(
            repository="example/SwiftBot",
            sender=host.id,
            label="Studio Mac",
            revision="3c42db7" + "a" * 33,
        ),
    )
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = str(s.getsockname()[1])
    server = subprocess.Popen(
        [
            ".venv/bin/python",
            "-m",
            "dreamwork",
            "--db",
            folder / "pilot.sqlite3",
            "serve",
            "--port",
            port,
        ]
    )
    url = "http://127.0.0.1:" + port
    try:
        for _ in range(100):
            try:
                with urlopen(url + "/ready") as res:
                    break
            except OSError:
                time.sleep(0.1)
        subprocess.run(["build/Capture", "app", url, folder / "max.key"], check=True, timeout=55)
    finally:
        server.terminate()
        server.wait(timeout=10)
