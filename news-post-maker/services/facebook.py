"""Facebook Graph API integration for connecting a Page and uploading PNG photos or MP4 videos."""

from __future__ import annotations

import json
import os
import threading
import time
from typing import Any

import requests

GRAPH_API_VERSION = "v21.0"
GRAPH_BASE_URL = f"https://graph.facebook.com/{GRAPH_API_VERSION}"

_pending_lock = threading.Lock()
# Short-lived in-memory cache when a User token returns multiple Pages for selection
_pending_pages: dict[str, tuple[float, dict[str, str]]] = {}
PENDING_TTL_SEC = 600


class FacebookConfigError(Exception):
    """Raised when Facebook Page credentials are not configured yet."""


class FacebookAPIError(Exception):
    """Raised when Meta Graph API returns an error."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _extract_graph_error(resp: requests.Response) -> str:
    try:
        payload = resp.json()
        err = payload.get("error")
        if isinstance(err, dict):
            msg = err.get("error_user_msg") or err.get("message") or "Unknown Facebook Graph API error."
            code = err.get("code")
            if code == 190:
                return f"Facebook access token is invalid or expired ({msg}). Please reconnect your Page."
            if code in (10, 200):
                return (
                    f"Missing Facebook Page permission ({msg}). "
                    "Ensure your token includes 'pages_manage_posts' and 'pages_read_engagement'."
                )
            return str(msg)
    except ValueError:
        pass
    return f"Facebook Graph API HTTP {resp.status_code}: {resp.text[:200]}"


def get_configured_page() -> dict[str, Any]:
    """Return current Facebook Page connection state from environment variables."""
    page_id = (os.getenv("FB_PAGE_ID") or "").strip()
    page_token = (os.getenv("FB_PAGE_ACCESS_TOKEN") or "").strip()
    page_name = (os.getenv("FB_PAGE_NAME") or "").strip()

    if not page_id or not page_token or page_token == "your_fb_page_access_token_here":
        return {
            "connected": False,
            "page_id": "",
            "page_name": "",
        }

    return {
        "connected": True,
        "page_id": page_id,
        "page_name": page_name or f"Page {page_id}",
    }


def _maybe_exchange_long_lived_token(token: str, app_id: str, app_secret: str) -> str:
    """If App ID and App Secret are provided, upgrade a short-lived User token to a 60-day token."""
    if not app_id or not app_secret:
        return token
    try:
        resp = requests.get(
            f"{GRAPH_BASE_URL}/oauth/access_token",
            params={
                "grant_type": "fb_exchange_token",
                "client_id": app_id,
                "client_secret": app_secret,
                "fb_exchange_token": token,
            },
            timeout=15,
        )
        if resp.ok:
            new_tok = (resp.json().get("access_token") or "").strip()
            if new_tok:
                return new_tok
    except requests.RequestException:
        pass
    return token


def inspect_and_discover_pages(
    access_token: str,
    explicit_page_id: str | None = None,
    app_id: str | None = None,
    app_secret: str | None = None,
) -> dict[str, Any]:
    """Inspect a pasted User or Page access token and discover manageable Facebook Pages.

    Returns either:
      - {"mode": "ready", "page_id": ..., "page_name": ..., "page_access_token": ...}
      - {"mode": "select_page", "pages": [{"id": ..., "name": ..., "category": ...}, ...]}
    """
    token = (access_token or "").strip()
    if not token:
        raise FacebookAPIError("Please paste a Facebook User or Page Access Token.", status_code=400)

    token = _maybe_exchange_long_lived_token(
        token,
        (app_id or os.getenv("FB_APP_ID") or "").strip(),
        (app_secret or os.getenv("FB_APP_SECRET") or "").strip(),
    )

    clean_page_id = (explicit_page_id or "").strip()

    # 1. Try /me/accounts first (succeeds when token is a User Access Token)
    try:
        acct_resp = requests.get(
            f"{GRAPH_BASE_URL}/me/accounts",
            params={"fields": "id,name,category,access_token", "limit": 50, "access_token": token},
            timeout=15,
        )
    except requests.RequestException as exc:
        raise FacebookAPIError(
            f"Could not connect to Facebook Graph API ({exc.__class__.__name__}).",
            status_code=503,
        ) from exc

    if acct_resp.ok:
        acct_data = acct_resp.json().get("data")
        if isinstance(acct_data, list) and len(acct_data) > 0:
            pages_list: list[dict[str, str]] = []
            now_ts = time.time()
            with _pending_lock:
                # Prune expired entries
                expired = [k for k, (ts, _) in _pending_pages.items() if now_ts - ts > PENDING_TTL_SEC]
                for k in expired:
                    _pending_pages.pop(k, None)

                for p in acct_data:
                    pid = str(p.get("id") or "").strip()
                    pname = str(p.get("name") or "").strip()
                    ptok = str(p.get("access_token") or "").strip()
                    pcat = str(p.get("category") or "").strip()
                    if pid and ptok:
                        info = {
                            "id": pid,
                            "name": pname or f"Page {pid}",
                            "category": pcat,
                            "access_token": ptok,
                        }
                        _pending_pages[pid] = (now_ts, info)
                        pages_list.append({"id": pid, "name": info["name"], "category": pcat})

            if clean_page_id:
                for p in acct_data:
                    if str(p.get("id")) == clean_page_id and p.get("access_token"):
                        return {
                            "mode": "ready",
                            "page_id": clean_page_id,
                            "page_name": str(p.get("name") or f"Page {clean_page_id}"),
                            "page_access_token": str(p["access_token"]),
                        }

            if len(pages_list) == 1:
                only_id = pages_list[0]["id"]
                with _pending_lock:
                    only_info = _pending_pages[only_id][1]
                return {
                    "mode": "ready",
                    "page_id": only_info["id"],
                    "page_name": only_info["name"],
                    "page_access_token": only_info["access_token"],
                }

            if len(pages_list) > 1:
                return {
                    "mode": "select_page",
                    "pages": pages_list,
                }

    # 2. Otherwise inspect /me (or /{explicit_page_id}) directly as a Page Access Token
    target_node = clean_page_id if clean_page_id else "me"
    try:
        me_resp = requests.get(
            f"{GRAPH_BASE_URL}/{target_node}",
            params={"fields": "id,name,category", "access_token": token},
            timeout=15,
        )
    except requests.RequestException as exc:
        raise FacebookAPIError(
            f"Could not connect to Facebook Graph API ({exc.__class__.__name__}).",
            status_code=503,
        ) from exc

    if not me_resp.ok:
        raise FacebookAPIError(_extract_graph_error(me_resp), status_code=400)

    me_data = me_resp.json()
    node_id = str(me_data.get("id") or "").strip()
    node_name = str(me_data.get("name") or "").strip()
    category = me_data.get("category")

    # If /me has no 'category' and no explicit page_id was provided, it is likely a User token
    # that lacks pages_show_list permission or has no Pages attached.
    if not category and not clean_page_id:
        raise FacebookAPIError(
            f"This looks like a personal User token for '{node_name}', and no Facebook Pages were returned. "
            "Either generate a Page Access Token (with 'pages_show_list', 'pages_read_engagement', and "
            "'pages_manage_posts' permissions) or enter your Page ID explicitly.",
            status_code=400,
        )

    if not node_id:
        raise FacebookAPIError("Could not determine Facebook Page ID from token.", status_code=400)

    return {
        "mode": "ready",
        "page_id": node_id,
        "page_name": node_name or f"Page {node_id}",
        "page_access_token": token,
    }


def pop_pending_page_choice(page_id: str) -> dict[str, str]:
    """Retrieve a Page token discovered during multi-page User token selection."""
    pid = (page_id or "").strip()
    now_ts = time.time()
    with _pending_lock:
        entry = _pending_pages.get(pid)
        if not entry or (now_ts - entry[0]) > PENDING_TTL_SEC:
            raise FacebookAPIError(
                "Page selection session expired. Please paste your access token again.",
                status_code=400,
            )
        return dict(entry[1])


def _require_page_credentials() -> tuple[str, str, str]:
    page_id = (os.getenv("FB_PAGE_ID") or "").strip()
    page_token = (os.getenv("FB_PAGE_ACCESS_TOKEN") or "").strip()
    page_name = (os.getenv("FB_PAGE_NAME") or "").strip() or f"Page {page_id}"
    if not page_id or not page_token or page_token == "your_fb_page_access_token_here":
        raise FacebookConfigError(
            "No Facebook Page is connected yet. Click 'Connect FB Page' first."
        )
    return page_id, page_token, page_name


def upload_photo_to_page(
    png_bytes: bytes,
    caption: str,
    publish_now: bool = True,
) -> dict[str, Any]:
    """Upload a 1080x1080 PNG to the connected Facebook Page (published immediately or as a Page draft)."""
    page_id, page_token, page_name = _require_page_credentials()
    clean_caption = (caption or "").strip()

    try:
        if publish_now:
            resp = requests.post(
                f"{GRAPH_BASE_URL}/{page_id}/photos",
                files={"source": ("news-post.png", png_bytes, "image/png")},
                data={
                    "caption": clean_caption,
                    "published": "true",
                    "access_token": page_token,
                },
                timeout=45,
            )
            if not resp.ok:
                raise FacebookAPIError(_extract_graph_error(resp), status_code=400)
            body = resp.json()
            post_id = str(body.get("post_id") or body.get("id") or "")
        else:
            # Two-step unpublished photo -> feed DRAFT post so it appears in Meta Business Suite Drafts
            photo_resp = requests.post(
                f"{GRAPH_BASE_URL}/{page_id}/photos",
                files={"source": ("news-post.png", png_bytes, "image/png")},
                data={
                    "published": "false",
                    "access_token": page_token,
                },
                timeout=45,
            )
            if not photo_resp.ok:
                raise FacebookAPIError(_extract_graph_error(photo_resp), status_code=400)

            photo_id = str(photo_resp.json().get("id") or "").strip()
            if not photo_id:
                raise FacebookAPIError("Facebook did not return an uploaded photo ID.", status_code=502)

            feed_resp = requests.post(
                f"{GRAPH_BASE_URL}/{page_id}/feed",
                data={
                    "message": clean_caption,
                    "published": "false",
                    "unpublished_content_type": "DRAFT",
                    "attached_media[0]": json.dumps({"media_fbid": photo_id}),
                    "access_token": page_token,
                },
                timeout=30,
            )
            if not feed_resp.ok:
                raise FacebookAPIError(_extract_graph_error(feed_resp), status_code=400)
            post_id = str(feed_resp.json().get("id") or photo_id)

    except requests.RequestException as exc:
        raise FacebookAPIError(
            f"Network error while uploading photo to Facebook ({exc.__class__.__name__}).",
            status_code=503,
        ) from exc

    post_url = (
        f"https://www.facebook.com/{post_id}"
        if publish_now and post_id
        else "https://business.facebook.com/latest/posts/draft_posts"
    )
    return {
        "ok": True,
        "media_type": "photo",
        "published": publish_now,
        "page_name": page_name,
        "post_id": post_id,
        "post_url": post_url,
    }


def upload_video_to_page(
    mp4_bytes: bytes,
    caption: str,
    publish_now: bool = True,
) -> dict[str, Any]:
    """Upload a 1080x1080 H.264 MP4 video to the connected Facebook Page (published or draft)."""
    page_id, page_token, page_name = _require_page_credentials()
    clean_caption = (caption or "").strip()

    form_data: dict[str, str] = {
        "description": clean_caption,
        "published": "true" if publish_now else "false",
        "access_token": page_token,
    }
    if not publish_now:
        form_data["unpublished_content_type"] = "DRAFT"

    try:
        resp = requests.post(
            f"{GRAPH_BASE_URL}/{page_id}/videos",
            files={"source": ("news-post.mp4", mp4_bytes, "video/mp4")},
            data=form_data,
            timeout=120,
        )
    except requests.RequestException as exc:
        raise FacebookAPIError(
            f"Network error while uploading video to Facebook ({exc.__class__.__name__}).",
            status_code=503,
        ) from exc

    if not resp.ok:
        raise FacebookAPIError(_extract_graph_error(resp), status_code=400)

    body = resp.json()
    video_id = str(body.get("id") or "")
    post_url = (
        f"https://www.facebook.com/{page_id}/videos/{video_id}"
        if publish_now and video_id
        else "https://business.facebook.com/latest/posts/draft_posts"
    )
    return {
        "ok": True,
        "media_type": "video",
        "published": publish_now,
        "page_name": page_name,
        "post_id": video_id,
        "post_url": post_url,
    }
