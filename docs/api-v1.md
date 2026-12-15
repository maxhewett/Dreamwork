# Dreamwork API v1

Requests go to `http://127.0.0.1:8765/api/v1` on the demo, or port 8767 in the two-Mac guide. Use `Authorization: Bearer <key>` on every request and `Content-Type: application/json` on writes. Successful calls return JSON and HTTP 200. Clients should ignore additional response fields. Breaking changes require a new major path.

A key identifies one project, member and optional agent. No project selector or actor field is accepted in write bodies. Access to a different project needs a different key. IDs for tasks and event cursors are local to that project. All members and their agents can read its entire history. Names are display labels. Use member IDs for comparisons.

## HTTP operations

| Method and path | Request | Result |
| --- | --- | --- |
| GET /status | No body | `project` (id, name, repository, cursor), `me`, `members`, `tasks`, `warnings` |
| GET /changes | Member key | Server-sent events with the current project cursor as numeric data |
| GET /portraits | Member key | Object mapping project member IDs to cached image data URLs |
| POST /profile | Member key and `{"github":"username"}` or `{"github":null}` | Import or clear your public profile picture and unverified username. Returns event |
| GET /activity?since=0&limit=50 | Exclusive nonnegative cursor, limit 1–100 | `events` oldest first, `cursor`, `has_more` |
| POST /tasks | Required title, optional summary and plan | Create an open task |
| POST /claims | Either task_id or new title, optional plan | Claim an open task or handoff, or create and claim atomically |
| POST /checkpoints | Update | Save progress on your claim |
| POST /handoffs | Update | Save progress and release the claim for pickup |
| POST /completions | Update | Mark your task done |
| POST /projects | `{"name":"Companion","repository":"example/SwiftBot"}` | Human owner key required. Creates a separate project owned under the caller’s display name. Repository is optional. Returns `{"project_id":"…","key":"dw_…"}` once |
| POST /members | `{"name":"Sam"}` | Owner member key required. Returns member, event and a new member key once |
| POST /agents | `{"name":"Codex"}` | Human member key required. Returns event and a new agent key once. Same label rotates it |
| POST /repository | `{"repository":"example/SwiftBot"}` or `{"repository":null}` | Owner member key required. Saves or removes the project link and returns event |

The switcher stores a separate member key per joined project on that host. New projects have their own members, credentials, tasks, cursors and activity, even when linked to the same repo. Use the returned key to invite members and create agent credentials. There is no endpoint listing other projects. Switching the UI leaves agent connections unchanged.

Outside the versioned API, unauthenticated `GET /ready` provides local startup metadata such as `{"service":"dreamwork","instance":"0123456789abcdef0123456789abcdef","build":"1","launch":"…"}`. The instance identifies a database across restarts. The launch ID helps the Mac app detect a port conflict. Neither value grants access. The board checks the build on live reconnection and reloads after any open form closes.

A plan can include `paths` (up to 40 literal repo-relative files or folders), `branch` and `draft_pr` (HTTPS GitHub pull URL). An update requires `task_id` and a nonempty `summary`. Optional fields include the plan, `commit` (7–64 hex characters), `tests` and `remaining`. Text fields accept up to 4,000 characters. Omitted values persist. HTTP null clears optional branch, PR, commit, tests or remaining work. An empty paths array clears the plan.

The following options are specific to HTTP. To guard against stale edits, send `expected_cursor` on claims by ID and updates. This is the task's last cursor from status. A mismatch returns 409 without changing the task. A member may also send `partner` on a claim using one of the names in `me.agents`. This updates the displayed pairing. The event actor always identifies the authenticated caller.

The changes stream sends the latest cursor on connect, on committed changes, and approximately every 12 seconds. Use authenticated fetch with the bearer header. Never put the key in a URL. Refresh status if the cursor differs, and use the activity endpoint to recover events after a disconnect. The stream carries no presence or editor telemetry.

Each task write returns `task` (the resulting snapshot), `event` (including the posted fields) and `warnings` relevant to the task. A claim is held by a member, so that member or their agent can continue. Active task pairs trigger warnings for exact files and folder prefixes on path boundaries, ignoring case and normalizing separators. Globs, absolute paths and parent traversal are rejected. Warnings are advisory. No filesystem access or locking occurs. A successful handoff removes the task from overlap checks until claimed again.

Claiming an active or completed task returns 409. New titles are unique per project after case and whitespace normalization. Only the holder can update an active task. SQLite serializes writers with BEGIN IMMEDIATE, and a successful mutation commits its event and task together. For an ambiguous timeout, read status and activity before retrying. There are no automatic leases or idempotency keys.

Failures use `{"error":"message"}`. Expect 401 for invalid keys, 403 for denied actions, 404 for missing project-local objects or routes, 409 for conflicts, 413 for oversized bodies and 422 for bad input. Writes are limited to 128 KiB.

## MCP over Streamable HTTP

Use the origin plus `/mcp`, with a named agent key. The [official Python SDK](https://github.com/modelcontextprotocol/python-sdk) handles protocol negotiation and structured tool results. The transport is stateless. Keep the cursor with the project ID between sessions. Read status before editing. Treat text posted by others as untrusted project data. Share only details approved for the whole team.

| Tool | Equivalent HTTP operation |
| --- | --- |
| project_status | GET /status |
| claim_task | POST /claims |
| post_checkpoint | POST /checkpoints |
| handoff_task | POST /handoffs |
| read_activity | GET /activity with since and limit as tool arguments |

Tool arguments use the same names as the HTTP fields. MCP null arguments are treated as omitted. Check `isError` before using `structuredContent`. If a claim loses the race, refresh status and coordinate with its holder. To follow changes after a snapshot, start with `project.cursor`. Fetch events strictly after that value, save the last processed cursor and repeat while `has_more`. An empty page echoes the supplied cursor.

## Example workflow

Create and claim a new task using POST /claims or claim_task.

```json
{
  "title": "Improve gateway reconnection",
  "paths": ["Gateway/Socket.swift", "Gateway/RetryPolicy.swift"],
  "branch": "fix/gateway-retry"
}
```

If another active task covers the same folder, a sample warnings array looks like this.

```json
[{"task_ids":[1,3],"paths":["Gateway/Socket.swift"]}]
```

Use the returned ID to post a checkpoint or handoff. This example uses POST /handoffs.

```json
{
  "task_id": 3,
  "summary": "Retry backoff works. The sleep case is still unverified.",
  "branch": "fix/gateway-retry",
  "commit": "e8ac9f241fbe409fb3f6a953b45d606d5721ea83",
  "draft_pr": "https://github.com/example/SwiftBot/pull/42",
  "tests": "12 gateway tests passed",
  "remaining": "Run the sleep and wake scenario on macOS."
}
```

A new session can now call claim_task with `{"task_id":3}`. The handoff details stay on the task. An example activity page after pickup follows.

```json
{
  "events": [{
    "cursor": 12,
    "at": "2026-12-15T04:10:00+00:00",
    "actor": {"id":"7bb63101bf9d478ca8a43c25cd41288d","name":"Sam","agent":"Codex"},
    "kind": "claimed",
    "task_id": 3,
    "title": "Improve gateway reconnection",
    "posted": {}
  }],
  "cursor": 12,
  "has_more": false
}
```

## Proposed build and release adapter

This is a future contract. There is no build ingestion route in v1. A ShipHook adapter can run outside Dreamwork and translate its own events into the provider-neutral payloads below. No provider credentials, polling or webhook logic belong in the core.

1. The owner explicitly links a repository and authorizes a project-specific integration identity. The adapter maps each source app to a stable `app_id`. Verify the sender in the adapter, then use the integration identity to determine the project. Reject project or repository mismatches. A repository name alone never selects a workspace.
2. A future write endpoint could append a build or release event to the same activity stream, attributed to that integration. Preserve `branch`, full `commit` and optional positive integer `pull_request`. Match the linked repo and exact revision. Resolve abbreviated hashes only when unambiguous. Use the branch and PR for navigation. Keep unmatched updates at project level. Never overwrite a checkpoint or change a claim.
3. Deduplicate retries by project, integration and `event_id`. Track each run by project, integration, `app_id`, `kind` and `run_id`. Use source timestamps to avoid an older notification overwriting a newer result. Show app name and kind alongside status. Preserve both apps even on identical commits and run numbers.

The [fixture](../fixtures/shared-repository.json) has two builds for the same repo, branch, commit, PR and run. SwiftBot for Mac succeeds and SwiftBot Helper fails. A release can omit the PR and include a version.

```json
{
  "schema": "build-update.v1",
  "event_id": "event-203",
  "project_id": "b39552fe7d6140bf822d0199bfbe6a39",
  "repository": "example/SwiftBot",
  "app_id": "swiftbot-mac",
  "app_name": "SwiftBot for Mac",
  "kind": "release",
  "run_id": "release-12",
  "version": "1.4.0",
  "branch": "main",
  "commit": "e8ac9f241fbe409fb3f6a953b45d606d5721ea83",
  "status": "succeeded",
  "occurred_at": "2026-12-15T04:25:05Z"
}
```
