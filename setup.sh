#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$ROOT_DIR/news-post-maker"
POSTER_DIR="$ROOT_DIR/fb-poster"

echo "=============================================================="
echo "  News Post Maker & FB Auto-Poster - Automatic Setup (Linux)"
echo "=============================================================="

SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi

# 0. Ensure Python3 venv/pip & Node.js exist (and install Linux Chrome dependencies if on Linux)
if [ "$(uname -s)" = "Linux" ]; then
  if command -v apt-get >/dev/null 2>&1; then
    echo "[0/6] Checking Linux system libraries, fonts & Python venv..."
    $SUDO apt-get update -qq || true
    $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
      ca-certificates curl wget gnupg python3-venv python3-pip \
      fonts-liberation fonts-noto-core fonts-noto-cjk fonts-noto-extra \
      libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
      libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
      libgbm1 libpango-1.0-0 libcairo2 xvfb >/dev/null 2>&1 || true
    # Ubuntu 24.04 uses libasound2t64 while Ubuntu 22.04/Debian 12 uses libasound2
    $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libasound2t64 >/dev/null 2>&1 \
      || $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libasound2 >/dev/null 2>&1 || true
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y -q curl wget ca-certificates nss atk at-spi2-atk cups-libs \
      libdrm libxkbcommon libXcomposite libXdamage libXrandr mesa-libgbm pango alsa-lib \
      google-noto-sans-fonts xorg-x11-server-Xvfb >/dev/null 2>&1 || true
  fi
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 (3.10+) is required."
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ and npm are required. Install from https://nodejs.org/"
  exit 1
fi

echo "[1/6] Python: $(python3 --version) | Node: $(node --version)"

if [ ! -x "$APP_DIR/venv/bin/python" ]; then
  echo "[2/6] Creating Python virtual environment..."
  python3 -m venv "$APP_DIR/venv"
else
  echo "[2/6] Python virtual environment already exists."
fi

echo "[3/6] Installing Python dependencies..."
"$APP_DIR/venv/bin/python" -m pip install --upgrade pip --quiet
"$APP_DIR/venv/bin/python" -m pip install -r "$APP_DIR/requirements.txt"
"$APP_DIR/venv/bin/python" -c "import imageio_ffmpeg; print('      FFmpeg ready:', imageio_ffmpeg.get_ffmpeg_exe())"

echo "[4/6] Installing Node.js dependencies..."
(cd "$APP_DIR" && npm install --no-fund --no-audit)

if [ -f "$POSTER_DIR/package.json" ]; then
  (cd "$POSTER_DIR" && npm install --no-fund --no-audit)
  mkdir -p "$POSTER_DIR/content/inbox" "$POSTER_DIR/content/ready" "$POSTER_DIR/content/done" \
           "$POSTER_DIR/data" "$POSTER_DIR/logs" "$POSTER_DIR/screenshots"
fi

# 5. Detect or Automatically Install Google Chrome / Chromium for Puppeteer
echo "[5/6] Checking Google Chrome / Chromium browser for Puppeteer..."
detect_chrome() {
  for bin in \
    "${CHROME_PATH:-}" \
    /usr/bin/google-chrome-stable \
    /usr/bin/google-chrome \
    /opt/google/chrome/google-chrome \
    /usr/bin/chromium \
    /usr/bin/chromium-browser \
    /snap/bin/chromium \
    /usr/bin/microsoft-edge-stable \
    /usr/bin/microsoft-edge \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
    if [ -n "$bin" ] && [ -x "$bin" ]; then
      echo "$bin"
      return 0
    fi
  done
  if [ -d "$APP_DIR/.chrome" ]; then
    local dl_bin
    dl_bin="$(find "$APP_DIR/.chrome" -type f \( -name "chrome" -o -name "chromium" \) -perm -111 2>/dev/null | head -n 1 || true)"
    if [ -n "$dl_bin" ]; then
      echo "$dl_bin"
      return 0
    fi
  fi
  return 1
}

CHROME_BIN="$(detect_chrome || true)"

if [ -z "$CHROME_BIN" ] && [ "$(uname -s)" = "Linux" ]; then
  ARCH="$(uname -m)"
  echo "      Chrome/Chromium not found yet — installing automatically..."
  if [ "$ARCH" = "x86_64" ] && command -v apt-get >/dev/null 2>&1; then
    TMP_DEB="/tmp/google-chrome-stable_current_amd64.deb"
    if wget -q -O "$TMP_DEB" "https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb"; then
      $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y "$TMP_DEB" || true
      rm -f "$TMP_DEB"
    fi
  fi

  CHROME_BIN="$(detect_chrome || true)"
  if [ -z "$CHROME_BIN" ] && command -v apt-get >/dev/null 2>&1; then
    $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y chromium || \
    $SUDO DEBIAN_FRONTEND=noninteractive apt-get install -y chromium-browser || true
    CHROME_BIN="$(detect_chrome || true)"
  fi

  if [ -z "$CHROME_BIN" ] && command -v dnf >/dev/null 2>&1; then
    if [ "$ARCH" = "x86_64" ]; then
      $SUDO dnf install -y "https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm" || true
    fi
    CHROME_BIN="$(detect_chrome || true)"
    if [ -z "$CHROME_BIN" ]; then
      $SUDO dnf install -y chromium || true
      CHROME_BIN="$(detect_chrome || true)"
    fi
  fi

  # Universal non-root fallback using @puppeteer/browsers into news-post-maker/.chrome
  if [ -z "$CHROME_BIN" ]; then
    echo "      Downloading standalone Chrome binary via @puppeteer/browsers..."
    (cd "$APP_DIR" && npx --yes @puppeteer/browsers install chrome@stable --path "$APP_DIR/.chrome") || true
    CHROME_BIN="$(detect_chrome || true)"
  fi
fi

if [ -n "$CHROME_BIN" ]; then
  echo "      Puppeteer browser ready: $CHROME_BIN"
else
  echo "[WARN] Could not auto-install Chrome/Chromium. Set CHROME_PATH=/path/to/chrome in news-post-maker/.env."
fi

echo "[6/6] Checking .env files..."
if [ ! -f "$APP_DIR/.env" ] && [ -f "$APP_DIR/.env.example" ]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  echo "      Created news-post-maker/.env (add your GROQ_API_KEY and FREENEWSAPI_KEY)."
fi
if [ -d "$POSTER_DIR" ] && [ ! -f "$POSTER_DIR/.env" ] && [ -f "$POSTER_DIR/.env.example" ]; then
  cp "$POSTER_DIR/.env.example" "$POSTER_DIR/.env"
fi

echo "=============================================================="
echo "  Setup Complete - Run ./run.sh to start the application."
echo "=============================================================="
