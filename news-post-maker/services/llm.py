"""Groq LLM client with dynamic model discovery, ranking, and factual post summaries."""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from typing import Any

from groq import APIConnectionError, APIStatusError, APITimeoutError, Groq, RateLimitError

from services.countries import get_country_profile, load_saved_country_code

logger = logging.getLogger(__name__)

MODEL_CACHE_TTL_SEC = 600  # Cache discovered models for 10 minutes

NON_CHAT_KEYWORDS = (
    "whisper",
    "orpheus",
    "playai",
    "tts",
    "guard",
    "safeguard",
    "embed",
    "rerank",
    "moderation",
)

RANK_SYSTEM_PROMPT = (
    "You are a news editor for a US Facebook page. Reply with valid JSON only."
)

SUMMARY_SYSTEM_PROMPT = (
    "You are a careful news editor. Use ONLY facts stated in the article. "
    "Never invent numbers, quotes or names. Always write all hashtags in lowercase letters "
    "and include #newsfeed #news #trending. Reply with valid JSON only."
)

REQUIRED_HASHTAGS: tuple[str, ...] = ("#newsfeed", "#news", "#trending")
# Unicode-safe hashtag pattern: preserves Sinhala/Hindi/Tamil/Arabic/Thai combining marks & accented letters!
_HASHTAG_RE = re.compile(r"(?<!\S)#([^\s#.,!?;:()\[\]{}\"'“”‘’«»/\\]+)")


def normalize_caption_hashtags(caption: str) -> str:
    """Lowercase all hashtags in a caption, deduplicate them, and ensure #newsfeed #news #trending are included."""
    text = (caption or "").strip()
    if not text:
        return " ".join(REQUIRED_HASHTAGS)

    # Convert every hashtag to simple lowercase letters and drop exact duplicates while keeping order
    seen_tags: set[str] = set()

    def _lower_and_dedupe(match: re.Match[str]) -> str:
        tag = f"#{match.group(1).lower()}"
        if tag in seen_tags:
            return ""
        seen_tags.add(tag)
        return tag

    normalized_lines: list[str] = []
    for line in text.splitlines():
        has_tag = bool(_HASHTAG_RE.search(line))
        updated = _HASHTAG_RE.sub(_lower_and_dedupe, line)
        if has_tag:
            updated = re.sub(r"[ \t]{2,}", " ", updated).strip()
            if not updated:
                continue
        normalized_lines.append(updated)

    text = "\n".join(normalized_lines).strip()

    missing = [tag for tag in REQUIRED_HASHTAGS if tag not in seen_tags]
    if missing:
        missing_str = " ".join(missing)
        lines = text.splitlines()
        if lines and _HASHTAG_RE.search(lines[-1]):
            lines[-1] = f"{lines[-1].rstrip()} {missing_str}".strip()
            text = "\n".join(lines)
        else:
            text = f"{text}\n\n{missing_str}"

    return text

_models_lock = threading.Lock()
_models_cache: tuple[float, list[str]] = (0.0, [])


class LLMConfigError(Exception):
    """Raised when GROQ_API_KEY is missing or placeholder."""


class LLMServiceError(Exception):
    """Raised when Groq fails after retry."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _get_client() -> Groq:
    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not api_key or api_key == "your_groq_api_key_here":
        raise LLMConfigError(
            "GROQ_API_KEY is not set. Add your Groq API key to the .env file and try again."
        )
    return Groq(api_key=api_key, timeout=25.0)


def _is_general_chat_model(model_obj: Any) -> bool:
    model_id = str(getattr(model_obj, "id", "") or "").strip()
    if not model_id:
        return False
    if getattr(model_obj, "active", True) is False:
        return False

    lower_id = model_id.lower()
    if any(kw in lower_id for kw in NON_CHAT_KEYWORDS):
        return False

    ctx = getattr(model_obj, "context_window", None)
    if isinstance(ctx, int) and ctx < 4096:
        return False
    return True


def _score_chat_model(model_obj: Any) -> tuple[int, int, str]:
    """Score general-purpose English chat models higher so auto-pick chooses the strongest one."""
    mid = str(getattr(model_obj, "id", "")).lower()
    ctx = getattr(model_obj, "context_window", 0) or 0
    ctx_int = int(ctx) if isinstance(ctx, (int, float)) else 0

    tier = 50
    # Deprioritize regional/non-English specialist small models unless only option
    if "allam" in mid or "arabic" in mid:
        tier = 10
    elif any(tag in mid for tag in ("120b", "70b", "90b", "405b")):
        tier = 100
    elif any(tag in mid for tag in ("32b", "27b", "24b")):
        tier = 85
    elif any(tag in mid for tag in ("20b", "17b", "14b", "8b")):
        tier = 75

    return (tier, ctx_int, mid)


def list_available_chat_models(force_refresh: bool = False) -> list[str]:
    """Dynamically fetch and rank active chat-capable models from the Groq API."""
    global _models_cache
    now_ts = time.time()

    if not force_refresh:
        with _models_lock:
            cached_ts, cached_list = _models_cache
            if cached_list and (now_ts - cached_ts) < MODEL_CACHE_TTL_SEC:
                return list(cached_list)

    client = _get_client()
    try:
        resp = client.models.list()
        raw_models = list(getattr(resp, "data", []) or [])
    except Exception as exc:
        logger.warning("Could not list Groq models dynamically: %s", exc)
        with _models_lock:
            if _models_cache[1]:
                return list(_models_cache[1])
        return []

    chat_objs = [m for m in raw_models if _is_general_chat_model(m)]
    chat_objs.sort(key=_score_chat_model, reverse=True)
    ranked_ids = [str(m.id) for m in chat_objs]

    with _models_lock:
        _models_cache = (now_ts, ranked_ids)

    return list(ranked_ids)


def resolve_groq_model(requested_model: str | None = None, force_refresh: bool = False) -> tuple[str, list[str]]:
    """Resolve which Groq model to use dynamically.

    Order of precedence:
    1. Explicit `requested_model` from UI (if not 'auto' and available)
    2. `GROQ_MODEL` in .env (if not 'auto' and still active on Groq)
    3. Best dynamically discovered active chat model from `client.models.list()`
    """
    available = list_available_chat_models(force_refresh=force_refresh)

    req = (requested_model or "").strip()
    if req and req.lower() != "auto":
        if not available or req in available:
            return req, available
        logger.warning("Requested model '%s' not in active Groq list; falling back to '%s'.", req, available[0])
        return available[0], available

    env_model = (os.getenv("GROQ_MODEL") or "").strip()
    if env_model and env_model.lower() != "auto":
        if not available or env_model in available:
            return env_model, available
        logger.warning(
            "Env GROQ_MODEL='%s' is retired/unavailable on Groq; dynamically switching to '%s'.",
            env_model,
            available[0],
        )

    if available:
        return available[0], available

    if env_model and env_model.lower() != "auto":
        return env_model, []

    raise LLMServiceError(
        "No active chat models were found on your Groq account.",
        status_code=502,
    )


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    # Strip optional <think>...</think> blocks or markdown code fences if a model emits them
    text = re.sub(r"<think>[\s\S]*?</think>", "", text).strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text).strip()
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("Groq response JSON root was not an object.")
    return parsed


def _chat_json(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.3,
    requested_model: str | None = None,
) -> tuple[dict[str, Any], str]:
    """Call Groq chat completions in JSON mode with dynamic model fallback and retry."""
    client = _get_client()
    model, available = resolve_groq_model(requested_model=requested_model)

    # Build candidate fallback chain starting with resolved model
    candidate_models = [model] + [m for m in available if m != model][:2]
    last_error: Exception | None = None

    for active_model in candidate_models:
        for attempt in range(2):
            try:
                resp = client.chat.completions.create(
                    model=active_model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=temperature,
                    response_format={"type": "json_object"},
                )
                content = (resp.choices[0].message.content or "").strip()
                return _extract_json_object(content), active_model

            except RateLimitError as exc:
                last_error = exc
                if attempt == 0:
                    logger.warning("Groq rate limit hit on %s (429); retrying after 2s...", active_model)
                    time.sleep(2.0)
                    continue
                # Try next available model on rate limit before giving up
                logger.warning("Rate limit persisted on %s; trying next dynamic model if available.", active_model)
                break

            except (json.JSONDecodeError, ValueError, IndexError) as exc:
                last_error = exc
                if attempt == 0:
                    logger.warning("Invalid JSON from %s; retrying once...", active_model)
                    time.sleep(0.6)
                    continue
                break

            except APIStatusError as exc:
                if exc.status_code in (401, 403):
                    raise LLMServiceError(
                        "Groq rejected your API key (401/403). Please check GROQ_API_KEY in .env.",
                        status_code=401,
                    ) from exc
                if exc.status_code in (400, 404):
                    # Model retired mid-session or does not support JSON mode -> refresh & try next model
                    last_error = exc
                    logger.warning(
                        "Groq model '%s' returned HTTP %d; refreshing dynamic model list...",
                        active_model,
                        exc.status_code,
                    )
                    refreshed = list_available_chat_models(force_refresh=True)
                    for rm in refreshed:
                        if rm not in candidate_models:
                            candidate_models.append(rm)
                    break
                last_error = exc
                if attempt == 0 and exc.status_code >= 500:
                    time.sleep(1.2)
                    continue
                break

            except (APITimeoutError, APIConnectionError) as exc:
                last_error = exc
                if attempt == 0:
                    time.sleep(1.0)
                    continue
                raise LLMServiceError(
                    "Could not reach Groq (connection timeout). Check your internet connection.",
                    status_code=503,
                ) from exc

    if isinstance(last_error, RateLimitError):
        raise LLMServiceError(
            "Groq rate limit reached (429) across available models. Please wait a moment and try again.",
            status_code=429,
        ) from last_error

    raise LLMServiceError(
        f"Groq AI request failed ({last_error}). Please try again.",
        status_code=502,
    )


def rank_top_stories(
    articles: list[dict[str, Any]],
    count: int = 5,
    requested_model: str | None = None,
    country_code: str | None = None,
) -> tuple[list[dict[str, Any]], bool, str | None]:
    """Rank candidate headlines with Groq for the selected country, falling back to newest stories if Groq fails.

    Returns (selected_articles, used_ai_ranking, model_used).
    """
    if not articles:
        return [], False, None
    if len(articles) <= count:
        return list(articles), False, None

    profile = get_country_profile(country_code or load_saved_country_code())
    country_name = profile["name"]

    candidates = articles[:50]
    lines = [
        f"{idx} | {art.get('publisher', 'Unknown')} | {art.get('title', '')}"
        for idx, art in enumerate(candidates)
    ]
    rank_sys = (
        f"You are a senior news editor for a Facebook news page serving {country_name}. "
        "Reply with valid JSON only."
    )
    user_prompt = (
        f"Below are recent news headlines (id | publisher | title). Pick the {count} most important, "
        f"newsworthy, and directly relevant stories for readers in {country_name}. Prioritize stories "
        f"happening in or directly affecting {country_name}, and avoid picking two headlines about the same event. "
        "Return:\n"
        '{"picks":[{"id": <number>, "why": "<10 words max>"}]}\n\n'
        + "\n".join(lines)
    )

    try:
        data, used_model = _chat_json(
            rank_sys,
            user_prompt,
            temperature=0.2,
            requested_model=requested_model,
        )
        raw_picks = data.get("picks")
        if not isinstance(raw_picks, list):
            raise ValueError("Missing 'picks' array in ranking response.")

        picked: list[dict[str, Any]] = []
        seen_ids: set[int] = set()
        for entry in raw_picks:
            if not isinstance(entry, dict):
                continue
            try:
                idx = int(entry.get("id"))
            except (TypeError, ValueError):
                continue
            if 0 <= idx < len(candidates) and idx not in seen_ids:
                seen_ids.add(idx)
                chosen = dict(candidates[idx])
                why = str(entry.get("why") or "").strip()
                if why:
                    chosen["why"] = why
                picked.append(chosen)
                if len(picked) >= count:
                    break

        if not picked:
            raise ValueError("No valid article IDs returned by Groq ranking.")

        if len(picked) < count:
            for idx, art in enumerate(candidates):
                if idx not in seen_ids:
                    picked.append(dict(art))
                    if len(picked) >= count:
                        break

        return picked, True, used_model

    except (LLMConfigError, LLMServiceError, ValueError) as exc:
        logger.warning("Groq ranking unavailable (%s); falling back to %d newest stories.", exc, count)
        return [dict(a) for a in candidates[:count]], False, None


def summarize_article(
    article: dict[str, Any],
    requested_model: str | None = None,
    country_code: str | None = None,
) -> dict[str, Any]:
    """Write a factual headline, short post summary, and detailed Facebook caption in the selected country's language."""
    title = str(article.get("title") or "").strip()
    publisher = str(article.get("publisher") or "Unknown").strip()
    body = str(article.get("body") or "").strip()[:7000]

    if not title:
        raise LLMServiceError("Article has no title to summarize.", status_code=400)

    profile = get_country_profile(country_code or load_saved_country_code())
    country_name = profile["name"]
    lang_name = profile["language_name"]
    native_lang = profile["native_language_name"]
    lang_display = f"{lang_name} ({native_lang})" if native_lang != lang_name else lang_name

    system_prompt = (
        f"You are a careful news editor writing for an audience in {country_name}. "
        f"MANDATORY LANGUAGE RULE: Every word of 'headline', 'summary', and 'caption' MUST be written "
        f"fluently and naturally in {lang_display} (even if the source article is in English or another language — "
        f"translate accurately into natural journalistic {lang_name}). "
        "Use ONLY facts stated in the article; never invent numbers, quotes, or names. "
        "Always write all hashtags in lowercase letters and include #newsfeed #news #trending. "
        "Reply with valid JSON only."
    )

    article_text = f"Target Country: {country_name}\nTarget Language: {lang_display}\nTitle: {title}\nPublisher: {publisher}\n"
    if body:
        article_text += f"Body:\n{body}"
        caption_instruction = (
            f"Write a detailed, engaging, well-structured Facebook Page news post caption (150-250 words) "
            f"ENTIRELY IN {lang_display}, using double line breaks (\\n\\n) between sections for easy reading on mobile:\\n"
            f"1) Strong factual opening lead (1-2 sentences in {lang_name}) summarizing the main news development.\\n"
            f"2) Detailed breakdown in {lang_name} (2-3 short paragraphs or clean '•' bullet points) covering the key facts, "
            "background context, figures, quotes/positions, and real-world impact or next steps stated in the article.\\n"
            f"3) One neutral, thoughtful discussion question in {lang_name} inviting readers in {country_name} to share their view in the comments "
            "(do NOT use engagement-bait phrases like 'Like/Heart/Share if you agree').\\n"
            f"4) Final lines with 'Source: {publisher}' followed by 5-7 relevant hashtags written strictly in "
            "lowercase letters and ALWAYS including #newsfeed #news #trending."
        )
    else:
        article_text += (
            "Body: (Full body text unavailable from feed; summarize strictly from the title above "
            "without adding any unstated details.)"
        )
        caption_instruction = (
            f"Since only the headline is available, write a clear, well-formatted Facebook caption ENTIRELY IN {lang_display} "
            "restating only the known headline fact, an open discussion question for readers, "
            f"'Source: {publisher}', and 4-6 relevant hashtags written strictly in lowercase letters "
            "and ALWAYS including #newsfeed #news #trending without inventing any unstated details."
        )

    user_prompt = (
        f"Write ALL fields below strictly in {lang_display} for readers in {country_name}.\n"
        "Return a valid JSON object with exactly these three string keys:\n"
        "{\n"
        f'  "headline": "<max 13 words in {lang_display}, plain and factual broadcast headline, no clickbait>",\n'
        f'  "summary": "<2 concise sentences in {lang_display}, max 48 words, shown below the photo on the news card>",\n'
        f'  "caption": "{caption_instruction}"\n'
        "}\n\n"
        f"Article:\n{article_text}"
    )

    last_validation_err: Exception | None = None
    for attempt in range(2):
        data, used_model = _chat_json(
            system_prompt,
            user_prompt,
            temperature=0.3 if attempt == 0 else 0.4,
            requested_model=requested_model,
        )
        headline = str(data.get("headline") or "").strip()
        summary = str(data.get("summary") or "").strip()
        caption = str(data.get("caption") or "").strip()

        if headline and summary and caption:
            if "source:" not in caption.lower() and publisher and publisher not in ("Unknown", "") and publisher.lower() not in caption.lower():
                caption = f"{caption}\n\nSource: {publisher}"
            caption = normalize_caption_hashtags(caption)
            return {
                "headline": headline,
                "summary": summary,
                "caption": caption,
                "model": used_model,
                "country_code": profile["code"],
                "country_name": profile["name"],
                "language_code": profile["language_code"],
                "language_name": profile["language_name"],
                "native_language_name": profile["native_language_name"],
                "badge_text": profile["badge_text"],
                "verified_label": profile["verified_label"],
                "rtl": bool(profile.get("rtl")),
            }
        last_validation_err = ValueError("One or more required JSON fields (headline, summary, caption) were empty.")
        logger.warning("Incomplete summary JSON on attempt %d; retrying...", attempt + 1)

    raise LLMServiceError(
        f"AI returned an incomplete summary ({last_validation_err}). Please click Regenerate.",
        status_code=502,
    )
