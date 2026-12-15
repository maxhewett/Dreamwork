"""Read-only pilot smoke test against the running local demo."""

import asyncio
from pathlib import Path

from .test_pilot import call, session


async def main():
    root = Path(".data/pilot")
    url = "http://127.0.0.1:8765"
    a = (root / "max-agent.key").read_text().strip()
    b = (root / "sam-agent.key").read_text().strip()
    async with session(url, a) as first, session(url, b, "legacy") as second:
        results = await asyncio.gather(
            call(first, "project_status"), call(second, "project_status")
        )
        assert results[0]["project"]["id"] == results[1]["project"]["id"]
        assert results[0]["me"]["id"] != results[1]["me"]["id"]
        for client, status in zip((first, second), results):
            me = status["me"]
            print(
                client.protocol_version,
                me["name"],
                me["agent"],
                status["project"]["name"],
                len(status["tasks"]),
                "tasks",
                status["project"]["cursor"],
                "events",
            )


if __name__ == "__main__":
    asyncio.run(main())
