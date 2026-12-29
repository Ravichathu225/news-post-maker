# News Post Maker — Project Plan

A small local web app that finds the biggest US news stories from the last 24–48 hours, has an AI write a short summary, and turns the story into a square Facebook post that can be downloaded as a **PNG image** or exported as a **video**.

**Stack:** Python (Flask) · plain HTML/CSS/JavaScript · HTML5 Canvas · FreeNewsAPI · Groq LLM
**Target:** a Facebook Page, mainly US audience (English, `country=us`)
**Design rule:** keep it simple — one template, one page of JS per concern, no front-end framework.

---

## 1. Scope

**In scope (v1)**
- "Start" button → fetch recent US news → show the top stories in a popup
- Click a story → popup with an AI-written headline, summary and Facebook caption
- Post editor with a canvas and **one fixed template** (based on your sample)
- Google Fonts selector (a short curated list)
- Download post as PNG
- Export post as a ~10 second video (MP4 preferred)

**Out of scope (v1)** — can be added later
- Auto-posting to Facebook (Graph API)
- Multiple templates, user accounts, a database, scheduling
- Using your own video clip in the photo area (see "Later ideas")

---

## 2. User flow

```
[Start] ──► Popup 1: Top stories (5 cards: image, headline, publisher, time ago)
                │ click a card
                ▼
            Popup 2: AI summary (headline + summary + caption)
                │ "Use this"        (or "Regenerate")
                ▼
            Editor page: canvas preview + controls
                │
                ├─► Download PNG
                ├─► Export video (MP4)
                └─► Copy Facebook caption
```

1. **Start** calls the backend, which fetches news from the last 24–48 h and picks the most important stories.
2. **Popup 1** shows about 5 stories. Each card has a thumbnail, title, publisher and age.
3. Clicking a card opens **Popup 2**, which shows a loading state while Groq writes the summary, then displays the result.
4. **Use this** opens the editor with the text and image already filled in.

---

## 3. Project structure

```
news-post-maker/
├─ app.py                  # Flask app + routes
├─ requirements.txt
├─ .env.example            # FREENEWSAPI_KEY, GROQ_API_KEY, GROQ_MODEL
├─ .gitignore              # .env, __pycache__, venv
├─ services/
│  ├─ news.py              # FreeNewsAPI calls + simple in-memory cache
│  └─ llm.py               # Groq calls (rank stories, summarize)
└─ static/
   ├─ index.html           # one page: start screen, popups, editor
   ├─ style.css
   └─ js/
      ├─ app.js            # screen + popup flow, fetch() calls
      ├─ canvas.js         # draws the post template
      └─ export.js         # PNG download + video recording
```

`requirements.txt`
```
flask
requests
groq
python-dotenv
imageio-ffmpeg     # bundles an ffmpeg binary, so no separate install is needed
```

---

## 4. External services

### 4.1 FreeNewsAPI (https://www.freenewsapi.io/docs/)

Details below come from the site's landing page and examples. The full parameter table in the docs did not load for me, so items marked **(confirm)** need a quick check when you open the docs.

- **Base URL:** `https://api.freenewsapi.io/v1`
- **Auth:** header `x-api-key: YOUR_KEY`
- **Free limits:** 5,000 requests/day, 2 requests/second (so space calls about 0.5 s apart)
- **Endpoints used**
  - `GET /v1/news` — lightweight list. Returns `uuid`, `title`, `published_at`, `publisher`. **No thumbnail or body in the list.**
  - `GET /v1/details?uuid=…` — full article: `thumbnail`, `body`, `original_url`, `topics`, `authors`, `publisher`.
- **Filters seen in examples:** `language`, `country`, `published_after`, `published_before`, `in_title`, `in_body`, `q`, `topic`, `order_by`, paging via `offset` / `next_cursor`
- **Topics available** include politics, business, technology, entertainment, sports, health, science, world, economy and more (full list at `/v1/topics`)

```
GET https://api.freenewsapi.io/v1/news
    ?language=en&country=us
    &published_after=<ISO timestamp, 48h ago>      # format (confirm)
    &order_by=<newest-first value>                  # only "archive" appears in the examples (confirm)
x-api-key: <FREENEWSAPI_KEY>
```

**Important:** the API has no "importance" ranking. Section 6 explains how the app picks "the most important" stories.

### 4.2 Groq (https://console.groq.com/docs/text-chat)

- Python SDK: `pip install groq`, then `client.chat.completions.create(...)`
- The key is read from the `GROQ_API_KEY` environment variable
- Use **JSON mode** (`response_format={"type": "json_object"}`) so replies are easy to parse, and validate the JSON in Python
- Models: when I checked, `llama-3.3-70b-versatile`, `openai/gpt-oss-20b` and `openai/gpt-oss-120b` were listed as production models. Keep the model name in `.env` (`GROQ_MODEL`) so it's a one-line change if Groq renames or retires one. Free-tier rate limits depend on your account, so keep prompts small.

```python
from groq import Groq
client = Groq()
resp = client.chat.completions.create(
    model=os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"),
    messages=[{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}],
    temperature=0.3,
    response_format={"type": "json_object"},
)
data = json.loads(resp.choices[0].message.content)
```

---

## 5. Backend routes (Flask)

| Route | Purpose |
|---|---|
| `GET /` | Serves `static/index.html` |
| `POST /api/news/top` | Body: `{hours: 24 or 48, topic?: string}`. Returns about 5 top stories with thumbnails |
| `POST /api/summarize` | Body: `{uuid}`. Returns `{headline, summary, caption}` |
| `GET /api/image?url=…` | **Image proxy** — fetches the thumbnail and serves it from your own server (see 8.3) |
| `POST /api/convert` | Body: a WebM video. Returns an H.264 MP4 (only used if the browser can't record MP4) |

API keys live only in `.env` on the server. The browser never sees them.

---

## 6. How "Start" finds the top stories

1. **Fetch the list.** Call `/v1/news` with `country=us`, `language=en`, `published_after = now − 48h` (or 24h from a small dropdown). Pull 2–3 pages, about 30–50 headlines.
2. **Clean up.** Drop exact and near-duplicate titles.
3. **Rank with Groq.** Send only `id | publisher | title` lines (cheap and fast) and ask for the 5 most significant stories for a broad US Facebook audience, avoiding repeats of the same story.
4. **Fallback.** If Groq fails, show the 5 newest stories instead.
5. **Get images and text.** Call `/v1/details` for the 5 picks (spaced 0.5 s apart) to get `thumbnail` and `body`. Cache them in memory so that clicking a card needs no extra API call.
6. **Return** the 5 cards to the browser.

Cost per Start click: about 3 list calls + 5 detail calls + 1 Groq call, which is far below the daily limits.

Optional small extra: a topic dropdown next to Start (All, Politics, Business, Technology, Entertainment, Sports, Health) that passes `topic` to the API.

---

## 7. Groq prompts

**7.1 Ranking** (JSON out)

```
System: You are a news editor for a US Facebook page. Reply with valid JSON only.
User:   Below are recent headlines (id | publisher | title). Pick the 5 most important
        and widely interesting stories for a general US audience. Avoid picking two
        headlines about the same story. Return:
        {"picks":[{"id": <number>, "why": "<10 words max>"}]}
        <list of headlines>
```

**7.2 Summary** (JSON out) — send the title, publisher and the first ~4,000 characters of `body`

```
System: You are a careful news editor. Use ONLY facts stated in the article.
        Never invent numbers, quotes or names. Reply with valid JSON only.
User:   Return:
        {
          "headline": "<max 14 words, plain and factual, no clickbait, normal sentence case>",
          "summary":  "<2-3 sentences, max 60 words>",
          "caption":  "<1-2 sentences for the Facebook post + 2-3 hashtags + 'Source: <publisher>'>"
        }
        Article: <title / publisher / body>
```

The canvas turns the headline into UPPERCASE, so the AI does not need to shout. The `summary` is for the editor's review and the `caption` is the text to paste into Facebook.

---

## 8. The post template (based on your sample)

I extracted frames from `Nvida.mp4`. It is a **square 1:1 video (2160×2160, 60 fps, about 10 s)**. The photo area is moving footage, and the text panel stays static. The layout below is measured from the sample, scaled to a **1080×1080** canvas.

### 8.1 Layout

| Element | Spec |
|---|---|
| Canvas | 1080 × 1080 px |
| Photo area | Top 0–590 px (about 54%), image "cover" fit, with a short gradient fade into the panel color |
| Text panel | Solid navy `#0A152B` from about y = 590 down |
| Headline | White, UPPERCASE, centered, bold condensed font. Text box about y = 630–870 with 72 px side margins. Max 4 lines, auto-shrinks from about 92 px to about 52 px |
| Divider | Thin line at y ≈ 930, from x = 162 to 918 (15%–85% width), in three equal segments: blue `#2B4FAA`, white `#FFFFFF`, red `#D2352B` |
| Reaction row | Centered on y ≈ 1008. Red circle `#E0223A` with a white heart at x ≈ 333, label at x ≈ 435. Thin vertical separator at x ≈ 532. Blue circle `#2A6FDA` with a white thumbs-up at x ≈ 630, label at x ≈ 745 |
| Source credit (optional toggle) | Small white text with soft shadow at the bottom-left of the photo area, e.g. "Source: The Guardian" |

**Note on the sample:** the labels in the reaction row are French ("OUI / NON"). Since you're targeting the US, make them **editable text with English defaults** ("YES" / "NO"), and let the whole row be switched off (see Risks).

### 8.2 Fonts (from a Google search)

All of these are free on Google Fonts under the SIL Open Font License. The sample's headline looks like a bold condensed face, so the closest matches are **Bebas Neue** and **Anton**. Compare them side by side in the editor and keep whichever looks closest.

| Font | Character | Notes |
|---|---|---|
| **Bebas Neue** (default) | Tall, narrow, clean caps | Capitals only, single weight |
| **Anton** | Very heavy condensed | Single weight, strongest "breaking news" feel |
| **Oswald** | Editorial condensed | Variable weight 200–700, has lowercase |
| **Archivo Black** | Solid, wide grotesque | Good for shorter headlines |
| **Montserrat** (ExtraBold) | Geometric, modern | Takes more width, so smaller headline size |
| **Barlow Condensed** (Bold) | Neutral condensed | Easy to read at small sizes |
| **Inter** (SemiBold) | Clean UI text | For the source credit and small labels |

Load them with a single `<link>` in `index.html`:

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo+Black&family=Barlow+Condensed:wght@700&family=Bebas+Neue&family=Inter:wght@600&family=Montserrat:wght@800&family=Oswald:wght@700&display=swap">
```

### 8.3 Canvas rules that avoid common bugs

1. **Wait for fonts before drawing.** Canvas silently uses a fallback font if the Google Font hasn't loaded yet. Call `await document.fonts.load('64px "Bebas Neue"')` (for the chosen font) and redraw after it resolves.
2. **Route images through the proxy.** News thumbnails come from other sites' servers. Drawing them directly "taints" the canvas, and then PNG download and video recording fail. Load the image from `/api/image?url=…` (same origin) so the canvas stays exportable.
3. **Auto-fit the headline.** Try font sizes from large to small until the wrapped text fits in 4 lines inside the headline box.

```js
function fitHeadline(ctx, text, font, maxW, maxH) {
  for (let size = 92; size >= 52; size -= 2) {
    ctx.font = `${size}px "${font}"`;
    const lines = wrapLines(ctx, text.toUpperCase(), maxW);
    if (lines.length <= 4 && lines.length * size * 1.05 <= maxH) return { size, lines };
  }
  // fall back to the smallest size and cut the text
}
```

4. **One draw function.** Write a single `drawPost(ctx, state, t)` where `t` is the time in seconds. A still image is `drawPost(…, endTime)`, and the video is the same function called in a loop. That way, PNG and video always match.

### 8.4 Editor controls (keep it minimal)

- Headline text box (editable, pre-filled by the AI)
- Font dropdown (the list above)
- Photo: use article image / upload my own, plus a **zoom** slider and an **up-down position** slider (so faces stay in frame)
- Toggles: source credit, reaction row. Text fields for the two reaction labels
- Buttons: **Download PNG**, **Export video**, **Copy caption**, **Back**

---

## 9. Export

### 9.1 PNG
`canvas.toBlob('image/png')` → download as `news-post-YYYYMMDD-HHMM.png` (1080×1080).

### 9.2 Video
The article only has a still image, so the video animates the template (the sample's overlay is static, but its photo is moving footage).

**Timeline (about 10 s, 30 fps, 1080×1080)**
- 0–10 s: slow zoom on the photo (100% → 108%)
- 0.3–1.0 s: headline fades and slides up
- 1.0–1.5 s: divider wipes in left to right (blue, white, red)
- 1.5–2.0 s: reaction row pops in, then holds

**How it records**
- Run the draw loop with `requestAnimationFrame`, record `canvas.captureStream(30)` with `MediaRecorder`, and stop after 10 s. It records in real time, so the user waits about 10 s with a progress bar.
- Pick the format from what the browser supports:

```js
const mime = ["video/mp4;codecs=avc1.42E01E", "video/webm;codecs=vp9", "video/webm"]
  .find(m => MediaRecorder.isTypeSupported(m));
const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
```

- **MP4 is the safest format for Facebook.** If the browser recorded MP4, download it directly. If it recorded WebM, upload it to `/api/convert`, where Python runs ffmpeg and returns an MP4:

```
ffmpeg -i in.webm -c:v libx264 -pix_fmt yuv420p -movflags +faststart -an out.mp4
```

  (`imageio_ffmpeg.get_ffmpeg_exe()` gives the path to the bundled ffmpeg.)

---

## 10. Build phases

Each phase ends with something you can test. Effort: S = small, M = medium.

**Phase 0 — Setup (S)**
- [ ] Create FreeNewsAPI key and Groq key
- [ ] Python venv, `pip install -r requirements.txt`, `.env` from `.env.example`
- [ ] Flask "hello" page loads at `http://127.0.0.1:5000`
- **Done when:** the empty page loads and keys are read from `.env`

**Phase 1 — News fetch (M)**
- [ ] `services/news.py`: list call, details call, 0.5 s spacing, in-memory cache
- [ ] Confirm the open questions in section 12 against the docs
- [ ] Test script prints 10 US stories from the last 48 h
- **Done when:** you can see real titles + thumbnails from the last 48 h

**Phase 2 — Top stories + Start popup (M)**
- [ ] `/api/news/top` with dedupe, Groq ranking and the "newest 5" fallback
- [ ] Start button, loading spinner, popup with 5 cards
- **Done when:** Start shows 5 sensible stories in about 5–10 s

**Phase 3 — AI summary popup (S)**
- [ ] `/api/summarize` with the summary prompt, JSON validation, one retry
- [ ] Popup 2 with loading state, Regenerate and Use this
- **Done when:** clicking a card shows a clean headline, summary and caption

**Phase 4 — Canvas template (M)**
- [ ] `canvas.js`: photo, fade, panel, headline fit, divider, reaction row (icons drawn with canvas paths)
- [ ] Font loading, image proxy, font dropdown, zoom/position sliders
- [ ] Compare the output side by side with a frame from `Nvida.mp4`
- **Done when:** the canvas output looks like your sample with a different headline

**Phase 5 — PNG download (S)**
- [ ] Download button, file naming
- **Done when:** the PNG opens correctly on desktop and phone

**Phase 6 — Video export (M)**
- [ ] Animation timeline, `MediaRecorder`, progress bar
- [ ] `/api/convert` fallback to MP4
- **Done when:** an MP4 plays on your phone and uploads to Facebook without errors

**Phase 7 — Polish and test (S)**
- [ ] Friendly error messages (API down, Groq rate limit, no thumbnail → upload your own image)
- [ ] Test with 5–10 real stories, including very long and very short headlines
- [ ] Do one test post to your Page (draft or "only me" if possible)

---

## 11. Risks and notes (worth reading before posting)

- **Images and copyright.** News thumbnails belong to the publishers. Posting them on a Page can lead to takedowns or copyright strikes, and Facebook can penalize Pages that mostly repost other people's content. Safer habits: always show the source credit, rewrite headlines in your own words (the AI step does this), and let yourself swap in your own or licensed images (the upload option is in the plan for this reason). Also check FreeNewsAPI's [terms](https://www.freenewsapi.io/terms.php) for what it allows you to republish. This is a general heads-up, not legal advice.
- **Accuracy.** AI summaries can be wrong. The editor keeps the headline editable and always shows the source, so read each post before you publish. The prompts tell the model to use only facts from the article.
- **Reaction row / engagement bait.** Meta has said it reduces the reach of posts that explicitly ask people to react in exchange for distribution. The sample's "heart for yes, like for no" row may fall into that pattern, so test posts with and without it. The plan makes it a toggle for this reason.
- **Format for Facebook.** 1:1 at 1080×1080 works in the feed. MP4 (H.264) is the most reliable video format.
- **Local only.** Run on `127.0.0.1`. The image proxy should accept only `http(s)` URLs, check that the response is an image, limit the size (e.g. 10 MB) and refuse private/local addresses so it can't be abused.
- **Rate limits.** FreeNewsAPI: 2 requests/second. Space calls out and cache results. Groq: handle `429` with one retry after a short wait.

---

## 12. Open questions to confirm when you open the docs

1. Which `order_by` value returns newest first? (Only `archive` appears in the examples.)
2. The exact format for `published_after`, and the maximum `page_size` / paging parameter names.
3. Whether the `/v1/news` list ever includes a thumbnail. In the examples it doesn't, which is why the plan fetches `/v1/details` for the 5 picks.
4. The Groq model ID and rate limits available on your account (set `GROQ_MODEL` in `.env`).
5. FreeNewsAPI's terms on displaying/republishing article images and text.

---

## 13. Later ideas (not in v1)

- Use your own video clip in the photo area (the sample's top half is moving footage) via a hidden `<video>` element drawn onto the canvas
- Background music or a short sound effect in the exported video
- A 4:5 (1080×1350) layout for taller feed posts
- Post directly to the Facebook Page with the Graph API
- A second template, or a saved-posts history
