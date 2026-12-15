"""Create signed, architecture-specific GitHub Release assets. Never publishes."""

import argparse
import base64
import hashlib
import json
import os
import platform
import plistlib
import subprocess
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

parser = argparse.ArgumentParser()
parser.add_argument("--generate", action="store_true")
parser.add_argument("--key", type=Path, default=Path(".data/release-signing.key"))
parser.add_argument("--public", type=Path, default=Path("macOS/Update.pub"))
parser.add_argument("--app", type=Path, default=Path("dist/Dreamwork.app"))
parser.add_argument("--output", type=Path, default=Path("dist"))
args = parser.parse_args()
os.umask(0o077)
if args.generate:
    if args.public.exists() or args.key.exists():
        parser.error("Choose unused file paths. Existing signing keys must be retained.")
    key = Ed25519PrivateKey.generate()
    args.key.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with args.key.open("xb") as out:
        out.write(key.private_bytes_raw())
    args.public.write_bytes(base64.b64encode(key.public_key().public_bytes_raw()))
    raise SystemExit

key = Ed25519PrivateKey.from_private_bytes(args.key.read_bytes())
if key.public_key().public_bytes_raw() != base64.b64decode(args.public.read_bytes()):
    parser.error("Signing key does not match the update public key")
app = args.app
if (app / "Contents/Resources/Update.pub").read_bytes() != args.public.read_bytes():
    parser.error("Update would change the trust root")
info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
arch = platform.machine()
stem = args.output / f"Dreamwork-{arch}"
archive = stem.with_suffix(".zip")
subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
subprocess.run(["/usr/bin/ditto", "-c", "-k", "--keepParent", app, archive], check=True)
manifest = json.dumps(
    dict(
        build=int(info["CFBundleVersion"]),
        version=info["CFBundleShortVersionString"],
        arch=arch,
        sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),
    ),
    sort_keys=True,
).encode()
stem.with_suffix(".json").write_text(
    json.dumps(
        dict(
            payload=base64.b64encode(manifest).decode(),
            signature=base64.b64encode(key.sign(manifest)).decode(),
        )
    )
)
print("Signed", archive, stem.with_suffix(".json"))
