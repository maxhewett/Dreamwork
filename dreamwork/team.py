"""Team access is explicit. A person maps to one member per shared project."""

import secrets
import time
from uuid import uuid4

from .models import canonical


def home(db):
    return db.execute("SELECT project FROM team_projects WHERE home=1").fetchone()[0]


def directory(db, person):
    return [
        dict(row)
        for row in db.execute(
            """SELECT p.id,p.name,p.repository,m.owner FROM team_links l
        JOIN projects p ON p.id=l.project JOIN members m ON m.id=l.member
        WHERE person=? ORDER BY p.rowid""",
            (person,),
        )
    ]


def agent_names(db, member):
    return [
        row[0]
        for row in db.execute(
            """SELECT agent FROM credentials WHERE member=? AND agent IS NOT NULL
        UNION SELECT agent FROM team_agents JOIN team_links USING(person) WHERE member=?
        ORDER BY agent""",
            (member, member),
        )
    ]


def returning_member(db, name):
    # Never upgrade a project-only invitation or issue an extra host admin credential.
    return db.execute(
        """SELECT m.id,m.name FROM members m
        JOIN team_links l ON m.id=l.person AND m.id=l.member
        WHERE normalized=? AND NOT owner""",
        (canonical(name),),
    ).fetchone()


class Team:
    def workspace(self, actor):
        from .store import Problem

        actor.require_member()
        if not actor.person:
            raise Problem(403, "A paired team membership is required.")
        with self.transaction() as db:
            requests = [
                dict(row)
                for row in db.execute(
                    """SELECT code,name,target,expires FROM pairings WHERE state='pending'
                AND expires>? AND (target=? OR (target IS NULL AND ?)) ORDER BY rowid""",
                    (int(time.time()), actor.person, actor.admin),
                )
            ]
            for item in requests:
                if not item["target"] and (prior := returning_member(db, item["name"])):
                    item.update(existing=prior["id"], name=prior["name"])
            return dict(projects=directory(db, actor.person), requests=requests)

    def shared_project(self, actor, project):
        from .store import Problem, member, record

        actor.require_member()
        if not actor.person:
            raise Problem(403, "A paired team membership is required.")
        with self.transaction(True) as db:
            if db.execute(
                """SELECT 1 FROM team_projects t JOIN projects p ON p.id=t.project
                WHERE lower(p.repository)=lower(?) OR lower(p.name)=lower(?)""",
                (project.repository, project.name),
            ).fetchone():
                raise Problem(409, "This project or repository is already in the switcher.")
            pid = uuid4().hex
            db.execute(
                "INSERT INTO projects(id,name,repository) VALUES(?,?,?)",
                (pid, project.name, project.repository),
            )
            db.execute("INSERT INTO team_projects(project) VALUES(?)", (pid,))
            for row in db.execute("""SELECT m.id,m.name,m.owner FROM members m JOIN team_links l
                    ON m.id=l.person AND m.id=l.member"""):
                creator = row["id"] == actor.person
                linked, _ = member(db, pid, row["name"], creator or bool(row["owner"]), issue=False)
                db.execute("INSERT INTO team_links VALUES(?,?,?)", (row["id"], pid, linked.id))
                if creator:
                    record(
                        db,
                        linked,
                        "created_project",
                        name=project.name,
                        repository=project.repository,
                    )
            return {"project_id": pid}

    def pair(self, request):
        from .store import Problem, digest

        with self.transaction(True) as db:
            now = int(time.time())
            db.execute("DELETE FROM pairings WHERE expires<=?", (now,))
            if db.execute("SELECT count(*) FROM pairings").fetchone()[0] >= 64:
                raise Problem(429, "Too many requests. Try again in a few minutes.")
            secret = "dw_" + secrets.token_urlsafe(32)
            while True:
                code = f"{secrets.randbelow(1000000):06d}"
                if not db.execute("SELECT 1 FROM pairings WHERE code=?", (code,)).fetchone():
                    break
            db.execute(
                "INSERT INTO pairings(digest,code,name,target,expires) VALUES(?,?,?,?,?)",
                (digest(secret), code, request.name, request.target, now + 300),
            )
            return dict(key=secret, code=code, expires=now + 300)

    def pairing(self, key):
        from .store import digest

        with self.transaction() as db:
            row = db.execute(
                "SELECT state FROM pairings WHERE digest=? AND expires>?",
                (digest(key), int(time.time())),
            ).fetchone()
            return {"state": row[0] if row else "expired"}

    def decide(self, actor, decision):
        from .store import Problem, member, record

        actor.require_member()
        if not actor.person:
            raise Problem(403, "Only team members can approve connections.")
        with self.transaction(True) as db:
            row = db.execute(
                """SELECT * FROM pairings WHERE code=? AND state='pending'
                AND expires>? AND (target=? OR (target IS NULL AND ?))""",
                (decision.code, int(time.time()), actor.person, actor.admin),
            ).fetchone()
            if not row:
                raise Problem(404, "Request unavailable or expired.")
            state = "approved" if decision.allow else "denied"
            db.execute("UPDATE pairings SET state=? WHERE digest=?", (state, row["digest"]))
            if not decision.allow:
                return {"state": state}
            if row["target"]:
                db.execute(
                    """INSERT INTO team_agents VALUES (?,?,?)
                    ON CONFLICT(person,agent) DO UPDATE SET digest=excluded.digest""",
                    (row["digest"], actor.person, row["name"]),
                )
                record(db, actor, "paired_agent", name=row["name"])
            else:
                prior = returning_member(db, row["name"])
                if prior:
                    if decision.existing != prior["id"]:
                        raise Problem(
                            409, "Member already paired. Review the request to link this device."
                        )
                    db.execute(
                        "INSERT INTO credentials VALUES(?,?,NULL)", (row["digest"], prior["id"])
                    )
                    record(db, actor, "linked_device", name=prior["name"])
                    return {"state": state}
                first = home(db)
                person, _ = member(db, first, row["name"], issue=False)
                db.execute("INSERT INTO credentials VALUES(?,?,NULL)", (row["digest"], person.id))
                for project in directory(db, actor.person):
                    pid = project["id"]
                    linked = (
                        person if pid == first else member(db, pid, row["name"], issue=False)[0]
                    )
                    db.execute("INSERT INTO team_links VALUES(?,?,?)", (person.id, pid, linked.id))
                    record(db, self.resolve(db, actor, pid), "paired_member", name=row["name"])
            return {"state": state}
