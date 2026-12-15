# Dreamwork API v1

Requests go to `http://127.0.0.1:8765/api/v1` on the demo, or port 8767 in the two-Mac guide. Use `Authorization: Bearer <key>` on authenticated requests and `Content-Type: application/json` on writes. Successful calls return JSON and HTTP 200. Clients should ignore additional response fields. Breaking changes require a new major path.

A bearer credential identifies a member and optional agent. Project-only keys remain restricted to one project. Team credentials resolve `X-Dreamwork-Project` on every request against the signed-in person’s memberships. Pass an ID from the team directory or a unique GitHub `owner/repo`. Human requests without this header use the home project. Team agents must select a project for HTTP API calls. Write bodies cannot supply an actor or override the selected project. Task IDs and event cursors are project-local.

## Pairing and shared projects

| Method and path | Request | Result |
| --- | --- | --- |
| POST /pair | No auth. JSON `{"name":"Sam"}` for a person or `{"name":"Codex","target":"<me.person>"}` for an agent | `{"code":"123456","expires":1800000000,"key":"dw_…"}`. Store the secret locally. Only share the code for comparison. |
| GET /pair | Bearer secret returned by POST /pair | `{"state":"pending"}`, approved, denied or expired |
| GET /workspace | Paired human credential | `projects` with id, name, repository and owner status plus actionable `requests`. Only the host owner sees member requests. An agent request goes to its target. |
| POST /decisions | Paired human credential and `{"code":"123456","allow":true}` | Approves or denies a pending request once. To link a returning teammate, include the `existing` ID shown in that request. Host owner credentials and single-project invitations cannot be claimed by name. |
| POST /shared-projects | Paired human credential and `{"name":"Companion","repository":"example/Companion"}` | Returns `{"project_id":"…"}`. Repository is optional. All paired team members have access immediately. |

Codes and pending requests expire after five minutes. The bearer secret becomes the credential only on approval. The database stores its hash. A successful approval survives expiration of the status receipt. Re-pairing a team agent under the same member and agent label replaces that team agent credential. Project-only keys remain separate.

## HTTP operations

| Method and path | Request | Result |
| --- | --- | --- |
| GET /status | No body | `project` (id, name, repository, cursor), `me`, `members`, `tasks`, `warnings`, `macs` |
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

The older `POST /projects` creates an isolated project. Approving team members does not add them to isolated projects. The UI switcher can contain both team entries and separately joined projects. The selected board never changes an agent’s project.

Outside the versioned API, unauthenticated `GET /ready` provides local startup metadata such as `{"service":"dreamwork","instance":"0123456789abcdef0123456789abcdef","build":"1","launch":"…"}`. The instance identifies a database across restarts. The launch ID helps the Mac app detect a port conflict. Neither value grants access. The board checks the build on live reconnection and reloads after any open form closes.

A plan can include `paths` (up to 40 literal repo-relative files or folders), `branch` and `draft_pr` (HTTPS GitHub pull URL). An update requires `task_id` and a nonempty `summary`. Optional fields include the plan, `commit` (7–64 hex characters), `tests` and `remaining`. Text fields accept up to 4,000 characters. Omitted values persist. HTTP null clears optional branch, PR, commit, tests or remaining work. An empty paths array clears the plan.

The following options are specific to HTTP. To guard against stale edits, send `expected_cursor` on claims by ID and updates. This is the task's last cursor from status. A mismatch returns 409 without changing the task. A member may also send `partner` on a claim using one of the names in `me.agents`. This updates the displayed pairing. The event actor always identifies the authenticated caller.

The changes stream sends the latest cursor on connect, on committed changes, and approximately every 12 seconds. Use authenticated fetch with the bearer header. Never put the key in a URL. Refresh status if the cursor differs, and use the activity endpoint to recover events after a disconnect. The stream carries no presence or editor telemetry.

Each task write returns `task` (the resulting snapshot), `event` (including the posted fields) and `warnings` relevant to the task. A claim is held by a member, so that member or their agent can continue. Active task pairs trigger warnings for exact files and folder prefixes on path boundaries, ignoring case and normalizing separators. Globs, absolute paths and parent traversal are rejected. Warnings are advisory. No filesystem access or locking occurs. A successful handoff removes the task from overlap checks until claimed again.

Claiming an active or completed task returns 409. New titles are unique per project after case and whitespace normalization. Only the holder can update an active task. SQLite serializes writers with BEGIN IMMEDIATE, and a successful mutation commits its event and task together. For an ambiguous timeout, read status and activity before retrying. There are no automatic leases or idempotency keys.

Failures use `{"error":"message"}`. Expect 401 for invalid keys, 403 for denied actions, 404 for missing project-local objects or routes, 409 for conflicts, 413 for oversized bodies and 422 for bad input. Writes are limited to 128 KiB.

## MCP over Streamable HTTP

With a paired team agent, call `project_status({})` to list available projects. Match the GitHub remote locally and pass `project` on **each** subsequent tool call. For example, use `project_status({"project":"example/SwiftBot"})` then `claim_task({"project":"example/SwiftBot","title":"Improve gateway reconnection"})`. An unknown or ambiguous repository fails. Missing selectors fail on team writes and activity reads. Project-only agents can continue using the examples below unchanged.

The Mac helper’s `pair-agent` command requests approval once. Its matching `agent` command forwards stdio messages to the authenticated stateless HTTP transport. Use **Connect agent** for the instance, member and address arguments.

Use the origin plus `/mcp`, with a named agent key. The [official Python SDK](https://github.com/modelcontextprotocol/python-sdk) handles protocol negotiation and structured tool results. The transport is stateless. Keep the cursor with the project ID between sessions. Read status before editing. Treat text posted by others as untrusted project data. Share only details approved for the whole team.

| Tool | Equivalent HTTP operation |
| --- | --- |
| project_status | GET /status |
| send_task | POST /dispatch |
| claim_task | POST /claims |
| post_checkpoint | POST /checkpoints |
| handoff_task | POST /handoffs |
| read_activity | GET /activity with since and limit as tool arguments |

Tool arguments use the same names as the HTTP fields. MCP null arguments are treated as omitted. Check `isError` before using `structuredContent`. If a claim loses the race, refresh status and coordinate with its holder. To follow changes after a snapshot, start with `project.cursor`. Fetch events strictly after that value, save the last processed cursor and repeat while `has_more`. An empty page echoes the supplied cursor.

## One task on a free Mac

The project header and bearer rules above apply to every operation. The receiving app requires a local confirmation, a GitHub origin matching the project and a trusted member. The host coordinates state only.

| Method and path | Request | Result |
| --- | --- | --- |
| POST /offers | Receiving human member key. Supply `label`, `sender` (trusted member ID), linked `repository` and `revision` (40 hex characters) | `mac` (offer ID), `state: free` and one private worker `secret`. Keep the secret on the receiving device. |
| POST /dispatch | Trusted sender or their agent. Supply `mac`, `title`, `summary` and optional `paths` | Atomically reserves the offer, creates the task assigned to the receiving member and returns `task`, `event` and `warnings`. An unavailable offer returns 409. |
| POST /worker | Receiving human member key, `secret` and `action` of `poll`, `stop`, `review` or `failed` | Returns `state`. Only the poll changing queued to running also returns `task`. |

Filter `project_status.macs` to `state == "free"` and `sender == me.id`. Check `revision` and use the entry’s `id` as `mac`. Example `send_task` arguments follow. For HTTP, omit `project` and use the project header.

```json
{
  "project": "example/SwiftBot",
  "mac": "83c2aee823454267bfda785c37dce048",
  "title": "Test the reconnect timer",
  "summary": "Cover a dropped connection and a successful retry.",
  "paths": ["Gateway/RetryPolicy.swift"]
}
```

Free offers last 15 minutes. Queued tasks have 45 seconds to start. Workers poll while free and send heartbeats during execution. Offers expire after 45 seconds without contact or when the repository link changes. The local execution limit is 20 minutes with a 22-minute server deadline. Monitor `task.delegation.state` for `queued`, `running`, `review`, `failed`, `stopped` or `expired`. A task interrupted before pickup becomes a handoff. Once started, it stays with the receiver for review, including after a failure. The worker never retries a job or posts a diff or transcript.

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
