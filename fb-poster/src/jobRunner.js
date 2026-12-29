/**
 * Sequential Job Runner with watchdog timeout, exponential backoff retries,
 * crash-recovery idempotency flag, file archiving to `content/done/`, and alerts (Features G1–G6, K3).
 */

import fs from "node:fs";
import path from "node:path";
import { forceKillProfileBrowser } from "./browser/launch.js";
import { getPageConfig, loadConfig, resolveFromRoot } from "./config.js";
import { validateJobInput } from "./content/validate.js";
import {
  finishRunRecord,
  getJob,
  getStuckRunningJobs,
  setQueuePauseState,
  startRunRecord,
  updateJob,
  updateRunStep,
} from "./db.js";
import { notifyEvent } from "./notify/notifier.js";
import { GraphApiPublisher } from "./publishers/GraphApiPublisher.js";
import { PuppeteerPublisher } from "./publishers/PuppeteerPublisher.js";
import { createRunStepLogger, logger } from "./utils/logger.js";

let _activeJobPromise = null;
const _needsIdempotencyIds = new Set();

/**
 * On startup, move any interrupted `running` jobs back to `pending` and mark them
 * so the runner checks the Facebook Page for duplicates before re-uploading (Feature G2).
 */
export function recoverInterruptedJobs() {
  const stuck = getStuckRunningJobs();
  for (const job of stuck) {
    _needsIdempotencyIds.add(job.id);
    updateJob(job.id, {
      status: "pending",
      error: "Recovered after interrupted process; will verify idempotency on Page before retrying.",
    });
    logger.warn({ jobId: job.id }, "Recovered stuck running job -> marked for idempotency check");
  }
  return stuck.length;
}

function createPublisher(config) {
  if (config.mode?.publisher === "graph_api") {
    return new GraphApiPublisher(config);
  }
  return new PuppeteerPublisher(config);
}

function archiveReadyFilesToDone(mediaPaths = [], config) {
  const readyDir = resolveFromRoot(config.watcher?.ready_dir || "./content/ready");
  const doneDir = resolveFromRoot(config.watcher?.done_dir || "./content/done");
  fs.mkdirSync(doneDir, { recursive: true });

  const newPaths = [];
  for (const p of mediaPaths) {
    const abs = path.resolve(p);
    if (abs.startsWith(readyDir) && fs.existsSync(abs)) {
      const dest = path.join(doneDir, path.basename(abs));
      try {
        fs.renameSync(abs, dest);
        newPaths.push(dest);
        continue;
      } catch {}
    }
    newPaths.push(p);
  }
  return newPaths;
}

export function isRunnerBusy() {
  return _activeJobPromise !== null;
}

export async function waitForActiveJobToFinish() {
  if (_activeJobPromise) {
    try {
      await _activeJobPromise;
    } catch {}
  }
}

export async function runJobById(jobId, { modeOverrides = {} } = {}) {
  if (_activeJobPromise) {
    throw new Error("Another job is already running (sequential single-browser lock active).");
  }

  const exec = async () => {
    const baseCfg = loadConfig();
    const config = {
      ...baseCfg,
      mode: { ...baseCfg.mode, ...modeOverrides },
    };

    const job = getJob(jobId);
    if (!job) {
      throw new Error(`Job #${jobId} does not exist.`);
    }

    // Pre-flight validation (Feature B6)
    validateJobInput({
      type: job.type,
      mediaPaths: job.media_paths,
      caption: job.caption,
      linkUrl: job.link_url,
    });

    const attemptNum = (Number(job.attempts) || 0) + 1;
    const checkIdempotency = attemptNum > 1 || _needsIdempotencyIds.has(job.id);
    _needsIdempotencyIds.delete(job.id);

    updateJob(job.id, { status: "running", attempts: attemptNum, error: null });

    const tempRunId = startRunRecord(job.id, null);
    const stepLogger = createRunStepLogger(job.id, tempRunId);
    let lastStep = "validated";

    const onStep = (stepName, meta = {}) => {
      lastStep = stepLogger.step(stepName, meta);
      updateRunStep(tempRunId, lastStep);
    };

    onStep("job_started", { attempt: attemptNum, type: job.type, page: job.page_key });

    const publisher = createPublisher(config);
    const watchdogMs = ((Number(config.browser?.upload_timeout_sec) || 240) + 120) * 1000;
    let watchdogTimer = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        watchdogTimer = setTimeout(async () => {
          try {
            const pageCfg = getPageConfig(job.page_key, config);
            await forceKillProfileBrowser(pageCfg.resolved_profile_dir);
          } catch {}
          const err = new Error(`Watchdog killed hung job after ${Math.round(watchdogMs / 1000)}s`);
          err.code = "WATCHDOG_TIMEOUT";
          reject(err);
        }, watchdogMs);
      });

      const outcome = await Promise.race([
        publisher.publish(job, { onStep, checkIdempotency }),
        timeoutPromise,
      ]);

      clearTimeout(watchdogTimer);

      if (outcome.result === "dry_run") {
        // Restore pending state on dry-run so the real job can still be posted later
        updateJob(job.id, { status: "pending", attempts: Math.max(0, attemptNum - 1) });
        finishRunRecord(tempRunId, {
          result: "dry_run",
          step: lastStep,
          screenshot: outcome.screenshot || null,
          message: outcome.message,
        });
        return { job: getJob(job.id), outcome };
      }

      if (outcome.result === "awaiting_approval") {
        updateJob(job.id, {
          status: "paused",
          error: "Awaiting manual Post click in open Chrome window.",
        });
        finishRunRecord(tempRunId, {
          result: "awaiting_approval",
          step: lastStep,
          screenshot: outcome.screenshot || null,
          message: outcome.message,
        });
        return { job: getJob(job.id), outcome };
      }

      const archivedPaths = archiveReadyFilesToDone(job.media_paths, config);
      const updated = updateJob(job.id, {
        status: "posted",
        post_url: outcome.postUrl || null,
        media_paths: archivedPaths,
        error: null,
      });

      finishRunRecord(tempRunId, {
        result: "success",
        step: "posted",
        message: outcome.message,
      });

      await notifyEvent("success", {
        job: updated,
        title: "Facebook post published!",
        message: outcome.message,
        postUrl: outcome.postUrl || "",
      });

      return { job: updated, outcome };
    } catch (err) {
      if (watchdogTimer) clearTimeout(watchdogTimer);

      const code = err.code || "ERROR";
      const errMsg = `${code}: ${err.message}`;

      finishRunRecord(tempRunId, {
        result: "fail",
        step: lastStep,
        screenshot: err.screenshot || null,
        htmlDump: err.htmlDump || null,
        message: errMsg,
      });

      // Security checkpoint or logged-out session -> pause entire queue immediately!
      if (code === "CHECKPOINT_DETECTED" || code === "LOGIN_REQUIRED") {
        setQueuePauseState(true, err.message);
        const pausedJob = updateJob(job.id, { status: "paused", error: errMsg });
        await notifyEvent("checkpoint", {
          job: pausedJob,
          title: code === "CHECKPOINT_DETECTED" ? "Checkpoint / Verification Required" : "Manual Login Needed",
          message: err.message,
          screenshot: err.screenshot || null,
        });
        throw err;
      }

      // 24-hour rate block -> pause queue for 24h
      if (code === "RATE_LIMITED_24H") {
        const untilIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        setQueuePauseState(true, err.message, untilIso);
        const pausedJob = updateJob(job.id, { status: "paused", error: errMsg });
        await notifyEvent("checkpoint", {
          job: pausedJob,
          title: "Facebook Rate Block — Paused Queue 24h",
          message: err.message,
          screenshot: err.screenshot || null,
        });
        throw err;
      }

      // Exponential backoff retry or permanent failure (Feature G1)
      const maxAttempts = Number(config.retries?.max_attempts) || 3;
      const backoffs = Array.isArray(config.retries?.backoff_minutes)
        ? config.retries.backoff_minutes
        : [2, 10, 30];

      if (attemptNum < maxAttempts && code !== "MEDIA_REJECTED") {
        const delayMin = Number(backoffs[Math.min(attemptNum - 1, backoffs.length - 1)]) || 5;
        const nextTryIso = new Date(Date.now() + delayMin * 60000).toISOString();
        _needsIdempotencyIds.add(job.id);
        const retried = updateJob(job.id, {
          status: "pending",
          scheduled_at: nextTryIso,
          error: `Attempt ${attemptNum}/${maxAttempts} failed (${errMsg}). Retrying at ${nextTryIso}.`,
        });
        logger.warn({ jobId: job.id, attemptNum, nextTryIso, errMsg }, "Job scheduled for backoff retry");
        return { job: retried, error: errMsg, retrying: true };
      }

      const failedJob = updateJob(job.id, { status: "failed", error: errMsg });
      await notifyEvent("failure", {
        job: failedJob,
        title: `Job #${job.id} Failed After ${attemptNum} Attempt(s)`,
        message: errMsg,
        screenshot: err.screenshot || null,
      });
      throw err;
    }
  };

  _activeJobPromise = exec();
  try {
    return await _activeJobPromise;
  } finally {
    _activeJobPromise = null;
  }
}
