#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PYINSTALLER_CONFIG_DIR="$PWD/build/cache"
uv run --locked --with "pyinstaller>=6.14,<7" python -m PyInstaller \
    --noconfirm --clean --onefile --name dreamwork-service \
    --specpath "$PWD/build" --paths "$PWD" \
    --add-data "$PWD/dreamwork/static:dreamwork/static" \
    --add-data "$PWD/dreamwork/schema.sql:dreamwork" \
    --collect-all mcp_types --collect-all jsonschema_specifications \
    --copy-metadata mcp --copy-metadata uvicorn macOS/service.py
