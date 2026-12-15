"""Build a fictional SwiftBot workspace, separate from any real projects."""

import os
from pathlib import Path

from dreamwork.models import Claim, Person, Repository, Task, Update
from dreamwork.store import Store


def seed(directory):
    directory.mkdir(parents=True, exist_ok=False)
    db = Store(directory / "pilot.sqlite3")

    def save(label, key):
        (directory / f"{label}.key").write_text(key + "\n")
        return db.authenticate(key)

    max_member = save(
        "max",
        db.create(
            Person(name="SwiftBot"), Person(name="Max"), Repository(repository="example/SwiftBot")
        ),
    )
    sam_member = save("sam", db.invite(max_member, Person(name="Sam"))["key"])
    max_agent = save("max-agent", db.agent(max_member, Person(name="Codex"))["key"])
    sam_agent = save("sam-agent", db.agent(sam_member, Person(name="Claude"))["key"])
    db.change(
        max_member,
        "created",
        Task(
            title="Add keyboard shortcuts to the command palette",
            paths=["Views/CommandPalette.swift"],
        ),
    )
    db.change(
        sam_agent,
        "claimed",
        Claim(
            title="Cache server icons", paths=["Services/IconCache.swift"], branch="feat/icon-cache"
        ),
    )
    db.change(
        max_agent,
        "claimed",
        Claim(
            title="Improve gateway reconnection",
            paths=["Gateway/Socket.swift", "Gateway/RetryPolicy.swift"],
            branch="fix/gateway-retry",
        ),
    )
    db.change(
        sam_agent,
        "handed_off",
        Update(
            task_id=2,
            summary="Disk cache is ready. Stale icons still need a refresh check.",
            tests="Cache tests passed",
            remaining="Test invalidation after an icon change.",
            commit="3c42db7",
        ),
    )
    db.change(
        sam_agent,
        "claimed",
        Claim(
            title="Add slash command autocomplete",
            paths=["Commands/Autocomplete.swift", "Views/CommandInput.swift"],
            branch="feat/autocomplete",
        ),
    )
    db.change(
        max_agent,
        "checkpoint",
        Update(
            task_id=3,
            summary="Added exponential backoff. Checking recovery after sleep.",
            draft_pr="https://github.com/example/SwiftBot/pull/42",
            commit="e8ac9f2",
            tests="12 gateway tests passed",
            remaining="Run the sleep and wake scenario on macOS.",
        ),
    )


if __name__ == "__main__":
    os.umask(0o077)
    seed(Path(".data/pilot"))
