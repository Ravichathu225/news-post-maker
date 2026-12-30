#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$ROOT_DIR/news-post-maker"

if [ ! -x "$APP_DIR/venv/bin/python" ] || [ ! -d "$APP_DIR/node_modules/puppeteer-core" ]; then
  echo "[INFO] First-time launch detected. Running setup.sh..."
  bash "$ROOT_DIR/setup.sh"
fi

if [ ! -f "$APP_DIR/.env" ] && [ -f "$APP_DIR/.env.example" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
fi

echo "=============================================================="
echo "  Starting News Post Maker & Daily Auto-Post Worker..."
echo "  Web Studio URL : http://127.0.0.1:5000"
echo "=============================================================="

cd "$APP_DIR"
exec "$APP_DIR/venv/bin/python" "$APP_DIR/app.py"
