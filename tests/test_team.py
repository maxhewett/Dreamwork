import asyncio
import os
import subprocess
import sys
from unittest import IsolatedAsyncioTestCase

from mcp import Client
from mcp.client.stdio import StdioServerParameters, stdio_client

from . import test_pilot as pilot
from .test_pilot import headers, session, call


class Team(IsolatedAsyncioTestCase):
    setUp = pilot.Pilot.setUp
    start = pilot.Pilot.start
    stop = pilot.Pilot.stop
    post = pilot.Pilot.post

    def get(self, path, key, project=None, expected=200):
        auth = headers(key)
        if project:
            auth["X-Dreamwork-Project"] = project
        result = self.http.get("/api/v1/" + path, headers=auth)
        self.assertEqual(result.status_code, expected, result.text)
        return result.json()

    def pair(self, name, target=None):
        return self.http.post("/api/v1/pair", json={"name": name, "target": target}).json()

    def decision(self, key, pair, allow=True, expected=200):
        return self.post("decisions", key, expected, code=pair["code"], allow=allow)

    async def test_approve_deny_and_isolation(self):
        rejected = self.pair("Taylor")
        self.get("status", rejected["key"], expected=401)
        self.assertEqual(self.get("pair", rejected["key"])["state"], "pending")
        self.decision(self.other, rejected, expected=403)
        self.decision(self.sam, rejected, expected=403)
        self.decision(self.max, rejected, False)
        self.decision(self.max, rejected, expected=404)
        self.assertEqual(self.get("pair", rejected["key"])["state"], "denied")
        self.get("status", rejected["key"], expected=401)
        first = self.post(
            "shared-projects", self.max, name="Dreamwork", repository="org/Dreamwork"
        )["project_id"]
        request = self.pair("Taylor")
        self.assertEqual(self.get("workspace", self.max)["requests"][0]["code"], request["code"])
        self.decision(self.max, request)
        t = request["key"]
        self.assertEqual(self.get("status", t, first)["me"]["name"], "Taylor")
        self.get("status", self.sam, first, 403)
        self.get("status", self.a, first, 403)
        self.get("workspace", self.sam, expected=403)
        second = self.post("shared-projects", t, name="Third")["project_id"]
        self.assertEqual(self.get("workspace", self.max)["projects"][-1]["id"], second)
        self.post("shared-projects", t, 409, name="Duplicate", repository="ORG/dreamwork")
        self.get("status", t, self.get("status", self.other)["project"]["id"], 404)
        request = self.pair("Codex", self.get("status", t)["me"]["person"])
        self.decision(self.max, request, expected=404)
        self.decision(t, request)
        self.stop()
        self.start()
        async with session(self.url, request["key"]) as agent:
            listing = await call(agent, "project_status")
            self.assertEqual(
                [p["name"] for p in listing["projects"]], ["SwiftBot", "Dreamwork", "Third"]
            )
            self.assertTrue((await agent.call_tool("claim_task", {"title": "Unknown"})).is_error)
            self.assertTrue(
                (await agent.call_tool("project_status", {"project": "private"})).is_error
            )
            task = await call(agent, "claim_task", project="org/dreamwork", title="Only here")
            self.assertEqual(task["event"]["actor"]["name"], "Taylor")
            self.assertEqual(task["event"]["actor"]["agent"], "Codex")
            self.assertEqual((await call(agent, "project_status", project=second))["tasks"], [])
            self.assertEqual(len((await call(agent, "project_status", project=first))["tasks"]), 1)
            await call(agent, "post_checkpoint", project=first, task_id=1, summary="Started")
            await call(agent, "handoff_task", project=first, task_id=1, summary="Next")
            history = await call(agent, "read_activity", project=first)
            self.assertEqual(history["events"][-1]["kind"], "handed_off")

    async def test_returning_device(self):
        original = self.pair("Taylor")
        self.decision(self.max, original)
        returning = self.pair("taylor")
        self.decision(self.max, returning, expected=409)
        person = self.get("status", original["key"])["me"]["person"]
        self.assertEqual(self.get("workspace", self.max)["requests"][0]["existing"], person)
        self.post("decisions", self.max, code=returning["code"], allow=True, existing=person)
        self.assertEqual(self.get("status", returning["key"])["me"]["person"], person)
        for name in ["Sam", "Max"]:
            request = self.pair(name)
            self.decision(self.max, request, expected=409)
            self.get("status", request["key"], expected=401)
            self.decision(self.max, request, False)

    async def test_setup_prompt_and_stdio(self):
        me = self.get("status", self.max)["me"]
        info = self.http.get("/ready").json()
        command = (
            [os.environ["DREAMWORK_TEST_SERVICE"]]
            if os.environ.get("DREAMWORK_TEST_SERVICE")
            else [sys.executable, "-m", "dreamwork"]
        )
        args = [
            "--port",
            self.url.split(":")[-1],
            "--member",
            me["person"],
            "--instance",
            info["instance"],
            "--name",
            "Codex",
        ]
        env = {"HOME": str(self.path.parent)}
        code = await asyncio.to_thread(
            subprocess.check_output,
            command + ["pair-agent"] + args,
            env={**os.environ, **env},
            text=True,
        )
        pair = self.get("workspace", self.max)["requests"][0]
        self.assertIn(pair["code"], code)
        self.assertNotIn("dw_", code)
        self.decision(self.max, pair)
        params = StdioServerParameters(
            command=command[0], args=command[1:] + ["agent"] + args, env=env
        )
        for name in ["SwiftBot", "Another"]:
            async with Client(stdio_client(params)) as client:
                listing = await call(client, "project_status")
                self.assertEqual(listing["projects"][-1]["name"], name)
            if name == "SwiftBot":
                self.post("shared-projects", self.max, name="Another")

    async def test_tunnel_origin(self):
        from unittest.mock import patch
        import httpx2

        host = "team-7.example.org"
        tunnel = {"Host": host, "Origin": "https://" + host, "X-Forwarded-Proto": "https"}
        self.assertEqual(self.http.get("/", headers=tunnel).status_code, 400)
        self.stop()
        with patch.dict(os.environ, DREAMWORK_PUBLIC_URL="https://" + host):
            self.start()
        self.assertEqual(self.http.get("/", headers=tunnel).status_code, 200)
        self.assertEqual(self.http.get("/api/v1/status", headers=tunnel).status_code, 401)
        self.assertEqual(
            self.http.post(
                "/api/v1/claims",
                headers={**tunnel, **headers(self.max)},
                json={"title": "Via tunnel"},
            ).status_code,
            200,
        )
        for bad, expected in [
            ({"Host": "another.example.com"}, 400),
            ({"Host": host + ":5555"}, 400),
            ({"Origin": "http://" + host}, 403),
            ({"Origin": "https://another.example.com"}, 403),
        ]:
            self.assertEqual(self.http.get("/", headers={**tunnel, **bad}).status_code, expected)
        async with httpx2.AsyncClient(
            headers={**tunnel, **headers(self.a)}, trust_env=False
        ) as http:
            async with Client(
                pilot.streamable_http_client(self.url + "/mcp", http_client=http)
            ) as client:
                status = await call(client, "project_status")
                self.assertEqual(status["tasks"][0]["title"], "Via tunnel")
