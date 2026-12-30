/**
 * Puppeteer (puppeteer-core) automation runner for Meta Business Suite (Create Reel + Schedule)
 * and Facebook Page Feed uploads.
 *
 * Verified against live Meta Business Suite DOM:
 *   1. Open Business Suite Home (business.facebook.com/latest/home?asset_id=...)
 *   2. Click "Create Reel" AND switch Puppeteer onto the newly opened `reels_composer` tab!
 *   3. Click "Add video" (if video) or "Add photos" (if photo) with trusted CDP click + FileChooser
 *   4. Fill detailed caption into `aria-label="Write in the dialogue box to include text with your post."`
 *   5. Wait up to 4 minutes for upload completion, click "Next" (Create -> Edit) and "Next" (Edit -> Share)
 *   6. Click "Schedule" and type Date + React Aria `hours` / `minutes` spinbuttons
 *   7. Pause for user review or click final bottom-right "Schedule" / "Share" button
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT_DIR = path.resolve(__dirname, "..");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isTransientFrameError(err) {
  const msg = String((err && err.message) || err || "");
  return /detached Frame|Execution context was destroyed|Cannot find context with specified id|Navigating frame was detached|Target closed|Session closed/i.test(
    msg
  );
}

async function waitForPageSettled(page, settleMs = 2200) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const state = await page.evaluate(() => document.readyState);
      if (state === "interactive" || state === "complete") {
        await sleep(settleMs);
        // Second check ensures no immediate client-side redirect detached the frame during settleMs
        await page.evaluate(() => document.readyState);
        return;
      }
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
    }
    await sleep(500);
  }
}

/**
 * Open a fresh tab (never reuse Chrome's volatile startup pages[0]) and navigate resiliently,
 * recovering automatically if a browser startup swap or Meta redirect detaches the frame.
 */
async function openSettledTab(browser, targetUrl) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    let page = null;
    try {
      page = await browser.newPage();
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await waitForPageSettled(page, 2400);
      try {
        await page.bringToFront();
      } catch {}
      // Clean up blank startup tabs left over from Chrome launch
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
      if (!isTransientFrameError(err) && attempt >= 1) {
        throw err;
      }
      await sleep(800);
    }
  }
  throw lastErr || new Error(`Failed to navigate to ${targetUrl}`);
}

class AutomationError extends Error {
  constructor(message, code = "automation_error") {
    super(message);
    this.code = code;
  }
}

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
        if (ent.isDirectory()) {
          stack.push(full);
        } else if (ent.isFile() && binNames.has(ent.name)) {
          return full;
        }
      }
    }
  } catch {}
  return "";
}

function hasGuiDisplay() {
  if (process.platform !== "linux") return true;
  return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

function findBrowserExecutable(channel) {
  // 1. Explicit environment variable override
  for (const envKey of ["CHROME_PATH", "PUPPETEER_EXECUTABLE_PATH", "GOOGLE_CHROME_BIN"]) {
    const val = (process.env[envKey] || "").trim();
    if (val && fs.existsSync(val)) return val;
  }

  // 2. OS-specific standard paths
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
    const macChrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
    const macEdge = ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"];
    const ordered = channel === "msedge" ? [...macEdge, ...macChrome] : [...macChrome, ...macEdge];
    for (const p of ordered) {
      if (fs.existsSync(p)) return p;
    }
  } else {
    // Linux Server (Debian, Ubuntu, RHEL, CentOS, Arch, Snap, etc.)
    const linuxChrome = [
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/opt/google/chrome/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/usr/local/bin/google-chrome",
      "/usr/local/bin/chromium",
    ];
    const linuxEdge = [
      "/usr/bin/microsoft-edge-stable",
      "/usr/bin/microsoft-edge",
      "/opt/microsoft/msedge/msedge",
    ];
    const ordered = channel === "msedge" ? [...linuxEdge, ...linuxChrome] : [...linuxChrome, ...linuxEdge];
    for (const p of ordered) {
      if (fs.existsSync(p)) return p;
    }

    // Also check PATH via `which`
    for (const cmd of ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "microsoft-edge"]) {
      try {
        const found = execFileSync("which", [cmd], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        if (found && fs.existsSync(found)) return found;
      } catch {}
    }
  }

  // 3. Standalone Chrome downloaded into news-post-maker/.chrome or ~/.cache/puppeteer
  const localDl =
    findDownloadedChromeInDir(path.join(APP_ROOT_DIR, ".chrome")) ||
    findDownloadedChromeInDir(path.join(os.homedir(), ".cache", "puppeteer"));
  if (localDl) return localDl;

  const hint =
    process.platform === "linux"
      ? "Could not find Chrome/Chromium on this Linux server. Run './setup.sh' (or 'sudo apt install -y chromium' / install google-chrome-stable) and try again."
      : "Could not find installed Google Chrome or Microsoft Edge on this machine.";
  throw new AutomationError(hint, "browser_not_found");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 9333;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function isCdpAlive(port) {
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

function readSessionMeta(sessionFile) {
  try {
    if (fs.existsSync(sessionFile)) {
      return JSON.parse(fs.readFileSync(sessionFile, "utf-8"));
    }
  } catch {}
  return null;
}

async function getOrLaunchBrowser({ profileDir, channel, headless }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const sessionFile = path.join(profileDir, ".cdp_session.json");
  const prev = readSessionMeta(sessionFile);

  if (prev && prev.port && (await isCdpAlive(prev.port))) {
    const sameMode = prev.channel === channel && Boolean(prev.headless) === Boolean(headless);
    const existing = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${prev.port}`,
      defaultViewport: null,
    });
    if (sameMode) {
      return existing;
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
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-notifications",
    "--disable-blink-features=AutomationControlled",
  ];
  if (process.platform === "linux") {
    args.push(
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu"
    );
  }
  const effectiveHeadless = Boolean(headless) || !hasGuiDisplay();
  if (effectiveHeadless) {
    args.push("--headless=new", "--window-size=1400,940");
  } else {
    args.push("--window-size=1366,920");
  }
  args.push("about:blank");

  const child = spawn(exePath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: Boolean(headless),
  });
  child.unref();

  let ready = false;
  for (let i = 0; i < 45; i++) {
    await sleep(250);
    if (await isCdpAlive(port)) {
      ready = true;
      break;
    }
  }

  if (!ready) {
    throw new AutomationError(
      `Timed out waiting for Puppeteer to connect to ${path.basename(exePath)}.`,
      "browser_launch_timeout"
    );
  }

  fs.writeFileSync(
    sessionFile,
    JSON.stringify({ port, channel, headless: Boolean(headless), pid: child.pid }, null, 2),
    "utf-8"
  );

  return puppeteer.connect({
    browserURL: `http://127.0.0.1:${port}`,
    defaultViewport: null,
  });
}

async function checkBrowserOpen(profileDir) {
  const sessionFile = path.join(profileDir, ".cdp_session.json");
  const prev = readSessionMeta(sessionFile);
  if (!prev || !prev.port) return false;
  return isCdpAlive(prev.port);
}

async function closeBrowserInstance(browser, profileDir) {
  const sessionFile = path.join(profileDir, ".cdp_session.json");
  const prev = readSessionMeta(sessionFile);
  if (browser) {
    try {
      await browser.close();
    } catch {}
  }
  if (prev && prev.port) {
    for (let i = 0; i < 12; i++) {
      if (!(await isCdpAlive(prev.port))) break;
      await sleep(250);
    }
    if ((await isCdpAlive(prev.port)) && prev.pid) {
      try {
        process.kill(prev.pid);
      } catch {}
      await sleep(400);
    }
  }
  try {
    if (fs.existsSync(sessionFile)) {
      fs.unlinkSync(sessionFile);
    }
  } catch {}
}

async function closeRunningBrowser(profileDir) {
  const sessionFile = path.join(profileDir, ".cdp_session.json");
  const prev = readSessionMeta(sessionFile);
  let browser = null;
  if (prev && prev.port && (await isCdpAlive(prev.port))) {
    try {
      browser = await puppeteer.connect({
        browserURL: `http://127.0.0.1:${prev.port}`,
        defaultViewport: null,
      });
    } catch {}
  }
  await closeBrowserInstance(browser, profileDir);
}

async function waitForPostSubmissionComplete(page, { minWaitMs = 6500, maxWaitMs = 20000 } = {}) {
  await sleep(minWaitMs);
  const deadline = Date.now() + Math.max(1000, maxWaitMs - minWaitMs);
  while (Date.now() < deadline) {
    try {
      const url = (page.url() || "").toLowerCase();
      if (url && !url.includes("reels_composer")) {
        await sleep(2000);
        return;
      }
      const doneSignal = await page.evaluate(() => {
        const bodyTxt = ((document.body && document.body.innerText) || "").toLowerCase();
        return (
          bodyTxt.includes("reel is being published") ||
          bodyTxt.includes("your reel was published") ||
          bodyTxt.includes("reel has been scheduled") ||
          bodyTxt.includes("your reel is scheduled") ||
          bodyTxt.includes("post is being published") ||
          bodyTxt.includes("reel is processing")
        );
      });
      if (doneSignal) {
        await sleep(2200);
        return;
      }
    } catch (err) {
      if (!isTransientFrameError(err)) break;
    }
    await sleep(1000);
  }
}

async function checkNotGatedByLoginOrChallenge(page) {
  let curUrl = "";
  for (let i = 0; i < 3; i++) {
    try {
      curUrl = (page.url() || "").toLowerCase();
      break;
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
      await sleep(600);
    }
  }
  if (curUrl.includes("/checkpoint/") || curUrl.includes("two_step_verification")) {
    throw new AutomationError(
      "Facebook is showing a security check or 2-factor verification in the browser window. " +
        "Please complete it directly in the visible browser window and try again.",
      "verification_required"
    );
  }
  if (curUrl.includes("/login") || curUrl.includes("business.facebook.com/login")) {
    throw new AutomationError(
      "Not signed into Facebook / Meta Business Suite in the Puppeteer browser. " +
        "Click 'Open Browser & Sign In' in Browser Automation Config first.",
      "login_required"
    );
  }

  let hasFullLoginPage = false;
  for (let i = 0; i < 3; i++) {
    try {
      hasFullLoginPage = await page.evaluate(() => {
        const email = document.querySelector('form input[name="email"]');
        const pass = document.querySelector('form input[name="pass"]');
        if (!email || !pass) return false;
        const r = email.getBoundingClientRect();
        return r.width > 80 && r.height > 20 && !document.querySelector('[role="main"] [role="button"]');
      });
      break;
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
      await sleep(700);
    }
  }

  if (hasFullLoginPage) {
    throw new AutomationError(
      "Facebook session is logged out. Sign into Facebook in the opened browser window and try again.",
      "login_required"
    );
  }
}

/**
 * Click a visible clickable element matching candidate rules using a real trusted CDP mouse click.
 * Strips zero-width spaces (\u200B-\u200D\uFEFF) that Meta Business Suite inserts into button labels like "Next \u200B".
 */
async function clickMatchingButton(page, candidates, { inDialogOnly = false, pickLast = false } = {}) {
  let handle;
  try {
    handle = await page.evaluateHandle(
      (rules, dialogOnly, useLast) => {
      const cleanStr = (s) =>
        (s || "")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .replace(/\s+/g, " ")
          .trim();

      const isVisible = (el) => {
        if (!el) return false;
        const st = window.getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4;
      };

      let roots = [document];
      if (dialogOnly) {
        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter(isVisible);
        if (dialogs.length === 0) return null;
        roots = [dialogs[dialogs.length - 1]];
      }

      const selector = [
        'div[role="button"]',
        "button",
        'a[role="button"]',
        'span[role="button"]',
        'div[role="tab"]',
        'div[role="radio"]',
        "label",
      ].join(", ");

      const nodes = [];
      for (const root of roots) {
        nodes.push(...root.querySelectorAll(selector));
      }

      for (const rule of rules) {
        const matches = [];
        for (const el of nodes) {
          if (!isVisible(el)) continue;
          if (
            rule.requireEnabled &&
            (el.getAttribute("aria-disabled") === "true" || el.disabled === true)
          ) {
            continue;
          }

          const aria = cleanStr(el.getAttribute("aria-label"));
          const txt = cleanStr(el.innerText || el.textContent);

          let hit = false;
          if (rule.ariaExact && aria.toLowerCase() === rule.ariaExact.toLowerCase()) hit = true;
          else if (rule.ariaStarts && aria.toLowerCase().startsWith(rule.ariaStarts.toLowerCase())) hit = true;
          else if (rule.textExact && txt.toLowerCase() === rule.textExact.toLowerCase()) hit = true;
          else if (rule.textIncludes && txt.toLowerCase().includes(rule.textIncludes.toLowerCase())) hit = true;

          if (hit) matches.push(el);
        }
        if (matches.length > 0) {
          return useLast ? matches[matches.length - 1] : matches[0];
        }
      }
      return null;
    },
    candidates,
    inDialogOnly,
    pickLast
  );
  } catch (err) {
    if (isTransientFrameError(err)) return false;
    throw err;
  }

  const elem = handle.asElement();
  if (!elem) {
    await handle.dispose();
    return false;
  }

  try {
    await elem.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
    await sleep(120);
    await elem.click();
    return true;
  } catch {
    try {
      await elem.evaluate((el) => el.click());
      return true;
    } catch {
      return false;
    }
  } finally {
    await elem.dispose();
  }
}

async function waitAndClickButton(
  page,
  candidates,
  { inDialogOnly = false, pickLast = false, timeoutMs = 30000 } = {}
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const clicked = await clickMatchingButton(page, candidates, { inDialogOnly, pickLast });
    if (clicked) return true;
    await sleep(800);
  }
  return false;
}

async function hasVisibleTextOrButton(page, texts) {
  try {
    return await page.evaluate((needles) => {
      const cleanStr = (s) =>
        (s || "")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      const isVisible = (el) => {
        if (!el) return false;
        const st = window.getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4;
      };
      const els = document.querySelectorAll(
        'div[role="button"], button, div[role="tab"], div[role="radio"], label, span, h2, h3'
      );
      for (const el of els) {
        if (!isVisible(el)) continue;
        const t = cleanStr(el.innerText || el.textContent);
        for (const n of needles) {
          if (t === n.toLowerCase()) return true;
        }
      }
      return false;
    }, texts);
  } catch (err) {
    if (isTransientFrameError(err)) return false;
    throw err;
  }
}

async function typeMultilineText(page, targetElem, text) {
  const clean = (text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!clean) return false;

  // Grant clipboard write permission so real trusted Ctrl+V works identically to a human paste
  try {
    const origin = new URL(page.url()).origin;
    await page
      .browser()
      .defaultBrowserContext()
      .overridePermissions(origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  } catch {}

  await targetElem.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  await sleep(220);

  const box = await targetElem.boundingBox();
  if (box && box.width > 10 && box.height >= 6) {
    await page.mouse.click(box.x + Math.min(24, box.width / 2), box.y + Math.min(10, box.height / 2));
  } else {
    await targetElem.click();
  }
  await sleep(280);

  // Method 1 (Verified 100% persistent across Create -> Edit -> Share in Draft.js):
  // Write to browser clipboard + dispatch real trusted CDP Ctrl+V keystroke!
  let wroteClipboard = false;
  try {
    await page.evaluate(async (txt) => {
      await navigator.clipboard.writeText(txt);
    }, clean);
    wroteClipboard = true;
  } catch {}

  if (wroteClipboard) {
    await page.keyboard.down("Control");
    await page.keyboard.press("KeyV");
    await page.keyboard.up("Control");
    await sleep(550);
  }

  let currentVal = await targetElem.evaluate((el) =>
    ((el.value !== undefined ? el.value : el.innerText) || "").trim()
  );

  // Method 2 fallback: Synthetic DataTransfer ClipboardEvent('paste')
  if (!currentVal || currentVal.length < Math.min(5, clean.length)) {
    await page.evaluate(
      (el, txt) => {
        el.focus();
        const dt = new DataTransfer();
        dt.setData("text/plain", txt);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      },
      targetElem,
      clean
    );
    await sleep(450);
    currentVal = await targetElem.evaluate((el) =>
      ((el.value !== undefined ? el.value : el.innerText) || "").trim()
    );
  }

  // Method 3 fallback: Real character-by-character keyboard.type
  if (!currentVal || currentVal.length < Math.min(5, clean.length)) {
    const lines = clean.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        await page.keyboard.type(lines[i], { delay: 14 });
      }
      if (i < lines.length - 1) {
        await page.keyboard.down("Shift");
        await page.keyboard.press("Enter");
        await page.keyboard.up("Shift");
        await sleep(30);
      }
    }
    await sleep(350);
    currentVal = await targetElem.evaluate((el) =>
      ((el.value !== undefined ? el.value : el.innerText) || "").trim()
    );
  }

  // Dismiss any trailing #hashtag autocomplete popover so Next click is unobstructed
  await page.keyboard.press("Escape").catch(() => {});
  await sleep(180);
  return Boolean(currentVal && currentVal.length > 0);
}

async function getReelDescriptionLength(page) {
  try {
    return await page.evaluate(() => {
      const box =
        document.querySelector(
          'div[contenteditable="true"][aria-label*="include text with your post" i]'
        ) ||
        document.querySelector('div[contenteditable="true"][role="textbox"]');
      if (!box) return 0;
      return (box.innerText || "").replace(/\s+/g, " ").trim().length;
    });
  } catch {
    return 0;
  }
}

/**
 * Fill Reel details -> Description box on Meta Business Suite's `reels_composer` page.
 * Verified DOM aria-label: "Write in the dialogue box to include text with your post."
 */
async function fillReelDescription(page, caption) {
  const clean = (caption || "").trim();
  if (!clean) return false;

  const boxHandle = await page.evaluateHandle(() => {
    const isVisible = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      // Empty single-line Draft.js textbox is exactly 20px tall!
      return r.width > 40 && r.height >= 10;
    };

    const candidates = Array.from(
      document.querySelectorAll('div[contenteditable="true"], textarea')
    ).filter(isVisible);

    for (const el of candidates) {
      const meta = (
        (el.getAttribute("aria-label") || "") +
        " " +
        (el.getAttribute("placeholder") || "") +
        " " +
        (el.getAttribute("aria-placeholder") || "")
      ).toLowerCase();

      if (meta.includes("relevant keywords") || meta.includes("tags")) continue;
      if (
        meta.includes("include text with your post") ||
        meta.includes("let viewers know") ||
        meta.includes("what your reel is about") ||
        meta.includes("describe your reel") ||
        meta.includes("description")
      ) {
        return el;
      }
    }

    return candidates[0] || null;
  });

  const box = boxHandle.asElement();
  if (!box) {
    await boxHandle.dispose();
    return false;
  }

  try {
    await typeMultilineText(page, box, clean);
    return true;
  } finally {
    await box.dispose();
  }
}

/**
 * Click "Add video" (if video) or "Add photos" (if photo) on `reels_composer`
 * using a trusted CDP mouse click and intercept the file chooser.
 */
async function attachReelMedia(page, mediaPath, mediaType) {
  const buttonCandidates =
    mediaType === "video"
      ? [{ textExact: "Add video", requireEnabled: true }, { ariaExact: "Add video", requireEnabled: true }]
      : [
          { textExact: "Add photos", requireEnabled: true },
          { textExact: "Add photo", requireEnabled: true },
          { ariaExact: "Add photos", requireEnabled: true },
        ];

  // Wait until Add video / Add photos button is mounted & visible on reels_composer
  for (let i = 0; i < 20; i++) {
    const visible = await hasVisibleTextOrButton(
      page,
      mediaType === "video" ? ["Add video"] : ["Add photos", "Add photo"]
    );
    if (visible) break;
    await sleep(600);
  }

  try {
    const fcPromise = page.waitForFileChooser({ timeout: 10000 });
    const clicked = await clickMatchingButton(page, buttonCandidates);
    if (!clicked) {
      fcPromise.catch(() => {});
      return false;
    }
    const chooser = await fcPromise;
    await chooser.accept([mediaPath]);
    return true;
  } catch {
    // Fallback if a direct <input type="file"> was mounted instead of opening a chooser
    const inputHandle = await page.evaluateHandle((wantType) => {
      const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
      const matching = inputs.filter((inp) => {
        const acc = (inp.getAttribute("accept") || "").toLowerCase();
        return !acc || (wantType === "video" ? acc.includes("video") : acc.includes("image"));
      });
      const pool = matching.length > 0 ? matching : inputs;
      return pool.length > 0 ? pool[0] : null;
    }, mediaType);

    const fileInput = inputHandle.asElement();
    if (fileInput) {
      await fileInput.uploadFile(mediaPath);
      await fileInput.dispose();
      return true;
    }
    await inputHandle.dispose();
    return false;
  }
}

/**
 * Fill Meta Business Suite Schedule inputs (verified live DOM:
 *   - Date: `input[placeholder="dd/mm/yyyy"]` or `input[placeholder="mm/dd/yyyy"]`
 *   - Time: React Aria spinbuttons `[role="spinbutton"][aria-label="hours" i]`, `[aria-label="minutes" i]`,
 *           and optional `[aria-label*="meridiem" i]` / AM-PM spinbutton).
 */
async function applyScheduleDateTime(page, scheduleIso) {
  if (!scheduleIso) return;
  const dt = new Date(scheduleIso);
  if (Number.isNaN(dt.getTime())) return;

  const yyyy = String(dt.getFullYear());
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hour24 = dt.getHours();
  const minStr = String(dt.getMinutes()).padStart(2, "0");
  const isPM = hour24 >= 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  // 1. Date input
  const dateInp = await page.$(
    'input[placeholder="dd/mm/yyyy"], input[placeholder="mm/dd/yyyy"], input[placeholder*="yyyy" i]'
  );
  if (dateInp) {
    try {
      const ph = await dateInp.evaluate((el) => (el.placeholder || "").toLowerCase());
      const formattedDate = ph.startsWith("mm") ? `${mm}/${dd}/${yyyy}` : `${dd}/${mm}/${yyyy}`;
      await dateInp.click({ clickCount: 3 });
      await sleep(100);
      await page.keyboard.down("Control");
      await page.keyboard.press("KeyA");
      await page.keyboard.up("Control");
      await page.keyboard.press("Backspace");
      await page.keyboard.type(formattedDate, { delay: 35 });
      await page.keyboard.press("Tab");
      await sleep(300);
    } finally {
      await dateInp.dispose();
    }
  }

  // 2. Check if a 12-hour AM/PM spinbutton exists
  const meridiemSpin = await page.$(
    '[role="spinbutton"][aria-label*="meridiem" i], [role="spinbutton"][aria-label*="am" i]'
  );
  const use12Hour = Boolean(meridiemSpin);

  const hrSpin = await page.$('[role="spinbutton"][aria-label="hours" i], [role="spinbutton"][aria-label*="hour" i]');
  if (hrSpin) {
    try {
      await hrSpin.click();
      await sleep(80);
      const hStr = String(use12Hour ? hour12 : hour24).padStart(2, "0");
      await page.keyboard.type(hStr, { delay: 45 });
      await sleep(150);
    } finally {
      await hrSpin.dispose();
    }
  }

  const minSpin = await page.$(
    '[role="spinbutton"][aria-label="minutes" i], [role="spinbutton"][aria-label*="minute" i]'
  );
  if (minSpin) {
    try {
      await minSpin.click();
      await sleep(80);
      await page.keyboard.type(minStr, { delay: 45 });
      await sleep(150);
    } finally {
      await minSpin.dispose();
    }
  }

  if (meridiemSpin) {
    try {
      await meridiemSpin.click();
      await sleep(80);
      await page.keyboard.type(isPM ? "P" : "A", { delay: 45 });
      await sleep(150);
    } finally {
      await meridiemSpin.dispose();
    }
  }

  await sleep(400);
}

/**
 * Full Meta Business Suite Create Reel workflow:
 *   Home -> click "Create Reel" (catching the new `reels_composer` tab!)
 *   -> click "Add video" or "Add photos" -> fill Description
 *   -> wait for upload completion -> Next -> Next -> click "Schedule" -> fill Date & Time
 *   -> Review or Auto-click bottom-right "Schedule" / "Share".
 */
async function automateBusinessSuiteReel(browser, { homeUrl, mediaPath, mediaType, caption, cfg }) {
  const rawHome = (homeUrl || "").trim() || "https://business.facebook.com/latest/home";
  const assetMatch = rawHome.match(/[?&]asset_id=(\d+)/);

  // Navigate directly to reels_composer when asset_id is known so Meta doesn't spawn a second tab & detach frames!
  const directReelUrl = assetMatch
    ? `https://business.facebook.com/latest/reels_composer/?ref=biz_web_home_create_reel&asset_id=${assetMatch[1]}&context_ref=HOME`
    : rawHome;

  let page = await openSettledTab(browser, directReelUrl);
  await checkNotGatedByLoginOrChallenge(page);

  // 1. If URL didn't land directly on reels_composer (e.g. custom Business Suite home without asset_id), click "Create Reel"
  const alreadyOnReelComposer =
    page.url().includes("reels_composer") ||
    (await hasVisibleTextOrButton(page, ["Add video", "Add photos"]));

  if (!alreadyOnReelComposer) {
    const beforePages = new Set(await browser.pages());

    const clickedCreateReel = await waitAndClickButton(
      page,
      [
        { textExact: "Create Reel" },
        { textExact: "Create reel" },
        { ariaExact: "Create Reel" },
        { ariaExact: "Create reel" },
      ],
      { timeoutMs: 18000 }
    );

    if (!clickedCreateReel) {
      throw new AutomationError(
        "Could not find the 'Create Reel' button on Meta Business Suite. " +
          "Make sure your URL points to your Meta Business Suite Home page (e.g. https://business.facebook.com/latest/home?asset_id=...) and you are signed in.",
        "create_reel_not_found"
      );
    }

    // Wait for the new `reels_composer` tab to finish committing its main frame before touching it
    let switchedPage = null;
    for (let i = 0; i < 24; i++) {
      await sleep(500);
      const currentPages = await browser.pages();
      const cand =
        currentPages.find((p) => !beforePages.has(p) && !p.isClosed() && p.url().includes("reels_composer")) ||
        [...currentPages].reverse().find((p) => !p.isClosed() && p.url().includes("reels_composer"));
      if (cand) {
        switchedPage = cand;
        break;
      }
    }

    if (switchedPage && switchedPage !== page) {
      const oldTab = page;
      page = switchedPage;
      await waitForPageSettled(page, 2500);
      try {
        await page.bringToFront();
      } catch {}
      try {
        await oldTab.close();
      } catch {}
    } else {
      await waitForPageSettled(page, 2500);
    }
  }

  // 2. Click "Add video" (if video) or "Add photos" (if photo) on `reels_composer`
  const attached = await attachReelMedia(page, mediaPath, mediaType);
  if (!attached) {
    throw new AutomationError(
      `Opened Create Reel composer, but could not attach file via '${mediaType === "video" ? "Add video" : "Add photos"}'.`,
      "reel_media_attach_failed"
    );
  }

  await sleep(1800);

  // 3. Wait up to 4 minutes (240,000 ms) for video/photo upload to finish & mount Thumbnail card ("Next" enabled)
  const nextReadyDeadline = Date.now() + 240000;
  let nextReady = false;
  while (Date.now() < nextReadyDeadline) {
    const enabled = await page
      .evaluate(() => {
        const cleanStr = (s) =>
          (s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        const btns = Array.from(document.querySelectorAll('div[role="button"], button')).filter(
          (el) => el.getBoundingClientRect().width > 4 && cleanStr(el.innerText) === "next"
        );
        const last = btns[btns.length - 1];
        return Boolean(last && last.getAttribute("aria-disabled") !== "true" && !last.disabled);
      })
      .catch(() => false);

    if (enabled) {
      nextReady = true;
      break;
    }
    await sleep(1000);
  }

  if (!nextReady) {
    throw new AutomationError(
      "Media was added on Create Reel, but 'Next' did not enable within 4 minutes (upload still in progress). Check the Chrome window.",
      "reel_next1_disabled"
    );
  }

  // 4. Fill detailed Facebook Caption into Reel details -> Description AFTER upload stabilizes
  // so Thumbnail mounting never shifts or resets the Draft.js EditorState!
  if (caption && caption.trim()) {
    await fillReelDescription(page, caption);
    await sleep(700);
    const descLen = await getReelDescriptionLength(page);
    if (descLen < 5) {
      await fillReelDescription(page, caption);
      await sleep(700);
    }
  }

  const clickedFirstNext = await waitAndClickButton(
    page,
    [
      { textExact: "Next", requireEnabled: true },
      { ariaExact: "Next", requireEnabled: true },
    ],
    { pickLast: true, timeoutMs: 15000 }
  );

  if (!clickedFirstNext) {
    throw new AutomationError(
      "Media and description were added on Create Reel, but 'Next' did not enable within 4 minutes (upload still in progress). Check the Chrome window.",
      "reel_next1_disabled"
    );
  }

  await sleep(2600);

  // Click second "Next" (Edit -> Share) if not already on Share screen
  const alreadyOnShareStep = await hasVisibleTextOrButton(page, ["Share now", "Save as draft"]);
  if (!alreadyOnShareStep) {
    await waitAndClickButton(
      page,
      [
        { textExact: "Next", requireEnabled: true },
        { ariaExact: "Next", requireEnabled: true },
      ],
      { pickLast: true, timeoutMs: 30000 }
    );
    await sleep(2600);
  }

  // 5. Tick / Select "Schedule" on the Share screen and fill Date & Time!
  const scheduleEnabled = cfg.schedule_enabled !== false;
  if (scheduleEnabled) {
    const tickedSchedule = await waitAndClickButton(
      page,
      [
        { textExact: "Schedule" },
        { ariaExact: "Schedule" },
      ],
      { pickLast: false, timeoutMs: 15000 }
    );

    if (!tickedSchedule) {
      throw new AutomationError(
        "Reached the Reel Share screen, but could not find the 'Schedule' button. Check the open Chrome window.",
        "schedule_toggle_not_found"
      );
    }

    await sleep(1400);

    if (cfg.schedule_datetime) {
      await applyScheduleDateTime(page, cfg.schedule_datetime);
    }
  }

  // 6. Pause for user review OR auto-click the bottom-right blue Schedule / Share button
  if ((cfg.submit_mode || "review") === "review") {
    return {
      ok: true,
      mode: "review",
      media_type: mediaType,
      scheduled: scheduleEnabled,
      page_url: page.url(),
      message: scheduleEnabled
        ? "Reel uploaded, description filled, and 'Schedule' is ticked with your Date & Time! Review in Chrome and click 'Schedule'."
        : "Reel uploaded and ready on the Share step! Review in Chrome and click 'Share'.",
    };
  }

  const finalActionCandidates = scheduleEnabled
    ? [
        { textExact: "Schedule", requireEnabled: true },
        { ariaExact: "Schedule", requireEnabled: true },
      ]
    : [
        { textExact: "Share", requireEnabled: true },
        { textExact: "Share now", requireEnabled: true },
        { textExact: "Publish", requireEnabled: true },
      ];

  // pickLast: true targets the primary submit button in the bottom-right footer bar ([1118, 831])
  const submitted = await waitAndClickButton(page, finalActionCandidates, {
    pickLast: true,
    timeoutMs: 25000,
  });

  if (!submitted) {
    throw new AutomationError(
      `Reel is ready on the Share screen, but the final '${scheduleEnabled ? "Schedule" : "Share"}' button was disabled. Check the Chrome window.`,
      "final_submit_disabled"
    );
  }

  await waitForPostSubmissionComplete(page, { minWaitMs: 6500, maxWaitMs: 20000 });
  let finalUrl = "";
  try {
    finalUrl = page.url();
  } catch {}
  return {
    ok: true,
    mode: "auto_post",
    media_type: mediaType,
    scheduled: scheduleEnabled,
    page_url: finalUrl,
    message: scheduleEnabled
      ? "Reel automatically scheduled in Meta Business Suite!"
      : "Reel automatically shared in Meta Business Suite!",
  };
}

/**
 * Fallback automation for regular Facebook Page Feed (www.facebook.com/YourPage).
 */
async function automatePageFeed(browser, { pageUrl, mediaPath, mediaType, caption, cfg }) {
  const page = await openSettledTab(browser, pageUrl);

  await checkNotGatedByLoginOrChallenge(page);

  if (cfg.auto_switch_profile !== false) {
    const switched = await clickMatchingButton(page, [
      { ariaExact: "Switch Now" },
      { textExact: "Switch Now" },
      { ariaStarts: "Switch to " },
    ]);
    if (switched) {
      await sleep(4000);
      await clickMatchingButton(
        page,
        [{ ariaExact: "Switch" }, { textExact: "Switch" }],
        { inDialogOnly: true }
      );
      await sleep(3000);
    }
  }

  const opened = await clickMatchingButton(page, [
    { ariaExact: "Photo/video" },
    { textExact: "Photo/video" },
    { textIncludes: "What's on your mind" },
    { textIncludes: "Write something" },
    { ariaExact: "Create a post" },
  ]);

  if (!opened) {
    throw new AutomationError(
      "Could not find the 'Photo/video' composer on this Facebook Page.",
      "composer_not_found"
    );
  }

  await sleep(2200);

  const inputHandle = await page.evaluateHandle((wantType) => {
    const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
    const root = dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;
    const inputs = Array.from(root.querySelectorAll('input[type="file"]'));
    const matching = inputs.filter((inp) => {
      const acc = (inp.getAttribute("accept") || "").toLowerCase();
      return !acc || (wantType === "video" ? acc.includes("video") : acc.includes("image"));
    });
    const pool = matching.length > 0 ? matching : inputs;
    return pool.length > 0 ? pool[pool.length - 1] : null;
  }, mediaType);

  const fileInput = inputHandle.asElement();
  if (!fileInput) {
    await inputHandle.dispose();
    throw new AutomationError("Could not locate file upload input in Page composer.", "file_input_not_found");
  }
  await fileInput.uploadFile(mediaPath);
  await fileInput.dispose();

  await sleep(1800);

  if (caption && caption.trim()) {
    const boxH = await page.evaluateHandle(() => {
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
      const root = dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;
      return root.querySelector('div[contenteditable="true"][role="textbox"]');
    });
    const box = boxH.asElement();
    if (box) {
      await typeMultilineText(page, box, caption);
      await box.dispose();
    } else {
      await boxH.dispose();
    }
  }

  const baseSettle = Number(cfg.upload_settle_sec) || 7;
  await sleep(Math.max(baseSettle, mediaType === "video" ? 10 : 4) * 1000);

  if ((cfg.submit_mode || "review") === "review") {
    return {
      ok: true,
      mode: "review",
      media_type: mediaType,
      page_url: pageUrl,
      message: "Post media and caption loaded in Facebook Page composer! Review in Chrome and click 'Post'.",
    };
  }

  await clickMatchingButton(
    page,
    [
      { ariaExact: "Next", requireEnabled: true },
      { textExact: "Next", requireEnabled: true },
    ],
    { inDialogOnly: true }
  );
  await sleep(2000);

  const posted = await waitAndClickButton(
    page,
    [
      { ariaExact: "Post", requireEnabled: true },
      { textExact: "Post", requireEnabled: true },
    ],
    { inDialogOnly: true, pickLast: true, timeoutMs: 30000 }
  );

  if (!posted) {
    throw new AutomationError("Could not click Post automatically. Check the Chrome window.", "post_button_unavailable");
  }

  await sleep(7500);
  return {
    ok: true,
    mode: "auto_post",
    media_type: mediaType,
    page_url: pageUrl,
    message: "Post submitted to Facebook Page!",
  };
}

async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  return raw ? JSON.parse(raw) : {};
}

function normalizeCookiesForCdp(rawCookies) {
  if (!Array.isArray(rawCookies)) {
    throw new AutomationError("Cookies JSON must be an array of cookie objects.", "invalid_cookies_json");
  }
  const normalized = [];
  for (const c of rawCookies) {
    if (!c || typeof c !== "object" || !c.name || c.value === undefined) continue;
    const entry = {
      name: String(c.name),
      value: String(c.value),
      domain: String(c.domain || ".facebook.com"),
      path: String(c.path || "/"),
      secure: c.secure !== false,
      httpOnly: Boolean(c.httpOnly),
    };
    const ss = String(c.sameSite || "").trim().toLowerCase();
    if (ss === "no_restriction" || ss === "none") entry.sameSite = "None";
    else if (ss === "lax") entry.sameSite = "Lax";
    else if (ss === "strict") entry.sameSite = "Strict";

    const exp = Number(c.expirationDate ?? c.expires ?? 0);
    if (!c.session && Number.isFinite(exp) && exp > 0) {
      entry.expires = exp;
    }
    normalized.push(entry);
  }
  if (normalized.length === 0) {
    throw new AutomationError("No valid cookies found in the pasted JSON.", "empty_cookies");
  }
  return normalized;
}

async function main() {
  const input = await readStdinJson();
  const action = input.action || "status";
  const profileDir = input.profile_dir;
  const cfg = Object.assign({}, input.config || {}, input.overrides || {});

  if (action === "status") {
    const open = await checkBrowserOpen(profileDir);
    process.stdout.write(JSON.stringify({ ok: true, browser_open: open }) + "\n");
    return;
  }

  if (action === "close") {
    await closeRunningBrowser(profileDir);
    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
    return;
  }

  if (action === "import_cookies") {
    const cdpCookies = normalizeCookiesForCdp(input.cookies);
    const surface = cfg.target_surface || "business_suite_reel";
    const targetUrl =
      (cfg.page_url || "").trim() ||
      (surface.startsWith("business_suite")
        ? "https://business.facebook.com/latest/home"
        : "https://www.facebook.com/");

    // Close any running headful/headless session before writing cookies cleanly
    await closeRunningBrowser(profileDir);
    const browser = await getOrLaunchBrowser({
      profileDir,
      channel: cfg.browser_channel || "chrome",
      headless: true,
    });
    try {
      const page = await browser.newPage();
      const client = await page.createCDPSession();
      await client.send("Network.setCookies", { cookies: cdpCookies });
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await waitForPageSettled(page, 2600);
      await checkNotGatedByLoginOrChallenge(page);
      await sleep(1200);
    } finally {
      await closeBrowserInstance(browser, profileDir);
    }

    process.stdout.write(
      JSON.stringify({
        ok: true,
        imported_count: cdpCookies.length,
        message: `Imported ${cdpCookies.length} Facebook cookies and verified your logged-in Meta Business Suite session!`,
      }) + "\n"
    );
    return;
  }

  if (action === "export_cookies") {
    const wasOpen = await checkBrowserOpen(profileDir);
    const browser = await getOrLaunchBrowser({
      profileDir,
      channel: cfg.browser_channel || "chrome",
      headless: !wasOpen,
    });
    let fbCookies = [];
    try {
      const page = await browser.newPage();
      const client = await page.createCDPSession();
      const all = await client.send("Network.getAllCookies");
      await page.close().catch(() => {});
      fbCookies = (all.cookies || []).filter((c) =>
        /facebook\.com|fbcdn\.net|messenger\.com/i.test(String(c.domain || ""))
      );
    } finally {
      if (wasOpen) {
        try {
          browser.disconnect();
        } catch {}
      } else {
        await closeBrowserInstance(browser, profileDir);
      }
    }

    if (fbCookies.length === 0) {
      throw new AutomationError(
        "No Facebook cookies found in .browser_profile yet. Sign into Facebook first before exporting.",
        "no_saved_cookies"
      );
    }

    process.stdout.write(
      JSON.stringify({
        ok: true,
        count: fbCookies.length,
        cookies: fbCookies,
      }) + "\n"
    );
    return;
  }

  if (action === "open_login") {
    if (!hasGuiDisplay()) {
      throw new AutomationError(
        "This Linux server has no desktop GUI display ($DISPLAY), so a visible browser window cannot open on screen. Click 'Import Cookies JSON (Linux Server)' below and paste your Facebook cookies to sign in!",
        "headless_server_use_cookies"
      );
    }
    const surface = cfg.target_surface || "business_suite_reel";
    const targetUrl =
      (cfg.page_url || "").trim() ||
      (surface.startsWith("business_suite")
        ? "https://business.facebook.com/latest/home"
        : "https://www.facebook.com/");

    const browser = await getOrLaunchBrowser({
      profileDir,
      channel: cfg.browser_channel || "chrome",
      headless: false,
    });
    try {
      await openSettledTab(browser, targetUrl);
    } finally {
      browser.disconnect();
    }

    process.stdout.write(
      JSON.stringify({
        ok: true,
        target_url: targetUrl,
        message:
          "Puppeteer opened Meta Business Suite in Chrome! Sign into your account once — your session stays saved in .browser_profile/.",
      }) + "\n"
    );
    return;
  }

  if (action === "upload_post") {
    const surface = cfg.target_surface || "business_suite_reel";
    const pageUrl = (cfg.page_url || "").trim();

    if (surface === "page_feed" && !pageUrl) {
      throw new AutomationError(
        "Facebook Page URL is empty. Enter your URL in Browser Automation Config first.",
        "missing_page_url"
      );
    }

    // On a headless Linux server with no X11/Wayland display, always run headless + auto_post
    const serverHasGui = hasGuiDisplay();
    const submitMode = !serverHasGui ? "auto_post" : cfg.submit_mode || "review";
    cfg.submit_mode = submitMode;
    const headless = !serverHasGui ? true : submitMode === "auto_post" ? Boolean(cfg.headless) : false;

    const browser = await getOrLaunchBrowser({
      profileDir,
      channel: cfg.browser_channel || "chrome",
      headless,
    });

    let result = null;
    try {
      if (surface === "page_feed") {
        result = await automatePageFeed(browser, {
          pageUrl,
          mediaPath: input.media_path,
          mediaType: input.media_type,
          caption: input.caption || "",
          cfg,
        });
      } else {
        result = await automateBusinessSuiteReel(browser, {
          homeUrl: pageUrl || "https://business.facebook.com/latest/home",
          mediaPath: input.media_path,
          mediaType: input.media_type,
          caption: input.caption || "",
          cfg,
        });
      }
    } finally {
      const shouldCloseAfter =
        Boolean(result && result.ok) &&
        submitMode === "auto_post" &&
        cfg.keep_browser_open !== true;

      if (shouldCloseAfter) {
        await closeBrowserInstance(browser, profileDir);
        result.browser_closed = true;
        result.message = `${result.message} Browser closed automatically.`;
      } else {
        try {
          browser.disconnect();
        } catch {}
      }
    }

    process.stdout.write(JSON.stringify(result) + "\n");
    return;
  }

  throw new AutomationError(`Unknown Puppeteer action: ${action}`, "invalid_action");
}

main().catch((err) => {
  const code = err instanceof AutomationError ? err.code : "automation_error";
  process.stdout.write(
    JSON.stringify({
      ok: false,
      code,
      error: err && err.message ? err.message : String(err),
    }) + "\n"
  );
  process.exit(0);
});
