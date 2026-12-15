"""One SQLite transaction per operation, including the activity record."""

import hashlib
import json
import secrets
import sqlite3
from contextlib import closing, contextmanager
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .models import (
    Activity,
    Claim,
    Person,
    Repository,
    Task,
    Update,
    canonical,
    overlap,
)


class Problem(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


@dataclass(frozen=True)
class Actor:
    project: str
    id: str
    name: str
    owner: bool
    agent: str | None = None

    def public(self):
        return {"id": self.id, "name": self.name, "agent": self.agent}

    def require_member(self, *, owner=False):
        if self.agent or (owner and not self.owner):
            raise Problem(
                403, "Use the project owner’s member key." if owner else "Use a member key."
            )


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


def issue_key(db, member, agent=None):
    key = "dw_" + secrets.token_urlsafe(32)
    db.execute("INSERT INTO credentials VALUES (?,?,?)", (digest(key), member, agent))
    return key


def member(db, project, name, owner=False):
    actor = Actor(project, uuid4().hex, name, owner)
    try:
        db.execute(
            "INSERT INTO members VALUES (?,?,?,?,?)",
            (actor.id, project, name, canonical(name), owner),
        )
    except sqlite3.IntegrityError:
        raise Problem(409, "That member name is taken.") from None
    return actor, issue_key(db, actor.id)


def record(db, actor, kind, **data):
    cursor = db.execute(
        "UPDATE projects SET cursor=cursor+1 WHERE id=? RETURNING cursor", (actor.project,)
    ).fetchone()[0]
    event = dict(
        cursor=cursor,
        at=datetime.now(timezone.utc).isoformat(),
        actor=actor.public(),
        kind=kind,
        **data,
    )
    db.execute("INSERT INTO events VALUES (?,?,?)", (actor.project, cursor, json.dumps(event)))
    return event


def tasks(db, project):
    rows = db.execute("SELECT snapshot FROM tasks WHERE project=? ORDER BY id", (project,))
    return [json.loads(row[0]) for row in rows]


def warnings(items):
    active = [t for t in items if t["state"] == "active" and t["paths"]]
    conflicts = []
    for i, task in enumerate(active):
        for other in active[:i]:
            paths = overlap(task["paths"], other["paths"])
            if paths:
                conflicts.append(dict(task_ids=[other["id"], task["id"]], paths=paths))
    return conflicts


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript(Path(__file__).with_name("schema.sql").read_text())
            self.instance = db.execute("SELECT id FROM instance").fetchone()[0]

    @contextmanager
    def transaction(self, write=False):
        with closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db

    def create(self, project: Person, owner: Person, repo: Repository):
        with self.transaction(True) as db:
            pid = uuid4().hex
            db.execute(
                "INSERT INTO projects(id,name,repository) VALUES (?,?,?)",
                (pid, project.name, repo.repository),
            )
            actor, key = member(db, pid, owner.name, True)
            record(db, actor, "created_project", name=project.name, repository=repo.repository)
            return key

    def authenticate(self, key):
        with self.transaction() as db:
            row = db.execute(
                """SELECT project,id,name,owner,agent FROM credentials
                                JOIN members ON member=id WHERE digest=?""",
                (digest(key),),
            ).fetchone()
            if not row:
                raise Problem(401, "Invalid or missing project key.")
            return Actor(row["project"], row["id"], row["name"], bool(row["owner"]), row["agent"])

    def create_project(self, actor, project):
        actor.require_member(owner=True)
        key = self.create(project=project, owner=Person(name=actor.name), repo=project)
        return {"project_id": self.authenticate(key).project, "key": key}

    def invite(self, actor, person: Person):
        actor.require_member(owner=True)
        with self.transaction(True) as db:
            invited, key = member(db, actor.project, person.name)
            event = record(db, actor, "invited", name=person.name)
            return dict(member=invited.public(), key=key, event=event)

    def agent(self, actor, person: Person):
        actor.require_member()
        with self.transaction(True) as db:
            # Reissuing the same label rotates the previous key.
            db.execute(
                "DELETE FROM credentials WHERE member=? AND agent=?", (actor.id, person.name)
            )
            key = issue_key(db, actor.id, person.name)
            return dict(key=key, event=record(db, actor, "issued_agent_key", name=person.name))

    def repository(self, actor, repo: Repository):
        actor.require_member(owner=True)
        with self.transaction(True) as db:
            db.execute(
                "UPDATE projects SET repository=? WHERE id=?", (repo.repository, actor.project)
            )
            return dict(event=record(db, actor, "linked_repository", repository=repo.repository))

    def profile(self, actor, profile):
        from .portraits import github_portrait

        actor.require_member()
        image = github_portrait(profile.github) if profile.github else None
        with self.transaction(True) as db:
            db.execute("DELETE FROM profiles WHERE member=?", (actor.id,))
            if image:
                db.execute("INSERT INTO profiles VALUES (?,?,?)", (actor.id, profile.github, image))
            return dict(event=record(db, actor, "changed_profile", github=profile.github))

    def portraits(self, actor):
        actor.require_member()
        with self.transaction() as db:
            return dict(
                db.execute(
                    """SELECT member,image FROM profiles JOIN members
                                   ON members.id=profiles.member WHERE project=?""",
                    (actor.project,),
                )
            )

    def cursor(self, actor):
        with self.transaction() as db:
            return db.execute(
                "SELECT cursor FROM projects WHERE id=?", (actor.project,)
            ).fetchone()[0]

    def status(self, actor):
        with self.transaction() as db:
            project = db.execute("SELECT * FROM projects WHERE id=?", (actor.project,)).fetchone()
            members = db.execute(
                """SELECT id,name,owner,github FROM members LEFT JOIN profiles
                   ON members.id=profiles.member WHERE project=? ORDER BY owner DESC,name""",
                (actor.project,),
            )
            items = tasks(db, actor.project)
            me = asdict(actor)
            if actor.agent is None:
                me["agents"] = [
                    row[0]
                    for row in db.execute(
                        "SELECT agent FROM credentials WHERE member=? AND agent IS NOT NULL ORDER BY agent",
                        (actor.id,),
                    )
                ]
            return dict(
                project=dict(project),
                me=me,
                members=[dict(m) for m in members],
                tasks=items,
                warnings=warnings(items),
            )

    def activity(self, actor, page: Activity):
        with self.transaction() as db:
            rows = db.execute(
                """SELECT payload FROM events WHERE project=? AND cursor>?
                                 ORDER BY cursor LIMIT ?""",
                (actor.project, page.since, page.limit + 1),
            )
            events = [json.loads(row[0]) for row in rows]
            batch = events[: page.limit]
            return dict(
                events=batch,
                cursor=batch[-1]["cursor"] if batch else page.since,
                has_more=len(events) > page.limit,
            )

    def change(self, actor, action: str, request: Task | Claim | Update):
        # Take the write lock BEFORE reading the previous state, on every connection.
        with self.transaction(True) as db:
            pid = actor.project
            # Explicit JSON null clears optional context, omitted values carry forward.
            fields = request.model_dump(exclude_unset=True)
            if fields.get("paths") is None:
                fields.pop("paths", None)
            if fields.get("title") is None:
                fields.pop("title", None)
            task_id = fields.pop("task_id", None)
            expected = fields.pop("expected_cursor", None)
            if task_id is None:
                task_id = db.execute(
                    "SELECT coalesce(max(id),0)+1 FROM tasks WHERE project=?", (pid,)
                ).fetchone()[0]
                task = dict(
                    id=task_id,
                    state="open",
                    assignee=None,
                    paths=[],
                    branch=None,
                    draft_pr=None,
                    commit=None,
                    summary=None,
                    tests=None,
                    remaining=None,
                )
                normalized = canonical(fields["title"])
                try:
                    db.execute(
                        "INSERT INTO tasks VALUES (?,?,?,?)", (pid, task_id, normalized, "{}")
                    )
                except sqlite3.IntegrityError:
                    raise Problem(
                        409, "Task already exists. Refresh status and use its task ID."
                    ) from None
            else:
                row = db.execute(
                    "SELECT snapshot FROM tasks WHERE project=? AND id=?", (pid, task_id)
                ).fetchone()
                if not row:
                    raise Problem(404, "Task not found.")
                task = json.loads(row[0])
                if expected is not None and expected != task["cursor"]:
                    raise Problem(
                        409, "This task changed. Review the latest update before posting."
                    )

            if action == "claimed":
                if task["state"] not in ("open", "handoff"):
                    raise Problem(409, "Task already claimed or completed. Refresh project status.")
                task.update(state="active", assignee=actor.public())
                # A human may pair with their own registered agent. The event
                # always records the actual caller, regardless of the selection.
                if partner := fields.get("partner"):
                    actor.require_member()
                    if not db.execute(
                        "SELECT 1 FROM credentials WHERE member=? AND agent=?", (actor.id, partner)
                    ).fetchone():
                        raise Problem(422, "Choose one of your own connected agents.")
                    task["assignee"]["agent"] = partner
            elif action != "created":
                if task["state"] != "active":
                    raise Problem(409, "Claim this task first.")
                if task["assignee"]["id"] != actor.id:
                    raise Problem(403, "Only the member holding this task can update it.")
                if actor.agent:
                    task["assignee"] = actor.public()
                if action == "handed_off":
                    task.update(state="handoff", assignee=None)
                elif action == "completed":
                    task["state"] = "done"

            task.update(fields)
            event = record(db, actor, action, task_id=task_id, title=task["title"], posted=fields)
            task.update(updated_at=event["at"], updated_by=actor.public(), cursor=event["cursor"])
            db.execute(
                "UPDATE tasks SET snapshot=? WHERE project=? AND id=?",
                (json.dumps(task), pid, task_id),
            )
            conflicts = [w for w in warnings(tasks(db, pid)) if task_id in w["task_ids"]]
            return dict(task=task, event=event, warnings=conflicts)
