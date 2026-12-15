"""Local stdio transport for the authenticated, stateless Dreamwork HTTP server."""

import hashlib
import json
import os
import re
import sys
from http.client import HTTPConnection, HTTPSConnection
from pathlib import Path


def request(args, method, path, data=None, key=None, version=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if getattr(args, "project", None):
        headers["X-Dreamwork-Project"] = args.project
    if key:
        headers["Authorization"] = "Bearer " + key
    if version:
        headers["MCP-Protocol-Version"] = version
    if args.host:
        if not re.fullmatch(r"(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}", args.host):
            raise SystemExit("Invalid HTTPS hostname.")
        http = HTTPSConnection(args.host, timeout=15)
    else:
        http = HTTPConnection("127.0.0.1", args.port, timeout=15)
    try:
        http.request(method, path, json.dumps(data) if data else None, headers)
        response = http.getresponse()
        body = response.read()
        if not 200 <= response.status < 300:
            raise SystemExit(
                f"Dreamwork returned {response.status}. Check the host and agent pairing."
            )
        return json.loads(body) if body else None
    finally:
        http.close()


def run(args):
    ready = request(args, "GET", "/ready")
    if ready.get("service") != "dreamwork" or ready["instance"] != args.instance:
        raise SystemExit("The Dreamwork host changed. Copy fresh setup instructions from the app.")
    if not all(re.fullmatch("[0-9a-f]{32}", v) for v in (args.instance, args.member)):
        raise SystemExit("Invalid workspace or member.")
    folder = Path.home() / "Library/Application Support/Dreamwork/agents"
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    label = hashlib.sha256(f"{args.host or args.port}/{args.name}".encode()).hexdigest()[:20]
    file = folder / f"{args.instance}-{args.member}-{label}.key"
    pending = file.with_suffix(".pending")
    if args.command == "pair-agent":
        pair = request(args, "POST", "/api/v1/pair", {"name": args.name, "target": args.member})
        pending.write_text(pair["key"])
        print("Match this code and approve in Dreamwork within five minutes:", pair["code"])
        return
    if pending.exists():
        state = request(args, "GET", "/api/v1/pair", key=pending.read_text())["state"]
        if state == "approved":
            os.replace(pending, file)
        elif state == "expired":
            # The approval receipt expires. A granted credential itself is durable.
            try:
                request(
                    args,
                    "POST",
                    "/mcp",
                    {"jsonrpc": "2.0", "method": "ping", "id": 1},
                    key=pending.read_text(),
                )
            except SystemExit:
                pending.unlink()
            else:
                os.replace(pending, file)
        elif state == "denied":
            pending.unlink()
        elif not file.exists():
            raise SystemExit("Approve the matching request in Dreamwork first.")
    if not file.exists():
        raise SystemExit("Pair this agent in Dreamwork first.")
    key = file.read_text()
    version = None
    for line in sys.stdin:
        if not line.strip():
            continue
        message = json.loads(line)
        result = request(args, "POST", "/mcp", message, key, version)
        if result is not None:
            if message.get("method") == "initialize":
                version = result.get("result", {}).get("protocolVersion")
            print(json.dumps(result, separators=(",", ":")), flush=True)
