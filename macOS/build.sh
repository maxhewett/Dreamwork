#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
app=dist/Dreamwork.app
mkdir -p build "$app/Contents/MacOS" "$app/Contents/Resources"
if [[ "${1:-}" != "--reuse-service" ]]; then ./macOS/freeze.sh; fi
cp dist/dreamwork-service "$app/Contents/MacOS/"
cp macOS/Info.plist "$app/Contents/"
cp macOS/Update.pub "$app/Contents/Resources/"
sed -e "/<rect /d" -e "s/viewBox=\"0 0 40 40\"/viewBox=\"3 2 34 34\"/" dreamwork/static/mark.svg > "$app/Contents/Resources/Menu.svg"
xcrun swiftc -module-cache-path build/XcodeCache -target "$(uname -m)-apple-macos15.0" \
    -enable-bare-slash-regex -parse-as-library macOS/*.swift -o "$app/Contents/MacOS/Dreamwork"
mkdir -p build/Dreamwork.iconset
xcrun swift -module-cache-path build/XcodeCache macOS/tools/Icon.swift
for size in 16 32 128 256 512; do
    sips -s format png -z "$size" "$size" build/logo.png --out "build/Dreamwork.iconset/icon_${size}x${size}.png" >/dev/null
    sips -s format png -z "$((size*2))" "$((size*2))" build/logo.png --out "build/Dreamwork.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil --convert icns build/Dreamwork.iconset -o "$app/Contents/Resources/Dreamwork.icns"
codesign --force --sign "${SIGN_IDENTITY:--}" "$app/Contents/MacOS/dreamwork-service"
codesign --force --sign "${SIGN_IDENTITY:--}" "$app"
codesign --verify --deep --strict "$app"
