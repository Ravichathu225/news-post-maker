import { getPageConfig, loadConfig } from "../config.js";
import { randomInt } from "../utils/sleep.js";

const MAX_REEL_CAPTION_LEN = 2200;
const MAX_FEED_CAPTION_LEN = 60000;
const REQUIRED_HASHTAGS = ["#newsfeed", "#news", "#trending"];

function normalizeCaptionHashtags(text) {
  const seen = new Set();
  const lines = String(text || "")
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const hasTag = /(^|[^\w])#[A-Za-z][A-Za-z0-9_]*/.test(line);
      let updated = line.replace(/(^|[^\w])#([A-Za-z][A-Za-z0-9_]*)/g, (_, prefix, word) => {
        const tag = `#${word.toLowerCase()}`;
        if (seen.has(tag)) return prefix;
        seen.add(tag);
        return `${prefix}${tag}`;
      });
      if (hasTag) {
        updated = updated.replace(/[ \t]{2,}/g, " ").trim();
      }
      return updated;
    })
    .filter((line, idx, arr) => !(line === "" && idx > 0 && arr[idx - 1] === ""));

  let out = lines.join("\n").trim();
  const missing = REQUIRED_HASHTAGS.filter((t) => !seen.has(t));
  if (missing.length > 0) {
    const missingStr = missing.join(" ");
    if (!out) {
      out = missingStr;
    } else {
      const outLines = out.split("\n");
      if (/(^|[^\w])#[a-z][a-z0-9_]*/.test(outLines[outLines.length - 1])) {
        outLines[outLines.length - 1] = `${outLines[outLines.length - 1].trimEnd()} ${missingStr}`;
        out = outLines.join("\n");
      } else {
        out = `${out}\n\n${missingStr}`;
      }
    }
  }
  return out;
}

/**
 * Render caption templates ({title}, {caption}, {hashtags}, {cta}), rotate niche hashtags,
 * and trim safely to platform character limits (Features F1, F2, F5).
 */
export function formatJobCaption({
  rawCaption = "",
  title = "",
  cta = "",
  niche = "",
  pageKey = "main",
  type = "reel",
}) {
  const cfg = loadConfig();
  let pageCfg = null;
  try {
    pageCfg = getPageConfig(pageKey, cfg);
  } catch {}

  let hashtags = [];
  const sets = cfg.caption_templates?.hashtag_sets || {};
  if (niche && Array.isArray(sets[niche]) && sets[niche].length > 0) {
    const pick = sets[niche][randomInt(0, sets[niche].length - 1)];
    if (Array.isArray(pick)) hashtags = pick;
  } else if (pageCfg && Array.isArray(pageCfg.default_hashtags)) {
    hashtags = pageCfg.default_hashtags;
  }

  let body = (rawCaption || "").trim();
  const hasHashtagsAlready = /#[A-Za-z0-9_]{2,}/.test(body);
  const hashtagStr = !hasHashtagsAlready && hashtags.length > 0 ? hashtags.join(" ") : "";

  const tpl = cfg.caption_templates?.default || "{caption}";
  let out = tpl
    .replace(/\{caption\}/g, body)
    .replace(/\{title\}/g, title || "")
    .replace(/\{cta\}/g, cta || "")
    .replace(/\{hashtags\}/g, hashtagStr)
    .trim();

  if (hashtagStr && !tpl.includes("{hashtags}") && !hasHashtagsAlready) {
    out = out ? `${out}\n\n${hashtagStr}` : hashtagStr;
  }

  out = normalizeCaptionHashtags(out);

  const maxLen = type === "reel" ? MAX_REEL_CAPTION_LEN : MAX_FEED_CAPTION_LEN;
  if (out.length > maxLen) {
    out = out.slice(0, maxLen - 1).trimEnd() + "…";
  }
  return out;
}
