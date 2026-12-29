/**
 * Watch folder (`content/inbox`) and CSV bulk importer (Features B2, B4, B5).
 * Drop `clip.mp4` + `clip.txt` (or `clip.json`) into `content/inbox/` and it automatically
 * moves into `content/ready/` and queues for the next US-timezone window!
 */

import fs from "node:fs";
import path from "node:path";
import chokidar from "chokidar";
import { loadConfig, resolveFromRoot } from "../config.js";
import { enqueueJob } from "../db.js";
import { computeNextWindowSlotUtc } from "../scheduler.js";
import { computeContentHash } from "../utils/hash.js";
import { logger } from "../utils/logger.js";
import { sleep } from "../utils/sleep.js";
import { formatJobCaption } from "./caption.js";
import { inferPostTypeFromFiles, validateJobInput } from "./validate.js";

const MEDIA_EXTS = new Set([".mp4", ".mov", ".webm", ".m4v", ".png", ".jpg", ".jpeg", ".webp"]);

async function waitForStableFile(filePath, checks = 3, intervalMs = 600) {
  let prevSize = -1;
  let stableCount = 0;
  for (let i = 0; i < 20; i++) {
    if (!fs.existsSync(filePath)) return false;
    const size = fs.statSync(filePath).size;
    if (size > 0 && size === prevSize) {
      stableCount++;
      if (stableCount >= checks) return true;
    } else {
      stableCount = 0;
      prevSize = size;
    }
    await sleep(intervalMs);
  }
  return prevSize > 0;
}

export async function ingestInboxMediaFile(mediaFilePath) {
  const cfg = loadConfig();
  const ext = path.extname(mediaFilePath).toLowerCase();
  if (!MEDIA_EXTS.has(ext)) return null;

  const stable = await waitForStableFile(mediaFilePath);
  if (!stable || !fs.existsSync(mediaFilePath)) return null;

  // Give optional sidecar .txt / .json 800ms to arrive if dragged together
  await sleep(800);

  const dir = path.dirname(mediaFilePath);
  const baseName = path.basename(mediaFilePath, ext);
  const sidecarJson = path.join(dir, `${baseName}.json`);
  const sidecarTxt = path.join(dir, `${baseName}.txt`);

  let meta = {};
  let rawCaption = "";

  if (fs.existsSync(sidecarJson)) {
    try {
      meta = JSON.parse(fs.readFileSync(sidecarJson, "utf-8")) || {};
      rawCaption = meta.caption || "";
    } catch {}
  }
  if (!rawCaption && fs.existsSync(sidecarTxt)) {
    rawCaption = fs.readFileSync(sidecarTxt, "utf-8").trim();
  }

  const readyDir = resolveFromRoot(cfg.watcher?.ready_dir || "./content/ready");
  fs.mkdirSync(readyDir, { recursive: true });

  const stamp = Date.now();
  const destMedia = path.join(readyDir, `${stamp}-${path.basename(mediaFilePath)}`);
  fs.renameSync(mediaFilePath, destMedia);

  // Clean up sidecars from inbox after reading
  for (const sc of [sidecarJson, sidecarTxt]) {
    if (fs.existsSync(sc)) {
      try {
        fs.unlinkSync(sc);
      } catch {}
    }
  }

  const pageKey = meta.page || cfg.watcher?.default_page || "main";
  const postType = meta.type || inferPostTypeFromFiles([destMedia], cfg.watcher?.default_type || "auto");
  const finalCaption = formatJobCaption({
    rawCaption,
    title: meta.title || baseName.replace(/[-_]+/g, " "),
    pageKey,
    type: postType,
  });

  validateJobInput({ type: postType, mediaPaths: [destMedia], caption: finalCaption });

  const scheduledAt = meta.scheduled_at
    ? new Date(meta.scheduled_at).toISOString()
    : computeNextWindowSlotUtc(pageKey, { applyJitter: true });

  const contentHash = computeContentHash({
    pageKey,
    type: postType,
    mediaPaths: [destMedia],
    caption: finalCaption,
  });

  const job = enqueueJob({
    pageKey,
    type: postType,
    mediaPaths: [destMedia],
    caption: finalCaption,
    firstComment: meta.first_comment || "",
    scheduledAt,
    nativeFbSchedule: Boolean(meta.native_fb_schedule),
    contentHash,
  });

  logger.info({ jobId: job.id, file: destMedia, scheduledAt }, "Watch folder queued new job");
  return job;
}

export function startInboxWatcher() {
  const cfg = loadConfig();
  if (cfg.watcher?.enabled === false) return null;

  const inboxDir = resolveFromRoot(cfg.watcher?.inbox_dir || "./content/inbox");
  fs.mkdirSync(inboxDir, { recursive: true });

  const inFlight = new Set();
  const watcher = chokidar.watch(inboxDir, {
    ignoreInitial: false,
    depth: 0,
    ignored: /(^|[\/\\])\../,
  });

  watcher.on("add", async (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (!MEDIA_EXTS.has(ext) || inFlight.has(filePath)) return;
    inFlight.add(filePath);
    try {
      await ingestInboxMediaFile(filePath);
    } catch (err) {
      logger.error({ file: filePath, err: err.message }, "Inbox watcher failed to ingest file");
    } finally {
      inFlight.delete(filePath);
    }
  });

  logger.info({ inboxDir }, "Inbox folder watcher active");
  return watcher;
}

/**
 * Simple RFC-4180-compatible CSV line parser supporting quoted fields & newlines.
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      row.push(field);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows;
}

/**
 * Bulk import jobs from a CSV file (Feature B5).
 * Expected header columns: page,type,media,caption,scheduled_at,first_comment,link_url
 */
export function importCsvJobs(csvFilePath) {
  const absCsv = path.resolve(csvFilePath);
  if (!fs.existsSync(absCsv)) {
    throw new Error(`CSV file not found: ${absCsv}`);
  }
  const rows = parseCsvRows(fs.readFileSync(absCsv, "utf-8"));
  if (rows.length < 2) {
    throw new Error("CSV file has no data rows.");
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const baseDir = path.dirname(absCsv);
  const created = [];
  const skipped = [];

  for (let r = 1; r < rows.length; r++) {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (rows[r][idx] || "").trim();
    });

    try {
      const pageKey = obj.page || "main";
      const mediaPaths = obj.media
        ? obj.media
            .split(";")
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => (path.isAbsolute(p) ? p : path.resolve(baseDir, p)))
        : [];
      const type = obj.type || inferPostTypeFromFiles(mediaPaths, "auto");
      const caption = formatJobCaption({ rawCaption: obj.caption || "", pageKey, type });
      validateJobInput({ type, mediaPaths, caption, linkUrl: obj.link_url || "" });

      const scheduledAt = obj.scheduled_at
        ? new Date(obj.scheduled_at).toISOString()
        : computeNextWindowSlotUtc(pageKey, { applyJitter: true });

      const contentHash = computeContentHash({
        pageKey,
        type,
        mediaPaths,
        caption,
        linkUrl: obj.link_url || "",
      });

      const job = enqueueJob({
        pageKey,
        type,
        mediaPaths,
        caption,
        firstComment: obj.first_comment || "",
        linkUrl: obj.link_url || "",
        scheduledAt,
        contentHash,
      });
      created.push(job);
    } catch (err) {
      skipped.push({ row: r + 1, error: err.message });
    }
  }

  return { createdCount: created.length, skippedCount: skipped.length, created, skipped };
}
