"""Bridge connecting news-post-maker to the standalone fb-poster Node.js queue & scheduler."""

from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

APP_ROOT = Path(__file__).resolve().parent.parent
FB_POSTER_DIR = APP_ROOT.parent / "fb-poster"
CLI_SCRIPT = FB_POSTER_DIR / "src" / "cli.js"
DAEMON_SCRIPT = FB_POSTER_DIR / "src" / "index.js"
READY_DIR = FB_POSTER_DIR / "content" / "ready"
SCREENSHOTS_DIR = FB_POSTER_DIR / "screenshots"
PID_FILE = FB_POSTER_DIR / "data" / "worker.pid"


class PosterQueueError(Exception):
    """Raised when fb-poster CLI or queue operations fail."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _require_node() -> str:
    node_exe = shutil.which("node")
    if not node_exe:
        raise PosterQueueError("Node.js was not found in PATH.", status_code=500)
    if not CLI_SCRIPT.exists():
        raise PosterQueueError(f"fb-poster CLI not found at {CLI_SCRIPT}", status_code=500)
    return node_exe


def _run_cli_json(args: list[str], timeout_sec: int = 360) -> dict[str, Any]:
    node_exe = _require_node()
    cmd = [node_exe, str(CLI_SCRIPT), *args, "--json"]
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(FB_POSTER_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout_sec,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise PosterQueueError("fb-poster command timed out.", status_code=504) from exc

    stdout_text = proc.stdout.decode("utf-8", errors="replace").strip()
    stderr_text = proc.stderr.decode("utf-8", errors="replace").strip()

    json_line = ""
    for line in reversed(stdout_text.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            json_line = s
            break

    if not json_line:
        detail = stderr_text[-300:] or stdout_text[-300:] or f"exit code {proc.returncode}"
        raise PosterQueueError(f"fb-poster CLI error: {detail}", status_code=500)

    try:
        parsed = json.loads(json_line)
    except ValueError as exc:
        raise PosterQueueError(f"Invalid JSON from fb-poster CLI: {json_line[:180]}", status_code=500) from exc

    if not parsed.get("ok"):
        raise PosterQueueError(str(parsed.get("error") or "Queue command failed."), status_code=400)
    return parsed


def is_worker_running() -> tuple[bool, int | None]:
    if not PID_FILE.exists():
        return False, None
    try:
        pid = int(PID_FILE.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return False, None

    if pid <= 0:
        return False, None

    if os.name == "nt":
        proc = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/NH"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
        out = proc.stdout.decode("utf-8", errors="ignore").lower()
        alive = str(pid) in out and "node" in out
    else:
        try:
            os.kill(pid, 0)
            alive = True
        except OSError:
            alive = False

    if not alive:
        try:
            PID_FILE.unlink()
        except OSError:
            pass
        return False, None
    return True, pid


def start_worker_daemon() -> dict[str, Any]:
    running, pid = is_worker_running()
    if running:
        return {"running": True, "pid": pid}

    node_exe = _require_node()
    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS

    proc = subprocess.Popen(
        [node_exe, str(DAEMON_SCRIPT)],
        cwd=str(FB_POSTER_DIR),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        creationflags=creationflags,
    )
    time.sleep(0.8)
    return {"running": True, "pid": proc.pid}


def stop_worker_daemon() -> dict[str, Any]:
    running, pid = is_worker_running()
    if not running or not pid:
        return {"running": False, "pid": None}

    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        else:
            os.kill(pid, signal.SIGTERM)
    except OSError:
        pass

    time.sleep(0.4)
    try:
        if PID_FILE.exists():
            PID_FILE.unlink()
    except OSError:
        pass
    return {"running": False, "pid": None}


def get_queue_overview() -> dict[str, Any]:
    data = _run_cli_json(["list", "--limit", "60"], timeout_sec=20)
    stats_extra = _run_cli_json(["stats"], timeout_sec=15)
    running, pid = is_worker_running()

    # Attach basename for screenshots so UI can link to /api/queue/screenshot?name=...
    runs = data.get("recent_runs") or []
    for r in runs:
        sc = r.get("screenshot")
        if sc:
            r["screenshot_name"] = Path(sc).name

    return {
        "ok": True,
        "worker": {"running": running, "pid": pid},
        "stats": data.get("stats", {}),
        "next_slot": stats_extra.get("next_slot"),
        "jobs": data.get("jobs", []),
        "recent_runs": runs,
        "inbox_dir": str(FB_POSTER_DIR / "content" / "inbox"),
    }


def add_media_job_to_queue(
    media_bytes: bytes,
    ext: str,
    post_type: str,
    caption: str,
    first_comment: str = "",
    schedule_mode: str = "next_slot",
    scheduled_at: str = "",
    native_fb_schedule: bool = False,
    page_key: str = "main",
    auto_start_worker: bool = True,
) -> dict[str, Any]:
    READY_DIR.mkdir(parents=True, exist_ok=True)
    clean_ext = ext.lstrip(".") or "png"
    stamp = time.strftime("%Y%m%d-%H%M%S")
    media_file = READY_DIR / f"npm-{stamp}-{int(time.time() * 1000) % 10000}.{clean_ext}"
    media_file.write_bytes(media_bytes)

    with tempfile.NamedTemporaryFile("w", suffix=".txt", encoding="utf-8", delete=False) as tf:
        tf.write(caption or "")
        caption_tmp = Path(tf.name)

    try:
        cli_args = [
            "add",
            "--file",
            str(media_file),
            "--caption-file",
            str(caption_tmp),
            "--type",
            post_type,
            "--page",
            page_key or "main",
            "--allow-duplicate",
        ]
        if first_comment.strip():
            cli_args.extend(["--first-comment", first_comment.strip()])
        if native_fb_schedule:
            cli_args.append("--native-schedule")

        if schedule_mode == "custom" and scheduled_at:
            cli_args.extend(["--at", scheduled_at])
        elif schedule_mode == "now":
            cli_args.extend(["--at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())])
        else:
            cli_args.append("--next-slot")

        res = _run_cli_json(cli_args, timeout_sec=30)
    finally:
        try:
            caption_tmp.unlink()
        except OSError:
            pass

    if auto_start_worker and schedule_mode != "manual_only":
        worker_state = start_worker_daemon()
    else:
        running, pid = is_worker_running()
        worker_state = {"running": running, "pid": pid}

    return {
        "ok": True,
        "job": res.get("job"),
        "worker": worker_state,
    }


def trigger_run_job(job_id: int, dry_run: bool = False, approve: bool = False) -> dict[str, Any]:
    args = ["run-now", str(job_id)]
    if dry_run:
        args.append("--dry-run")
    if approve:
        args.append("--approve")
    return _run_cli_json(args, timeout_sec=380)


def retry_queued_job(job_id: int) -> dict[str, Any]:
    return _run_cli_json(["retry", str(job_id)], timeout_sec=15)


def delete_queued_job(job_id: int) -> dict[str, Any]:
    return _run_cli_json(["delete", str(job_id)], timeout_sec=15)


def set_queue_pause(paused: bool, reason: str = "Paused from Web Dashboard") -> dict[str, Any]:
    if paused:
        return _run_cli_json(["pause", reason], timeout_sec=15)
    return _run_cli_json(["resume"], timeout_sec=15)


def resolve_screenshot_file(name: str) -> Path | None:
    safe_name = Path(name or "").name
    if not safe_name or not safe_name.endswith(".png"):
        return None
    target = (SCREENSHOTS_DIR / safe_name).resolve()
    if target.parent != SCREENSHOTS_DIR.resolve() or not target.exists():
        return None
    return target
