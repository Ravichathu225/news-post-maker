import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROOT_DIR } from "./config.js";

export const DATA_DIR = path.join(ROOT_DIR, "data");
export const DB_PATH = path.join(DATA_DIR, "jobs.db");

fs.mkdirSync(DATA_DIR, { recursive: true });

let _db = null;

export function getDb() {
  if (_db) return _db;
  _db = new DatabaseSync(DB_PATH);
  _db.exec("PRAGMA journal_mode = WAL;");
  _db.exec("PRAGMA busy_timeout = 5000;");
  _db.exec("PRAGMA foreign_keys = ON;");

  _db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      page_key           TEXT NOT NULL DEFAULT 'main',
      type               TEXT NOT NULL,          -- text | photo | photos | video | reel | link
      media_paths        TEXT,                   -- JSON array of file paths
      caption            TEXT,
      first_comment      TEXT,
      link_url           TEXT,
      scheduled_at       TEXT NOT NULL,          -- ISO UTC timestamp
      native_fb_schedule INTEGER DEFAULT 0,      -- 1 = use Meta Business Suite UI Schedule
      priority           INTEGER DEFAULT 0,
      status             TEXT NOT NULL DEFAULT 'pending', -- pending | running | posted | failed | paused
      attempts           INTEGER DEFAULT 0,
      content_hash       TEXT,
      post_url           TEXT,
      error              TEXT,
      created_at         TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      updated_at         TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status_sched ON jobs(status, scheduled_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_hash ON jobs(content_hash);

    CREATE TABLE IF NOT EXISTS runs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id      INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
      started_at  TEXT,
      finished_at TEXT,
      result      TEXT,       -- running | success | fail | dry_run | awaiting_approval
      step        TEXT,       -- last step reached
      screenshot  TEXT,
      html_dump   TEXT,
      log_path    TEXT,
      message     TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  return _db;
}

function hydrateJobRow(row) {
  if (!row) return null;
  let media = [];
  try {
    media = row.media_paths ? JSON.parse(row.media_paths) : [];
  } catch {
    media = [];
  }
  return {
    ...row,
    media_paths: media,
    native_fb_schedule: Boolean(row.native_fb_schedule),
  };
}

export function findDuplicateJob(contentHash) {
  if (!contentHash) return null;
  const db = getDb();
  const stmt = db.prepare(
    "SELECT * FROM jobs WHERE content_hash = ? AND status IN ('pending', 'running', 'posted') ORDER BY id DESC LIMIT 1"
  );
  return hydrateJobRow(stmt.get(contentHash));
}

export function enqueueJob({
  pageKey = "main",
  type = "reel",
  mediaPaths = [],
  caption = "",
  firstComment = "",
  linkUrl = "",
  scheduledAt = null,
  nativeFbSchedule = false,
  priority = 0,
  contentHash = "",
  allowDuplicate = false,
}) {
  if (!allowDuplicate && contentHash) {
    const dup = findDuplicateJob(contentHash);
    if (dup) {
      const err = new Error(`Duplicate post detected (matches existing job #${dup.id} [${dup.status}]).`);
      err.code = "DUPLICATE_JOB";
      err.existingJob = dup;
      throw err;
    }
  }

  const db = getDb();
  const schedIso = scheduledAt ? new Date(scheduledAt).toISOString() : new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO jobs (
      page_key, type, media_paths, caption, first_comment, link_url,
      scheduled_at, native_fb_schedule, priority, status, content_hash, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  `);

  const res = stmt.run(
    pageKey,
    type,
    JSON.stringify(mediaPaths || []),
    caption || "",
    firstComment || "",
    linkUrl || "",
    schedIso,
    nativeFbSchedule ? 1 : 0,
    Number(priority) || 0,
    contentHash || null
  );

  return getJob(Number(res.lastInsertRowid));
}

export function getJob(id) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(Number(id));
  return hydrateJobRow(row);
}

export function listJobs({ status = null, pageKey = null, limit = 100 } = {}) {
  const db = getDb();
  const clauses = [];
  const params = [];
  if (status) {
    clauses.push("status = ?");
    params.push(status);
  }
  if (pageKey) {
    clauses.push("page_key = ?");
    params.push(pageKey);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(Number(limit) || 100);
  const rows = db
    .prepare(`SELECT * FROM jobs ${where} ORDER BY CASE status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, scheduled_at ASC, id DESC LIMIT ?`)
    .all(...params);
  return rows.map(hydrateJobRow);
}

export function findNextDueJob(nowIso = new Date().toISOString()) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM jobs
       WHERE status = 'pending' AND scheduled_at <= ?
       ORDER BY priority DESC, scheduled_at ASC, id ASC
       LIMIT 1`
    )
    .get(nowIso);
  return hydrateJobRow(row);
}

export function updateJob(id, fields) {
  const db = getDb();
  const allowed = [
    "status",
    "attempts",
    "scheduled_at",
    "post_url",
    "error",
    "caption",
    "first_comment",
    "priority",
    "media_paths",
  ];
  const sets = [];
  const vals = [];

  for (const [k, v] of Object.entries(fields)) {
    if (!allowed.includes(k)) continue;
    sets.push(`${k} = ?`);
    vals.push(k === "media_paths" && Array.isArray(v) ? JSON.stringify(v) : v);
  }
  sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')");
  vals.push(Number(id));

  db.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
  return getJob(id);
}

export function deleteJob(id) {
  const db = getDb();
  const res = db.prepare("DELETE FROM jobs WHERE id = ?").run(Number(id));
  return res.changes > 0;
}

export function startRunRecord(jobId, logPath) {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      "INSERT INTO runs (job_id, started_at, result, step, log_path) VALUES (?, ?, 'running', 'starting', ?)"
    )
    .run(Number(jobId), now, logPath || null);
  return Number(res.lastInsertRowid);
}

export function updateRunStep(runId, step) {
  const db = getDb();
  db.prepare("UPDATE runs SET step = ? WHERE id = ?").run(String(step), Number(runId));
}

export function finishRunRecord(runId, { result, step, screenshot = null, htmlDump = null, message = null }) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE runs
     SET finished_at = ?, result = ?, step = ?, screenshot = ?, html_dump = ?, message = ?
     WHERE id = ?`
  ).run(now, result, step, screenshot, htmlDump, message, Number(runId));
}

export function listRunsForJob(jobId, limit = 10) {
  const db = getDb();
  return db
    .prepare("SELECT * FROM runs WHERE job_id = ? ORDER BY id DESC LIMIT ?")
    .all(Number(jobId), Number(limit));
}

export function listRecentRuns(limit = 25) {
  const db = getDb();
  return db.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT ?").all(Number(limit));
}

export function countPostedSince(pageKey, sinceIso) {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM jobs WHERE page_key = ? AND status = 'posted' AND updated_at >= ?"
    )
    .get(pageKey, sinceIso);
  return Number(row?.cnt || 0);
}

export function getLastPostedAt(pageKey) {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT updated_at FROM jobs WHERE page_key = ? AND status = 'posted' ORDER BY updated_at DESC LIMIT 1"
    )
    .get(pageKey);
  return row?.updated_at || null;
}

export function getStuckRunningJobs() {
  const db = getDb();
  return db.prepare("SELECT * FROM jobs WHERE status = 'running' ORDER BY id ASC").all().map(hydrateJobRow);
}

export function setSetting(key, value) {
  const db = getDb();
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(String(key), String(value ?? ""));
}

export function getSetting(key, defaultVal = "") {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(String(key));
  return row ? row.value : defaultVal;
}

export function getQueuePauseState() {
  const paused = getSetting("queue_paused", "0") === "1";
  const reason = getSetting("pause_reason", "");
  const pausedUntil = getSetting("paused_until", "");

  if (paused && pausedUntil) {
    const untilMs = Date.parse(pausedUntil);
    if (!Number.isNaN(untilMs) && Date.now() >= untilMs) {
      setQueuePauseState(false, "");
      return { paused: false, reason: "", paused_until: "" };
    }
  }
  return { paused, reason, paused_until: pausedUntil };
}

export function setQueuePauseState(paused, reason = "", pausedUntil = "") {
  setSetting("queue_paused", paused ? "1" : "0");
  setSetting("pause_reason", paused ? reason : "");
  setSetting("paused_until", paused ? pausedUntil : "");
}

export function getQueueStats() {
  const db = getDb();
  const rows = db.prepare("SELECT status, COUNT(*) AS count FROM jobs GROUP BY status").all();
  const counts = { pending: 0, running: 0, posted: 0, failed: 0, paused: 0, total: 0 };
  for (const r of rows) {
    counts[r.status] = Number(r.count);
    counts.total += Number(r.count);
  }
  return {
    counts,
    pause: getQueuePauseState(),
  };
}
