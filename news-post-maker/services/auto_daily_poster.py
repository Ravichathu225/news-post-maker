"""Daily background task that automatically creates and uploads N (default 3) news posts at random times once per date."""

from __future__ import annotations

import difflib
import io
import json
import logging
import random
import re
import shutil
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from PIL import Image, ImageDraw, ImageFont

from services.countries import get_country_profile, load_saved_country_code, save_country_preference
from services.fb_browser import stage_upload_file, upload_post_via_browser
from services.image_quality import IMAGE_HEADERS, enhance_image_for_post, is_safe_public_url, resolve_best_image_url
from services.llm import normalize_caption_hashtags, rank_top_stories, summarize_article
from services.news import enrich_picks_with_details, fetch_recent_headlines

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent
STATE_PATH = BASE_DIR / "autopost_state.json"
HEADLESS_RENDER_SCRIPT = Path(__file__).resolve().parent / "render_post_headless.mjs"

DEFAULT_AUTOPOST_CONFIG: dict[str, Any] = {
    "enabled": False,
    "posts_per_day": 3,
    "timezone": "local",          # "local" | "America/New_York" | "UTC"
    "window_start_hour": 8,       # 08:00
    "window_end_hour": 22,        # 22:00
    "min_gap_minutes": 90,        # Keep random daily posts well spread out
    "country": "",                # "" = follow saved global country preference
    "topic": "all",               # FreeNewsAPI topic
    "hours_lookback": 24,         # 24 | 48
    "media_type": "video",        # "video" (10s Static Reel MP4 + Music) | "photo" (HD PNG)
    "music_track": "random",      # "random" | track filename | "none"
    "music_volume": 0.85,
    "template": "world_news",     # "world_news" (4:5 Portrait) | "classic_navy" (1:1 Square)
    "font": "Montserrat",
    "react_left": "YES",
    "react_right": "NO",
}

_state_lock = threading.RLock()
_execution_lock = threading.Lock()
_daemon_thread: threading.Thread | None = None
_stop_event = threading.Event()
_mp4_converter_fn: Any = None
_music_lister_fn: Any = None


def register_media_helpers(mp4_converter_fn: Any, music_lister_fn: Any) -> None:
    """Register app.py's FFmpeg static-Reel MP4 encoder and music catalog helper."""
    global _mp4_converter_fn, _music_lister_fn
    _mp4_converter_fn = mp4_converter_fn
    _music_lister_fn = music_lister_fn


def _resolve_tz(tz_name: str):
    clean = (tz_name or "local").strip()
    if not clean or clean.lower() == "local":
        return datetime.now().astimezone().tzinfo or timezone.utc
    try:
        return ZoneInfo(clean)
    except ZoneInfoNotFoundError:
        # Windows fallback for US Eastern if tzdata package is absent
        if clean == "America/New_York":
            return timezone(timedelta(hours=-5), name="EST")
        return datetime.now().astimezone().tzinfo or timezone.utc


def _now_in_tz(tz_name: str) -> datetime:
    return datetime.now(_resolve_tz(tz_name))


def _default_state() -> dict[str, Any]:
    return {
        "config": dict(DEFAULT_AUTOPOST_CONFIG),
        "schedule_date": "",
        "daily_slots": [],       # list of {slot_index, scheduled_at, status, headline, publisher, posted_at, error}
        "posted_history": [],    # list of {uuid, title_norm, headline, publisher, posted_at} (capped at 300)
        "activity_log": [],      # recent run logs (capped at 40)
    }


def _load_state_unlocked() -> dict[str, Any]:
    base = _default_state()
    if STATE_PATH.exists():
        try:
            raw = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                saved_cfg = raw.get("config")
                if isinstance(saved_cfg, dict):
                    base["config"].update(
                        {k: v for k, v in saved_cfg.items() if k in DEFAULT_AUTOPOST_CONFIG}
                    )
                base["schedule_date"] = str(raw.get("schedule_date") or "")
                if isinstance(raw.get("daily_slots"), list):
                    base["daily_slots"] = raw["daily_slots"]
                if isinstance(raw.get("posted_history"), list):
                    base["posted_history"] = raw["posted_history"][-300:]
                if isinstance(raw.get("activity_log"), list):
                    base["activity_log"] = raw["activity_log"][-40:]
        except (OSError, ValueError) as exc:
            logger.warning("Could not read autopost_state.json: %s", exc)
    return base


def _save_state_unlocked(state: dict[str, Any]) -> None:
    state["posted_history"] = (state.get("posted_history") or [])[-300:]
    state["activity_log"] = (state.get("activity_log") or [])[-40:]
    STATE_PATH.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")


def _append_log_unlocked(state: dict[str, Any], level: str, message: str, headline: str = "") -> None:
    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "level": level,
        "message": message,
        "headline": headline,
    }
    logs = list(state.get("activity_log") or [])
    logs.append(entry)
    state["activity_log"] = logs[-40:]


def _pick_random_timestamps(
    count: int,
    start_dt: datetime,
    end_dt: datetime,
    min_gap_min: int,
) -> list[datetime]:
    """Generate `count` sorted random datetimes inside [start_dt, end_dt] spaced apart cleanly."""
    if count <= 0:
        return []
    total_sec = max(60.0, (end_dt - start_dt).total_seconds())
    if count == 1:
        offset = random.uniform(0, total_sec)
        return [start_dt + timedelta(seconds=round(offset))]

    # Adapt min_gap_sec so `count` slots always fit comfortably in the available span
    max_feasible_gap = total_sec / float(count + 0.4)
    effective_gap_sec = min(float(min_gap_min * 60), max_feasible_gap)

    # Try pure uniform random draws with rejection sampling first
    for _ in range(250):
        picks = sorted(random.uniform(0, total_sec) for _ in range(count))
        if all((picks[i + 1] - picks[i]) >= effective_gap_sec for i in range(count - 1)):
            return [start_dt + timedelta(seconds=round(s)) for s in picks]

    # Fallback: jittered stratified buckets across [start_dt, end_dt]
    bucket_sec = total_sec / float(count)
    margin = min(bucket_sec * 0.15, 300.0)
    stratified = []
    for idx in range(count):
        lo = idx * bucket_sec + (margin if idx > 0 else 0)
        hi = (idx + 1) * bucket_sec - (margin if idx < count - 1 else 0)
        val = random.uniform(min(lo, hi), max(lo, hi))
        stratified.append(start_dt + timedelta(seconds=round(val)))
    return sorted(stratified)


def _generate_daily_slots_unlocked(state: dict[str, Any], force_reroll: bool = False) -> None:
    """Ensure 3 (or posts_per_day) random posting times exist once per calendar date."""
    cfg = state["config"]
    tz_name = str(cfg.get("timezone") or "local")
    now_local = _now_in_tz(tz_name)
    today_str = now_local.strftime("%Y-%m-%d")

    posts_per_day = max(1, min(6, int(cfg.get("posts_per_day") or 3)))
    raw_start_hr = cfg.get("window_start_hour")
    raw_end_hr = cfg.get("window_end_hour")
    start_hr = max(0, min(22, int(8 if raw_start_hr is None else raw_start_hr)))
    end_hr = max(start_hr + 1, min(23, int(22 if raw_end_hr is None else raw_end_hr)))
    min_gap = max(15, min(360, int(cfg.get("min_gap_minutes") or 90)))

    existing_date = state.get("schedule_date") or ""
    existing_slots: list[dict[str, Any]] = list(state.get("daily_slots") or [])

    # Recover any stuck "running" slot after a process restart
    for s in existing_slots:
        if s.get("status") == "running" and not _execution_lock.locked():
            s["status"] = "pending"

    # Keep today's existing schedule unless date changed or user asked to re-roll pending slots
    if existing_date == today_str and existing_slots and not force_reroll:
        return

    preserved_done: list[dict[str, Any]] = []
    if existing_date == today_str:
        preserved_done = [
            s for s in existing_slots if s.get("status") in ("posted", "running")
        ]

    needed = max(0, posts_per_day - len(preserved_done))
    target_date_dt = now_local

    win_start = target_date_dt.replace(hour=start_hr, minute=0, second=0, microsecond=0)
    win_end = target_date_dt.replace(hour=end_hr, minute=59, second=0, microsecond=0)

    earliest = max(win_start, now_local + timedelta(minutes=3))
    # If user enables/rerolls late in the evening after window_end, still allow up to 23:45 today
    # if at least 35 minutes remain before midnight; otherwise schedule tomorrow's 3 random times!
    late_cap = target_date_dt.replace(hour=23, minute=48, second=0, microsecond=0)
    if earliest >= win_end:
        if (late_cap - earliest).total_seconds() >= 35 * 60 and not preserved_done:
            win_end = late_cap
        elif needed > 0 and not preserved_done:
            tomorrow = (now_local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            today_str = tomorrow.strftime("%Y-%m-%d")
            earliest = tomorrow.replace(hour=start_hr, minute=0, second=0, microsecond=0)
            win_end = tomorrow.replace(hour=end_hr, minute=59, second=0, microsecond=0)
        else:
            needed = 0

    random_dts = _pick_random_timestamps(needed, earliest, win_end, min_gap) if needed > 0 else []

    new_slots = list(preserved_done)
    for dt in random_dts:
        new_slots.append(
            {
                "slot_index": len(new_slots) + 1,
                "scheduled_at": dt.astimezone(timezone.utc).isoformat(),
                "status": "pending",
                "headline": "",
                "publisher": "",
                "music_track": "",
                "posted_at": "",
                "error": "",
            }
        )

    for idx, s in enumerate(new_slots, start=1):
        s["slot_index"] = idx

    state["schedule_date"] = today_str
    state["daily_slots"] = new_slots
    if random_dts:
        pretty_times = ", ".join(dt.strftime("%I:%M %p") for dt in random_dts)
        _append_log_unlocked(
            state,
            "info",
            f"Generated {len(random_dts)} random post slot(s) for {today_str} ({pretty_times}).",
        )
    _save_state_unlocked(state)


def _norm_title(t: str) -> str:
    return re.sub(r"[\s.,!?;:()\[\]{}\"'“”‘’«»/\\|—–\-•_]+", " ", (t or "").lower()).strip()


def _is_already_posted(article: dict[str, Any], history: list[dict[str, Any]]) -> bool:
    uuid = str(article.get("uuid") or "").strip()
    norm = _norm_title(str(article.get("title") or ""))
    for h in history:
        if uuid and h.get("uuid") == uuid:
            return True
        prev_norm = str(h.get("title_norm") or "")
        if norm and prev_norm:
            if norm == prev_norm or difflib.SequenceMatcher(None, norm, prev_norm).ratio() >= 0.80:
                return True
    return False


def _download_and_enhance_article_photo(thumb_url: str | None, original_url: str | None) -> tuple[bytes, str] | None:
    best_url = resolve_best_image_url(thumb_url, original_url) or thumb_url
    if not best_url or not is_safe_public_url(best_url):
        return None
    try:
        resp = requests.get(best_url, headers=IMAGE_HEADERS, timeout=14, allow_redirects=True)
        if not resp.ok or not resp.content:
            return None
        if not is_safe_public_url(resp.url):
            return None
        enhanced_bytes, mime, _, _ = enhance_image_for_post(resp.content, target_min_width=2048)
        return enhanced_bytes, mime
    except Exception as exc:
        logger.warning("Auto-post image download failed for %s: %s", best_url, exc)
        return None


def _render_post_png_pillow_fallback(
    image_bytes: bytes | None,
    headline: str,
    summary_text: str,
    source_text: str,
    date_text: str,
) -> bytes:
    """Fallback 1638x2048 World News renderer using Pillow + static/img/world-news-bg.png if headless Chrome fails."""
    bg_path = BASE_DIR / "static" / "img" / "world-news-bg.png"
    target_w, target_h = 1638, 2048
    sx, sy = target_w / 1122.0, target_h / 1402.0

    if bg_path.exists():
        with Image.open(bg_path) as bg_im:
            canvas = bg_im.convert("RGB").resize((target_w, target_h), Image.Resampling.LANCZOS)
    else:
        canvas = Image.new("RGB", (target_w, target_h), (4, 30, 78))

    box_x, box_y = int(round(29 * sx)), int(round(572 * sy))
    box_w, box_h = int(round(1066 * sx)), int(round(522 * sy))

    if image_bytes:
        try:
            with Image.open(io.BytesIO(image_bytes)) as im:
                rgb = im.convert("RGB")
                iw, ih = rgb.size
                scale = max(box_w / float(iw), box_h / float(ih))
                nw, nh = int(round(iw * scale)), int(round(ih * scale))
                resized = rgb.resize((nw, nh), Image.Resampling.LANCZOS)
                cx = max(0, (nw - box_w) // 2)
                cy = max(0, int(round((nh - box_h) * 0.25)))
                cropped = resized.crop((cx, cy, cx + box_w, cy + box_h))
                canvas.paste(cropped, (box_x, box_y))
        except Exception:
            pass

    draw = ImageDraw.Draw(canvas)
    draw.rectangle([box_x - 3, box_y - 3, box_x + box_w + 3, box_y + box_h + 3], outline=(255, 255, 255), width=5)

    bold_font_path = next(
        (
            p
            for p in [
                "C:/Windows/Fonts/arialbd.ttf",
                "C:/Windows/Fonts/segoeuib.ttf",
                "C:/Windows/Fonts/impact.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            ]
            if Path(p).exists()
        ),
        None,
    )
    reg_font_path = next(
        (
            p
            for p in [
                "C:/Windows/Fonts/segoeuib.ttf",
                "C:/Windows/Fonts/segoeui.ttf",
                "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            ]
            if Path(p).exists()
        ),
        None,
    )
    h_font = ImageFont.truetype(bold_font_path, 96) if bold_font_path else ImageFont.load_default()
    s_font = ImageFont.truetype(reg_font_path, 52) if reg_font_path else ImageFont.load_default()
    f_font = ImageFont.truetype(bold_font_path, 42) if bold_font_path else ImageFont.load_default()

    # Headline lines
    words = (headline or "").upper().split()
    lines: list[str] = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}".strip()
        bbox = draw.textbbox((0, 0), cand, font=h_font)
        if (bbox[2] - bbox[0]) <= int(1000 * sx) or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    lines = lines[:3]

    hy = int(round(360 * sy))
    for idx, ln in enumerate(lines):
        fill = (255, 230, 0) if idx == 1 else (255, 255, 255)
        draw.text((int(round(58 * sx)), hy), ln, fill=fill, font=h_font)
        hy += int(round(104 * sy))

    if summary_text:
        draw.rectangle(
            [int(round(46 * sx)), int(round(1140 * sy)), int(round(65 * sx)), int(round(1255 * sy))],
            fill=(255, 230, 0),
        )
        s_words = summary_text.split()
        s_lines: list[str] = []
        scur = ""
        for w in s_words:
            cand = f"{scur} {w}".strip()
            bbox = draw.textbbox((0, 0), cand, font=s_font)
            if (bbox[2] - bbox[0]) <= int(940 * sx) or not scur:
                scur = cand
            else:
                s_lines.append(scur)
                scur = w
        if scur:
            s_lines.append(scur)
        sy_pos = int(round(1138 * sy))
        for sln in s_lines[:3]:
            draw.text((int(round(98 * sx)), sy_pos), sln, fill=(255, 255, 255), font=s_font)
            sy_pos += int(round(64 * sy))

    clean_src = (source_text or "").replace("Source:", "").strip().upper()
    left_label = f"{clean_src} • VERIFIED UPDATES" if clean_src and len(clean_src) <= 22 else (clean_src or "NEWS • VERIFIED UPDATES")
    draw.text((int(round(130 * sx)), int(round(1328 * sy))), left_label[:34], fill=(7, 27, 70), font=f_font)
    draw.text((int(round(746 * sx)), int(round(1328 * sy))), (date_text or "").upper()[:26], fill=(255, 255, 255), font=f_font)

    out = io.BytesIO()
    canvas.save(out, format="PNG")
    return out.getvalue()


def render_post_png_server(
    image_bytes: bytes | None,
    image_mime: str,
    headline: str,
    source_text: str,
    summary_text: str = "",
    badge_text: str = "LATEST UPDATE",
    verified_label: str = "VERIFIED UPDATES",
    rtl: bool = False,
    date_text: str = "",
    template: str = "world_news",
    font: str = "Montserrat",
    react_left: str = "YES",
    react_right: str = "NO",
) -> bytes:
    """Render the exact HD post PNG (1638x2048 World News or 2048x2048 Classic) via static/js/canvas.js in headless Chrome."""
    if not date_text:
        now_dt = datetime.now()
        hr12 = now_dt.hour % 12 or 12
        ampm = "PM" if now_dt.hour >= 12 else "AM"
        date_text = f"{now_dt.strftime('%b').upper()} {now_dt.day}, {now_dt.year} | {hr12}:{now_dt.strftime('%M')} {ampm}"

    node_exe = shutil.which("node")
    if node_exe and HEADLESS_RENDER_SCRIPT.exists():
        tmp_dir = Path(tempfile.mkdtemp(prefix="autopost_render_"))
        img_ext = "png" if "png" in (image_mime or "").lower() else "jpg"
        img_path = tmp_dir / f"photo.{img_ext}"
        out_png = tmp_dir / "post.png"
        try:
            if image_bytes:
                img_path.write_bytes(image_bytes)
            payload = {
                "out_png_path": str(out_png),
                "image_path": str(img_path) if image_bytes else "",
                "image_mime": image_mime or "image/jpeg",
                "state": {
                    "template": template or "world_news",
                    "headline": headline,
                    "summaryText": summary_text,
                    "badgeText": badge_text or "LATEST UPDATE",
                    "verifiedLabel": verified_label or "VERIFIED UPDATES",
                    "rtl": bool(rtl),
                    "dateText": date_text,
                    "font": font or "Montserrat",
                    "zoom": 1.0,
                    "posY": 25,
                    "showSource": True,
                    "sourceText": source_text,
                    "showReactions": True,
                    "reactLeft": react_left or "YES",
                    "reactRight": react_right or "NO",
                },
            }
            proc = subprocess.run(
                [node_exe, str(HEADLESS_RENDER_SCRIPT)],
                input=json.dumps(payload).encode("utf-8"),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                cwd=str(BASE_DIR),
                timeout=35,
                check=False,
            )
            if proc.returncode == 0 and out_png.exists() and out_png.stat().st_size > 1000:
                return out_png.read_bytes()
            logger.warning(
                "Headless canvas renderer returned non-OK (%s); falling back to Pillow.",
                proc.stdout.decode("utf-8", errors="ignore")[-200:],
            )
        except Exception as exc:
            logger.warning("Headless canvas renderer exception (%s); falling back to Pillow.", exc)
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)

    return _render_post_png_pillow_fallback(
        image_bytes=image_bytes,
        headline=headline,
        summary_text=summary_text,
        source_text=source_text,
        date_text=date_text,
    )


def _choose_music_track_for_run(configured_track: str) -> tuple[bool, str | None]:
    clean = (configured_track or "random").strip()
    if clean.lower() in ("none", "mute", "off"):
        return False, "none"
    if clean.lower() == "random" and _music_lister_fn is not None:
        try:
            tracks = _music_lister_fn() or []
            ids = [str(t["id"]) for t in tracks if t.get("id")]
            if ids:
                return True, random.choice(ids)
        except Exception:
            pass
        return True, "breaking-news.mp3"
    return True, clean


def execute_single_autopost(slot_index: int | None = None) -> dict[str, Any]:
    """Fetch 1 fresh unposted US news story, render the static Reel/PNG, upload to FB, and close Chrome."""
    if not _execution_lock.acquire(blocking=False):
        raise RuntimeError("An automatic background upload is already running right now.")

    try:
        with _state_lock:
            state = _load_state_unlocked()
            cfg = dict(state["config"])
            history = list(state.get("posted_history") or [])
            if slot_index is not None:
                for s in state["daily_slots"]:
                    if s.get("slot_index") == slot_index:
                        s["status"] = "running"
                        s["error"] = ""
                _save_state_unlocked(state)

        # 1. Fetch fresh country-specific news headlines and filter out already-posted stories
        hours = 24 if int(cfg.get("hours_lookback") or 24) == 24 else 48
        topic = str(cfg.get("topic") or "all")
        country_code = str(cfg.get("country") or "").strip().lower() or load_saved_country_code()
        profile = get_country_profile(country_code)

        candidates = fetch_recent_headlines(hours=hours, topic=topic, country=country_code, use_cache=False)
        if not candidates and hours == 24:
            candidates = fetch_recent_headlines(hours=48, topic=topic, country=country_code, use_cache=False)

        fresh = [a for a in candidates if not _is_already_posted(a, history)]
        if not fresh:
            raise RuntimeError(f"No fresh unposted news articles for {profile['name']} were found.")

        # 2. Rank top 5 fresh candidates for this country with Groq AI and pick the best one with a working photo
        picks, _, _ = rank_top_stories(fresh, count=min(5, len(fresh)), country_code=country_code)
        enriched = enrich_picks_with_details(picks)

        chosen_article: dict[str, Any] | None = None
        photo_bytes: bytes | None = None
        photo_mime = "image/jpeg"

        for art in enriched:
            dl = _download_and_enhance_article_photo(art.get("thumbnail"), art.get("original_url"))
            if dl is not None:
                chosen_article = art
                photo_bytes, photo_mime = dl
                break

        if chosen_article is None:
            chosen_article = enriched[0]

        # 3. Summarize with Groq AI in the selected country's official language
        summary = summarize_article(chosen_article, country_code=country_code)
        headline = summary["headline"]
        short_summary = summary.get("summary") or ""
        caption = normalize_caption_hashtags(summary["caption"])
        publisher = str(chosen_article.get("publisher") or "").strip()
        source_text = publisher if publisher and publisher != "Unknown" else ""

        now_tz = _now_in_tz(str(cfg.get("timezone") or "local"))
        hr12 = now_tz.hour % 12 or 12
        ampm = "PM" if now_tz.hour >= 12 else "AM"
        date_stamp = f"{now_tz.strftime('%b').upper()} {now_tz.day}, {now_tz.year} | {hr12}:{now_tz.strftime('%M')} {ampm}"

        # 4. Render HD static post graphic (World News 1638x2048 4:5 template by default)
        png_bytes = render_post_png_server(
            image_bytes=photo_bytes,
            image_mime=photo_mime,
            headline=headline,
            source_text=source_text,
            summary_text=short_summary,
            badge_text=str(summary.get("badge_text") or profile["badge_text"]),
            verified_label=str(summary.get("verified_label") or profile["verified_label"]),
            rtl=bool(summary.get("rtl", profile.get("rtl", False))),
            date_text=date_stamp,
            template=str(cfg.get("template") or "world_news"),
            font=str(cfg.get("font") or "Montserrat"),
            react_left=str(cfg.get("react_left") or "YES"),
            react_right=str(cfg.get("react_right") or "NO"),
        )

        # 5. Encode 10s Static Reel MP4 with chosen/random background music (or keep PNG if photo mode)
        media_type = "photo" if str(cfg.get("media_type") or "video").lower() == "photo" else "video"
        include_music, chosen_track = _choose_music_track_for_run(str(cfg.get("music_track") or "random"))

        if media_type == "video":
            if _mp4_converter_fn is None:
                raise RuntimeError("MP4 converter helper is not registered.")
            mp4_bytes = _mp4_converter_fn(
                png_bytes,
                input_ext="png",
                include_music=include_music,
                music_track=chosen_track,
                music_volume=float(cfg.get("music_volume") if cfg.get("music_volume") is not None else 0.85),
                music_start_sec=0.0,
            )
            staged_path = stage_upload_file(mp4_bytes, "mp4")
        else:
            staged_path = stage_upload_file(png_bytes, "png")

        # 6. Upload immediately via Puppeteer Browser Automation & auto-close Chrome
        upload_res = upload_post_via_browser(
            media_path=staged_path,
            media_type=media_type,
            caption=caption,
            overrides={
                "submit_mode": "auto_post",
                "schedule_enabled": False,
                "keep_browser_open": False,
            },
        )

        now_iso = datetime.now(timezone.utc).isoformat()
        with _state_lock:
            state = _load_state_unlocked()
            state["posted_history"].append(
                {
                    "uuid": str(chosen_article.get("uuid") or ""),
                    "title_norm": _norm_title(str(chosen_article.get("title") or "")),
                    "headline": headline,
                    "publisher": publisher,
                    "posted_at": now_iso,
                }
            )
            if slot_index is not None:
                for s in state["daily_slots"]:
                    if s.get("slot_index") == slot_index:
                        s["status"] = "posted"
                        s["headline"] = headline
                        s["publisher"] = publisher
                        s["music_track"] = chosen_track or "none"
                        s["posted_at"] = now_iso
                        s["error"] = ""
            _append_log_unlocked(
                state,
                "success",
                f"Uploaded {media_type.upper()} Reel ({chosen_track or 'no music'}) & closed browser.",
                headline=headline,
            )
            _save_state_unlocked(state)

        return {
            "ok": True,
            "headline": headline,
            "publisher": publisher,
            "media_type": media_type,
            "music_track": chosen_track,
            "upload": upload_res,
        }

    except Exception as exc:
        err_msg = str(exc)
        logger.error("Auto-post background run failed: %s", err_msg)
        with _state_lock:
            state = _load_state_unlocked()
            if slot_index is not None:
                for s in state["daily_slots"]:
                    if s.get("slot_index") == slot_index:
                        s["status"] = "failed"
                        s["error"] = err_msg
            _append_log_unlocked(state, "error", f"Auto-post failed: {err_msg}")
            _save_state_unlocked(state)
        raise
    finally:
        _execution_lock.release()


def _daemon_loop() -> None:
    logger.info("Daily Auto-Post background worker started.")
    while not _stop_event.is_set():
        due_slot_idx: int | None = None
        try:
            with _state_lock:
                state = _load_state_unlocked()
                if state["config"].get("enabled"):
                    _generate_daily_slots_unlocked(state, force_reroll=False)
                    now_utc = datetime.now(timezone.utc)
                    for s in state.get("daily_slots") or []:
                        if s.get("status") != "pending":
                            continue
                        sched_str = str(s.get("scheduled_at") or "")
                        if not sched_str:
                            continue
                        try:
                            sched_dt = datetime.fromisoformat(sched_str.replace("Z", "+00:00"))
                        except ValueError:
                            continue
                        if sched_dt <= now_utc:
                            due_slot_idx = int(s["slot_index"])
                            break

            if due_slot_idx is not None and not _execution_lock.locked():
                try:
                    execute_single_autopost(slot_index=due_slot_idx)
                except Exception:
                    pass
        except Exception as exc:
            logger.warning("Daily Auto-Post loop tick error: %s", exc)

        _stop_event.wait(20.0)


def ensure_background_daemon_running() -> None:
    """Start the background scheduler thread inside Flask if not already alive."""
    global _daemon_thread
    with _state_lock:
        if _daemon_thread is not None and _daemon_thread.is_alive():
            return
        _stop_event.clear()
        _daemon_thread = threading.Thread(
            target=_daemon_loop,
            name="DailyAutoPosterThread",
            daemon=True,
        )
        _daemon_thread.start()


def get_autopost_status() -> dict[str, Any]:
    with _state_lock:
        state = _load_state_unlocked()
        if state["config"].get("enabled"):
            _generate_daily_slots_unlocked(state, force_reroll=False)
        daemon_alive = bool(_daemon_thread is not None and _daemon_thread.is_alive())
        return {
            "ok": True,
            "daemon_alive": daemon_alive,
            "is_uploading_now": _execution_lock.locked(),
            "config": state["config"],
            "schedule_date": state["schedule_date"],
            "daily_slots": state["daily_slots"],
            "activity_log": list(reversed(state.get("activity_log") or [])),
            "posted_count_total": len(state.get("posted_history") or []),
        }


def update_autopost_config(updates: dict[str, Any], reroll_slots: bool = False) -> dict[str, Any]:
    with _state_lock:
        state = _load_state_unlocked()
        cfg = state["config"]
        was_enabled = bool(cfg.get("enabled"))

        if "enabled" in updates:
            cfg["enabled"] = bool(updates["enabled"])
        if "posts_per_day" in updates:
            try:
                cfg["posts_per_day"] = max(1, min(6, int(updates["posts_per_day"])))
            except (TypeError, ValueError):
                pass
        if "timezone" in updates:
            tz_val = str(updates["timezone"] or "local").strip()
            cfg["timezone"] = tz_val if tz_val in ("local", "America/New_York", "UTC") else "local"
        if "window_start_hour" in updates:
            try:
                cfg["window_start_hour"] = max(0, min(22, int(updates["window_start_hour"])))
            except (TypeError, ValueError):
                pass
        if "window_end_hour" in updates:
            try:
                cfg["window_end_hour"] = max(
                    int(cfg["window_start_hour"]) + 1,
                    min(23, int(updates["window_end_hour"])),
                )
            except (TypeError, ValueError):
                pass
        if "min_gap_minutes" in updates:
            try:
                cfg["min_gap_minutes"] = max(15, min(360, int(updates["min_gap_minutes"])))
            except (TypeError, ValueError):
                pass
        if "country" in updates:
            raw_cc = str(updates["country"] or "").strip().lower()
            if raw_cc:
                try:
                    prof = save_country_preference(raw_cc)
                    cfg["country"] = prof["code"]
                except ValueError:
                    pass
        if "topic" in updates:
            cfg["topic"] = str(updates["topic"] or "all").strip().lower()
        if "hours_lookback" in updates:
            try:
                cfg["hours_lookback"] = 24 if int(updates["hours_lookback"]) == 24 else 48
            except (TypeError, ValueError):
                pass
        if "media_type" in updates:
            cfg["media_type"] = "photo" if str(updates["media_type"]).lower() == "photo" else "video"
        if "music_track" in updates:
            cfg["music_track"] = str(updates["music_track"] or "random").strip()
        if "music_volume" in updates:
            try:
                cfg["music_volume"] = max(0.0, min(1.5, float(updates["music_volume"])))
            except (TypeError, ValueError):
                pass
        if "font" in updates:
            cfg["font"] = str(updates["font"] or "Bebas Neue").strip()

        schedule_keys = {"posts_per_day", "timezone", "window_start_hour", "window_end_hour", "min_gap_minutes"}
        should_reroll = reroll_slots or (bool(cfg["enabled"]) and not was_enabled) or bool(schedule_keys & set(updates.keys()))

        if cfg["enabled"]:
            _generate_daily_slots_unlocked(state, force_reroll=should_reroll)
            ensure_background_daemon_running()
        else:
            if was_enabled:
                _append_log_unlocked(state, "info", "Daily background auto-post task paused/disabled.")
            _save_state_unlocked(state)

    return get_autopost_status()


def reroll_today_slots() -> dict[str, Any]:
    with _state_lock:
        state = _load_state_unlocked()
        _generate_daily_slots_unlocked(state, force_reroll=True)
    return get_autopost_status()
