# Dreamwork for Mac

Use [the two-Mac guide](../README.md#use-the-mac-app-on-two-macs) for first launch. Both roles use the same app. The bundled Python service listens only on loopback.

## Network options

**Cloudflare Tunnel or a reverse proxy** — In the host menu, open **Connection Settings**. Enter the exact external address in **Public URL**, for example `https://team.example.com`. Save to restart the bundled service. Point the tunnel at `http://127.0.0.1:8767` or the selected local port. Keep the original public Host header. Leave Cloudflare’s [HTTP Host Header override](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/#httphostheader) blank unless setting it to that exact public hostname. The board, live stream and MCP use the same hostname. Use HTTPS externally. The app does not install or configure a tunnel.

A 400 “Invalid host header” means the incoming hostname is outside the allowlist. Check the host version, saved URL and any tunnel host override. A 403 “Invalid origin” means the browser origin differs. The public URL accepts a single DNS hostname over HTTPS on the standard port. Empty keeps loopback-only host checks. For a source host use `serve --port 8767 --public-url https://team.example.com` or set `DREAMWORK_PUBLIC_URL`. Incoming forwarded headers cannot add hosts.

**SSH** — On the client, confirm your trusted server and authorized key-based forwarding in Terminal. Choose **Connect to a host → Advanced → Use SSH forwarding** and enter the SSH alias or `user@host.local`. Both ports default to 8767. With an existing tunnel, leave the address blank and set the local port. Dreamwork never enables Remote Login or changes SSH settings. For the seeded pilot leave the address blank and enter 8765.

**Access** — The sign-in page, readiness metadata and pairing request form are reachable through a configured tunnel. The board still requires approval or a key. Deny unexpected requests and verify codes over a trusted channel. Additional interactive proxy login pages can prevent the app and MCP helper from connecting.

## Local builds

Use a Mac with Xcode at `/Applications/Xcode.app` and [uv](https://docs.astral.sh/uv/). Run these commands from the repository root.

```sh
uv sync --locked
./macOS/build.sh
./tests/desktop.sh
DREAMWORK_TEST_SERVICE=dist/Dreamwork.app/Contents/MacOS/dreamwork-service .venv/bin/python -m unittest -v
```

The output is `dist/Dreamwork.app` for the build machine’s architecture. Tests use disposable copies, signing keys and databases on this Mac. They exercise two roles on loopback, real WebKit, the bundled service, signed updates and rollback. The test suite does not change login items, access GitHub Releases or require a second Mac.

The app keeps its files in `~/Library/Application Support/Dreamwork/`. The host stores `workspace.sqlite3` and the first `owner.key`. Both roles keep local settings and per-instance session files in `projects-*.json`. Remote session files are separated by hostname. The agent helper keeps per-connection keys in `agents/` and prints only the comparison code when pairing. Keys are plaintext in user-only files. Protect the account and its backups. Quit the app and back up the entire directory before moving a host or making database changes. Never share that directory with clients.

## Offering a Mac

See [Send a task to a free Mac](../README.md#send-a-task-to-a-free-mac). Use the native app for the receiving Mac. Either the app, browser or an MCP agent can send. Each offer makes a new local copy under `~/Library/Application Support/Dreamwork/Runs/` with the origin removed. A started job has a matching log beside the clone. Keep these private. An unused offer can also leave a copy. The app postpones installing an update while its worker is active.

## Automatic updates

The first-run toggle defaults on. **Connection Settings** can turn it off. The host menu displays the update status. Clients have **Check for Updates** in the app menu. Checks start after connection and recur every four hours. The updater tries the GitHub CLI if installed, then downloads the public release directly over HTTPS. No GitHub login is required for public updates. If no release is accessible, the current app keeps working.

Each Mac looks for an architecture-specific signed manifest on the latest GitHub Release. A higher build number triggers archive download. The updater verifies Ed25519, SHA-256, bundle identity, build number, pinned key, macOS code signature and the service startup command. It waits for local forms to close, swaps the complete app in a writable folder, then relaunches. A failed launch request swaps the old app back. This does not recover from a later crash or reverse a database migration.

A host update changes the service, MCP tools and UI for everyone. Boards reconnect and reload after open dialogs close. Native changes reach each Mac independently. Allow for a brief outage and check activity before repeating interrupted writes. Keep changes compatible with earlier clients and databases.

## Prepare a release locally

1. Increase the integer `CFBundleVersion` in `macOS/Info.plist` and update the display version. Build and test as above. Before wider distribution, use Developer ID signing and Apple notarization. The pilot uses ad hoc signing.
2. On the release Mac, run `.venv/bin/python macOS/release.py`. This creates `dist/Dreamwork-arm64.zip` and `dist/Dreamwork-arm64.json` on Apple silicon. Keep the Ed25519 private key in `.data/release-signing.key` backed up privately outside the checkout. Never include it in a commit, archive or release. Only the public verification key belongs in the repository.
3. When ready to distribute, attach both assets unchanged to the same GitHub Release and mark it latest. A push to main alone does not distribute anything. An emergency rollback should be a compatible build with a higher build number.
