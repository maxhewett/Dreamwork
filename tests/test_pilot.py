"""Exercise the real HTTP boundary with two independent SDK transports."""

import asyncio
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import asynccontextmanager
from pathlib import Path

import httpx2
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

from dreamwork.models import Person, Repository
from dreamwork.store import Store


def headers(key):
    return {"Authorization": f"Bearer {key}"}


@asynccontextmanager
async def session(url, key, mode="auto"):
    async with httpx2.AsyncClient(headers=headers(key), trust_env=False) as http:
        async with Client(
            streamable_http_client(url + "/mcp", http_client=http), mode=mode
        ) as client:
            yield client


async def call(client, tool, **args):
    result = await client.call_tool(tool, args)
    assert not result.is_error, result.content
    return result.structured_content


class Pilot(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "test.sqlite3"
        db = Store(self.path)
        self.max = db.create(
            Person(name="SwiftBot"), Person(name="Max"), Repository(repository=None)
        )
        self.other = db.create(
            Person(name="Private"), Person(name="Lee"), Repository(repository=None)
        )
        self.start()
        self.addCleanup(self.stop)
        self.sam = self.post("members", self.max, name="Sam")["key"]
        self.a = self.post("agents", self.max, name="Pilot A")["key"]
        self.b = self.post("agents", self.sam, name="Pilot B")["key"]
        self.c = self.post("agents", self.other, name="Pilot C")["key"]

    def start(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.url = f"http://127.0.0.1:{port}"
        frozen = os.environ.get("DREAMWORK_TEST_SERVICE")
        command = [frozen] if frozen else [sys.executable, "-m", "dreamwork"]
        self.proc = subprocess.Popen(
            command
            + [
                "--db",
                str(self.path),
                "serve",
                "--port",
                str(port),
            ]
        )
        self.http = httpx2.Client(base_url=self.url, trust_env=False)
        for _ in range(200):
            if self.proc.poll() is not None:
                self.fail("Server exited")
            try:
                if self.http.get("/api/v1/status").status_code == 401:
                    return
            except httpx2.ConnectError:
                pass
            time.sleep(0.05)
        self.stop()
        self.fail("Server did not become ready")

    def stop(self):
        self.http.close()
        self.proc.terminate()
        self.proc.wait(timeout=10)

    def post(self, route, key, expected_status=200, **data):
        r = self.http.post("/api/v1/" + route, json=data, headers=headers(key))
        self.assertEqual(r.status_code, expected_status, r.text)
        return r.json()

    async def test_workflow(self):
        tid = self.post("tasks", self.max, title="Reconnect")["task"]["id"]
        async with session(self.url, self.a) as a, session(self.url, self.b, "legacy") as b:
            print("SDK protocol versions", a.protocol_version, b.protocol_version, flush=True)
            for client in [a, b]:
                self.assertEqual(
                    {t.name for t in (await client.list_tools()).tools},
                    {
                        "project_status",
                        "read_activity",
                        "claim_task",
                        "send_task",
                        "post_checkpoint",
                        "handoff_task",
                    },
                )
            cursor = (await call(a, "project_status"))["project"]["cursor"]
            args = dict(task_id=tid, paths=["Sources/Network/"], branch="fix/reconnect")
            results = await asyncio.gather(
                a.call_tool("claim_task", args), b.call_tool("claim_task", args)
            )
            self.assertEqual(sum(bool(r.is_error) for r in results), 1)
            self.assertIn("already claimed", next(r for r in results if r.is_error).content[0].text)
            winner, peer = (a, b) if results[1].is_error else (b, a)
            peer_key = self.b if winner is a else self.a
            assigned = (await call(peer, "project_status"))["tasks"][0]["assignee"]
            self.assertEqual(assigned["agent"], "Pilot A" if winner is a else "Pilot B")
            self.assertEqual(assigned["name"], "Max" if winner is a else "Sam")
            self.assertTrue(
                (await peer.call_tool("handoff_task", dict(task_id=tid, summary="No"))).is_error
            )
            second = await call(
                peer,
                "claim_task",
                title="Retry policy",
                paths=["./sources/network/Socket.swift", "Sources/Networking"],
            )
            self.assertEqual(
                second["warnings"], [dict(task_ids=[1, 2], paths=["sources/network/Socket.swift"])]
            )
            self.assertEqual((await call(winner, "project_status"))["warnings"], second["warnings"])
            await call(
                winner,
                "post_checkpoint",
                task_id=tid,
                summary="Retry works",
                commit="a123456",
                draft_pr="https://github.com/example/SwiftBot/pull/7",
                tests="12 passed",
            )
            await call(
                winner,
                "handoff_task",
                task_id=tid,
                summary="Continue offline cases",
                remaining="Test on device",
            )
            events = await call(peer, "read_activity", since=cursor, limit=2)
            self.assertTrue(events["has_more"])
            self.assertEqual([e["kind"] for e in events["events"]], ["claimed", "claimed"])

        await asyncio.to_thread(self.stop)
        await asyncio.to_thread(self.start)
        async with session(self.url, peer_key) as peer:
            tail = await call(peer, "read_activity", since=events["cursor"])
            self.assertEqual([e["kind"] for e in tail["events"]], ["checkpoint", "handed_off"])
            self.assertFalse(tail["has_more"])
            status = await call(peer, "project_status")
            self.assertEqual(status["warnings"], [])
            task = status["tasks"][0]
            self.assertEqual(task["state"], "handoff")
            self.assertEqual(task["remaining"], "Test on device")
            self.assertEqual(task["tests"], "12 passed")
            self.assertEqual(task["branch"], "fix/reconnect")
            self.assertEqual(task["commit"], "a123456")
            self.assertTrue(task["draft_pr"].endswith("/7"))
            continued = await call(peer, "claim_task", task_id=tid, paths=["Tests"])
            self.assertEqual(continued["task"]["assignee"]["id"], status["me"]["id"])
            self.assertEqual(continued["task"]["summary"], "Continue offline cases")

    async def test_isolation(self):
        self.post("claims", self.a, title="Secret work", paths=["App"])
        self.post("claims", self.a, title="Second task")
        self.post("claims", self.b, 409, title=" secret   WORK ")
        self.post("checkpoints", self.sam, 403, task_id=1, summary="No")
        self.post("members", self.a, 403, name="Unexpected")
        self.post("members", self.sam, 403, name="Unexpected")
        self.post("repository", self.sam, 403, repository="someone/example")
        self.post("repository", self.max, repository="example/SwiftBot")
        self.post("tasks", self.a, 422, title="Invalid", paths=["../private"])
        self.post("tasks", self.a, 422, title="Invalid", draft_pr="javascript:alert(1)")
        self.post("claims", self.c, 422, title="Invalid", project="SwiftBot")
        self.post("claims", self.c, 404, task_id=1)
        self.assertEqual(self.http.post("/mcp", json={}).status_code, 401)
        self.assertEqual(
            self.http.post("/mcp", headers=headers(self.max), json={}).status_code, 403
        )
        self.assertEqual(
            self.http.post("/mcp", headers=headers("invalid"), json={}).status_code, 401
        )
        self.assertEqual(
            self.http.get(
                "/api/v1/status", headers={**headers(self.max), "Origin": "https://example.com"}
            ).status_code,
            403,
        )
        async with session(self.url, self.c) as c, session(self.url, self.a) as a:
            self.assertEqual((await call(c, "project_status"))["tasks"], [])
            self.assertEqual(
                (await call(a, "project_status"))["project"]["repository"], "example/SwiftBot"
            )
            self.assertTrue((await c.call_tool("claim_task", {"task_id": 2})).is_error)
            update = await call(c, "claim_task", title="Independent", paths=["App"])
            self.assertEqual(update["task"]["id"], 1)
            self.assertEqual(update["warnings"], [])
            self.assertNotIn("Secret work", str(await call(c, "read_activity")))
            self.assertNotIn("Independent", str(await call(a, "read_activity")))
        self.post("agents", self.max, name="Pilot A")
        self.assertEqual(self.http.get("/api/v1/status", headers=headers(self.a)).status_code, 401)

    async def test_member_can_continue_agent_work(self):
        task = self.post("claims", self.a, title="Desktop", branch="test", paths=["App"])["task"]
        updated = self.post(
            "checkpoints", self.max, task_id=task["id"], summary="On main", branch=None
        )
        self.assertIsNone(updated["task"]["branch"])
        self.assertIsNone(updated["event"]["actor"]["agent"])
        self.assertEqual(updated["task"]["paths"], ["App"])
        self.post("handoffs", self.max, task_id=task["id"], summary="Ready for Sam")
        self.post("claims", self.sam, task_id=task["id"])
        self.post("checkpoints", self.a, 403, task_id=task["id"], summary="Stale owner")
        self.post("completions", self.b, task_id=task["id"], summary="Done")
        self.post("claims", self.max, 409, task_id=task["id"])

    async def test_live_updates(self):
        self.assertEqual(self.http.get("/api/v1/changes").status_code, 401)
        self.assertEqual(self.http.get("/api/v1/changes", headers=headers(self.a)).status_code, 403)
        async with httpx2.AsyncClient(
            base_url=self.url, headers=headers(self.sam), trust_env=False
        ) as client:
            async with client.stream("GET", "/api/v1/changes") as stream:
                self.assertEqual(stream.status_code, 200)
                lines = stream.aiter_lines()
                initial = int((await anext(lines)).split(":")[1])
                self.assertEqual(await anext(lines), "")
                self.post("tasks", self.other, title="Unrelated")
                async with session(self.url, self.a) as a:
                    result = await call(a, "claim_task", title="Live task")
                    self.assertEqual(result["event"]["cursor"], initial + 1)
                    self.assertEqual(
                        await asyncio.wait_for(anext(lines), 2), f"data: {initial + 1}"
                    )
                self.assertEqual(await anext(lines), "")
                self.post("checkpoints", self.max, task_id=1, summary="Ready")
                self.assertEqual(await asyncio.wait_for(anext(lines), 2), f"data: {initial + 2}")

    async def test_pairing_and_revision(self):
        self.post("claims", self.max, 422, title="Unregistered", partner="Pilot B")
        self.post("claims", self.a, 403, title="Impersonation", partner="Pilot A")
        claimed = self.post("claims", self.max, title="Desktop", partner="Pilot A")
        self.assertEqual(claimed["task"]["assignee"]["agent"], "Pilot A")
        self.assertIsNone(claimed["event"]["actor"]["agent"])
        old = claimed["task"]["cursor"]
        tid = claimed["task"]["id"]
        self.post("checkpoints", self.a, task_id=tid, summary="Agent checkpoint")
        self.post(
            "handoffs", self.max, 409, task_id=tid, summary="Out of date", expected_cursor=old
        )
        updated = self.post(
            "checkpoints",
            self.max,
            task_id=tid,
            summary="Member checkpoint",
            expected_cursor=old + 1,
        )
        self.assertIsNone(updated["event"]["actor"]["agent"])
        self.assertEqual(updated["task"]["assignee"]["agent"], "Pilot A")

    async def test_profile_privacy(self):
        self.post("profile", self.a, 403, github="Example")
        self.post("profile", self.max, 422, github="https://example.com/")
        self.post("profile", self.max, github=None)
        self.assertEqual(
            self.http.get("/api/v1/portraits", headers=headers(self.b)).status_code, 403
        )
        self.assertEqual(self.http.get("/api/v1/portraits", headers=headers(self.other)).json(), {})
        self.assertNotIn(
            "changed_profile", self.http.get("/api/v1/activity", headers=headers(self.other)).text
        )

    async def test_shared_second_project(self):
        self.post("projects", self.sam, 403, name="Rejected")
        self.post("projects", self.a, 403, name="Rejected", repository=None)
        created = self.post("projects", self.max, name="Companion", repository="example/Companion")
        second = created["key"]
        guest = self.post("members", second, name="Sam")["key"]
        second_agent = self.post("agents", guest, name="Pilot B")["key"]
        self.post("claims", second_agent, title="Companion only", paths=["App"])
        self.post("tasks", self.max, title="SwiftBot only", paths=["App"])
        async with session(self.url, self.b) as first, session(self.url, second_agent) as other:
            for client, expected in [
                (first, "SwiftBot"),
                (other, "Companion"),
                (first, "SwiftBot"),
            ]:
                snapshot = await call(client, "project_status")
                self.assertEqual(snapshot["project"]["name"], expected)
                self.assertEqual([t["title"] for t in snapshot["tasks"]], [expected + " only"])
        for key in [second, guest]:
            snapshot = self.http.get("/api/v1/status", headers=headers(key)).json()
            self.assertEqual(snapshot["project"]["id"], created["project_id"])
            self.assertEqual(snapshot["tasks"][0]["assignee"]["name"], "Sam")
