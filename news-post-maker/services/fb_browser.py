"""Puppeteer persistent-profile Browser Automation service for uploading posts to a Facebook Page."""

from __future__ import annotations

import json
import logging
import os
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent
CONFIG_PATH = BASE_DIR / "browser_config.json"
PROFILE_DIR = BASE_DIR / ".browser_profile"
UPLOADS_DIR = BASE_DIR / ".browser_uploads"
PUPPETEER_SCRIPT = Path(__file__).resolve().parent / "puppeteer_fb.mjs"

_run_lock = threading.Lock()

DEFAULT_BROWSER_CONFIG: dict[str, Any] = {
    "enabled": True,
    "page_url": "https://business.facebook.com/latest/home?asset_id=1520361057826293",
    "page_name": "PulseWire News",
    "target_surface": "business_suite_reel",  # "business_suite_reel" | "page_feed"
    "browser_channel": "chrome",              # "chrome" | "msedge"
    "submit_mode": "auto_post",               # "review" | "auto_post"
    "schedule_enabled": True,                 # Tick "Schedule" on the Reel Share screen
    "schedule_offset_min": 60,                # Default minutes in the future for scheduled reels
    "headless": False,
    "auto_switch_profile": True,
    "keep_browser_open": False,
    "upload_settle_sec": 7,
}


class BrowserAutomationError(Exception):
    """Raised when Puppeteer browser automation needs user action (e.g. login) or hits an error."""

    def __init__(self, message: str, code: str = "automation_error", status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def load_browser_config() -> dict[str, Any]:
    """Load persisted browser automation settings, merged with defaults."""
    cfg = dict(DEFAULT_BROWSER_CONFIG)
    if CONFIG_PATH.exists():
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                cfg.update({k: v for k, v in saved.items() if k in DEFAULT_BROWSER_CONFIG})
        except (OSError, ValueError) as exc:
            logger.warning("Could not parse browser_config.json: %s", exc)
    if cfg.get("browser_channel") not in ("chrome", "msedge"):
        cfg["browser_channel"] = "chrome"
    return cfg


def save_browser_config(updates: dict[str, Any]) -> dict[str, Any]:
    """Validate and save browser automation settings to browser_config.json."""
    current = load_browser_config()

    if "page_url" in updates:
        raw_url = str(updates.get("page_url") or "").strip()
        if raw_url and not raw_url.startswith(("http://", "https://")):
            raw_url = "https://" + raw_url
        if raw_url:
            parsed = urlparse(raw_url)
            host = (parsed.hostname or "").lower()
            if not (host == "facebook.com" or host.endswith(".facebook.com")):
                raise BrowserAutomationError(
                    "Facebook Page URL must be a facebook.com link (e.g. https://www.facebook.com/YourPage).",
                    code="invalid_url",
                )
        current["page_url"] = raw_url

    if "page_name" in updates:
        current["page_name"] = str(updates.get("page_name") or "").strip()

    if "target_surface" in updates:
        surf = str(updates.get("target_surface") or "business_suite_reel").strip().lower()
        current["target_surface"] = "page_feed" if surf == "page_feed" else "business_suite_reel"

    if "schedule_enabled" in updates:
        current["schedule_enabled"] = bool(updates.get("schedule_enabled"))

    if "schedule_offset_min" in updates:
        try:
            mins = int(updates.get("schedule_offset_min", 60))
            current["schedule_offset_min"] = max(25, min(43200, mins))
        except (TypeError, ValueError):
            pass

    if "browser_channel" in updates:
        ch = str(updates.get("browser_channel") or "chrome").strip().lower()
        current["browser_channel"] = "msedge" if ch == "msedge" else "chrome"

    if "submit_mode" in updates:
        sm = str(updates.get("submit_mode") or "review").strip().lower()
        current["submit_mode"] = "auto_post" if sm == "auto_post" else "review"

    if "headless" in updates:
        current["headless"] = bool(updates.get("headless"))
        if current["submit_mode"] == "review":
            current["headless"] = False

    if "auto_switch_profile" in updates:
        current["auto_switch_profile"] = bool(updates.get("auto_switch_profile"))

    if "keep_browser_open" in updates:
        current["keep_browser_open"] = bool(updates.get("keep_browser_open"))

    if "upload_settle_sec" in updates:
        try:
            sec = int(updates.get("upload_settle_sec", 7))
            current["upload_settle_sec"] = max(2, min(45, sec))
        except (TypeError, ValueError):
            pass

    CONFIG_PATH.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")
    return current


def _is_cdp_port_open() -> bool:
    """Fast socket check on saved .cdp_session.json port without spawning Node on every health poll."""
    session_file = PROFILE_DIR / ".cdp_session.json"
    if not session_file.exists():
        return False
    try:
        meta = json.loads(session_file.read_text(encoding="utf-8"))
        port = int(meta.get("port") or 0)
        if port <= 0:
            return False
        with socket.create_connection(("127.0.0.1", port), timeout=0.25):
            return True
    except Exception:
        return False


def get_browser_automation_status() -> dict[str, Any]:
    """Return config plus persistent profile state and live Puppeteer browser window state."""
    cfg = load_browser_config()
    profile_exists = False
    if PROFILE_DIR.exists():
        # Count profile initialized once Chromium writes Default/ or Local State
        profile_exists = any(p.name != ".cdp_session.json" for p in PROFILE_DIR.iterdir())
    configured = bool(cfg.get("page_url") or str(cfg.get("target_surface", "")).startswith("business_suite"))
    headless_linux = (
        os.name != "nt"
        and os.uname().sysname.lower() == "linux"
        and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    ) if hasattr(os, "uname") else False
    return {
        "engine": "puppeteer",
        "config": cfg,
        "configured": configured,
        "profile_initialized": profile_exists,
        "profile_dir": str(PROFILE_DIR),
        "browser_open": _is_cdp_port_open(),
        "headless_server": headless_linux,
    }


def _prune_old_uploads(max_age_sec: int = 7200) -> None:
    if not UPLOADS_DIR.exists():
        return
    cutoff = time.time() - max_age_sec
    for f in UPLOADS_DIR.iterdir():
        try:
            if f.is_file() and f.stat().st_mtime < cutoff:
                f.unlink()
        except OSError:
            pass


def stage_upload_file(media_bytes: bytes, ext: str) -> Path:
    """Write media bytes into .browser_uploads/ so Puppeteer can attach and upload cleanly."""
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    _prune_old_uploads()
    clean_ext = ext.lstrip(".") or "png"
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out_path = UPLOADS_DIR / f"fb-post-{stamp}-{int(time.time() * 1000) % 10000}.{clean_ext}"
    out_path.write_bytes(media_bytes)
    return out_path


def _invoke_puppeteer(payload: dict[str, Any], timeout_sec: int = 180) -> dict[str, Any]:
    """Invoke services/puppeteer_fb.mjs via Node.js with JSON stdin/stdout."""
    node_exe = shutil.which("node")
    if not node_exe:
        raise BrowserAutomationError(
            "Node.js was not found in PATH. Node.js is required to run Puppeteer browser automation.",
            code="node_missing",
            status_code=500,
        )

    node_modules = BASE_DIR / "node_modules" / "puppeteer-core"
    if not node_modules.exists():
        raise BrowserAutomationError(
            "puppeteer-core is not installed yet. Run 'npm install' inside news-post-maker/.",
            code="puppeteer_missing",
            status_code=500,
        )

    full_payload = {
        **payload,
        "profile_dir": str(PROFILE_DIR),
        "config": load_browser_config(),
    }

    with _run_lock:
        try:
            proc = subprocess.run(
                [node_exe, str(PUPPETEER_SCRIPT)],
                input=json.dumps(full_payload).encode("utf-8"),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                cwd=str(BASE_DIR),
                timeout=timeout_sec,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise BrowserAutomationError(
                "Puppeteer browser automation timed out.",
                code="timeout",
                status_code=504,
            ) from exc

    stdout_text = proc.stdout.decode("utf-8", errors="replace").strip()
    stderr_text = proc.stderr.decode("utf-8", errors="replace").strip()

    # Parse last JSON line emitted by puppeteer_fb.mjs
    json_line = ""
    for line in reversed(stdout_text.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            json_line = s
            break

    if not json_line:
        detail = stderr_text[-300:] or stdout_text[-300:] or f"exit code {proc.returncode}"
        raise BrowserAutomationError(
            f"Puppeteer runner failed: {detail}",
            code="runner_error",
            status_code=500,
        )

    try:
        result = json.loads(json_line)
    except ValueError as exc:
        raise BrowserAutomationError(
            f"Invalid JSON from Puppeteer runner: {json_line[:200]}",
            code="runner_bad_json",
            status_code=500,
        ) from exc

    if not result.get("ok"):
        code = str(result.get("code") or "automation_error")
        msg = str(result.get("error") or "Puppeteer automation failed.")
        status_code = 400 if code in (
            "login_required",
            "verification_required",
            "missing_page_url",
            "composer_not_found",
            "suite_attach_failed",
            "headless_server_use_cookies",
            "invalid_cookies_json",
            "empty_cookies",
            "no_saved_cookies",
        ) else 500
        raise BrowserAutomationError(msg, code=code, status_code=status_code)

    return result


def open_facebook_login_browser() -> dict[str, Any]:
    return _invoke_puppeteer({"action": "open_login"}, timeout_sec=75)


def import_facebook_cookies(cookies_raw: Any) -> dict[str, Any]:
    if isinstance(cookies_raw, str):
        text = cookies_raw.strip()
        if not text:
            raise BrowserAutomationError("Paste your exported Facebook cookies JSON array first.", code="empty_cookies")
        try:
            parsed = json.loads(text)
        except ValueError as exc:
            raise BrowserAutomationError(f"Invalid JSON format: {exc}", code="invalid_cookies_json") from exc
    else:
        parsed = cookies_raw

    if isinstance(parsed, dict) and isinstance(parsed.get("cookies"), list):
        parsed = parsed["cookies"]
    if not isinstance(parsed, list):
        raise BrowserAutomationError(
            "Cookies JSON must be a JSON array (e.g. from Cookie-Editor or Export Session Cookies).",
            code="invalid_cookies_json",
        )
    return _invoke_puppeteer({"action": "import_cookies", "cookies": parsed}, timeout_sec=95)


def export_facebook_cookies() -> dict[str, Any]:
    return _invoke_puppeteer({"action": "export_cookies"}, timeout_sec=60)


def reset_facebook_browser_profile() -> dict[str, Any]:
    try:
        _invoke_puppeteer({"action": "close"}, timeout_sec=20)
    except BrowserAutomationError:
        pass
    time.sleep(0.5)
    if PROFILE_DIR.exists():
        shutil.rmtree(PROFILE_DIR, ignore_errors=True)
    return {"ok": True, "message": "Saved Puppeteer browser session cleared."}


def upload_post_via_browser(
    media_path: Path,
    media_type: str,
    caption: str,
    overrides: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return _invoke_puppeteer(
        {
            "action": "upload_post",
            "media_path": str(media_path),
            "media_type": media_type,
            "caption": caption,
            "overrides": overrides or {},
        },
        timeout_sec=320,
    )
