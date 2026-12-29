import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import YAML from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");
export const CONFIG_YAML_PATH = path.join(ROOT_DIR, "config.yaml");
export const ENV_PATH = path.join(ROOT_DIR, ".env");

dotenv.config({ path: ENV_PATH });

const DEFAULT_CONFIG = {
  timezone: "America/New_York",
  limits: {
    max_posts_per_day: 6,
    max_posts_per_hour: 2,
    min_gap_minutes: 60,
    jitter_minutes: 8,
  },
  retries: {
    max_attempts: 3,
    backoff_minutes: [2, 10, 30],
  },
  mode: {
    publisher: "puppeteer",
    dry_run: false,
    require_approval: false,
    use_native_fb_schedule: false,
  },
  browser: {
    channel: "chrome",
    headless: false,
    keep_open_after_post: false,
    viewport: { width: 1366, height: 900 },
    locale: "en-US",
    upload_timeout_sec: 240,
  },
  watcher: {
    enabled: true,
    inbox_dir: "./content/inbox",
    ready_dir: "./content/ready",
    done_dir: "./content/done",
    default_page: "main",
    default_type: "auto",
  },
  caption_templates: {
    default: "{caption}",
    hashtag_sets: {},
  },
  pages: [],
  notify: {
    on_success: true,
    on_failure: true,
    on_checkpoint: true,
  },
};

export function resolveFromRoot(relOrAbs) {
  if (!relOrAbs) return ROOT_DIR;
  return path.isAbsolute(relOrAbs) ? relOrAbs : path.resolve(ROOT_DIR, relOrAbs);
}

export function loadConfig() {
  dotenv.config({ path: ENV_PATH, override: true });
  let parsed = {};
  if (fs.existsSync(CONFIG_YAML_PATH)) {
    parsed = YAML.parse(fs.readFileSync(CONFIG_YAML_PATH, "utf-8")) || {};
  }

  return {
    ...DEFAULT_CONFIG,
    ...parsed,
    limits: { ...DEFAULT_CONFIG.limits, ...(parsed.limits || {}) },
    retries: { ...DEFAULT_CONFIG.retries, ...(parsed.retries || {}) },
    mode: { ...DEFAULT_CONFIG.mode, ...(parsed.mode || {}) },
    browser: {
      ...DEFAULT_CONFIG.browser,
      ...(parsed.browser || {}),
      viewport: {
        ...DEFAULT_CONFIG.browser.viewport,
        ...((parsed.browser && parsed.browser.viewport) || {}),
      },
    },
    watcher: { ...DEFAULT_CONFIG.watcher, ...(parsed.watcher || {}) },
    caption_templates: {
      ...DEFAULT_CONFIG.caption_templates,
      ...(parsed.caption_templates || {}),
    },
    notify: { ...DEFAULT_CONFIG.notify, ...(parsed.notify || {}) },
    pages: Array.isArray(parsed.pages) ? parsed.pages : [],
  };
}

export function getPageConfig(pageKey = "main", cfg = null) {
  const config = cfg || loadConfig();
  const pages = config.pages || [];
  const match =
    pages.find((p) => p.key === pageKey) ||
    (pageKey === "main" && pages.length > 0 ? pages[0] : null);

  if (!match) {
    throw new Error(`Page key '${pageKey}' not found in config.yaml pages registry.`);
  }

  return {
    ...match,
    resolved_profile_dir: resolveFromRoot(match.profile_dir || `./profiles/${match.key}`),
  };
}
