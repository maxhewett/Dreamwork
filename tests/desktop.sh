#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
xcrun swiftc -module-cache-path build/XcodeCache -target "$(uname -m)-apple-macos15.0" -enable-bare-slash-regex -parse-as-library macOS/{Connection,Updates,Workspace}.swift tests/Desktop.swift -o build/DesktopTest
.venv/bin/python - <<'PY'
import tempfile,subprocess,socket,shutil,plistlib
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    signer=['.venv/bin/python','macOS/release.py','--key',root/'secret.key','--public',root/'Update.pub','--output',root]
    subprocess.run([*signer,'--generate'],check=True)
    for role in ['installed','incoming']:
        app=root/role/'Dreamwork.app'
        shutil.copytree('dist/Dreamwork.app',app)
        shutil.copyfile(root/'Update.pub',app/'Contents/Resources/Update.pub')
        p=app/'Contents/Info.plist'
        info=plistlib.loads(p.read_bytes())
        if role=='incoming':
            info['CFBundleVersion']=str(int(info['CFBundleVersion'])+1)
            p.write_bytes(plistlib.dumps(info))
        subprocess.run(['codesign','--force','--sign','-',app],check=True)
    subprocess.run([*signer,'--app',app],check=True)
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    subprocess.run(['build/DesktopTest',tmp,str(port)],check=True)
PY
