import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../config.js";
import { logger } from "../utils/logger.js";

async function sendTelegramAlert(text, screenshotPath = null) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) return false;

  try {
    if (screenshotPath && fs.existsSync(screenshotPath)) {
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("caption", text.slice(0, 1000));
      const buf = fs.readFileSync(screenshotPath);
      form.append("photo", new Blob([buf], { type: "image/png" }), path.basename(screenshotPath));

      const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: "POST",
        body: form,
      });
      if (resp.ok) return true;
    }

    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
    return resp.ok;
  } catch (err) {
    logger.warn({ err: err.message }, "Telegram alert delivery failed");
    return false;
  }
}

async function sendDiscordAlert(text, screenshotPath = null) {
  const webhookUrl = (process.env.DISCORD_WEBHOOK_URL || "").trim();
  if (!webhookUrl) return false;

  try {
    if (screenshotPath && fs.existsSync(screenshotPath)) {
      const form = new FormData();
      form.append("payload_json", JSON.stringify({ content: text.slice(0, 1950) }));
      const buf = fs.readFileSync(screenshotPath);
      form.append("files[0]", new Blob([buf], { type: "image/png" }), path.basename(screenshotPath));
      const resp = await fetch(webhookUrl, { method: "POST", body: form });
      if (resp.ok) return true;
    }

    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text.slice(0, 1950) }),
    });
    return resp.ok;
  } catch (err) {
    logger.warn({ err: err.message }, "Discord webhook alert delivery failed");
    return false;
  }
}

export async function notifyEvent(kind, { job = null, title, message, postUrl = "", screenshot = null }) {
  const cfg = loadConfig();
  if (kind === "success" && cfg.notify?.on_success === false) return;
  if (kind === "failure" && cfg.notify?.on_failure === false) return;
  if (kind === "checkpoint" && cfg.notify?.on_checkpoint === false) return;

  const prefix =
    kind === "success" ? "[FB-POSTER SUCCESS]" : kind === "checkpoint" ? "[FB-POSTER ACTION REQUIRED]" : "[FB-POSTER FAILURE]";

  const lines = [`${prefix} ${title}`];
  if (job) lines.push(`Job #${job.id} (${job.type} -> ${job.page_key})`);
  if (message) lines.push(message);
  if (postUrl) lines.push(`URL: ${postUrl}`);

  const fullText = lines.join("\n");
  await Promise.allSettled([
    sendTelegramAlert(fullText, screenshot),
    sendDiscordAlert(fullText, screenshot),
  ]);
}
