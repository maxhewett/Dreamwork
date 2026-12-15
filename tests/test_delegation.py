import asyncio
import json
import os
import sys
from contextlib import closing
import sqlite3
from unittest import IsolatedAsyncioTestCase
from . import test_pilot as pilot
from .test_pilot import session, call, headers
from dreamwork.worker import git


class Delegation(IsolatedAsyncioTestCase):
    setUp = pilot.Pilot.setUp
    start = pilot.Pilot.start
    stop = pilot.Pilot.stop
    post = pilot.Pilot.post

    def status(self, key):
        return self.http.get("/api/v1/status", headers=headers(key)).json()

    def ready(self):
        self.post("repository", self.max, repository="example/SwiftBot")
        self.sender = self.status(self.max)["me"]["id"]
        self.body = dict(
            sender=self.sender, label="Build Mac", repository="example/SwiftBot", revision="a" * 40
        )

    async def test_one_slot(self):
        self.ready()
        self.post("offers", self.b, 403, **self.body)
        offer = self.post("offers", self.sam, **self.body)
        task = dict(mac=offer["mac"], title="Write tests", summary="Test reset", paths=["App"])
        self.post("dispatch", self.b, 409, **task)
        self.post("dispatch", self.c, 409, **task)
        self.post("claims", self.max, title="Another", paths=["App/Test.swift"])
        async with session(self.url, self.a) as a, session(self.url, self.a) as b:
            status = await call(a, "project_status")
            self.assertEqual(status["macs"][0]["state"], "free")
            self.assertNotIn(offer["secret"], str(status))
            results = await asyncio.gather(
                a.call_tool("send_task", task), b.call_tool("send_task", dict(task, title="Second"))
            )
            self.assertEqual(sum(not r.is_error for r in results), 1)
            won = next(r.structured_content for r in results if not r.is_error)
            self.assertTrue(won["warnings"])
            self.assertEqual(won["event"]["actor"]["name"], "Max")
            self.assertEqual(won["task"]["assignee"]["name"], "Sam")
        ticket = dict(secret=offer["secret"], action="poll")
        self.post("worker", self.max, 404, **ticket)
        self.stop()
        self.start()
        self.assertIn("task", self.post("worker", self.sam, **ticket))
        self.assertNotIn("task", self.post("worker", self.sam, **ticket))
        self.post("completions", self.sam, 409, task_id=2, summary="Too early")
        self.post("worker", self.sam, secret=offer["secret"], action="review")
        self.assertEqual(self.status(self.max)["macs"], [])
        self.post("handoffs", self.sam, task_id=2, summary="Review done")
        self.post("claims", self.max, task_id=2)

    async def test_expiry_and_stop(self):
        self.ready()
        offer = self.post("offers", self.sam, **self.body)
        self.post("worker", self.sam, secret=offer["secret"], action="stop")
        self.post("dispatch", self.max, 409, mac=offer["mac"], title="Stopped", summary="No")
        offer = self.post("offers", self.sam, **self.body)
        self.post("dispatch", self.max, mac=offer["mac"], title="Expire", summary="No")
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE offers SET seen=0")
        self.assertEqual(self.status(self.sam)["tasks"][0]["state"], "handoff")
        self.assertNotIn(
            "task", self.post("worker", self.sam, secret=offer["secret"], action="poll")
        )

    async def test_real_local_process(self):
        self.ready()
        root = self.path.parent
        src = root / "source"
        dest = root / "run1"
        src.mkdir()
        git(src, "init", "-q")
        git(src, "remote", "add", "origin", "git@github.com:example/SwiftBot.git")
        (src / "index.txt").write_text("base")
        git(src, "add", "index.txt")
        git(
            src,
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=test@example.org",
            "commit",
            "-qm",
            "base",
        )
        (src / "index.txt").write_text("uncommitted")
        stub = root / "test-runner"
        stub.write_text("""#!/bin/sh
test "$1" = exec || exit 2
cat > brief.txt
cp index.txt result.txt
echo 'local-only log'
""")
        stub.chmod(0o700)
        config = dict(
            person="Max",
            source=str(src),
            destination=str(dest),
            port=int(self.url.split(":")[-1]),
            project=self.status(self.sam)["project"]["id"],
            codex=str(stub),
            key=self.sam,
            repository=self.body["repository"],
            sender=self.sender,
            label="Build Mac",
        )
        permit = root / "approved.permit"
        permit.touch()
        config["permit"] = str(permit)
        frozen = os.environ.get("DREAMWORK_TEST_SERVICE")
        command = [frozen] if frozen else [sys.executable, "-m", "dreamwork"]
        child = await asyncio.create_subprocess_exec(
            *command, "local-worker", stdin=asyncio.subprocess.PIPE
        )

        async def shutdown():
            permit.unlink(missing_ok=True)
            if child.returncode is None:
                try:
                    await asyncio.wait_for(child.wait(), 6)
                except TimeoutError:
                    child.kill()
                    await child.wait()

        self.addAsyncCleanup(shutdown)
        child.stdin.write(json.dumps(config).encode())
        await child.stdin.drain()
        child.stdin.close()
        for _ in range(100):
            if child.returncode is not None:
                self.fail(f"Worker exited early with {child.returncode}")
            if self.status(self.max)["macs"]:
                break
            await asyncio.sleep(0.1)
        async with session(self.url, self.a) as a:
            status = await call(a, "project_status")
            await call(
                a,
                "send_task",
                mac=status["macs"][0]["id"],
                title="Add test",
                summary="Test checkout",
            )
        self.assertEqual(await asyncio.wait_for(child.wait(), 15), 0)
        self.assertEqual((dest / "result.txt").read_text(), "base")
        self.assertIn("Test checkout", (dest / "brief.txt").read_text())
        self.assertFalse((src / "result.txt").exists())
        state = self.status(self.max)
        self.assertNotIn("local-only log", str(state))
        self.assertEqual(state["tasks"][0]["delegation"]["state"], "review")
