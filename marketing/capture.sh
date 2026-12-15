#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
mkdir -p build site/assets
cp dreamwork/static/mark.svg dreamwork/static/ridge.svg site/assets/
xcrun swiftc -module-cache-path build/XcodeCache -target "$(uname -m)-apple-macos15.0" -parse-as-library marketing/Capture.swift -o build/Capture
PYTHONPATH=. .venv/bin/python marketing/capture.py
build/Capture poster
chmod 644 site/assets/*.png
