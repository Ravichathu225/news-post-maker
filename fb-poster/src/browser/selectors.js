/**
 * Centralized Facebook & Meta Business Suite selector registry + trusted Puppeteer interaction helpers.
 * Zero obfuscated CSS class names — strictly ARIA labels, semantic roles, placeholders, and English UI text.
 */

import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "../config.js";
import { humanPause, randomInt, sleep } from "../utils/sleep.js";

export const SCREENSHOTS_DIR = path.join(ROOT_DIR, "screenshots");
fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

export const SELECTORS = {
  // Popup / banner dismissals (Feature D7)
  popups: [
    { ariaExact: "Allow all cookies" },
    { textExact: "Allow all cookies" },
    { textExact: "Not now" },
    { textExact: "Not Now" },
    { ariaExact: "Dismiss" },
    { textExact: "Got it" },
  ],

  // Page profile identity switch (Feature A5)
  switchProfile: [
    { ariaExact: "Switch Now" },
    { textExact: "Switch Now" },
    { textExact: "Switch now" },
    { ariaStarts: "Switch to " },
  ],
  switchConfirmDialog: [
    { ariaExact: "Switch" },
    { textExact: "Switch" },
  ],

  // Page Feed Composer (facebook.com/<page>)
  pageComposer: {
    openTextOrLink: [
      { textIncludes: "What's on your mind" },
      { textIncludes: "Write something" },
      { ariaExact: "Create a post" },
    ],
    openPhotoOrVideo: [
      { ariaExact: "Photo/video" },
      { textExact: "Photo/video" },
      { textIncludes: "What's on your mind" },
      { textIncludes: "Write something" },
      { ariaExact: "Create a post" },
    ],
    addMediaInsideDialog: [
      { ariaExact: "Photo/video" },
      { textIncludes: "Add photos/videos" },
      { textIncludes: "Add Photos/Videos" },
    ],
    nextButton: [
      { ariaExact: "Next", requireEnabled: true },
      { textExact: "Next", requireEnabled: true },
    ],
    publishButton: [
      { ariaExact: "Post", requireEnabled: true },
      { ariaExact: "Publish", requireEnabled: true },
      { textExact: "Post", requireEnabled: true },
      { textExact: "Publish", requireEnabled: true },
    ],
    firstCommentBox: [
      'div[contenteditable="true"][aria-label*="Write a comment" i]',
      'div[contenteditable="true"][aria-label*="Comment as" i]',
    ],
  },

  // Meta Business Suite Create Reel (`business.facebook.com/latest/home` -> `reels_composer`)
  businessSuiteReel: {
    createReelButton: [
      { textExact: "Create Reel" },
      { textExact: "Create reel" },
      { ariaExact: "Create Reel" },
      { ariaExact: "Create reel" },
    ],
    addVideoButton: [
      { textExact: "Add video", requireEnabled: true },
      { ariaExact: "Add video", requireEnabled: true },
    ],
    addPhotosButton: [
      { textExact: "Add photos", requireEnabled: true },
      { textExact: "Add photo", requireEnabled: true },
      { ariaExact: "Add photos", requireEnabled: true },
    ],
    nextButton: [
      { textExact: "Next", requireEnabled: true },
      { ariaExact: "Next", requireEnabled: true },
    ],
    scheduleToggle: [
      { textExact: "Schedule" },
      { ariaExact: "Schedule" },
    ],
    finalScheduleSubmit: [
      { textExact: "Schedule", requireEnabled: true },
      { ariaExact: "Schedule", requireEnabled: true },
    ],
    finalShareSubmit: [
      { textExact: "Share", requireEnabled: true },
      { textExact: "Share now", requireEnabled: true },
      { textExact: "Publish", requireEnabled: true },
    ],
    dateInputCss: 'input[placeholder="dd/mm/yyyy"], input[placeholder="mm/dd/yyyy"], input[placeholder*="yyyy" i]',
    hoursSpinCss: '[role="spinbutton"][aria-label="hours" i], [role="spinbutton"][aria-label*="hour" i]',
    minutesSpinCss: '[role="spinbutton"][aria-label="minutes" i], [role="spinbutton"][aria-label*="minute" i]',
    meridiemSpinCss: '[role="spinbutton"][aria-label*="meridiem" i], [role="spinbutton"][aria-label*="am" i]',
  },
};

export class StepError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * Click a visible button/tab/radio matching candidate rules using a trusted CDP mouse click.
 * Strips zero-width Unicode characters (\u200B-\u200D\uFEFF) used in Meta's React labels.
 */
export function isTransientFrameError(err) {
  const msg = String((err && err.message) || err || "");
  return /detached Frame|Execution context was destroyed|Cannot find context with specified id|Navigating frame was detached|Target closed|Session closed/i.test(
    msg
  );
}

export async function waitForPageSettled(page, settleMs = 2200) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const state = await page.evaluate(() => document.readyState);
      if (state === "interactive" || state === "complete") {
        await sleep(settleMs);
        await page.evaluate(() => document.readyState);
        return;
      }
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
    }
    await sleep(500);
  }
}

export async function clickRuleMatch(page, candidates, { inDialogOnly = false, pickLast = false } = {}) {
  let handle;
  try {
    handle = await page.evaluateHandle(
      (rules, dialogOnly, useLast) => {
      const clean = (s) =>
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

      const sel = 'div[role="button"], button, a[role="button"], span[role="button"], div[role="tab"], div[role="radio"], label';
      const nodes = [];
      for (const root of roots) nodes.push(...root.querySelectorAll(sel));

      for (const rule of rules) {
        const hits = [];
        for (const el of nodes) {
          if (!isVisible(el)) continue;
          if (rule.requireEnabled && (el.getAttribute("aria-disabled") === "true" || el.disabled === true)) {
            continue;
          }
          const aria = clean(el.getAttribute("aria-label"));
          const txt = clean(el.innerText || el.textContent);

          let matched = false;
          if (rule.ariaExact && aria.toLowerCase() === rule.ariaExact.toLowerCase()) matched = true;
          else if (rule.ariaStarts && aria.toLowerCase().startsWith(rule.ariaStarts.toLowerCase())) matched = true;
          else if (rule.textExact && txt.toLowerCase() === rule.textExact.toLowerCase()) matched = true;
          else if (rule.textIncludes && txt.toLowerCase().includes(rule.textIncludes.toLowerCase())) matched = true;

          if (matched) hits.push(el);
        }
        if (hits.length > 0) {
          return useLast ? hits[hits.length - 1] : hits[0];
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

export async function waitAndClickRule(
  page,
  candidates,
  { inDialogOnly = false, pickLast = false, timeoutMs = 30000, errorCode = "STEP_SELECTOR_TIMEOUT", errorMessage = "" } = {}
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const clicked = await clickRuleMatch(page, candidates, { inDialogOnly, pickLast });
    if (clicked) return true;
    await sleep(750);
  }
  if (errorMessage) {
    throw new StepError(errorCode, errorMessage);
  }
  return false;
}

export async function hasVisibleLabels(page, labels) {
  try {
    return await page.evaluate((needles) => {
      const clean = (s) =>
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
        const t = clean(el.innerText || el.textContent);
        for (const n of needles) {
          if (t === n.toLowerCase()) return true;
        }
      }
      return false;
    }, labels);
  } catch (err) {
    if (isTransientFrameError(err)) return false;
    throw err;
  }
}

/**
 * Dismiss non-critical popups, cookie banners, or feature-tour prompts (Feature D7).
 */
export async function dismissPopups(page) {
  try {
    await clickRuleMatch(page, SELECTORS.popups);
  } catch {}
}

/**
 * Human-paced multi-line typing into Facebook's Lexical contenteditable textbox (Features F3 & H4).
 * Handles emojis and multi-paragraph line breaks reliably via sendCharacter chunks + Shift+Enter.
 */
export async function typeHumanMultiline(page, elemHandle, text) {
  const clean = (text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!clean) return false;

  try {
    const origin = new URL(page.url()).origin;
    await page
      .browser()
      .defaultBrowserContext()
      .overridePermissions(origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  } catch {}

  await elemHandle.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  await sleep(220);

  const box = await elemHandle.boundingBox();
  if (box && box.width > 10 && box.height >= 6) {
    await page.mouse.click(box.x + Math.min(24, box.width / 2), box.y + Math.min(10, box.height / 2));
  } else {
    await elemHandle.click();
  }
  await humanPause(250, 420);

  // Method 1: Write to browser clipboard + dispatch real trusted CDP Ctrl+V paste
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

  let currentVal = await elemHandle.evaluate((el) =>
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
      elemHandle,
      clean
    );
    await sleep(450);
    currentVal = await elemHandle.evaluate((el) =>
      ((el.value !== undefined ? el.value : el.innerText) || "").trim()
    );
  }

  // Method 3 fallback: Real character-by-character keyboard.type
  if (!currentVal || currentVal.length < Math.min(5, clean.length)) {
    const lines = clean.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        await page.keyboard.type(lines[i], { delay: randomInt(12, 24) });
      }
      if (i < lines.length - 1) {
        await page.keyboard.down("Shift");
        await page.keyboard.press("Enter");
        await page.keyboard.up("Shift");
        await sleep(randomInt(35, 75));
      }
    }
    await sleep(350);
    currentVal = await elemHandle.evaluate((el) =>
      ((el.value !== undefined ? el.value : el.innerText) || "").trim()
    );
  }

  await page.keyboard.press("Escape").catch(() => {});
  await humanPause(250, 450);
  return Boolean(currentVal && currentVal.length > 0);
}

/**
 * Save PNG screenshot and full DOM HTML dump on failure or dry-run (Feature G3).
 */
export async function capturePageArtifacts(page, label = "failure") {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const safeLabel = String(label).replace(/[^a-zA-Z0-9_-]/g, "_");
  const pngPath = path.join(SCREENSHOTS_DIR, `${stamp}-${safeLabel}.png`);
  const htmlPath = path.join(SCREENSHOTS_DIR, `${stamp}-${safeLabel}.html`);

  let savedPng = null;
  let savedHtml = null;

  if (page) {
    try {
      await page.screenshot({ path: pngPath, fullPage: false });
      savedPng = pngPath;
    } catch {}
    try {
      const html = await page.content();
      fs.writeFileSync(htmlPath, html, "utf-8");
      savedHtml = htmlPath;
    } catch {}
  }

  return { screenshot: savedPng, htmlDump: savedHtml };
}
