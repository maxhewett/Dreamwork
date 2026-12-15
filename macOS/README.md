# Dreamwork for Mac

Use [the two-Mac guide](../README.md#use-the-mac-app-on-two-macs) for first launch. Both roles use the same app. The bundled Python service listens only on loopback. An SSH client forwards its own loopback port to the host. Web-only clients can use the same tunnel. The app never enables Remote Login or changes your SSH settings.

## Local builds

Use a Mac with Xcode at `/Applications/Xcode.app` and [uv](https://docs.astral.sh/uv/). Run these commands from the repository root.

```sh
uv sync --locked
./macOS/build.sh
./tests/desktop.sh
DREAMWORK_TEST_SERVICE=dist/Dreamwork.app/Contents/MacOS/dreamwork-service .venv/bin/python -m unittest -v
```

The output is `dist/Dreamwork.app` for the build machine’s architecture. Tests use disposable copies, signing keys and databases on this Mac. They exercise two roles on loopback, real WebKit, the bundled service, signed updates and rollback. The test suite does not change login items, access GitHub Releases or require a second Mac.

The app keeps its files in `~/Library/Application Support/Dreamwork/`. The host stores `workspace.sqlite3` and the first `owner.key`. Both roles store connection settings, a local service log and per-instance member keys in `projects-*.json`. Keys are plaintext in user-only files. Protect the account and its backups. Quit the app and back up the entire directory before moving a host or making database changes. Never share that directory with clients.

## Automatic updates

The first-run toggle defaults on. **Connection Settings** can turn it off. The status and **Check for Updates** are in the cloud menu. Checks start after connection and recur every four hours. For the private repository, install `gh` at `/opt/homebrew/bin/gh` or `/usr/local/bin/gh` and run `gh auth login` once on each Mac with read access to `maxhewett/Dreamwork`. Only the updater uses the CLI. If no release is accessible, the current app keeps working.

Each Mac looks for an architecture-specific signed manifest on the latest GitHub Release. A higher build number triggers archive download. The updater verifies Ed25519, SHA-256, bundle identity, build number, pinned key, macOS code signature and the service startup command. It waits for local forms to close, swaps the complete app in a writable folder, then relaunches. A failed launch request swaps the old app back. This does not recover from a later crash or reverse a database migration.

A host update changes the service, MCP tools and UI for everyone. Boards reconnect and reload after open dialogs close. Native changes reach each Mac independently. Allow for a brief outage and check activity before repeating interrupted writes. Keep changes compatible with earlier clients and databases.

## Prepare a release locally

1. Increase the integer `CFBundleVersion` in `macOS/Info.plist` and update the display version. Build and test as above. Before wider distribution, use Developer ID signing and Apple notarization. The pilot uses ad hoc signing.
2. On the release Mac, run `.venv/bin/python macOS/release.py`. This creates `dist/Dreamwork-arm64.zip` and `dist/Dreamwork-arm64.json` on Apple silicon. Keep the Ed25519 private key in `.data/release-signing.key` backed up privately outside the checkout. Never include it in a commit, archive or release. Only the public verification key belongs in the repository.
3. When ready to distribute, attach both assets unchanged to the same GitHub Release and mark it latest. A push to main alone does not distribute anything. An emergency rollback should be a compatible build with a higher build number.
