#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$ROOT_DIR/news-post-maker"
POSTER_DIR="$ROOT_DIR/fb-poster"

echo "=============================================================="
echo "  News Post Maker & FB Auto-Poster - Automatic Setup"
echo "=============================================================="

if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 (3.10+) is required."
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ and npm are required."
  exit 1
fi

echo "[1/5] Python: $(python3 --version) | Node: $(node --version)"

if [ ! -x "$APP_DIR/venv/bin/python" ]; then
  echo "[2/5] Creating Python virtual environment..."
  python3 -m venv "$APP_DIR/venv"
else
  echo "[2/5] Python virtual environment already exists."
fi

echo "[3/5] Installing Python dependencies..."
"$APP_DIR/venv/bin/python" -m pip install --upgrade pip --quiet
"$APP_DIR/venv/bin/python" -m pip install -r "$APP_DIR/requirements.txt"
"$APP_DIR/venv/bin/python" -c "import imageio_ffmpeg; print('      FFmpeg ready:', imageio_ffmpeg.get_ffmpeg_exe())"

echo "[4/5] Installing Node.js dependencies..."
(cd "$APP_DIR" && npm install --no-fund --no-audit)

if [ -f "$POSTER_DIR/package.json" ]; then
  (cd "$POSTER_DIR" && npm install --no-fund --no-audit)
  mkdir -p "$POSTER_DIR/content/inbox" "$POSTER_DIR/content/ready" "$POSTER_DIR/content/done" \
           "$POSTER_DIR/data" "$POSTER_DIR/logs" "$POSTER_DIR/screenshots"
fi

echo "[5/5] Checking .env files..."
if [ ! -f "$APP_DIR/.env" ] && [ -f "$APP_DIR/.env.example" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  echo "      Created news-post-maker/.env (add your GROQ_API_KEY and FREENEWSAPI_KEY)."
fi
if [ -d "$POSTER_DIR" ] && [ ! -f "$POSTER_DIR/.env" ] && [ -f "$POSTER_DIR/.env.example" ]; then
  cp "$POSTER_DIR/.env.example" "$POSTER_DIR/.env"
fi

echo "=============================================================="
echo "  Setup Complete! Run ./run.sh to start the application."
echo "=============================================================="
