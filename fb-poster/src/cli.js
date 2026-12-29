#!/usr/bin/env node
/**
 * fb-poster CLI (Feature J1):
 *   node src/cli.js add --file <path> [--caption "..."] [--type reel|photo|video|text|link] [--page main] [--at ISO] [--next-slot] [--native-schedule]
 *   node src/cli.js import-csv <posts.csv>
 *   node src/cli.js list [--status pending|posted|failed|paused] [--json]
 *   node src/cli.js stats [--json]
 *   node src/cli.js run-now [jobId] [--dry-run] [--approve] [--json]
 *   node src/cli.js retry <jobId> [--json]
 *   node src/cli.js delete <jobId> [--json]
 *   node src/cli.js pause [reason]
 *   node src/cli.js resume
 *   node src/cli.js login [pageKey]
 *   node src/cli.js health-check [pageKey]
 */

import fs from "node:fs";
import path from "node:path";
import { openManualLoginBrowser, runSelectorHealthCheck } from "./browser/session.js";
import { formatJobCaption } from "./content/caption.js";
import { inferPostTypeFromFiles, validateJobInput } from "./content/validate.js";
import { importCsvJobs } from "./content/watcher.js";
import {
  deleteJob,
  enqueueJob,
  findNextDueJob,
  getJob,
  getQueueStats,
  listJobs,
  listRecentRuns,
  setQueuePauseState,
  updateJob,
} from "./db.js";
import { runJobById } from "./jobRunner.js";
import { computeNextWindowSlotUtc } from "./scheduler.js";
import { computeContentHash } from "./utils/hash.js";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        if (flags[key] !== undefined) {
          flags[key] = Array.isArray(flags[key]) ? [...flags[key], next] : [flags[key], next];
        } else {
          flags[key] = next;
        }
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function out(obj, asJson) {
  if (asJson) {
    process.stdout.write(JSON.stringify(obj) + "\n");
  } else if (typeof obj === "string") {
    console.log(obj);
  } else {
    console.log(JSON.stringify(obj, null, 2));
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = (positional[0] || "help").toLowerCase();
  const asJson = Boolean(flags.json);

  if (cmd === "add") {
    const rawFiles = flags.file
      ? (Array.isArray(flags.file) ? flags.file : [flags.file]).map((f) => path.resolve(f))
      : [];
    const pageKey = typeof flags.page === "string" ? flags.page : "main";
    let rawCaption = typeof flags.caption === "string" ? flags.caption : "";
    if (!rawCaption && typeof flags["caption-file"] === "string") {
      rawCaption = fs.readFileSync(path.resolve(flags["caption-file"]), "utf-8");
    }

    const type = typeof flags.type === "string" ? flags.type : inferPostTypeFromFiles(rawFiles, "auto");
    const linkUrl = typeof flags.link === "string" ? flags.link : "";
    const firstComment = typeof flags["first-comment"] === "string" ? flags["first-comment"] : "";
    const caption = formatJobCaption({ rawCaption, pageKey, type });

    validateJobInput({ type, mediaPaths: rawFiles, caption, linkUrl });

    let scheduledAt;
    if (typeof flags.at === "string") {
      scheduledAt = new Date(flags.at).toISOString();
    } else if (flags["next-slot"]) {
      scheduledAt = computeNextWindowSlotUtc(pageKey, { applyJitter: !flags["no-jitter"] });
    } else {
      scheduledAt = new Date().toISOString();
    }

    const contentHash = computeContentHash({
      pageKey,
      type,
      mediaPaths: rawFiles,
      caption,
      linkUrl,
    });

    const job = enqueueJob({
      pageKey,
      type,
      mediaPaths: rawFiles,
      caption,
      firstComment,
      linkUrl,
      scheduledAt,
      nativeFbSchedule: Boolean(flags["native-schedule"]),
      priority: Number(flags.priority) || 0,
      contentHash,
      allowDuplicate: Boolean(flags["allow-duplicate"]),
    });

    out({ ok: true, job }, asJson);
    return;
  }

  if (cmd === "import-csv") {
    const csvPath = positional[1] || flags.csv;
    if (!csvPath) throw new Error("Usage: node src/cli.js import-csv <posts.csv>");
    const res = importCsvJobs(csvPath);
    out({ ok: true, ...res }, asJson);
    return;
  }

  if (cmd === "list") {
    const status = typeof flags.status === "string" ? flags.status : null;
    const pageKey = typeof flags.page === "string" ? flags.page : null;
    const jobs = listJobs({ status, pageKey, limit: Number(flags.limit) || 100 });
    const stats = getQueueStats();
    if (asJson) {
      out({ ok: true, stats, jobs, recent_runs: listRecentRuns(15) }, true);
    } else {
      console.log(`Queue pause: ${stats.pause.paused ? `PAUSED (${stats.pause.reason})` : "ACTIVE"}`);
      console.log("Counts:", stats.counts);
      for (const j of jobs) {
        console.log(
          `#${j.id} [${j.status.toUpperCase()}] (${j.type} -> ${j.page_key}) sched=${j.scheduled_at} attempts=${j.attempts} ${
            j.post_url ? "url=" + j.post_url : ""
          }`
        );
      }
    }
    return;
  }

  if (cmd === "stats") {
    out({ ok: true, ...getQueueStats(), next_slot: computeNextWindowSlotUtc("main", { applyJitter: false }) }, asJson);
    return;
  }

  if (cmd === "run-now") {
    let targetId = positional[1] ? Number(positional[1]) : null;
    if (!targetId) {
      const due = findNextDueJob(new Date(Date.now() + 365 * 86400 * 1000).toISOString());
      if (!due) {
        out({ ok: false, error: "No pending jobs in the queue." }, asJson);
        return;
      }
      targetId = due.id;
    }

    const modeOverrides = {};
    if (flags["dry-run"]) modeOverrides.dry_run = true;
    if (flags.approve) modeOverrides.require_approval = true;

    const res = await runJobById(targetId, { modeOverrides });
    out({ ok: true, ...res }, asJson);
    return;
  }

  if (cmd === "retry") {
    const id = Number(positional[1]);
    if (!id) throw new Error("Usage: node src/cli.js retry <jobId>");
    const job = getJob(id);
    if (!job) throw new Error(`Job #${id} not found.`);
    const updated = updateJob(id, {
      status: "pending",
      attempts: 0,
      scheduled_at: new Date().toISOString(),
      error: null,
    });
    out({ ok: true, job: updated }, asJson);
    return;
  }

  if (cmd === "delete") {
    const id = Number(positional[1]);
    if (!id) throw new Error("Usage: node src/cli.js delete <jobId>");
    const deleted = deleteJob(id);
    out({ ok: deleted, id }, asJson);
    return;
  }

  if (cmd === "pause") {
    const reason = positional.slice(1).join(" ") || "Paused manually via CLI";
    setQueuePauseState(true, reason);
    out({ ok: true, paused: true, reason }, asJson);
    return;
  }

  if (cmd === "resume") {
    setQueuePauseState(false, "");
    out({ ok: true, paused: false }, asJson);
    return;
  }

  if (cmd === "login") {
    const pageKey = positional[1] || "main";
    const res = await openManualLoginBrowser(pageKey);
    out(res, asJson);
    return;
  }

  if (cmd === "health-check") {
    const pageKey = positional[1] || "main";
    const report = await runSelectorHealthCheck(pageKey);
    out({ ok: report.errors.length === 0, report }, asJson);
    return;
  }

  console.log(`fb-poster CLI commands:
  node src/cli.js login [pageKey]
  node src/cli.js add --file <path> --caption "Text" [--type reel|photo|video|text|link] [--next-slot] [--at ISO] [--native-schedule]
  node src/cli.js import-csv <posts.csv>
  node src/cli.js list [--status pending|posted|failed|paused] [--json]
  node src/cli.js run-now [jobId] [--dry-run] [--approve]
  node src/cli.js retry <jobId>
  node src/cli.js delete <jobId>
  node src/cli.js pause [reason]
  node src/cli.js resume
  node src/cli.js health-check [pageKey]`);
}

main().catch((err) => {
  if (process.argv.includes("--json")) {
    process.stdout.write(JSON.stringify({ ok: false, code: err.code || "ERR", error: err.message }) + "\n");
    process.exit(0);
  }
  console.error("Error:", err.message);
  process.exit(1);
});
