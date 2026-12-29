/**
 * Time-zone aware scheduler (Luxon) & posting window calculator (Features E1–E7).
 * Computes posting windows in US Eastern (`America/New_York`, or configured timezone)
 * even when the host machine runs in Sri Lanka (`Asia/Colombo`).
 */

import { DateTime } from "luxon";
import cron from "node-cron";
import { getPageConfig, loadConfig } from "./config.js";
import {
  countPostedSince,
  findNextDueJob,
  getLastPostedAt,
  getQueuePauseState,
  listJobs,
} from "./db.js";
import { logger } from "./utils/logger.js";
import { randomInt } from "./utils/sleep.js";

/**
 * Find the next available posting window slot for `pageKey` in the configured timezone,
 * avoiding collisions with already-queued pending jobs and adding optional random jitter (Features E2, E3, E5, E6).
 */
export function computeNextWindowSlotUtc(pageKey = "main", { applyJitter = true } = {}) {
  const cfg = loadConfig();
  const tz = cfg.timezone || "America/New_York";
  const pageCfg = getPageConfig(pageKey, cfg);
  const windows = Array.isArray(pageCfg.windows) && pageCfg.windows.length > 0
    ? pageCfg.windows
    : ["09:00", "13:00", "18:00"];
  const jitterMax = applyJitter ? Number(cfg.limits?.jitter_minutes) || 0 : 0;
  const minGapMin = Number(cfg.limits?.min_gap_minutes) || 60;

  const pending = listJobs({ status: "pending", pageKey, limit: 200 });
  const reservedMs = pending
    .map((j) => Date.parse(j.scheduled_at))
    .filter((ms) => !Number.isNaN(ms));

  const nowZoned = DateTime.now().setZone(tz);

  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const dayBase = nowZoned.plus({ days: dayOffset }).startOf("day");
    for (const win of windows) {
      const [hhStr, mmStr] = String(win).split(":");
      let candidate = dayBase.set({
        hour: Number(hhStr) || 9,
        minute: Number(mmStr) || 0,
        second: 0,
        millisecond: 0,
      });

      if (candidate <= nowZoned.plus({ minutes: 5 })) {
        continue;
      }

      if (jitterMax > 0) {
        candidate = candidate.plus({ minutes: randomInt(-jitterMax, jitterMax) });
        if (candidate <= nowZoned.plus({ minutes: 3 })) {
          candidate = nowZoned.plus({ minutes: randomInt(4, 12) });
        }
      }

      const candMs = candidate.toMillis();
      const collision = reservedMs.some((ms) => Math.abs(ms - candMs) < minGapMin * 60000);
      if (!collision) {
        return candidate.toUTC().toISO();
      }
    }
  }

  return nowZoned.plus({ hours: 2 }).toUTC().toISO();
}

/**
 * Check daily, hourly, and minimum-gap posting limits for `pageKey` (Feature E4).
 */
export function checkPostingLimitsAllowed(pageKey) {
  const cfg = loadConfig();
  const tz = cfg.timezone || "America/New_York";
  const maxDay = Number(cfg.limits?.max_posts_per_day) || 6;
  const maxHour = Number(cfg.limits?.max_posts_per_hour) || 2;
  const minGapMin = Number(cfg.limits?.min_gap_minutes) || 60;

  const startOfLocalDayUtc = DateTime.now().setZone(tz).startOf("day").toUTC().toISO();
  const oneHourAgoUtc = DateTime.now().minus({ hours: 1 }).toUTC().toISO();

  const postedToday = countPostedSince(pageKey, startOfLocalDayUtc);
  if (postedToday >= maxDay) {
    return {
      allowed: false,
      reason: `Daily limit reached for '${pageKey}' (${postedToday}/${maxDay} today in ${tz}).`,
    };
  }

  const postedLastHour = countPostedSince(pageKey, oneHourAgoUtc);
  if (postedLastHour >= maxHour) {
    return {
      allowed: false,
      reason: `Hourly limit reached for '${pageKey}' (${postedLastHour}/${maxHour} in last 60m).`,
    };
  }

  const lastPostedIso = getLastPostedAt(pageKey);
  if (lastPostedIso && minGapMin > 0) {
    const elapsedMin = (Date.now() - Date.parse(lastPostedIso)) / 60000;
    if (elapsedMin < minGapMin) {
      return {
        allowed: false,
        reason: `Minimum gap (${minGapMin}m) active for '${pageKey}' (${Math.round(elapsedMin)}m since last post).`,
      };
    }
  }

  return { allowed: true, reason: "" };
}

/**
 * Start recurring minute-by-minute cron scheduler.
 */
export function startScheduler(runJobFn) {
  let ticking = false;

  const tick = async () => {
    if (ticking) return;
    ticking = true;
    try {
      const pauseState = getQueuePauseState();
      if (pauseState.paused) {
        return;
      }

      const dueJob = findNextDueJob(new Date().toISOString());
      if (!dueJob) return;

      const limitCheck = checkPostingLimitsAllowed(dueJob.page_key);
      if (!limitCheck.allowed) {
        logger.debug({ jobId: dueJob.id, reason: limitCheck.reason }, "Deferring due job due to rate limits");
        return;
      }

      await runJobFn(dueJob.id);
    } catch (err) {
      logger.error({ err: err.message }, "Scheduler tick error");
    } finally {
      ticking = false;
    }
  };

  const task = cron.schedule("* * * * *", tick);
  logger.info({ timezone: loadConfig().timezone }, "Scheduler started (checking due jobs every 60s)");

  // Also trigger an initial check shortly after boot
  setTimeout(tick, 2500);

  return {
    stop: () => task.stop(),
    tickNow: tick,
  };
}
