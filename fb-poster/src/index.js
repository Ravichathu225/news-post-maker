/**
 * fb-poster background service entry point (`npm start`).
 * Recovers interrupted jobs, starts the `content/inbox/` watcher, and runs the US-timezone cron scheduler
 * with graceful SIGINT / SIGTERM shutdown (Feature G6).
 */

import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "./config.js";
import { startInboxWatcher } from "./content/watcher.js";
import { recoverInterruptedJobs, runJobById, waitForActiveJobToFinish } from "./jobRunner.js";
import { startScheduler } from "./scheduler.js";
import { logger } from "./utils/logger.js";

const PID_FILE = path.join(ROOT_DIR, "data", "worker.pid");

async function boot() {
  fs.mkdirSync(path.dirname(PID_FILE), { recursive: true });
  fs.writeFileSync(PID_FILE, String(process.pid), "utf-8");

  const recovered = recoverInterruptedJobs();
  logger.info({ pid: process.pid, recoveredJobs: recovered }, "fb-poster daemon starting");

  const watcher = startInboxWatcher();
  const scheduler = startScheduler(async (jobId) => {
    try {
      await runJobById(jobId);
    } catch (err) {
      logger.error({ jobId, err: err.message }, "Scheduled job run failed");
    }
  });

  let shuttingDown = false;
  const shutdown = async (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ sig }, "Graceful shutdown requested — stopping scheduler & waiting for active job...");
    scheduler.stop();
    if (watcher) {
      try {
        await watcher.close();
      } catch {}
    }
    await waitForActiveJobToFinish();
    try {
      if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
    } catch {}
    logger.info("fb-poster daemon stopped cleanly");
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

boot().catch((err) => {
  logger.fatal({ err: err.message }, "fb-poster daemon failed to start");
  process.exit(1);
});
