PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS instance (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    id TEXT NOT NULL
);
INSERT OR IGNORE INTO instance VALUES(1, lower(hex(randomblob(16))));
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    repository TEXT,
    cursor INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    project TEXT NOT NULL REFERENCES projects,
    name TEXT NOT NULL,
    normalized TEXT NOT NULL,
    owner INTEGER NOT NULL,
    UNIQUE(project, normalized)
);
CREATE TABLE IF NOT EXISTS credentials (
    digest TEXT PRIMARY KEY,
    member TEXT NOT NULL REFERENCES members,
    agent TEXT,
    UNIQUE(member, agent)
);
CREATE TABLE IF NOT EXISTS tasks (
    project TEXT NOT NULL REFERENCES projects,
    id INTEGER NOT NULL,
    normalized TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    PRIMARY KEY(project, id),
    UNIQUE(project, normalized)
);
CREATE TABLE IF NOT EXISTS events (
    project TEXT NOT NULL REFERENCES projects,
    cursor INTEGER NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(project, cursor)
);
CREATE TABLE IF NOT EXISTS profiles (
    member TEXT PRIMARY KEY REFERENCES members,
    github TEXT NOT NULL,
    image TEXT NOT NULL
);

-- One team per host. Older projects and per-project credentials stay separate.
CREATE TABLE IF NOT EXISTS team_projects (
    project TEXT PRIMARY KEY REFERENCES projects,
    home INTEGER UNIQUE CHECK(home=1 OR home IS NULL)
);
CREATE TABLE IF NOT EXISTS team_links (
    person TEXT NOT NULL REFERENCES members,
    project TEXT NOT NULL REFERENCES team_projects,
    member TEXT UNIQUE NOT NULL REFERENCES members,
    PRIMARY KEY(person,project)
);
CREATE TABLE IF NOT EXISTS team_agents (
    digest TEXT PRIMARY KEY,
    person TEXT NOT NULL REFERENCES members,
    agent TEXT NOT NULL,
    UNIQUE(person,agent)
);
CREATE TABLE IF NOT EXISTS pairings (
    digest TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    target TEXT,
    expires INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending'
);
INSERT OR IGNORE INTO team_projects
    SELECT id,1 FROM projects ORDER BY rowid LIMIT 1;
INSERT OR IGNORE INTO team_links
    SELECT id,project,id FROM members WHERE owner AND project IN
    (SELECT project FROM team_projects WHERE home=1);

-- A short, single-use offer from a specific Mac to one trusted project member.
CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY,
    digest TEXT UNIQUE NOT NULL,
    project TEXT NOT NULL REFERENCES projects,
    repository TEXT NOT NULL,
    receiver TEXT NOT NULL REFERENCES members,
    sender TEXT NOT NULL REFERENCES members,
    label TEXT NOT NULL,
    revision TEXT NOT NULL,
    state TEXT NOT NULL,
    deadline INTEGER NOT NULL,
    seen INTEGER NOT NULL,
    task_id INTEGER,
    UNIQUE(project,task_id)
);
CREATE INDEX IF NOT EXISTS offer_status ON offers(project,state);
