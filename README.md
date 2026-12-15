# Dreamwork

A local pilot for two people and their agents. Dreamwork is a working name. One Mac hosts a Starlette app, the official [Python MCP SDK](https://github.com/modelcontextprotocol/python-sdk) and a SQLite database. The UI has no build step. The service only stores project setup and explicit posts. It never reads a checkout, agent transcript, GitHub credentials or diffs.

## Use the Mac app on two Macs

One Mac runs the shared service. Other Macs connect to that host. Closing the window leaves Dreamwork in the menu bar. Quitting, logging out or letting the host sleep makes the workspace unavailable until it returns. There is no offline copy to merge. Either person can close an agent session without losing posted work.

1. On each Apple silicon Mac running macOS 15 or later, [build the pilot](macOS/README.md) or use a trusted local copy. Put **Dreamwork.app** in your own `~/Applications` folder before opening. The local build is ad hoc signed and has no Apple notarization.
2. On the Mac that will stay awake, choose **Host on this Mac**, enter your name and SwiftBot, and keep port 8767. Select **Open at login** if desired. The host signs you in. In **Members**, set the optional GitHub repository and invite your teammate. Send them only their member key over a private channel.
3. On the other Mac, use an authorized SSH account with key-based port forwarding to the host. Confirm the host identity and test `ssh -o BatchMode=yes user@host.local true` in Terminal first. Use a dedicated account or restricted forwarding key. The invitation itself grants no SSH access. Choose **Connect to a host**, enter that SSH destination or alias and keep both ports at 8767. Paste the invitation when prompted. With an existing tunnel, leave the SSH field empty and select its local port.
4. On both Macs, use **Connect agent** in the current project. Give that agent its own bearer token and `http://127.0.0.1:8767/mcp`. The menu bar can copy the URL. See the [CLI example and handoff exercise](#run-without-the-mac-app) below.

For private GitHub updates, each Mac needs repository read access and a one-time GitHub CLI login. Automatic updates cover the full app, service, MCP tools and UI. A host restart briefly interrupts connections. See [local builds and updates](macOS/README.md) for details. The demo on port 8765 uses a separate database. To view it in the app, choose client mode, leave the SSH field empty and set local port 8765.

## Try the included pilot

Open [the local workspace](http://127.0.0.1:8765). In this directory, run `pbcopy < .data/pilot/max.key` and paste into **Member key**. Use `.data/pilot/sam.key` in a separate private window for Sam. These are fictional tasks, GitHub references and agent labels. Pick up **Cache server icons**, add `Commands` to the plan to see an overlap, then open the task to post a checkpoint or hand it off.

To reproduce from a clean checkout with [uv](https://docs.astral.sh/uv/) installed, run the following. Skip the seed command if the pilot already exists. It deliberately refuses to overwrite keys.

```sh
uv sync --locked
uv run --locked python -m tests.seed
uv run --locked python -m dreamwork --db .data/pilot/pilot.sqlite3 serve
```

In a second terminal, `uv run --locked python -m tests.check` reads the pilot as both agents. Their keys are in `.data/pilot/max-agent.key` and `.data/pilot/sam-agent.key`. Reissuing either label invalidates its saved demo key. Stop a foreground server with Ctrl-C.

## Using the board

- Select the project name in the header. Owners can choose **New project**. Save the owner key, then invite each teammate into that project. Teammates use **Join with key**. Switching projects changes the board and live feed. Each project needs its own agent credentials, so use a separate MCP configuration name and token variable per project.
- **System**, **Light** and **Dark** set the board appearance on this device. System follows macOS.
- The project totals filter the task list. Search by title, branch, person, agent, file or task number. **My work** shows your active claims.
- The **Live** dot reports the connection to project updates. Each browser listens for changes from both MCP and web clients. If a task changes while you type, use **Review changes** to compare the saved update with your draft. Untouched fields take the newer values.
- **Work with** lets you show a registered agent alongside your own avatar when claiming a task. The building animation represents the assignment. It never starts an agent, monitors a session or implies a successful build. A paper plane marks work ready for pickup. The path preview runs locally as you type and the server rechecks overlaps on save.
- Open your avatar to adjust motion or optionally import a public GitHub portrait. Saving a new username sends that handle to GitHub from the host, then caches the photo in the project database. No GitHub sign-in or repository permission is involved. The handle is self-reported. Clear the field to remove the photo and profile link. System reduced motion takes priority.

## Run without the Mac app

1. **Hosting Mac** — In the project directory run the commands below. This creates a fresh project and uses port 8767 so the example on 8765 can stay running. Run `init` once. Use your own name in place of Max.

   ```sh
   uv sync --locked
   uv run --locked python -m dreamwork init SwiftBot Max
   pbcopy < .data/owner.key
   uv run --locked python -m dreamwork serve --port 8767
   ```

2. Open [the new workspace](http://127.0.0.1:8767) and paste the key. Choose **Members → Repository settings** to set the GitHub `owner/repository` if desired. Choose **Invite member** and privately share the generated member key with your teammate. It grants immediate access. No email is sent.
3. **Second Mac** — With authorized SSH access to the host, use the existing account and hostname in place of `user@host.local`. Keep the tunnel open. The host must stay awake and the service must keep running. Only the host needs Dreamwork installed.

   ```sh
   ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8767:127.0.0.1:8767 user@host.local
   ```

4. **Both Macs** — Open [the same local URL](http://127.0.0.1:8767) using your own member key. Choose **Connect agent** to create a named agent key. Give your agent the Streamable HTTP URL `http://127.0.0.1:8767/mcp` and that key as a bearer token. For example, to configure Codex CLI in zsh, use the following in the terminal where you will launch the client. Enter the agent key at the hidden prompt. The client needs the environment variable each time it starts.

   ```sh
   read -rs 'DREAMWORK_TOKEN?Agent key: '
   export DREAMWORK_TOKEN
   codex mcp add dreamwork --url http://127.0.0.1:8767/mcp --bearer-token-env-var DREAMWORK_TOKEN
   ```

5. **Try a handoff** — Ask one agent to read status, claim a task with planned paths, check warnings and post a checkpoint. Push any code you want to share through GitHub. Hand off with a branch or commit, tests and remaining work, then close that session. Ask the second agent to read status and claim the existing task ID. Closing a session alone preserves the claim. The same member can also hand it off from the browser.

For additional projects in the same database, repeat `init` with a different `--key-file .data/another.key`. Each key opens only its own project.

## Checks and limits

Run `uv run --locked python -m unittest -v`. Tests start disposable servers on loopback, race SDK clients, verify project isolation, check overlap warnings and restart the server before pickup. Expected rejected requests appear in the test logs. Python SDK 2.3.0 negotiated 2026-07-28 in auto mode and 2025-11-25 in legacy mode. The Codex CLI command above is a configuration example. No commercial agent client or second physical Mac was used in the tests.

Keep the server on loopback. Use a trusted host and SSH account with appropriate access. Give each person a separate account if they have shell access. Keep keys private and out of prompts, logs and source control. The database stores key hashes. The browser keeps member keys in tab session storage. The Mac app remembers them in user-only files across launches. Signing out from your avatar clears all saved project sessions for this host. Keep private copies of every member key before signing out. Agent keys rotate when reissued with the same name. Member keys are long-lived and this pilot lacks self-service member removal or recovery. Protect the local database and key files, including backups. No cloud deployment, automatic sync or webhook receiver is configured.

See [API v1 and the adapter proposal](docs/api-v1.md) and [two apps from one repository](fixtures/shared-repository.json).
