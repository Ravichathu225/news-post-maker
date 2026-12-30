/**
 * Persistent Chrome / Edge launcher over local CDP with fixed en-US locale,
 * realistic viewport, and hung-process watchdog cleanup (Features A1, G5, H3, H5).
 */

import { execFileSync, execSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { loadConfig } from "../config.js";
import { sleep } from "../utils/sleep.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_DIR = path.resolve(__dirname, "..", "..", "..");

function findDownloadedChromeInDir(dirPath) {
  try {
    if (!dirPath || !fs.existsSync(dirPath)) return "";
    const binNames = process.platform === "win32" ? new Set(["chrome.exe"]) : new Set(["chrome", "chromium"]);
    const stack = [dirPath];
    while (stack.length > 0) {
      const cur = stack.pop();
      const entries = fs.readdirSync(cur, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) stack.push(full);
        else if (ent.isFile() && binNames.has(ent.name)) return full;
      }
    }
  } catch {}
  return "";
}

export function findBrowserExecutable(channel = "chrome") {
  for (const envKey of ["CHROME_PATH", "PUPPETEER_EXECUTABLE_PATH", "GOOGLE_CHROME_BIN"]) {
    const val = (process.env[envKey] || "").trim();
    if (val && fs.existsSync(val)) return val;
  }

  if (process.platform === "win32") {
    const pf = process.env["ProgramFiles"] || "C:\\Program Files";
    const pfx86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localApp = process.env["LOCALAPPDATA"] || "";

    const chromePaths = [
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
      localApp ? path.join(localApp, "Google", "Chrome", "Application", "chrome.exe") : "",
    ].filter(Boolean);

    const edgePaths = [
      path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      localApp ? path.join(localApp, "Microsoft", "Edge", "Application", "msedge.exe") : "",
    ].filter(Boolean);

    const ordered = channel === "msedge" ? [...edgePaths, ...chromePaths] : [...chromePaths, ...edgePaths];
    for (const p of ordered) {
      if (fs.existsSync(p)) return p;
    }
  } else if (process.platform === "darwin") {
    for (const p of [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ]) {
      if (fs.existsSync(p)) return p;
    }
  } else {
    const linuxChrome = [
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/opt/google/chrome/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
    ];
    const linuxEdge = ["/usr/bin/microsoft-edge-stable", "/usr/bin/microsoft-edge"];
    const ordered = channel === "msedge" ? [...linuxEdge, ...linuxChrome] : [...linuxChrome, ...linuxEdge];
    for (const p of ordered) {
      if (fs.existsSync(p)) return p;
    }
    for (const cmd of ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"]) {
      try {
        const found = execFileSync("which", [cmd], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        if (found && fs.existsSync(found)) return found;
      } catch {}
    }
  }

  const localDl =
    findDownloadedChromeInDir(path.join(WORKSPACE_DIR, "news-post-maker", ".chrome")) ||
    findDownloadedChromeInDir(path.join(os.homedir(), ".cache", "puppeteer"));
  if (localDl) return localDl;

  throw new Error("Could not find Chrome/Chromium on this machine. Run ./setup.sh to install Google Chrome.");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 9344;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

export async function isCdpAlive(port) {
  if (!port) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const resp = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: ctrl.signal });
    clearTimeout(timer);
    return resp.ok;
  } catch {
    return false;
  }
}

function readSessionMeta(profileDir) {
  try {
    const f = path.join(profileDir, ".cdp_session.json");
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf-8"));
  } catch {}
  return null;
}

export async function launchOrConnectBrowser({ profileDir, forceHeadful = false }) {
  const cfg = loadConfig();
  const channel = cfg.browser?.channel || "chrome";
  const hasDisplay = process.platform !== "linux" || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const headless = !hasDisplay ? true : forceHeadful ? false : Boolean(cfg.browser?.headless);
  const vp = cfg.browser?.viewport || { width: 1366, height: 900 };
  const locale = cfg.browser?.locale || "en-US";

  fs.mkdirSync(profileDir, { recursive: true });
  const sessionFile = path.join(profileDir, ".cdp_session.json");
  const prev = readSessionMeta(profileDir);

  if (prev && prev.port && (await isCdpAlive(prev.port))) {
    const sameMode = prev.channel === channel && Boolean(prev.headless) === headless;
    const existing = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${prev.port}`,
      defaultViewport: null,
    });
    if (sameMode) {
      return { browser: existing, reused: true, pid: prev.pid || null };
    }
    try {
      await existing.close();
    } catch {}
    await sleep(700);
  }

  const exePath = findBrowserExecutable(channel);
  const port = await getFreePort();

  const args = [
    `--user-data-dir=${profileDir}`,
    "--remote-debugging-address=127.0.0.1",
    `--remote-debugging-port=${port}`,
    `--lang=${locale}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-notifications",
    "--disable-blink-features=AutomationControlled",
    `--window-size=${vp.width},${vp.height}`,
  ];
  if (process.platform === "linux") {
    args.push("--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu");
  }
  if (headless) {
    args.push("--headless=new");
  }
  args.push("about:blank");

  const child = spawn(exePath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: headless,
  });
  child.unref();

  let ready = false;
  for (let i = 0; i < 48; i++) {
    await sleep(250);
    if (await isCdpAlive(port)) {
      ready = true;
      break;
    }
  }
  if (!ready) {
    throw new Error(`Timed out waiting for Chrome CDP port ${port} on profile ${profileDir}`);
  }

  fs.writeFileSync(
    sessionFile,
    JSON.stringify({ port, channel, headless, pid: child.pid }, null, 2),
    "utf-8"
  );

  const browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${port}`,
    defaultViewport: null,
  });
  return { browser, reused: false, pid: child.pid };
}

export async function preparePage(browser) {
  const cfg = loadConfig();
  const locale = cfg.browser?.locale || "en-US";
  const page = await browser.newPage();
  await page.setExtraHTTPHeaders({
    "Accept-Language": `${locale},en;q=0.9`,
  });
  return page;
}

export async function openSettledPage(browser, targetUrl, settleMs = 2400) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    let page = null;
    try {
      page = await preparePage(browser);
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await sleep(settleMs);
      await page.evaluate(() => document.readyState);
      try {
        await page.bringToFront();
      } catch {}
      try {
        const all = await browser.pages();
        for (const p of all) {
          if (p !== page && p.url() === "about:blank") {
            await p.close().catch(() => {});
          }
        }
      } catch {}
      return page;
    } catch (err) {
      lastErr = err;
      if (page) {
        try {
          await page.close();
        } catch {}
      }
      const msg = String((err && err.message) || err || "");
      if (!/detached Frame|Execution context was destroyed|Navigating frame|Target closed/i.test(msg) && attempt >= 1) {
        throw err;
      }
      await sleep(800);
    }
  }
  throw lastErr || new Error(`Could not open ${targetUrl}`);
}

export async function releaseBrowser(browser, { keepOpen = false } = {}) {
  if (!browser) return;
  try {
    if (keepOpen) {
      browser.disconnect();
    } else {
      await browser.close();
    }
  } catch {}
}

/**
 * Watchdog cleanup: close or force-terminate hung Chrome PID associated with a profile (Feature G5).
 */
export async function forceKillProfileBrowser(profileDir) {
  const prev = readSessionMeta(profileDir);
  if (!prev) return;

  if (prev.port && (await isCdpAlive(prev.port))) {
    try {
      const b = await puppeteer.connect({ browserURL: `http://127.0.0.1:${prev.port}` });
      await b.close();
      await sleep(500);
      return;
    } catch {}
  }

  if (prev.pid) {
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /PID ${Number(prev.pid)} /T /F`, { stdio: "ignore" });
      } else {
        process.kill(Number(prev.pid), "SIGKILL");
      }
    } catch {}
  }
}
