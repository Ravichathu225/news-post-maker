"""Flask backend for News Post Maker."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import ipaddress
import os
import re
import socket
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urljoin, urlparse

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

# If launched with global Python (e.g. IDE "Run Python File" button), re-exec inside ./venv automatically
_VENV_DIR = BASE_DIR / "venv"
_VENV_PYTHON = _VENV_DIR / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
if (
    __name__ == "__main__"
    and _VENV_PYTHON.exists()
    and Path(sys.prefix).resolve() != _VENV_DIR.resolve()
    and os.environ.get("_NEWS_POST_MAKER_VENV_BOOT") != "1"
):
    _boot_env = os.environ.copy()
    _boot_env["_NEWS_POST_MAKER_VENV_BOOT"] = "1"
    try:
        raise SystemExit(
            subprocess.call([str(_VENV_PYTHON), str(Path(__file__).resolve()), *sys.argv[1:]], env=_boot_env)
        )
    except KeyboardInterrupt:
        raise SystemExit(0)

import imageio_ffmpeg
import requests
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request, send_file

from services.auto_daily_poster import (
    ensure_background_daemon_running,
    execute_single_autopost,
    get_autopost_status,
    register_media_helpers,
    reroll_today_slots,
    update_autopost_config,
)
from services.countries import (
    get_country_profile,
    get_saved_country_profile,
    list_countries,
    load_saved_country_code,
    save_country_preference,
)
from services.facebook import (
    FacebookAPIError,
    FacebookConfigError,
    get_configured_page,
    inspect_and_discover_pages,
    pop_pending_page_choice,
    upload_photo_to_page,
    upload_video_to_page,
)
from services.fb_browser import (
    BrowserAutomationError,
    export_facebook_cookies,
    get_browser_automation_status,
    import_facebook_cookies,
    open_facebook_login_browser,
    reset_facebook_browser_profile,
    save_browser_config,
    stage_upload_file,
    upload_post_via_browser,
)
from services.image_quality import enhance_image_for_post, resolve_best_image_url
from services.llm import (
    LLMConfigError,
    LLMServiceError,
    list_available_chat_models,
    normalize_caption_hashtags,
    rank_top_stories,
    resolve_groq_model,
    summarize_article,
)
from services.news import (
    NewsAPIError,
    NewsConfigError,
    enrich_picks_with_details,
    fetch_article_details,
    fetch_recent_headlines,
    update_cached_thumbnail,
)
from services.poster_queue import (
    PosterQueueError,
    add_media_job_to_queue,
    delete_queued_job,
    get_queue_overview,
    resolve_screenshot_file,
    retry_queued_job,
    set_queue_pause,
    start_worker_daemon,
    stop_worker_daemon,
    trigger_run_job,
)

ENV_PATH = BASE_DIR / ".env"
load_dotenv(ENV_PATH)

MAX_IMAGE_BYTES = 18 * 1024 * 1024  # 18 MB limit for full-resolution master press photos
MAX_VIDEO_UPLOAD_BYTES = 60 * 1024 * 1024  # 60 MB limit for WebM/MP4 upload
MAX_IMAGE_REDIRECTS = 4

IMAGE_SIGNATURES: list[tuple[bytes, str]] = [
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
]

EBML_WEBM_MAGIC = b"\x1a\x45\xdf\xa3"

app = Flask(__name__, static_folder=str(BASE_DIR / "static"), static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = MAX_VIDEO_UPLOAD_BYTES


def _reload_env() -> None:
    """Reload .env so newly pasted API keys work without restarting Flask."""
    if ENV_PATH.exists():
        load_dotenv(ENV_PATH, override=True)


def _update_env_file(updates: dict[str, str]) -> None:
    """Safely update or append key=value entries in .env while preserving existing keys and comments."""
    lines: list[str] = []
    if ENV_PATH.exists():
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()

    remaining = dict(updates)
    new_lines: list[str] = []

    def _fmt_val(v: str) -> str:
        clean = v.replace("\r", "").replace("\n", " ").strip()
        if any(ch in clean for ch in (" ", "#", '"', "'")):
            escaped = clean.replace("\\", "\\\\").replace('"', '\\"')
            return f'"{escaped}"'
        return clean

    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            new_lines.append(line)
            continue
        key = line.split("=", 1)[0].strip()
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key) and key in remaining:
            val = remaining.pop(key)
            new_lines.append(f"{key}={_fmt_val(val)}")
        else:
            new_lines.append(line)

    if remaining:
        if new_lines and new_lines[-1].strip() != "":
            new_lines.append("")
        for key, val in remaining.items():
            new_lines.append(f"{key}={_fmt_val(val)}")

    ENV_PATH.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
    for key, val in updates.items():
        os.environ[key] = val


def _has_valid_key(env_name: str, placeholder: str) -> bool:
    val = (os.getenv(env_name) or "").strip()
    return bool(val and val != placeholder)


def _validate_public_http_url(raw_url: str) -> str:
    """Verify URL uses http(s) and resolves exclusively to public global IP addresses."""
    parsed = urlparse((raw_url or "").strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only http and https image URLs are allowed.")
    if not parsed.hostname:
        raise ValueError("Invalid image URL hostname.")

    hostname = parsed.hostname
    port = parsed.port or (443 if parsed.scheme == "https" else 80)

    try:
        addr_infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve image host '{hostname}'.") from exc

    if not addr_infos:
        raise ValueError(f"No IP addresses found for '{hostname}'.")

    for info in addr_infos:
        ip_str = info[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        ):
            raise ValueError("Refusing to fetch image from private or local network address.")

    return raw_url.strip()


def _detect_image_mime(data: bytes, header_content_type: str) -> str | None:
    ct = (header_content_type or "").split(";")[0].strip().lower()
    if ct.startswith("image/"):
        return ct
    for sig, mime in IMAGE_SIGNATURES:
        if data.startswith(sig):
            return mime
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


AUDIO_DIR = BASE_DIR / "static" / "audio"
DEFAULT_MUSIC_PATH = AUDIO_DIR / "breaking-news.mp3"
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg"}

BUILTIN_TRACK_ORDER = [
    ("breaking-news.mp3", "Breaking News Theme (Krasnoshchok)"),
    ("classic-news-pulse.mp3", "Classic News Pulse (Original Track)"),
]
BUILTIN_TRACK_LABELS = dict(BUILTIN_TRACK_ORDER)
_audio_duration_cache: dict[tuple[str, float], float] = {}


def _probe_audio_duration_sec(audio_path: Path) -> float:
    """Return audio duration in seconds (cached by filename + mtime)."""
    try:
        mtime = audio_path.stat().st_mtime
    except OSError:
        return 10.0
    cache_key = (audio_path.name, mtime)
    if cache_key in _audio_duration_cache:
        return _audio_duration_cache[cache_key]

    dur = 10.0
    try:
        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        proc = subprocess.run(
            [ffmpeg_exe, "-i", str(audio_path)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=8,
            check=False,
        )
        stderr_txt = proc.stderr.decode("utf-8", errors="replace")
        m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr_txt)
        if m:
            dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    except Exception:
        pass

    dur = round(max(1.0, dur), 2)
    _audio_duration_cache[cache_key] = dur
    return dur


def _list_music_tracks() -> list[dict[str, object]]:
    """List all selectable background music tracks in static/audio/."""
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    found_files = {
        p.name: p
        for p in AUDIO_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_AUDIO_EXTS
    }

    tracks: list[dict[str, object]] = []
    seen: set[str] = set()

    for fname, label in BUILTIN_TRACK_ORDER:
        p = found_files.get(fname)
        if p:
            seen.add(fname)
            tracks.append(
                {
                    "id": fname,
                    "label": label,
                    "url": f"/audio/{fname}",
                    "duration_sec": _probe_audio_duration_sec(p),
                    "builtin": True,
                }
            )

    for fname in sorted(found_files):
        if fname in seen:
            continue
        p = found_files[fname]
        stem_title = re.sub(r"[-_]+", " ", p.stem).strip().title() or fname
        tracks.append(
            {
                "id": fname,
                "label": stem_title,
                "url": f"/audio/{fname}",
                "duration_sec": _probe_audio_duration_sec(p),
                "builtin": False,
            }
        )

    return tracks


def _resolve_music_track_path(track_id: str | None) -> Path | None:
    """Safely resolve a track filename inside static/audio/."""
    clean = (track_id or "").strip()
    if clean.lower() in ("none", "mute", "off"):
        return None
    if clean:
        safe_name = Path(clean).name
        candidate = (AUDIO_DIR / safe_name).resolve()
        if candidate.parent == AUDIO_DIR.resolve() and candidate.is_file():
            return candidate
    if DEFAULT_MUSIC_PATH.exists():
        return DEFAULT_MUSIC_PATH
    return None


def _parse_music_options_from_request() -> dict[str, object]:
    """Read music muxing options (track_id, enabled, volume, start_sec, optional custom_audio) from request."""
    track_id = (request.form.get("music_track") or "").strip()
    raw_en = request.form.get("music_enabled")
    if track_id.lower() in ("none", "mute", "off"):
        enabled = False
    elif raw_en is None:
        enabled = True
    else:
        enabled = raw_en.strip().lower() not in ("0", "false", "no", "off")

    try:
        volume = max(0.0, min(1.5, float(request.form.get("music_volume", "0.85"))))
    except (TypeError, ValueError):
        volume = 0.85

    try:
        start_sec = max(0.0, min(600.0, float(request.form.get("music_start_sec", "0"))))
    except (TypeError, ValueError):
        start_sec = 0.0

    custom_bytes: bytes | None = None
    custom_ext = "mp3"
    if "custom_audio" in request.files:
        af = request.files["custom_audio"]
        data = af.read()
        if data:
            custom_bytes = data
            ext = Path(af.filename or "track.mp3").suffix.lstrip(".").lower()
            if f".{ext}" in ALLOWED_AUDIO_EXTS:
                custom_ext = ext

    return {
        "include_music": enabled,
        "music_track": track_id or None,
        "music_volume": volume,
        "music_start_sec": start_sec,
        "custom_audio_bytes": custom_bytes,
        "custom_audio_ext": custom_ext,
    }


def _convert_webm_bytes_to_mp4(
    video_bytes: bytes,
    input_ext: str = "webm",
    include_music: bool = True,
    music_track: str | None = None,
    music_volume: float = 0.85,
    music_start_sec: float = 0.0,
    custom_audio_bytes: bytes | None = None,
    custom_audio_ext: str = "mp3",
) -> bytes:
    """Encode a static PNG (or WebM/MP4) + chosen background music track into a 10s H.264 + AAC Reel MP4."""
    tmp_dir = Path(tempfile.mkdtemp(prefix="news_post_"))
    is_still_png = input_ext.lstrip(".").lower() == "png" or video_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    actual_ext = "png" if is_still_png else (input_ext.lstrip(".") or "webm")
    in_path = tmp_dir / f"in.{actual_ext}"
    custom_audio_path = tmp_dir / f"custom.{custom_audio_ext}"
    out_path = tmp_dir / "out.mp4"

    try:
        in_path.write_bytes(video_bytes)
        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()

        audio_source: Path | None = None
        if include_music and music_volume > 0.001:
            if custom_audio_bytes:
                custom_audio_path.write_bytes(custom_audio_bytes)
                audio_source = custom_audio_path
            else:
                audio_source = _resolve_music_track_path(music_track)

        cmd: list[str] = [ffmpeg_exe, "-y"]
        if is_still_png:
            cmd.extend(
                [
                    "-loop",
                    "1",
                    "-framerate",
                    "30",
                    "-t",
                    "10.05",
                    "-i",
                    str(in_path),
                ]
            )
        else:
            cmd.extend(["-i", str(in_path)])

        if audio_source is not None:
            cmd.extend(
                [
                    "-stream_loop",
                    "-1",
                    "-ss",
                    f"{music_start_sec:.2f}",
                    "-i",
                    str(audio_source),
                ]
            )

        vf_filter = (
            "scale=1080:trunc(1080*ih/iw/2)*2:flags=lanczos"
            if is_still_png
            else "scale=trunc(iw/2)*2:trunc(ih/2)*2"
        )
        cmd.extend(
            [
                "-map",
                "0:v:0",
                "-c:v",
                "libx264",
                *(["-tune", "stillimage"] if is_still_png else []),
                "-preset",
                "fast",
                "-crf",
                "18" if is_still_png else "22",
                "-maxrate",
                "2400k",
                "-bufsize",
                "4800k",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                vf_filter,
                "-r",
                "30",
            ]
        )

        if audio_source is not None:
            af_chain = (
                f"volume={music_volume:.3f},"
                "afade=t=in:st=0:d=0.25,"
                "afade=t=out:st=8.90:d=1.05"
            )
            cmd.extend(
                [
                    "-map",
                    "1:a:0",
                    "-af",
                    af_chain,
                    "-c:a",
                    "aac",
                    "-b:a",
                    "160k",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-shortest",
                ]
            )
        else:
            cmd.append("-an")

        cmd.extend(
            [
                "-t",
                "10.05",
                "-movflags",
                "+faststart",
                str(out_path),
            ]
        )

        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=90,
            check=False,
        )
        if proc.returncode != 0 or not out_path.exists() or out_path.stat().st_size == 0:
            err_tail = proc.stderr.decode("utf-8", errors="replace")[-300:]
            raise RuntimeError(f"FFmpeg conversion failed: {err_tail}")

        return out_path.read_bytes()
    finally:
        for p in (in_path, custom_audio_path, out_path):
            try:
                if p.exists():
                    p.unlink()
            except OSError:
                pass
        try:
            tmp_dir.rmdir()
        except OSError:
            pass


@app.get("/")
def index() -> Response:
    return app.send_static_file("index.html")


@app.get("/api/health")
def api_health() -> Response:
    _reload_env()
    has_news = _has_valid_key("FREENEWSAPI_KEY", "your_freenewsapi_key_here")
    has_groq = _has_valid_key("GROQ_API_KEY", "your_groq_api_key_here")

    available_models: list[str] = []
    resolved_model = ""
    if has_groq:
        try:
            resolved_model, available_models = resolve_groq_model()
        except (LLMConfigError, LLMServiceError):
            available_models = []
            resolved_model = ""

    return jsonify(
        {
            "ok": True,
            "has_news_key": has_news,
            "has_groq_key": has_groq,
            "groq_model": resolved_model or "auto",
            "available_models": available_models,
            "facebook": get_configured_page(),
            "browser_automation": get_browser_automation_status(),
            "autopost": get_autopost_status(),
            "country": get_saved_country_profile(),
            "countries": list_countries(),
        }
    )


@app.get("/api/settings/country")
def api_get_country_settings() -> Response:
    return jsonify(
        {
            "ok": True,
            "country": get_saved_country_profile(),
            "countries": list_countries(),
        }
    )


@app.post("/api/settings/country")
def api_save_country_settings() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    code = str(payload.get("country_code") or payload.get("country") or "").strip().lower()
    if not code:
        return jsonify({"error": "Missing 'country_code'."}), 400
    try:
        saved = save_country_preference(code)
        # Keep daily auto-post background task aligned with the saved country preference
        update_autopost_config({"country": saved["code"]}, reroll_slots=False)
        return jsonify(
            {
                "ok": True,
                "country": saved,
                "countries": list_countries(),
            }
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/api/models")
def api_models() -> tuple[Response, int] | Response:
    _reload_env()
    refresh = request.args.get("refresh") == "1"
    try:
        models = list_available_chat_models(force_refresh=refresh)
        resolved, _ = resolve_groq_model()
        return jsonify({"models": models, "default_model": resolved})
    except (LLMConfigError, LLMServiceError) as exc:
        return jsonify({"models": [], "default_model": "", "error": str(exc)}), 400


@app.post("/api/news/top")
def api_news_top() -> tuple[Response, int] | Response:
    _reload_env()
    payload = request.get_json(silent=True) or {}

    raw_hours = payload.get("hours", 48)
    try:
        hours = 24 if int(raw_hours) == 24 else 48
    except (TypeError, ValueError):
        hours = 48

    topic = str(payload.get("topic") or "").strip().lower()
    requested_model = str(payload.get("model") or "").strip() or None
    country_code = str(payload.get("country") or "").strip().lower() or load_saved_country_code()
    profile = get_country_profile(country_code)
    refresh = bool(payload.get("refresh", False))

    try:
        candidates = fetch_recent_headlines(
            hours=hours,
            topic=topic or None,
            country=profile["code"],
            use_cache=not refresh,
        )
        if not candidates:
            return jsonify(
                {
                    "stories": [],
                    "used_ai_ranking": False,
                    "candidate_count": 0,
                    "country": profile,
                    "message": f"No {profile['name']} stories found in the last {hours} hours for this filter.",
                }
            )

        picks, used_ai, model_used = rank_top_stories(
            candidates,
            count=5,
            requested_model=requested_model,
            country_code=profile["code"],
        )
        stories = enrich_picks_with_details(picks)

        cards = [
            {
                "uuid": s["uuid"],
                "title": s["title"],
                "publisher": s["publisher"],
                "published_at": s["published_at"],
                "thumbnail": s.get("thumbnail"),
                "why": s.get("why", ""),
            }
            for s in stories
        ]
        return jsonify(
            {
                "stories": cards,
                "used_ai_ranking": used_ai,
                "model_used": model_used,
                "candidate_count": len(candidates),
                "country": profile,
            }
        )

    except NewsConfigError as exc:
        return jsonify({"error": str(exc), "code": "missing_news_key"}), 400
    except NewsAPIError as exc:
        return jsonify({"error": str(exc), "code": "news_api_error"}), exc.status_code


@app.post("/api/summarize")
def api_summarize() -> tuple[Response, int] | Response:
    _reload_env()
    payload = request.get_json(silent=True) or {}
    uuid = str(payload.get("uuid") or "").strip()
    requested_model = str(payload.get("model") or "").strip() or None
    country_code = str(payload.get("country") or "").strip().lower() or load_saved_country_code()
    if not uuid:
        return jsonify({"error": "Missing article 'uuid'."}), 400

    try:
        article = fetch_article_details(uuid)

        # Run Groq summarization (in the selected country's language) and HD image discovery concurrently
        if not article.get("hd_resolved"):
            with ThreadPoolExecutor(max_workers=2) as pool:
                sum_future = pool.submit(summarize_article, article, requested_model, country_code)
                img_future = pool.submit(
                    resolve_best_image_url,
                    article.get("thumbnail"),
                    article.get("original_url"),
                )
                ai_result = sum_future.result()
                try:
                    best_img = img_future.result(timeout=6.0)
                    if best_img:
                        article["thumbnail"] = best_img
                        update_cached_thumbnail(article["uuid"], best_img)
                except Exception:
                    pass
        else:
            ai_result = summarize_article(article, requested_model=requested_model, country_code=country_code)

        return jsonify(
            {
                "uuid": article["uuid"],
                "title": article["title"],
                "publisher": article["publisher"],
                "thumbnail": article.get("thumbnail"),
                "original_url": article.get("original_url"),
                "headline": ai_result["headline"],
                "summary": ai_result["summary"],
                "caption": ai_result["caption"],
                "model": ai_result.get("model", ""),
                "country_code": ai_result.get("country_code", country_code),
                "country_name": ai_result.get("country_name", ""),
                "language_code": ai_result.get("language_code", ""),
                "language_name": ai_result.get("language_name", ""),
                "native_language_name": ai_result.get("native_language_name", ""),
                "badge_text": ai_result.get("badge_text", "LATEST UPDATE"),
                "verified_label": ai_result.get("verified_label", "VERIFIED UPDATES"),
                "rtl": bool(ai_result.get("rtl", False)),
            }
        )
    except (NewsConfigError, LLMConfigError) as exc:
        return jsonify({"error": str(exc), "code": "missing_api_key"}), 400
    except NewsAPIError as exc:
        return jsonify({"error": str(exc), "code": "news_api_error"}), exc.status_code
    except LLMServiceError as exc:
        return jsonify({"error": str(exc), "code": "llm_error"}), exc.status_code


@app.get("/api/image")
def api_image_proxy() -> tuple[Response, int] | Response:
    raw_url = (request.args.get("url") or "").strip()
    if not raw_url:
        return jsonify({"error": "Missing 'url' query parameter."}), 400

    current_url = raw_url
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    }

    try:
        resp: requests.Response | None = None
        for _ in range(MAX_IMAGE_REDIRECTS + 1):
            validated_url = _validate_public_http_url(current_url)
            resp = requests.get(
                validated_url,
                headers=headers,
                stream=True,
                timeout=12,
                allow_redirects=False,
            )
            if resp.status_code in (301, 302, 303, 307, 308):
                loc = resp.headers.get("Location")
                resp.close()
                if not loc:
                    return jsonify({"error": "Image redirect missing Location header."}), 502
                current_url = urljoin(validated_url, loc)
                continue
            break
        else:
            return jsonify({"error": "Too many redirects while fetching image."}), 502

        if resp is None or not resp.ok:
            status = resp.status_code if resp is not None else 502
            if resp is not None:
                resp.close()
            return jsonify({"error": f"Upstream image server returned HTTP {status}."}), 502

        content_length = resp.headers.get("Content-Length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_IMAGE_BYTES:
            resp.close()
            return jsonify({"error": "Image exceeds 10 MB limit."}), 413

        chunks: list[bytes] = []
        total = 0
        try:
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    return jsonify({"error": "Image exceeds 10 MB limit."}), 413
                chunks.append(chunk)
        finally:
            resp.close()

        image_bytes = b"".join(chunks)
        if not image_bytes:
            return jsonify({"error": "Upstream returned an empty image response."}), 502

        mime = _detect_image_mime(image_bytes, resp.headers.get("Content-Type", ""))
        if not mime:
            return jsonify({"error": "URL did not return a valid image."}), 415

        enhance = request.args.get("enhance") == "1"
        orig_w, orig_h = 0, 0
        if enhance and mime != "image/gif":
            try:
                image_bytes, mime, orig_w, orig_h = enhance_image_for_post(
                    image_bytes,
                    target_min_width=2048,
                )
            except Exception:
                pass

        proxy_resp = Response(image_bytes, mimetype=mime)
        proxy_resp.headers["Cache-Control"] = "public, max-age=3600"
        if orig_w and orig_h:
            proxy_resp.headers["X-Original-Width"] = str(orig_w)
            proxy_resp.headers["X-Original-Height"] = str(orig_h)
        return proxy_resp

    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except requests.RequestException as exc:
        return jsonify({"error": f"Failed to download thumbnail ({exc.__class__.__name__})."}), 502


@app.get("/api/music/tracks")
def api_music_tracks() -> Response:
    tracks = _list_music_tracks()
    default_id = tracks[0]["id"] if tracks else ""
    return jsonify({"ok": True, "tracks": tracks, "default_track": default_id})


@app.post("/api/music/upload")
def api_music_upload() -> tuple[Response, int] | Response:
    """Save an uploaded audio file into static/audio/ so it stays selectable for future posts."""
    if "audio" not in request.files:
        return jsonify({"error": "Missing 'audio' file."}), 400

    af = request.files["audio"]
    raw_name = Path(af.filename or "").name
    ext = Path(raw_name).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        return jsonify({"error": f"Unsupported audio format '{ext}'. Use MP3, WAV, M4A, AAC, or OGG."}), 400

    audio_bytes = af.read()
    if not audio_bytes:
        return jsonify({"error": "Uploaded audio file is empty."}), 400

    safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(raw_name).stem).strip("-").lower() or "custom-track"
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    dest = AUDIO_DIR / f"{safe_stem}{ext}"
    if dest.name in BUILTIN_TRACK_LABELS:
        dest = AUDIO_DIR / f"{safe_stem}-custom{ext}"

    dest.write_bytes(audio_bytes)
    tracks = _list_music_tracks()
    uploaded_entry = next((t for t in tracks if t["id"] == dest.name), None)
    return jsonify({"ok": True, "track": uploaded_entry, "tracks": tracks})


@app.post("/api/convert")
def api_convert_webm_to_mp4() -> tuple[Response, int] | Response:
    """Convert recorded canvas video into a Facebook-ready H.264 MP4 with chosen background music."""
    video_bytes: bytes = b""
    in_ext = "webm"
    if "video" in request.files:
        vf = request.files["video"]
        video_bytes = vf.read()
        fname_low = (vf.filename or "").lower()
        ct_low = (vf.content_type or "").lower()
        if fname_low.endswith(".png") or "png" in ct_low:
            in_ext = "png"
        elif fname_low.endswith(".mp4") or "mp4" in ct_low:
            in_ext = "mp4"
    elif request.data:
        video_bytes = request.data

    if not video_bytes:
        return jsonify({"error": "No video data uploaded for conversion."}), 400

    if video_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        in_ext = "png"
    elif video_bytes.startswith(EBML_WEBM_MAGIC):
        in_ext = "webm"

    music_opts = _parse_music_options_from_request()

    try:
        mp4_bytes = _convert_webm_bytes_to_mp4(
            video_bytes,
            input_ext=in_ext,
            **music_opts,  # type: ignore[arg-type]
        )
        resp = Response(mp4_bytes, mimetype="video/mp4")
        resp.headers["Content-Disposition"] = 'attachment; filename="news-post.mp4"'
        return resp
    except subprocess.TimeoutExpired:
        return jsonify({"error": "Video conversion timed out."}), 504
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500


@app.get("/api/fb/status")
def api_fb_status() -> Response:
    _reload_env()
    return jsonify(get_configured_page())


@app.post("/api/fb/connect")
def api_fb_connect() -> tuple[Response, int] | Response:
    """Connect a Facebook Page using a pasted User or Page Access Token (saves to .env)."""
    _reload_env()
    payload = request.get_json(silent=True) or {}

    selected_page_id = str(payload.get("selected_page_id") or "").strip()
    try:
        if selected_page_id and not payload.get("access_token"):
            chosen = pop_pending_page_choice(selected_page_id)
            _update_env_file(
                {
                    "FB_PAGE_ID": chosen["id"],
                    "FB_PAGE_NAME": chosen["name"],
                    "FB_PAGE_ACCESS_TOKEN": chosen["access_token"],
                }
            )
            return jsonify(
                {
                    "connected": True,
                    "page_id": chosen["id"],
                    "page_name": chosen["name"],
                }
            )

        access_token = str(payload.get("access_token") or "").strip()
        explicit_page_id = str(payload.get("page_id") or "").strip() or None
        app_id = str(payload.get("app_id") or "").strip() or None
        app_secret = str(payload.get("app_secret") or "").strip() or None

        result = inspect_and_discover_pages(
            access_token=access_token,
            explicit_page_id=explicit_page_id,
            app_id=app_id,
            app_secret=app_secret,
        )

        if result["mode"] == "select_page":
            if app_id and app_secret:
                _update_env_file({"FB_APP_ID": app_id, "FB_APP_SECRET": app_secret})
            return jsonify(
                {
                    "connected": False,
                    "needs_page_selection": True,
                    "pages": result["pages"],
                }
            )

        env_updates = {
            "FB_PAGE_ID": result["page_id"],
            "FB_PAGE_NAME": result["page_name"],
            "FB_PAGE_ACCESS_TOKEN": result["page_access_token"],
        }
        if app_id and app_secret:
            env_updates["FB_APP_ID"] = app_id
            env_updates["FB_APP_SECRET"] = app_secret
        _update_env_file(env_updates)

        return jsonify(
            {
                "connected": True,
                "page_id": result["page_id"],
                "page_name": result["page_name"],
            }
        )
    except FacebookAPIError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/fb/disconnect")
def api_fb_disconnect() -> Response:
    _update_env_file(
        {
            "FB_PAGE_ID": "",
            "FB_PAGE_NAME": "",
            "FB_PAGE_ACCESS_TOKEN": "",
        }
    )
    return jsonify({"connected": False, "page_id": "", "page_name": ""})


@app.post("/api/fb/post")
def api_fb_post() -> tuple[Response, int] | Response:
    """Direct upload of rendered PNG photo or 10s MP4 video to the connected Facebook Page."""
    _reload_env()
    if "media" not in request.files:
        return jsonify({"error": "Missing 'media' file in upload request."}), 400

    media_file = request.files["media"]
    media_bytes = media_file.read()
    if not media_bytes:
        return jsonify({"error": "Uploaded media file is empty."}), 400

    media_type = (request.form.get("media_type") or "photo").strip().lower()
    caption = normalize_caption_hashtags((request.form.get("caption") or "").strip())
    publish_mode = (request.form.get("publish_mode") or "publish").strip().lower()
    publish_now = publish_mode != "draft"

    try:
        if media_type == "video":
            filename = (media_file.filename or "").lower()
            content_type = (media_file.content_type or "").lower()
            if filename.endswith(".png") or "png" in content_type or media_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
                vid_ext = "png"
            elif filename.endswith(".webm") or "webm" in content_type or media_bytes.startswith(EBML_WEBM_MAGIC):
                vid_ext = "webm"
            else:
                vid_ext = "mp4"
            music_opts = _parse_music_options_from_request()
            mp4_bytes = _convert_webm_bytes_to_mp4(
                media_bytes,
                input_ext=vid_ext,
                **music_opts,  # type: ignore[arg-type]
            )
            result = upload_video_to_page(
                mp4_bytes=mp4_bytes,
                caption=caption,
                publish_now=publish_now,
            )
            return jsonify(result)

        result = upload_photo_to_page(
            png_bytes=media_bytes,
            caption=caption,
            publish_now=publish_now,
        )
        return jsonify(result)

    except FacebookConfigError as exc:
        return jsonify({"error": str(exc), "code": "fb_not_connected"}), 400
    except FacebookAPIError as exc:
        return jsonify({"error": str(exc), "code": "fb_api_error"}), exc.status_code
    except subprocess.TimeoutExpired:
        return jsonify({"error": "Video conversion timed out before Facebook upload."}), 504
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500


@app.get("/api/fb/browser/config")
def api_fb_browser_get_config() -> Response:
    return jsonify(get_browser_automation_status())


@app.post("/api/fb/browser/config")
def api_fb_browser_save_config() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    try:
        save_browser_config(payload)
        return jsonify(get_browser_automation_status())
    except BrowserAutomationError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status_code


@app.post("/api/fb/browser/open-login")
def api_fb_browser_open_login() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    try:
        if payload:
            save_browser_config(payload)
        result = open_facebook_login_browser()
        result["status"] = get_browser_automation_status()
        return jsonify(result)
    except BrowserAutomationError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status_code
    except Exception as exc:
        return jsonify({"error": f"Browser launch failed: {exc}"}), 500


@app.post("/api/fb/browser/reset-profile")
def api_fb_browser_reset_profile() -> tuple[Response, int] | Response:
    try:
        result = reset_facebook_browser_profile()
        result["status"] = get_browser_automation_status()
        return jsonify(result)
    except Exception as exc:
        return jsonify({"error": f"Could not reset browser profile: {exc}"}), 500


@app.post("/api/fb/browser/import-cookies")
def api_fb_browser_import_cookies() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    try:
        if payload.get("config") and isinstance(payload["config"], dict):
            save_browser_config(payload["config"])
        result = import_facebook_cookies(payload.get("cookies"))
        result["status"] = get_browser_automation_status()
        return jsonify(result)
    except BrowserAutomationError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status_code
    except Exception as exc:
        return jsonify({"error": f"Cookie import failed: {exc}"}), 500


@app.get("/api/fb/browser/export-cookies")
def api_fb_browser_export_cookies() -> tuple[Response, int] | Response:
    try:
        result = export_facebook_cookies()
        return jsonify(result)
    except BrowserAutomationError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status_code
    except Exception as exc:
        return jsonify({"error": f"Cookie export failed: {exc}"}), 500


@app.post("/api/fb/browser/post")
def api_fb_browser_post() -> tuple[Response, int] | Response:
    """Upload rendered 2048x2048 PNG or 10s MP4 to Facebook Page using Playwright Browser Automation."""
    if "media" not in request.files:
        return jsonify({"error": "Missing 'media' file in upload request."}), 400

    media_file = request.files["media"]
    media_bytes = media_file.read()
    if not media_bytes:
        return jsonify({"error": "Uploaded media file is empty."}), 400

    media_type = (request.form.get("media_type") or "photo").strip().lower()
    caption = normalize_caption_hashtags((request.form.get("caption") or "").strip())
    submit_override = (request.form.get("submit_mode") or "").strip().lower()
    schedule_flag = request.form.get("schedule_enabled")
    schedule_datetime = (request.form.get("schedule_datetime") or "").strip()

    try:
        overrides: dict[str, object] = {}
        if submit_override in ("review", "auto_post"):
            save_browser_config({"submit_mode": submit_override})
            overrides["submit_mode"] = submit_override
        if schedule_flag is not None:
            sched_bool = schedule_flag.strip().lower() in ("1", "true", "yes", "on")
            overrides["schedule_enabled"] = sched_bool
        if schedule_datetime:
            overrides["schedule_datetime"] = schedule_datetime

        if media_type == "video":
            filename = (media_file.filename or "").lower()
            content_type = (media_file.content_type or "").lower()
            if filename.endswith(".png") or "png" in content_type or media_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
                vid_ext = "png"
            elif filename.endswith(".webm") or "webm" in content_type or media_bytes.startswith(EBML_WEBM_MAGIC):
                vid_ext = "webm"
            else:
                vid_ext = "mp4"
            music_opts = _parse_music_options_from_request()
            final_bytes = _convert_webm_bytes_to_mp4(
                media_bytes,
                input_ext=vid_ext,
                **music_opts,  # type: ignore[arg-type]
            )
            staged_path = stage_upload_file(final_bytes, "mp4")
        else:
            staged_path = stage_upload_file(media_bytes, "png")

        result = upload_post_via_browser(
            media_path=staged_path,
            media_type="video" if media_type == "video" else "photo",
            caption=caption,
            overrides=overrides,
        )
        return jsonify(result)

    except BrowserAutomationError as exc:
        return jsonify({"error": str(exc), "code": exc.code}), exc.status_code
    except subprocess.TimeoutExpired:
        return jsonify({"error": "Video conversion timed out before browser upload."}), 504
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500
    except Exception as exc:
        return jsonify({"error": f"Browser automation error: {exc}"}), 500


# ---------------- fb-poster SQLite Queue & Scheduler Routes ----------------


@app.get("/api/queue")
def api_queue_overview() -> tuple[Response, int] | Response:
    try:
        return jsonify(get_queue_overview())
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/queue/add")
def api_queue_add() -> tuple[Response, int] | Response:
    if "media" not in request.files:
        return jsonify({"error": "Missing 'media' file in queue request."}), 400

    media_file = request.files["media"]
    media_bytes = media_file.read()
    if not media_bytes:
        return jsonify({"error": "Uploaded media file is empty."}), 400

    media_type = (request.form.get("media_type") or "photo").strip().lower()
    post_type = (request.form.get("post_type") or "reel").strip().lower()
    caption = normalize_caption_hashtags((request.form.get("caption") or "").strip())
    first_comment = (request.form.get("first_comment") or "").strip()
    schedule_mode = (request.form.get("schedule_mode") or "next_slot").strip().lower()
    scheduled_at = (request.form.get("scheduled_at") or "").strip()
    native_fb_schedule = (request.form.get("native_fb_schedule") or "").strip() in ("1", "true", "yes")
    page_key = (request.form.get("page_key") or "main").strip()

    try:
        if media_type == "video":
            filename = (media_file.filename or "").lower()
            content_type = (media_file.content_type or "").lower()
            if filename.endswith(".png") or "png" in content_type or media_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
                vid_ext = "png"
            elif filename.endswith(".webm") or "webm" in content_type or media_bytes.startswith(EBML_WEBM_MAGIC):
                vid_ext = "webm"
            else:
                vid_ext = "mp4"
            music_opts = _parse_music_options_from_request()
            final_bytes = _convert_webm_bytes_to_mp4(
                media_bytes,
                input_ext=vid_ext,
                **music_opts,  # type: ignore[arg-type]
            )
            ext = "mp4"
        else:
            final_bytes = media_bytes
            ext = "png"

        res = add_media_job_to_queue(
            media_bytes=final_bytes,
            ext=ext,
            post_type=post_type,
            caption=caption,
            first_comment=first_comment,
            schedule_mode=schedule_mode,
            scheduled_at=scheduled_at,
            native_fb_schedule=native_fb_schedule,
            page_key=page_key,
        )
        return jsonify(res)
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 500


@app.post("/api/queue/job/<int:job_id>/run")
def api_queue_run_job(job_id: int) -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(
            trigger_run_job(
                job_id,
                dry_run=bool(payload.get("dry_run", False)),
                approve=bool(payload.get("approve", False)),
            )
        )
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/queue/job/<int:job_id>/retry")
def api_queue_retry_job(job_id: int) -> tuple[Response, int] | Response:
    try:
        return jsonify(retry_queued_job(job_id))
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/queue/job/<int:job_id>/delete")
def api_queue_delete_job(job_id: int) -> tuple[Response, int] | Response:
    try:
        return jsonify(delete_queued_job(job_id))
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/queue/pause")
def api_queue_pause() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    paused = bool(payload.get("paused", True))
    reason = str(payload.get("reason") or "Paused from Web Dashboard").strip()
    try:
        return jsonify(set_queue_pause(paused=paused, reason=reason))
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.post("/api/queue/worker")
def api_queue_worker() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True) or {}
    action = str(payload.get("action") or "start").strip().lower()
    try:
        if action == "stop":
            return jsonify(stop_worker_daemon())
        return jsonify(start_worker_daemon())
    except PosterQueueError as exc:
        return jsonify({"error": str(exc)}), exc.status_code


@app.get("/api/queue/screenshot")
def api_queue_screenshot() -> tuple[Response, int] | Response:
    name = (request.args.get("name") or "").strip()
    path = resolve_screenshot_file(name)
    if not path:
        return jsonify({"error": "Screenshot not found."}), 404
    return send_file(path, mimetype="image/png")


# ---------------- Daily 3-Post Random-Time Background Task Routes ----------------

register_media_helpers(_convert_webm_bytes_to_mp4, _list_music_tracks)


@app.get("/api/autopost/status")
def api_autopost_status() -> Response:
    status = get_autopost_status()
    if status.get("config", {}).get("enabled") and not app.testing:
        ensure_background_daemon_running()
        status = get_autopost_status()
    status["music_tracks"] = _list_music_tracks()
    return jsonify(status)


@app.post("/api/autopost/config")
def api_autopost_save_config() -> Response:
    payload = request.get_json(silent=True) or {}
    reroll = bool(payload.get("reroll", False))
    status = update_autopost_config(payload, reroll_slots=reroll)
    status["music_tracks"] = _list_music_tracks()
    return jsonify(status)


@app.post("/api/autopost/reroll")
def api_autopost_reroll() -> Response:
    status = reroll_today_slots()
    status["music_tracks"] = _list_music_tracks()
    return jsonify(status)


@app.post("/api/autopost/run-now")
def api_autopost_run_now() -> tuple[Response, int] | Response:
    status = get_autopost_status()
    if status.get("is_uploading_now"):
        return jsonify({"error": "An automatic background post is already uploading right now."}), 409

    import threading as _th

    def _run_bg() -> None:
        _reload_env()
        try:
            execute_single_autopost(slot_index=None)
        except Exception:
            pass

    _th.Thread(target=_run_bg, name="ManualAutoPostTrigger", daemon=True).start()
    return jsonify({"ok": True, "started": True, "message": "Background auto-post task started!"})


if __name__ == "__main__":
    ensure_background_daemon_running()
    app.run(host="0.0.0.0", port=5000, debug=False)
