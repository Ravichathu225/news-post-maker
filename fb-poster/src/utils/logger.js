import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pino from "pino";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..", "..");
export const LOGS_DIR = path.join(ROOT_DIR, "logs");

fs.mkdirSync(LOGS_DIR, { recursive: true });

function todayLogFile() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return path.join(LOGS_DIR, `fb-poster-${yyyy}-${mm}-${dd}.log`);
}

function pruneOldLogs(maxDays = 14) {
  try {
    const cutoff = Date.now() - maxDays * 86400 * 1000;
    for (const name of fs.readdirSync(LOGS_DIR)) {
      const full = path.join(LOGS_DIR, name);
      const st = fs.statSync(full);
      if (st.isFile() && st.mtimeMs < cutoff) {
        fs.unlinkSync(full);
      }
    }
  } catch {}
}

pruneOldLogs();

const fileDest = pino.destination({ dest: todayLogFile(), append: true, sync: true });

export const logger = pino(
  {
    level: process.env.LOG_LEVEL || "info",
    timestamp: pino.stdTimeFunctions.isoTime,
  },
  pino.multistream([
    { stream: fileDest },
    { stream: process.stderr },
  ])
);

export function createRunStepLogger(jobId, runId) {
  const runLogPath = path.join(LOGS_DIR, `job-${jobId}-run-${runId}.log`);
  const steps = [];

  function step(stepName, details = {}) {
    const entry = {
      ts: new Date().toISOString(),
      jobId,
      runId,
      step: stepName,
      ...details,
    };
    steps.push(entry);
    try {
      fs.appendFileSync(runLogPath, JSON.stringify(entry) + "\n", "utf-8");
    } catch {}
    logger.info(entry, `[Job #${jobId}] ${stepName}`);
    return stepName;
  }

  return {
    runLogPath,
    steps,
    step,
  };
}
