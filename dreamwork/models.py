"""Shared validation for the web API, CLI and MCP tools."""

import re
import unicodedata
from typing import Annotated, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

Name = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[^\x00-\x1f]+$"
    ),
]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Branch = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255, pattern=r"^\S+$")
]
Commit = Annotated[str, StringConstraints(pattern=r"^[0-9a-fA-F]{7,64}$")]
Pull = Annotated[
    str,
    StringConstraints(
        max_length=400, pattern=r"^https://github\.com/[\w.-]+/[\w.-]+/pull/[1-9][0-9]*/?$"
    ),
]
Number = Annotated[int, Field(ge=1, le=2**53 - 1)]
Cursor = Annotated[int, Field(ge=0, le=2**53 - 1)]
Paths = Annotated[list[Annotated[str, StringConstraints(max_length=400)]], Field(max_length=40)]


def canonical(value: str) -> str:
    return unicodedata.normalize("NFC", " ".join(value.split())).casefold()


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Person(Input):
    name: Name


class Profile(Input):
    github: str | None = Field(max_length=39, pattern=r"^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$")


RepositoryName = Annotated[str, Field(max_length=200, pattern=r"^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$")]


class Repository(Input):
    repository: RepositoryName | None

    @field_validator("repository")
    @classmethod
    def check_repo(cls, value):
        if value and value.split("/")[1] in (".", ".."):
            raise ValueError("Use a GitHub owner/repository")
        return value


class Project(Repository, Person):
    repository: RepositoryName | None = None


class Plan(Input):
    paths: Paths | None = None
    branch: Branch | None = None
    draft_pr: Pull | None = None

    @field_validator("paths")
    @classmethod
    def clean_paths(cls, paths):
        if paths is None:
            return None
        unique = {}
        for path in paths:
            path = unicodedata.normalize("NFC", path.replace("\\", "/"))
            parts = [part for part in path.split("/") if part not in ("", ".")]
            if (
                not parts
                or path.startswith(("/", "~"))
                or ".." in parts
                or re.search(r"[\x00-\x1f*?\[\]:]", path)
            ):
                raise ValueError(
                    "Use literal repository-relative files or folders, without globs or .."
                )
            path = "/".join(parts)
            unique.setdefault(path.casefold(), path)
        return list(unique.values())


class Task(Plan):
    title: Title
    summary: Text | None = None


class Claim(Plan):
    expected_cursor: Number | None = None
    partner: Name | None = None
    task_id: Number | None = None
    title: Title | None = None

    @model_validator(mode="after")
    def target(self) -> Self:
        if (self.task_id is None) == (self.title is None):
            raise ValueError("Supply exactly one of task_id or a new title")
        return self


class Update(Plan):
    expected_cursor: Number | None = None
    task_id: Number
    summary: Text
    commit: Commit | None = None
    tests: Text | None = None
    remaining: Text | None = None


class Activity(Input):
    since: Cursor = 0
    limit: int = Field(default=50, ge=1, le=100)


def overlap(left: list[str], right: list[str]) -> list[str]:
    """Report the more specific path, comparing whole path segments."""
    result = set()
    for a in left:
        for b in right:
            x, y = a.casefold() + "/", b.casefold() + "/"
            if x.startswith(y):
                result.add(a)
            elif y.startswith(x):
                result.add(b)
    return sorted(result)


class Pair(Person):
    # Only agents target a specific, already signed-in member.
    target: str | None = Field(default=None, pattern="^[0-9a-f]{32}$")


class Decision(Input):
    code: str = Field(pattern="^[0-9]{6}$")
    allow: bool
    existing: str | None = Field(default=None, pattern="^[0-9a-f]{32}$")


class Offer(Input):
    label: Name
    sender: str = Field(pattern="^[0-9a-f]{32}$")
    repository: RepositoryName
    revision: str = Field(pattern="^[0-9a-f]{40}$")


class Dispatch(Input):
    mac: str = Field(pattern="^[0-9a-f]{32}$")
    title: Title
    summary: Text
    paths: Paths = Field(default_factory=list)

    _clean = field_validator("paths")(Plan.clean_paths)


class Signal(Input):
    secret: str = Field(min_length=32, max_length=100)
    action: str = Field(pattern="^(poll|review|failed|stop)$")
