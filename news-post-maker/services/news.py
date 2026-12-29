"""Multi-country news client (FreeNewsAPI + automatic Bing News RSS country fallback) with Unicode-safe deduplication and caching."""

from __future__ import annotations

import difflib
from email.utils import parsedate_to_datetime
import html
import logging
import os
import re
import threading
import time
import uuid as uuid_lib
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import parse_qs, urljoin, urlparse

import requests

from services.countries import get_country_profile, load_saved_country_code
from services.image_quality import BROWSER_HEADERS, is_safe_public_url

logger = logging.getLogger(__name__)

BASE_URL = "https://api.freenewsapi.io/v1"
BING_RSS_URL = "https://www.bing.com/news/search"
MIN_REQUEST_INTERVAL_SEC = 0.55  # Free tier allows 2 requests/sec
LIST_CACHE_TTL_SEC = 180         # 3 minutes for identical (hours, topic, country) queries
DETAILS_CACHE_TTL_SEC = 7200     # 2 hours for article details by uuid
MAX_DETAILS_CACHE_SIZE = 600

_rate_lock = threading.Lock()
_last_request_ts = 0.0

_cache_lock = threading.Lock()
_list_cache: dict[tuple[int, str, str], tuple[float, list[dict[str, Any]]]] = {}
_details_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_rss_seed_cache: dict[str, dict[str, Any]] = {}


class NewsConfigError(Exception):
    """Raised when FREENEWSAPI_KEY is missing and no fallback articles could be fetched."""


class NewsAPIError(Exception):
    """Raised when news providers return an error or cannot be reached."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _has_freenews_api_key() -> bool:
    key = (os.getenv("FREENEWSAPI_KEY") or "").strip()
    return bool(key and key != "your_freenewsapi_key_here")


def _get_api_key() -> str:
    key = (os.getenv("FREENEWSAPI_KEY") or "").strip()
    if not key or key == "your_freenewsapi_key_here":
        raise NewsConfigError(
            "FREENEWSAPI_KEY is not set. Add your FreeNewsAPI key to the .env file and try again."
        )
    return key


def _throttled_get(endpoint: str, params: dict[str, Any]) -> dict[str, Any]:
    """Perform a GET request to FreeNewsAPI spaced at least 0.55s apart."""
    global _last_request_ts
    api_key = _get_api_key()

    with _rate_lock:
        now = time.monotonic()
        elapsed = now - _last_request_ts
        if elapsed < MIN_REQUEST_INTERVAL_SEC:
            time.sleep(MIN_REQUEST_INTERVAL_SEC - elapsed)
        _last_request_ts = time.monotonic()

        url = f"{BASE_URL}{endpoint}"
        try:
            resp = requests.get(
                url,
                params=params,
                headers={"x-api-key": api_key, "Accept": "application/json"},
                timeout=15,
            )
        except requests.RequestException as exc:
            raise NewsAPIError(
                f"Could not connect to FreeNewsAPI ({exc.__class__.__name__}). Check your internet connection.",
                status_code=503,
            ) from exc

    if resp.status_code in (401, 403):
        raise NewsAPIError(
            "FreeNewsAPI rejected your API key (401/403). Please verify FREENEWSAPI_KEY in .env.",
            status_code=401,
        )
    if resp.status_code == 429:
        raise NewsAPIError(
            "FreeNewsAPI rate limit reached (429). Please wait a few seconds and try again.",
            status_code=429,
        )
    if not resp.ok:
        detail = ""
        try:
            err_json = resp.json()
            detail = err_json.get("message") or err_json.get("error") or ""
        except ValueError:
            detail = resp.text[:160].strip()
        msg = f"FreeNewsAPI error ({resp.status_code})"
        if detail:
            msg += f": {detail}"
        raise NewsAPIError(msg, status_code=resp.status_code if resp.status_code == 400 else 502)

    try:
        payload = resp.json()
    except ValueError as exc:
        raise NewsAPIError("FreeNewsAPI returned invalid JSON.", status_code=502) from exc

    if not isinstance(payload, dict):
        raise NewsAPIError("Unexpected response structure from FreeNewsAPI.", status_code=502)
    return payload


def _normalize_title(title: str) -> str:
    """Unicode-preserving title normalizer (keeps Sinhala, Hindi, Arabic, CJK, Cyrillic, Latin, etc.)."""
    cleaned = re.sub(r"[\s.,!?;:()\[\]{}\"'“”‘’«»/\\|—–\-•_]+", " ", (title or "").lower()).strip()
    return cleaned


def _token_set(norm_title: str) -> set[str]:
    stop = {"the", "a", "an", "in", "on", "at", "to", "for", "of", "and", "or", "is", "are", "as", "by", "with"}
    return {tok for tok in norm_title.split() if len(tok) > 1 and tok not in stop}


def deduplicate_articles(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop exact and near-duplicate titles across any Unicode script while preserving order."""
    unique: list[dict[str, Any]] = []
    seen_norms: list[str] = []
    seen_tokens: list[set[str]] = []
    seen_uuids: set[str] = set()

    for item in articles:
        uuid = str(item.get("uuid") or "").strip()
        title = str(item.get("title") or "").strip()
        if not uuid or not title or uuid in seen_uuids:
            continue

        norm = _normalize_title(title)
        if not norm:
            continue
        tokens = _token_set(norm)

        is_dup = False
        for prev_norm, prev_tokens in zip(seen_norms, seen_tokens):
            if norm == prev_norm:
                is_dup = True
                break
            if len(tokens) >= 3 and len(prev_tokens) >= 3:
                union_len = len(tokens | prev_tokens)
                if union_len > 0 and (len(tokens & prev_tokens) / union_len) >= 0.68:
                    is_dup = True
                    break
            if difflib.SequenceMatcher(None, norm, prev_norm).ratio() >= 0.82:
                is_dup = True
                break

        if not is_dup:
            seen_uuids.add(uuid)
            seen_norms.append(norm)
            seen_tokens.append(tokens)
            unique.append(item)

    return unique


def _parse_iso_ts(value: str | None) -> float:
    if not value:
        return 0.0
    try:
        iso_str = value.replace("Z", "+00:00")
        return datetime.fromisoformat(iso_str).timestamp()
    except ValueError:
        return 0.0


def _clean_publisher_from_url(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    host = re.sub(r"^(?:www|m|amp|news|sinhala|tamil|hindi|arabic)\.", "", host)
    parts = host.split(".")
    if parts and parts[0]:
        base = parts[0].replace("-", " ").title()
        return base
    return "News"


def _fetch_freenews_for_country(
    country_code: str,
    lang_code: str | None,
    clean_topic: str,
    published_after: str,
    max_pages: int,
    target_count: int,
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    cursor: str | None = None
    next_offset: int | None = None

    for page_idx in range(max_pages):
        params: dict[str, Any] = {
            "country": country_code,
            "published_after": published_after,
            "page_size": 20,
        }
        if lang_code:
            params["language"] = lang_code
        if clean_topic:
            params["topic"] = clean_topic

        if page_idx > 0:
            if cursor:
                params["cursor"] = cursor
            elif next_offset is not None:
                params["offset"] = next_offset
            else:
                break

        payload = _throttled_get("/news", params)
        items = payload.get("data")
        if not isinstance(items, list) or not items:
            break

        for raw in items:
            if isinstance(raw, dict) and raw.get("uuid") and raw.get("title"):
                collected.append(
                    {
                        "uuid": str(raw["uuid"]),
                        "title": str(raw["title"]).strip(),
                        "publisher": str(raw.get("publisher") or "Unknown").strip(),
                        "published_at": str(raw.get("published_at") or "").strip(),
                        "thumbnail": str(raw.get("thumbnail") or "").strip() or None,
                    }
                )

        if len(collected) >= target_count:
            break

        meta = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
        if meta.get("has_more") is False:
            break

        new_cursor = meta.get("next_cursor")
        new_offset = meta.get("next_offset")
        if new_cursor and new_cursor != cursor:
            cursor = str(new_cursor)
            next_offset = None
        elif isinstance(new_offset, int) and new_offset != next_offset:
            next_offset = new_offset
            cursor = None
        else:
            break

    return collected


def _fetch_bing_rss_for_country(
    profile: dict[str, Any],
    clean_topic: str,
    hours: int,
) -> list[dict[str, Any]]:
    """Fetch country-specific news via Bing News RSS (supports every country & native script + real publisher URLs)."""
    country_name = profile["name"]
    topic_suffix = f" {clean_topic}" if clean_topic else ""

    queries: list[str] = []
    if profile.get("rss_query"):
        for part in str(profile["rss_query"]).split(" OR "):
            q = f"{part.strip()}{topic_suffix}".strip()
            if q and q not in queries:
                queries.append(q)
    default_q = f"{country_name} news{topic_suffix}".strip()
    if default_q not in queries:
        queries.append(default_q)

    # Bing qft interval: 7 = last 24h, 8 = last 7d (use 7 for 24h, omit or 8 for 48h)
    interval_qft = 'interval="7"' if hours == 24 else 'interval="8"'
    mkt = str(profile.get("bing_mkt") or "en-US")

    collected: list[dict[str, Any]] = []
    ns_news = "{http://www.bing.com/schema/news}"

    for query in queries[:2]:
        try:
            resp = requests.get(
                BING_RSS_URL,
                params={
                    "q": query,
                    "qft": interval_qft,
                    "setmkt": mkt,
                    "format": "rss",
                },
                headers={"User-Agent": BROWSER_HEADERS["User-Agent"]},
                timeout=10,
            )
            if not resp.ok or not resp.content:
                continue
            root = ET.fromstring(resp.content)
        except (requests.RequestException, ET.ParseError) as exc:
            logger.warning("Bing RSS fallback failed for '%s': %s", query, exc)
            continue

        for item in root.findall("./channel/item"):
            raw_title = html.unescape((item.findtext("title") or "").strip())
            if not raw_title:
                continue

            raw_link = (item.findtext("link") or "").strip()
            parsed_qs = parse_qs(urlparse(raw_link).query)
            direct_url = (parsed_qs.get("url") or [raw_link])[0].strip()
            if not direct_url:
                continue

            # Strip trailing " - Publisher" suffix if Bing appended it to title
            publisher = (item.findtext(f"{ns_news}Source") or "").strip()
            if not publisher and " - " in raw_title:
                maybe_title, maybe_pub = raw_title.rsplit(" - ", 1)
                if 2 <= len(maybe_pub) <= 32 and len(maybe_title) >= 18:
                    raw_title = maybe_title.strip()
                    publisher = maybe_pub.strip()
            if not publisher:
                publisher = _clean_publisher_from_url(direct_url)

            raw_desc = html.unescape(re.sub(r"<[^>]+>", " ", item.findtext("description") or ""))
            raw_desc = re.sub(r"\s+", " ", raw_desc).strip()

            raw_pub = (item.findtext("pubDate") or "").strip()
            iso_pub = ""
            if raw_pub:
                try:
                    dt = parsedate_to_datetime(raw_pub)
                    iso_pub = dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                except (TypeError, ValueError):
                    iso_pub = ""

            thumb = (item.findtext(f"{ns_news}Image") or "").strip() or None
            art_uuid = "rss-" + str(uuid_lib.uuid5(uuid_lib.NAMESPACE_URL, direct_url))

            seed = {
                "uuid": art_uuid,
                "title": raw_title,
                "publisher": publisher,
                "published_at": iso_pub,
                "thumbnail": thumb,
                "snippet": raw_desc,
                "original_url": direct_url,
            }
            with _cache_lock:
                _rss_seed_cache[art_uuid] = seed

            collected.append(
                {
                    "uuid": art_uuid,
                    "title": raw_title,
                    "publisher": publisher,
                    "published_at": iso_pub,
                    "thumbnail": thumb,
                }
            )

    return collected


def _scrape_article_body_and_og_image(article_url: str) -> tuple[str, str | None]:
    """Extract clean article paragraph text and og:image directly from publisher HTML (SSRF-protected)."""
    if not article_url or not is_safe_public_url(article_url):
        return "", None

    try:
        resp = requests.get(
            article_url,
            headers=BROWSER_HEADERS,
            stream=True,
            timeout=6.0,
            allow_redirects=True,
        )
        if not resp.ok:
            resp.close()
            return "", None
        if not is_safe_public_url(resp.url):
            resp.close()
            return "", None

        chunks: list[bytes] = []
        total = 0
        try:
            for chunk in resp.iter_content(chunk_size=32768):
                if not chunk:
                    continue
                chunks.append(chunk)
                total += len(chunk)
                if total >= 500 * 1024:
                    break
        finally:
            resp.close()

        raw_html = b"".join(chunks).decode("utf-8", errors="ignore")
    except requests.RequestException:
        return "", None

    og_img: str | None = None
    for pat in (
        r'<meta[^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\'][^>]+content=["\']([^"\']+)["\']',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\']',
    ):
        m = re.search(pat, raw_html, flags=re.IGNORECASE)
        if m:
            cand = urljoin(article_url, html.unescape(m.group(1).strip()))
            if is_safe_public_url(cand):
                og_img = cand
                break

    # Strip scripts/styles and collect meaningful <p> paragraphs
    cleaned_html = re.sub(r"<(?:script|style|noscript|svg|footer|nav|aside)[\s\S]*?</(?:script|style|noscript|svg|footer|nav|aside)>", " ", raw_html, flags=re.IGNORECASE)
    paragraphs: list[str] = []
    for pm in re.finditer(r"<p\b[^>]*>([\s\S]*?)</p>", cleaned_html, flags=re.IGNORECASE):
        txt = html.unescape(re.sub(r"<[^>]+>", " ", pm.group(1)))
        txt = re.sub(r"\s+", " ", txt).strip()
        if len(txt) >= 45:
            paragraphs.append(txt)
            if sum(len(x) for x in paragraphs) >= 5500:
                break

    return "\n\n".join(paragraphs), og_img


def fetch_recent_headlines(
    hours: int = 48,
    topic: str | None = None,
    country: str | None = None,
    max_pages: int = 3,
    target_count: int = 45,
    use_cache: bool = True,
) -> list[dict[str, Any]]:
    """Fetch recent headlines specifically relevant to the selected country (FreeNewsAPI + Bing RSS fallback)."""
    hours = 24 if hours == 24 else 48
    clean_topic = (topic or "").strip().lower()
    if clean_topic in ("", "all"):
        clean_topic = ""

    profile = get_country_profile(country or load_saved_country_code())
    cc = profile["code"]
    lang = profile["language_code"]

    cache_key = (hours, clean_topic, cc)
    now_ts = time.time()

    if use_cache:
        with _cache_lock:
            cached = _list_cache.get(cache_key)
            if cached and (now_ts - cached[0]) < LIST_CACHE_TTL_SEC:
                return list(cached[1])

    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    published_after = cutoff.strftime("%Y-%m-%dT%H:%M:%SZ")

    collected: list[dict[str, Any]] = []
    freenews_auth_error: NewsAPIError | None = None

    if _has_freenews_api_key():
        try:
            # 1. Try native language + country on FreeNewsAPI first
            collected = _fetch_freenews_for_country(
                country_code=cc,
                lang_code=lang,
                clean_topic=clean_topic,
                published_after=published_after,
                max_pages=max_pages,
                target_count=target_count,
            )
            # 2. If few results in native language filter, also include any-language local outlets in that country
            if len(collected) < 6 and lang != "en":
                more = _fetch_freenews_for_country(
                    country_code=cc,
                    lang_code=None,
                    clean_topic=clean_topic,
                    published_after=published_after,
                    max_pages=2,
                    target_count=target_count,
                )
                collected.extend(more)
        except NewsAPIError as exc:
            if exc.status_code in (401, 403):
                freenews_auth_error = exc
            else:
                logger.info("FreeNewsAPI unavailable/unsupported for country=%s (%s); using RSS fallback.", cc, exc)

    # 3. Supplement or fallback to Bing News RSS for countries unsupported by FreeNewsAPI (e.g. Sri Lanka, UAE, etc.)
    if len(collected) < 6:
        rss_items = _fetch_bing_rss_for_country(profile=profile, clean_topic=clean_topic, hours=hours)
        collected.extend(rss_items)

    if not collected:
        if freenews_auth_error is not None:
            raise freenews_auth_error
        if not _has_freenews_api_key():
            raise NewsConfigError(
                "FREENEWSAPI_KEY is not set in .env and no RSS stories were returned."
            )

    collected.sort(key=lambda a: _parse_iso_ts(a.get("published_at")), reverse=True)
    deduped = deduplicate_articles(collected)

    with _cache_lock:
        _list_cache[cache_key] = (now_ts, deduped)

    return list(deduped)


def get_cached_details(uuid: str) -> dict[str, Any] | None:
    """Return cached article details if present and fresh."""
    now_ts = time.time()
    with _cache_lock:
        entry = _details_cache.get(uuid)
        if entry and (now_ts - entry[0]) < DETAILS_CACHE_TTL_SEC:
            return dict(entry[1])
    return None


def fetch_article_details(uuid: str) -> dict[str, Any]:
    """Fetch full article details (thumbnail, body, publisher, original_url) for FreeNewsAPI or RSS stories."""
    uuid = (uuid or "").strip()
    if not uuid:
        raise NewsAPIError("Missing article UUID.", status_code=400)

    cached = get_cached_details(uuid)
    if cached is not None:
        return cached

    if uuid.startswith("rss-"):
        with _cache_lock:
            seed = dict(_rss_seed_cache.get(uuid) or {})
        if not seed:
            raise NewsAPIError("RSS story cache expired. Please click Refresh to reload headlines.", status_code=404)

        orig_url = seed.get("original_url")
        scraped_body, og_img = _scrape_article_body_and_og_image(orig_url or "")
        body_text = scraped_body or str(seed.get("snippet") or "")
        thumb = og_img or seed.get("thumbnail")

        article = {
            "uuid": uuid,
            "title": str(seed.get("title") or "").strip(),
            "publisher": str(seed.get("publisher") or "News").strip(),
            "published_at": str(seed.get("published_at") or "").strip(),
            "thumbnail": thumb,
            "body": body_text,
            "original_url": orig_url,
            "topics": [],
            "authors": [],
        }
    else:
        payload = _throttled_get("/details", {"uuid": uuid})
        raw = payload.get("data") if isinstance(payload.get("data"), dict) else payload

        if not isinstance(raw, dict) or not (raw.get("uuid") or raw.get("title")):
            raise NewsAPIError(f"Article details not found for UUID {uuid}.", status_code=404)

        article = {
            "uuid": str(raw.get("uuid") or uuid),
            "title": str(raw.get("title") or "").strip(),
            "publisher": str(raw.get("publisher") or "Unknown").strip(),
            "published_at": str(raw.get("published_at") or "").strip(),
            "thumbnail": str(raw.get("thumbnail") or "").strip() or None,
            "body": str(raw.get("body") or "").strip(),
            "original_url": str(raw.get("original_url") or "").strip() or None,
            "topics": raw.get("topics") if isinstance(raw.get("topics"), list) else [],
            "authors": raw.get("authors") if isinstance(raw.get("authors"), list) else [],
        }

    now_ts = time.time()
    with _cache_lock:
        if len(_details_cache) >= MAX_DETAILS_CACHE_SIZE:
            oldest_key = min(_details_cache, key=lambda k: _details_cache[k][0])
            _details_cache.pop(oldest_key, None)
        _details_cache[article["uuid"]] = (now_ts, article)

    return dict(article)


def update_cached_thumbnail(uuid: str, hd_url: str) -> None:
    """Persist an upgraded HD image URL back into the in-memory details cache."""
    if not uuid or not hd_url:
        return
    with _cache_lock:
        entry = _details_cache.get(uuid)
        if entry:
            ts, art = entry
            updated = dict(art)
            updated["thumbnail"] = hd_url
            updated["hd_resolved"] = True
            _details_cache[uuid] = (ts, updated)


def enrich_picks_with_details(picks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Fetch full details for the chosen stories and merge metadata."""
    enriched: list[dict[str, Any]] = []
    for item in picks:
        uuid = item["uuid"]
        try:
            details = fetch_article_details(uuid)
            merged = {**details}
            if item.get("why"):
                merged["why"] = item["why"]
            if not merged.get("title"):
                merged["title"] = item.get("title", "")
            if not merged.get("publisher") or merged["publisher"] == "Unknown":
                merged["publisher"] = item.get("publisher", "Unknown")
            if not merged.get("published_at"):
                merged["published_at"] = item.get("published_at", "")
            enriched.append(merged)
        except NewsAPIError:
            fallback = {
                "uuid": uuid,
                "title": item.get("title", ""),
                "publisher": item.get("publisher", "Unknown"),
                "published_at": item.get("published_at", ""),
                "thumbnail": item.get("thumbnail"),
                "body": "",
                "original_url": None,
                "why": item.get("why", ""),
            }
            enriched.append(fallback)
    return enriched
