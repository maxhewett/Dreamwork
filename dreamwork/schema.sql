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
