"""One opt-in reserves exactly one task. Only its local worker may consume it."""

import json
import secrets
import time
from dataclasses import replace
from uuid import uuid4

from .models import Task

LIVE = "('free','queued','running')"


def listing(db, pid):
    return [
        dict(r)
        for r in db.execute(
            f"""SELECT o.id, o.label, o.receiver, m.name, o.sender, o.state, o.revision,
        o.deadline, o.task_id FROM offers o JOIN members m ON m.id=o.receiver
        WHERE o.project=? AND state IN {LIVE}""",
            (pid,),
        )
    ]


def transition(db, row, actor, state):
    from .store import record

    db.execute("UPDATE offers SET state=? WHERE id=?", (state, row["id"]))
    tid = row["task_id"]
    if not tid:
        record(db, actor, "mac_closed", name=row["label"])
        return
    task = json.loads(
        db.execute(
            "SELECT snapshot FROM tasks WHERE project=? AND id=?", (row["project"], tid)
        ).fetchone()[0]
    )
    event = record(db, actor, "mac_" + state, task_id=tid, title=task["title"], name=row["label"])
    task["delegation"]["state"] = state
    if state in ("expired", "failed", "stopped") and row["state"] != "running":
        task.update(state="handoff", assignee=None)
    # A started task might have produced local edits. Never silently reassign it.
    task.update(updated_by=actor.public(), updated_at=event["at"], cursor=event["cursor"])
    db.execute(
        "UPDATE tasks SET snapshot=? WHERE project=? AND id=?",
        (json.dumps(task), row["project"], tid),
    )
    return task


class Delegation:
    def expire(self, actor):
        from .store import Actor

        now = int(time.time())
        query = f"""SELECT o.*,m.name FROM offers o JOIN members m ON m.id=o.receiver
            JOIN projects p ON p.id=o.project WHERE o.project=? AND o.state IN {LIVE}
            AND (o.seen<? OR o.deadline<=? OR o.repository IS NOT p.repository)"""
        args = (actor.project, now - 45, now)
        with self.transaction() as db:
            if not db.execute(query, args).fetchone():
                return
        with self.transaction(True) as db:
            for row in db.execute(query, args).fetchall():
                receiver = Actor(row["project"], row["receiver"], row["name"], False, "Dreamwork")
                transition(db, row, receiver, "expired")

    def offer(self, actor, request):
        from .store import Problem, digest, record

        actor.require_member()
        self.expire(actor)
        with self.transaction(True) as db:
            if not db.execute(
                """SELECT 1 FROM members m JOIN projects p ON p.id=m.project
                    WHERE m.id=? AND p.id=? AND p.repository=?""",
                (request.sender, actor.project, request.repository),
            ).fetchone():
                raise Problem(409, "Verify the repository and trusted teammate.")
            if db.execute(
                f"SELECT 1 FROM offers WHERE project=? AND receiver=? AND state IN {LIVE}",
                (actor.project, actor.id),
            ).fetchone():
                raise Problem(409, "This member already has a Mac available or busy.")
            now = int(time.time())
            secret = secrets.token_urlsafe(32)
            mac = uuid4().hex
            db.execute(
                """INSERT INTO offers VALUES(?,?,?,?,?,?,?,?,'free',?,?,NULL)""",
                (
                    mac,
                    digest(secret),
                    actor.project,
                    request.repository,
                    actor.id,
                    request.sender,
                    request.label,
                    request.revision,
                    now + 900,
                    now,
                ),
            )
            record(db, actor, "mac_free", name=request.label)
            return {"mac": mac, "secret": secret, "state": "free"}

    def dispatch(self, actor, request):
        from .store import Problem, Actor

        with self.transaction(True) as db:
            now = int(time.time())
            row = db.execute(
                """SELECT o.*,m.name FROM offers o JOIN members m ON m.id=o.receiver
                JOIN projects p ON p.id=o.project WHERE o.id=? AND o.project=? AND o.sender=?
                AND state='free' AND seen>=? AND deadline>? AND o.repository=p.repository""",
                (request.mac, actor.project, actor.id, now - 45, now),
            ).fetchone()
            if not row:
                raise Problem(409, "That Mac is unavailable. Refresh project status.")
            target = Actor(actor.project, row["receiver"], row["name"], False, "Codex")
            result = self._change(
                db,
                actor,
                "delegated",
                Task(title=request.title, summary=request.summary, paths=request.paths),
                target=target,
                offer=row,
            )
            db.execute(
                "UPDATE offers SET task_id=?,state='queued',deadline=? WHERE id=?",
                (result["task"]["id"], now + 45, row["id"]),
            )
            return result

    def signal(self, actor, request):
        from .store import Problem, digest

        actor.require_member()
        self.expire(actor)
        with self.transaction(True) as db:
            row = db.execute(
                """SELECT o.* FROM offers o JOIN projects p ON p.id=o.project
                WHERE digest=? AND receiver=? AND project=? AND o.repository=p.repository""",
                (digest(request.secret), actor.id, actor.project),
            ).fetchone()
            if not row:
                raise Problem(404, "Offer unavailable.")
            state = row["state"]
            if state not in ("free", "queued", "running"):
                return {"state": state}
            if request.action == "stop":
                state = "stopped"
            elif request.action in ("review", "failed"):
                if state != "running":
                    raise Problem(409, "Run has not started.")
                state = request.action
            elif state == "queued":
                state = "running"
                db.execute(
                    "UPDATE offers SET deadline=? WHERE id=?", (int(time.time()) + 1320, row["id"])
                )
            db.execute("UPDATE offers SET seen=? WHERE id=?", (int(time.time()), row["id"]))
            if state != row["state"]:
                task = transition(db, row, replace(actor, agent="Codex"), state)
                if state == "running":
                    return {"state": state, "task": task}
            return {"state": state}
