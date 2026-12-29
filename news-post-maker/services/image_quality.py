"""High-resolution article image discovery (CDN URL upgrading + og:image/JSON-LD scraping) and Pillow enhancement."""

from __future__ import annotations

import html
import io
import ipaddress
import json
import logging
import re
import socket
from typing import Any
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

import requests
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

logger = logging.getLogger(__name__)

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
}

IMAGE_HEADERS = {
    "User-Agent": BROWSER_HEADERS["User-Agent"],
    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
}

MAX_HTML_BYTES = 450 * 1024  # Read first 450 KB of article HTML for <head> & hero tags


def is_safe_public_url(raw_url: str) -> bool:
    """SSRF check: allow only http(s) URLs resolving exclusively to global public IPs."""
    try:
        parsed = urlparse((raw_url or "").strip())
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            return False
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        infos = socket.getaddrinfo(parsed.hostname, port, proto=socket.IPPROTO_TCP)
        if not infos:
            return False
        for info in infos:
            ip_obj = ipaddress.ip_address(info[4][0])
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                return False
        return True
    except (OSError, ValueError):
        return False


def generate_upgraded_cdn_urls(thumb_url: str) -> list[str]:
    """Generate full-resolution candidate URLs from common publisher/CDN thumbnail patterns."""
    if not thumb_url:
        return []

    candidates: list[str] = []
    parsed = urlparse(thumb_url.strip())
    path = parsed.path
    query_pairs = parse_qsl(parsed.query, keep_blank_values=True)

    # 1. WordPress resized suffix: image-300x200.jpg or image-1024x576.webp -> image.jpg
    wp_clean_path = re.sub(r"-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp)$)", "", path, flags=re.IGNORECASE)
    if wp_clean_path != path:
        # Try clean path without restrictive resize query params
        candidates.append(urlunparse((parsed.scheme, parsed.netloc, wp_clean_path, "", "", "")))

    # 2. Fox News / path dimension pattern: /1024/512/ -> /2048/1024/ or strip dimensions
    fox_path = re.sub(r"/(?:3\d\d|4\d\d|5\d\d|6\d\d|7\d\d|8\d\d|9\d\d|1024)/(?:\d{3,4})/", "/2048/1152/", path)
    if fox_path != path:
        candidates.append(urlunparse((parsed.scheme, parsed.netloc, fox_path, "", parsed.query, "")))

    # 3. NBC / Cloudinary transform segment: t_nbcnews-fp-1024-512 -> w_2000,q_auto:best
    if "/image/upload/" in path and "t_nbcnews" in path:
        nbc_path = re.sub(r"t_nbcnews-[^,/]+", "w_2000", path)
        candidates.append(urlunparse((parsed.scheme, parsed.netloc, nbc_path, "", parsed.query, "")))

    # 4. S3 / Thumbor / Django-imagekit suffix: .1600x900_q85_crop_upscale.webp -> base image
    kit_path = re.sub(r"\.\d+x\d+_q\d+[^/]*\.(?:webp|jpe?g|png)$", "", path, flags=re.IGNORECASE)
    if kit_path != path and re.search(r"\.(?:jpe?g|png|webp)$", kit_path, re.IGNORECASE):
        candidates.append(urlunparse((parsed.scheme, parsed.netloc, kit_path, "", "", "")))

    # 5. Query parameter upgrades (?w=465, ?width=500, ?resize=400,225, ?ops=500_281, ?quality=60)
    if query_pairs:
        upgraded_q: list[tuple[str, str]] = []
        changed = False
        drop_keys = {"h", "height", "resize", "fit", "crop", "ops", "s"}
        width_keys = {"w", "width", "maxwidth", "imwidth"}
        quality_keys = {"q", "quality"}

        for k, v in query_pairs:
            kl = k.lower()
            if kl in drop_keys:
                changed = True
                continue
            if kl in width_keys:
                try:
                    if int(re.sub(r"\D", "", v) or "0") < 1800:
                        upgraded_q.append((k, "2000"))
                        changed = True
                        continue
                except ValueError:
                    pass
            if kl in quality_keys:
                upgraded_q.append((k, "95"))
                changed = True
                continue
            upgraded_q.append((k, v))

        if changed:
            candidates.append(
                urlunparse((parsed.scheme, parsed.netloc, wp_clean_path, "", urlencode(upgraded_q), ""))
            )
            # Also try completely clean URL without query params on WordPress uploads
            if "/wp-content/uploads/" in wp_clean_path:
                candidates.append(urlunparse((parsed.scheme, parsed.netloc, wp_clean_path, "", "", "")))

    # Deduplicate while preserving order
    out: list[str] = []
    seen = {thumb_url.strip()}
    for c in candidates:
        if c and c not in seen:
            seen.add(c)
            out.append(c)
    return out


def _extract_images_from_jsonld(obj: Any, base_url: str, found: list[str]) -> None:
    if isinstance(obj, dict):
        img = obj.get("image") or obj.get("thumbnailUrl")
        if isinstance(img, str) and img.strip():
            found.append(urljoin(base_url, html.unescape(img.strip())))
        elif isinstance(img, dict):
            u = img.get("url") or img.get("contentUrl")
            if isinstance(u, str) and u.strip():
                found.append(urljoin(base_url, html.unescape(u.strip())))
        elif isinstance(img, list):
            for entry in img:
                if isinstance(entry, str) and entry.strip():
                    found.append(urljoin(base_url, html.unescape(entry.strip())))
                elif isinstance(entry, dict):
                    u = entry.get("url") or entry.get("contentUrl")
                    if isinstance(u, str) and u.strip():
                        found.append(urljoin(base_url, html.unescape(u.strip())))
        for val in obj.values():
            if isinstance(val, (dict, list)):
                _extract_images_from_jsonld(val, base_url, found)
    elif isinstance(obj, list):
        for item in obj:
            _extract_images_from_jsonld(item, base_url, found)


def scrape_highres_candidates_from_article(article_url: str) -> list[str]:
    """Fetch article HTML head/hero and extract JSON-LD master images, og:image, twitter:image, and largest srcset."""
    if not article_url or not is_safe_public_url(article_url):
        return []

    try:
        resp = requests.get(
            article_url,
            headers=BROWSER_HEADERS,
            stream=True,
            timeout=4.5,
            allow_redirects=True,
        )
        if not resp.ok:
            resp.close()
            return []

        # Re-check final redirect target against SSRF
        if not is_safe_public_url(resp.url):
            resp.close()
            return []

        chunks: list[bytes] = []
        total = 0
        try:
            for chunk in resp.iter_content(chunk_size=32768):
                if not chunk:
                    continue
                chunks.append(chunk)
                total += len(chunk)
                if total >= MAX_HTML_BYTES:
                    break
        finally:
            resp.close()

        page_html = b"".join(chunks).decode("utf-8", errors="ignore")
    except requests.RequestException:
        return []

    discovered: list[str] = []

    # 1. JSON-LD NewsArticle image (usually full uncropped master resolution!)
    for match in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>([\s\S]*?)</script>',
        page_html,
        flags=re.IGNORECASE,
    ):
        raw_json = match.group(1).strip()
        try:
            parsed_ld = json.loads(raw_json)
            _extract_images_from_jsonld(parsed_ld, article_url, discovered)
        except ValueError:
            pass

    # 2. og:image and twitter:image meta tags
    meta_patterns = [
        r'<meta[^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\'][^>]+content=["\']([^"\']+)["\']',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\']',
    ]
    for pat in meta_patterns:
        for m in re.finditer(pat, page_html, flags=re.IGNORECASE):
            val = html.unescape(m.group(1).strip())
            if val:
                discovered.append(urljoin(article_url, val))

    # 3. Largest hero <img srcset="..."> candidate (>= 1200w)
    best_srcset_url = ""
    best_srcset_w = 0
    for m in re.finditer(r'srcset=["\']([^"\']+)["\']', page_html, flags=re.IGNORECASE):
        srcset_val = html.unescape(m.group(1))
        for part in srcset_val.split(","):
            tokens = part.strip().split()
            if len(tokens) >= 2 and tokens[1].endswith("w"):
                try:
                    w_num = int(tokens[1][:-1])
                    if w_num >= 1200 and w_num > best_srcset_w:
                        u = urljoin(article_url, tokens[0])
                        if not any(skip in u.lower() for skip in ("logo", "avatar", "icon", "sprite")):
                            best_srcset_w = w_num
                            best_srcset_url = u
                except ValueError:
                    pass
    if best_srcset_url:
        discovered.insert(0, best_srcset_url)

    # Expand any discovered URLs with CDN upgrades too
    expanded: list[str] = []
    seen: set[str] = set()
    for u in discovered:
        if not u or any(skip in u.lower() for skip in (".svg", "1x1", "pixel", "logo")):
            continue
        for up in generate_upgraded_cdn_urls(u) + [u]:
            if up not in seen and is_safe_public_url(up):
                seen.add(up)
                expanded.append(up)

    return expanded[:5]


def _probe_image_dimensions(url: str) -> tuple[int, int] | None:
    """Download just enough bytes (up to 512 KB) to read image pixel dimensions via Pillow."""
    if not url or not is_safe_public_url(url):
        return None
    try:
        resp = requests.get(
            url,
            headers=IMAGE_HEADERS,
            stream=True,
            timeout=4.0,
            allow_redirects=True,
        )
        if not resp.ok:
            resp.close()
            return None

        parser = ImageFileParser()
        total = 0
        try:
            for chunk in resp.iter_content(chunk_size=16384):
                if not chunk:
                    continue
                total += len(chunk)
                parser.feed(chunk)
                if parser.image:
                    w, h = parser.image.size
                    return (w, h)
                if total > 524288:
                    break
        finally:
            resp.close()
    except Exception:
        return None
    return None


class ImageFileParser:
    """Thin wrapper around PIL.ImageFile.Parser for fast header dimension probing."""

    def __init__(self) -> None:
        from PIL import ImageFile

        self._p = ImageFile.Parser()

    @property
    def image(self) -> Any:
        return self._p.image

    def feed(self, data: bytes) -> None:
        self._p.feed(data)


def resolve_best_image_url(thumb_url: str | None, article_url: str | None) -> str | None:
    """Find the highest-resolution image URL available for an article."""
    base_thumb = (thumb_url or "").strip()
    orig_url = (article_url or "").strip()

    candidates: list[str] = []
    if base_thumb:
        candidates.extend(generate_upgraded_cdn_urls(base_thumb))

    # Check if base_thumb is already high-res (>= 1500px wide) after quick CDN URL upgrade
    best_url = base_thumb or None
    best_pixels = 0
    best_width = 0

    if base_thumb:
        dims = _probe_image_dimensions(base_thumb)
        if dims:
            best_width, h = dims
            best_pixels = best_width * h
            if best_width >= 1600 and h >= 850:
                return base_thumb

    for cand in candidates[:3]:
        dims = _probe_image_dimensions(cand)
        if dims:
            w, h = dims
            if w >= 400 and h >= 250 and (w * h) > best_pixels:
                best_pixels = w * h
                best_width = w
                best_url = cand
                if best_width >= 1600 and h >= 850:
                    return best_url

    # If still under 1400px wide (or no thumbnail at all), scrape the original article page!
    if orig_url and best_width < 1400:
        scraped = scrape_highres_candidates_from_article(orig_url)
        for cand in scraped[:4]:
            if cand == base_thumb:
                continue
            dims = _probe_image_dimensions(cand)
            if dims:
                w, h = dims
                if w >= 400 and h >= 250 and (w * h) > best_pixels:
                    best_pixels = w * h
                    best_width = w
                    best_url = cand
                    if best_width >= 1600:
                        break

    return best_url


def enhance_image_for_post(
    image_bytes: bytes,
    target_min_width: int = 2048,
) -> tuple[bytes, str, int, int]:
    """Upscale low/medium-res photos cleanly with Lanczos + adaptive UnsharpMask and export high-chroma JPEG/PNG.

    Returns (output_bytes, mime_type, orig_width, orig_height).
    """
    with Image.open(io.BytesIO(image_bytes)) as raw_img:
        img = ImageOps.exif_transpose(raw_img)
        orig_w, orig_h = img.size

        has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
        work = img.convert("RGBA" if has_alpha else "RGB")

        # Upscale images smaller than target_min_width using high-order Lanczos resampling
        if orig_w < target_min_width and orig_w > 0 and orig_h > 0:
            scale = min(3.0, target_min_width / float(orig_w))
            new_w = int(round(orig_w * scale))
            new_h = int(round(orig_h * scale))

            # Mild de-block / denoise pass on very small compressed thumbnails (< 750px) before upscaling
            if orig_w < 750 and not has_alpha:
                work = work.filter(ImageFilter.MedianFilter(size=3))

            work = work.resize((new_w, new_h), Image.Resampling.LANCZOS)

            # Adaptive edge detail recovery (stronger when source was smaller, restrained to avoid halos)
            if orig_w < 800:
                work = work.filter(ImageFilter.UnsharpMask(radius=1.6, percent=135, threshold=3))
            else:
                work = work.filter(ImageFilter.UnsharpMask(radius=1.3, percent=105, threshold=2))
        else:
            # Even on native HD images, apply a light crispness pass for downscaled social canvas display
            work = work.filter(ImageFilter.UnsharpMask(radius=1.0, percent=70, threshold=2))

        if not has_alpha:
            work = ImageEnhance.Contrast(work).enhance(1.03)
            work = ImageEnhance.Color(work).enhance(1.03)

        out_buf = io.BytesIO()
        if has_alpha:
            work.save(out_buf, format="PNG", optimize=True)
            return out_buf.getvalue(), "image/png", orig_w, orig_h

        # Quality 96 with subsampling=0 (4:4:4 full chroma) prevents any JPEG blockiness
        work.save(out_buf, format="JPEG", quality=96, subsampling=0, optimize=True)
        return out_buf.getvalue(), "image/jpeg", orig_w, orig_h
