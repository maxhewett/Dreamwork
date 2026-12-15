import argparse
import os
from pathlib import Path

import uvicorn

from .models import Person, Repository
from .server import create_app
from .store import Store


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description="Dreamwork local workspace")
    parser.add_argument("--db", default=".data/workspace.sqlite3")
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init", help="Create a new private project")
    init.add_argument("project")
    init.add_argument("owner")
    init.add_argument("--repo", help="GitHub owner/repository")
    init.add_argument("--key-file", type=Path, default=Path(".data/owner.key"))
    serve = commands.add_parser("serve")
    serve.add_argument("--public-url", help="Exact HTTPS origin served by a trusted reverse proxy")
    serve.add_argument("--port", type=int, default=8765)
    for command in ("pair-agent", "agent"):
        bridge = commands.add_parser(command)
        bridge.add_argument("--host", help="Trusted HTTPS hostname")
        bridge.add_argument("--port", type=int, default=8767)
        bridge.add_argument("--name", required=True)
        bridge.add_argument("--instance", required=True)
        bridge.add_argument("--member", required=True)
    commands.add_parser("local-worker", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.command == "local-worker":
        from .worker import main as start_worker

        return start_worker()
    if args.command in ("pair-agent", "agent"):
        from .bridge import run

        return run(args)
    if args.command == "init":
        project = Person(name=args.project)
        owner = Person(name=args.owner)
        repo = Repository(repository=args.repo)
        db = Store(args.db)
        args.key_file.parent.mkdir(parents=True, exist_ok=True)
        if args.key_file.exists():
            parser.error(
                "Key file already exists. Use a different --key-file for a second project."
            )
        with args.key_file.open("x") as f:
            print(db.create(project, owner, repo), file=f)
        print(f"Created {project.name}. Sign in with the member key in {args.key_file}.")
    else:
        uvicorn.run(
            create_app(args.db, args.public_url),
            host="127.0.0.1",
            port=args.port,
            access_log=False,
            timeout_graceful_shutdown=3,
        )


if __name__ == "__main__":
    main()
