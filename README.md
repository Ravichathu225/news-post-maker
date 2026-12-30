# News Post Maker & Facebook Reel Auto-Poster Studio

An end-to-end AI news graphics studio and autonomous Facebook Page Reel publisher. It fetches breaking headlines for any selected country, generates the post headline, photo summary, and detailed Facebook caption in that country's language using Groq AI, renders a broadcast-grade **4:5 World News** (or **1:1 Classic**) card and **10-second static Reel MP4** with background music, and uploads or schedules posts to your Facebook Page automatically.

---

## Key Features

### 1. Multi-Country News & Native-Language AI Generation
- **35+ Countries Supported:** Select and save your target country (e.g. United States, Sri Lanka, United Kingdom, India, France, Germany, Spain, Japan, UAE, Australia, etc.) directly from the UI.
- **Dual-Source News Engine:** Combines **FreeNewsAPI** with an automatic **Bing News RSS + direct publisher article scraper** fallback so local headlines, full article context, and high-resolution `og:image` / JSON-LD press photos work for every country.
- **Native-Language Output:** Dynamically discovers the strongest active chat model on your **Groq** account (`GROQ_MODEL=auto`) and writes the post headline, short summary, and detailed multi-paragraph Facebook caption in the selected country's official language—always enforcing lowercase hashtags with `#newsfeed #news #trending`.

### 2. Broadcast Post Templates & Static 10s Reel MP4s
- **World News Broadcast Template (`4:5` Portrait — Default):**
  - Renders crisp **`1638 × 2048`** HD PNGs and **`1080 × 1350`** 10-second static H.264 + AAC Reel MP4s.
  - Features automatic `#FFE600` yellow lead-word highlighting, a framed hero photo with **Lanczos + UnsharpMask** HD enhancement, a 2-sentence summary beside a yellow accent bar, localized ribbon/footer labels, and live timestamps.
  - Full multi-script Unicode & RTL typography (`Montserrat`, `Barlow Condensed`, `Inter`, and Google `Noto Sans` for Sinhala, Hindi, Arabic, Tamil, Bengali, Thai, Japanese, Korean, Simplified Chinese, Cyrillic, and more).
- **Classic Dark Card Template (`1:1` Square):**
  - Switchable anytime in the Post Editor (`2048 × 2048` HD PNG / `1080 × 1080` Reel MP4) with customizable reaction labels.

### 3. Selectable Background Music Library
- Includes two built-in normalized news themes (**Breaking News Theme** and **Classic News Pulse**), mute mode, **▶ Listen** in-editor auditioning, volume & start-offset sliders, and **+ Add Track…** to permanently add new `.mp3` / `.wav` / `.m4a` / `.aac` / `.ogg` tracks to `news-post-maker/static/audio/`.

### 4. Hands-Free Facebook Page Upload & Daily Auto-Pilot
- **Puppeteer Browser Automation (No Meta App Review Required):** Uses a persistent local Chrome/Edge profile (`.browser_profile/`) so you sign in to Meta Business Suite once. Automatically opens **Create Reel**, attaches the 10s Reel MP4 (or HD PNG), pastes the full caption, publishes or schedules, and **automatically closes Chrome and the upload popup** on completion.
- **Daily 3-Post Random Background Task (`Auto-Post 3/Day`):** Built-in background daemon that picks **3 spaced-out random posting times once per calendar date**, fetches top unposted news for your saved country, renders the card headlessly, encodes the 10s Reel MP4 (with optional random music track rotation), uploads to Facebook, and tracks posted stories so nothing repeats.
- **SQLite Queue & Watch Folder (`fb-poster/`):** Companion Node.js queue, US Eastern (`America/New_York`) window scheduler, CLI, and `content/inbox/` watch-folder service integrated directly into the **Post Queue** dashboard.
- **Optional Facebook Graph API Direct Upload:** Also supports direct Page token publishing/drafts via `/api/fb/post`.

---

## Prerequisites

- **Python 3.10+** (tested on Python 3.12)
- **Node.js 20+** & `npm` (tested on Node.js 24)
- **Google Chrome** or **Microsoft Edge** installed locally (used by `puppeteer-core` for Meta Business Suite uploads and headless card rendering)
- **Groq API Key** — [console.groq.com](https://console.groq.com/)
- **FreeNewsAPI Key** — [freenewsapi.io](https://www.freenewsapi.io/)

> **Note:** FFmpeg does **not** need to be installed globally—`setup` automatically verifies the bundled FFmpeg binary provided by `imageio-ffmpeg`.

---

## Clone & Pull from GitHub

### 1. First-Time Download (Clone)
To download the project onto a new PC or server:

```bash
git clone https://github.com/Ravichathu225/news-post-maker.git
cd news-post-maker
```

*(Using GitHub CLI: `gh repo clone Ravichathu225/news-post-maker`)*

### 2. Pull Latest Updates (Existing Copy)
To fetch and apply the newest changes from GitHub onto a machine that already has the project:

```bash
git pull origin main
```

After pulling updates:
- **Windows:** Run `setup.bat` if new Python/Node packages were added, then restart the app with `run.bat`.
- **Linux / macOS:** Run `./setup.sh`, then restart with `./run.sh`.
- Your local `.env` API keys, `.browser_profile/` Facebook login session, and saved settings (`country_settings.json`, `browser_config.json`, `autopost_state.json`) are gitignored and will **not** be overwritten when you pull.

If you have local file edits blocking a pull, stash them first:
```bash
git stash
git pull origin main
git stash pop
```

---

## Quick Start

### Windows (One-Click)

1. Run **`setup.bat`** (double-click or run in terminal):
   ```bat
   setup.bat
   ```
   This creates `news-post-maker\venv`, installs Python packages, verifies FFmpeg, installs Node.js dependencies in `news-post-maker\` and `fb-poster\`, and creates `news-post-maker\.env` from `.env.example`.

2. Add your API keys to **`news-post-maker\.env`**:
   ```env
   FREENEWSAPI_KEY=your_freenewsapi_key_here
   GROQ_API_KEY=your_groq_api_key_here
   GROQ_MODEL=auto
   ```

3. Launch the studio with **`run.bat`**:
   ```bat
   run.bat
   ```
   The server starts at **`http://127.0.0.1:5000`** (along with the Daily Auto-Post background worker) and opens automatically in your browser.

### Linux / macOS (Desktop or Headless VPS Server)

```bash
chmod +x setup.sh run.sh
./setup.sh
# Edit news-post-maker/.env with your GROQ_API_KEY and FREENEWSAPI_KEY
./run.sh
```

> **Headless Linux Server Note:** `./setup.sh` automatically installs **Google Chrome Stable** (or **Chromium** + required shared libraries and multi-script `fonts-noto`) on Ubuntu/Debian/RHEL/CentOS, with a zero-root `@puppeteer/browsers` fallback into `news-post-maker/.chrome/`. When no `$DISPLAY` is present, all uploads and daily background tasks run automatically in `--headless=new` mode.

---

## First-Time Facebook Setup

### A. On a Desktop PC (Windows / macOS / Linux with GUI)
1. Open **`http://127.0.0.1:5000`** and click **Browser Automation** in the top bar.
2. Click **Open Browser & Sign In** — a dedicated Chrome window opens with `.browser_profile/`.
3. Log into Facebook / Meta Business Suite once, open your target Facebook Page in Business Suite, paste its Business Suite Home URL (e.g. `https://business.facebook.com/latest/home?asset_id=YOUR_ASSET_ID`), and click **Save Configuration**.

### B. On a Headless Linux Server (VPS with No Monitor)
1. On your personal PC where you are already logged into Facebook:
   - Either click **Export Cookies** inside your local News Post Maker (**Browser Automation → Export Cookies**) to download `fb-session-cookies.json`, **or**
   - Install the **Cookie-Editor** Chrome extension on `business.facebook.com` and click **Export → JSON**.
2. Open **`http://<YOUR-SERVER-IP>:5000`** → **Browser Automation** → click **Import Cookies (Linux Server)**.
3. Paste the JSON (or load `fb-session-cookies.json`) and click **Verify & Save Session Cookies**. Headless Chrome on your Linux server injects the cookies into `.browser_profile/` and confirms your Meta Business Suite login.
4. *(Optional)* To run **3 automatic posts at random times every day**:
   - Select your **Target Country & Language** on the home screen and click **Save Country**.
   - Click **Auto-Post (3/Day)** in the top bar, adjust your active hours / topic / music preference, and click **Enable Daily Task**.

---

## Project Structure

```text
.
├── setup.bat / run.bat          # Windows automatic installer & launcher
├── setup.sh / run.sh            # Linux / macOS automatic installer & launcher
├── news-post-maker/             # Main Flask + Canvas + Puppeteer web studio
│   ├── app.py                   # Flask server, FFmpeg Reel muxer & API routes
│   ├── requirements.txt         # Python dependencies
│   ├── package.json             # puppeteer-core dependency
│   ├── .env.example             # Environment variable template
│   ├── services/
│   │   ├── countries.py         # 35-country catalog, language map & persistence
│   │   ├── news.py              # FreeNewsAPI + Bing News RSS & article scraper
│   │   ├── llm.py               # Dynamic Groq model picker, ranking & native captions
│   │   ├── image_quality.py     # Master CDN/og:image resolver & Lanczos HD enhancer
│   │   ├── fb_browser.py        # Python bridge to Puppeteer browser automation
│   │   ├── puppeteer_fb.mjs     # Meta Business Suite Create Reel & Page Feed runner
│   │   ├── render_post_headless.mjs # Isolated headless Chrome renderer for background jobs
│   │   ├── auto_daily_poster.py # Daily 3-post random-time background scheduler
│   │   ├── poster_queue.py      # Python bridge to fb-poster SQLite queue
│   │   └── facebook.py          # Optional Meta Graph API uploader
│   └── static/
│       ├── index.html           # Studio UI, Post Editor, Auto-Post & Queue screens
│       ├── style.css            # Studio styling
│       ├── img/world-news-bg.png# Clean 4:5 World News broadcast background plate
│       ├── audio/               # Built-in & uploaded background music tracks
│       └── js/
│           ├── canvas.js        # 4:5 World News & 1:1 Classic multi-script renderer
│           ├── export.js        # HD PNG & 10s Static Reel MP4 export helpers
│           └── app.js           # Frontend application controller
├── fb-poster/                   # Companion Node.js SQLite queue, cron scheduler & CLI
│   ├── config.yaml              # Timezone, rate limits, windows & hashtag templates
│   └── src/                     # CLI, SQLite DB, watcher & Puppeteer/Graph publishers
└── template/                    # Reference design templates
```

---

## Security & Git Hygiene

Sensitive and machine-local files are excluded by `.gitignore` and should **never** be committed:
- `news-post-maker/.env` and `fb-poster/.env` (API keys & tokens)
- `news-post-maker/.browser_profile/` and `fb-poster/profiles/` (logged-in Facebook sessions)
- `autopost_state.json`, `browser_config.json`, `country_settings.json`, and `fb-poster/data/*.db*`
