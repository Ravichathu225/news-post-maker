/**
 * Facebook session verification, checkpoint/rate-limit guard, cookie backup,
 * Page identity switching, post-publish idempotency check, and selector health-check.
 */

import fs from "node:fs";
import path from "node:path";
import { getPageConfig, ROOT_DIR } from "../config.js";
import { sleep } from "../utils/sleep.js";
import {
  launchOrConnectBrowser,
  openSettledPage,
  preparePage,
  releaseBrowser,
} from "./launch.js";
import {
  clickRuleMatch,
  dismissPopups,
  hasVisibleLabels,
  isTransientFrameError,
  SELECTORS,
  StepError,
} from "./selectors.js";

export const COOKIES_DIR = path.join(ROOT_DIR, "cookies");
fs.mkdirSync(COOKIES_DIR, { recursive: true });

/**
 * Inspect current page for logged-out state, security checkpoint/CAPTCHA, or temporary rate block.
 * NEVER attempts to bypass any checkpoint or challenge — throws typed StepError immediately (Features A3, A6, H7).
 */
export async function assertHealthySession(page) {
  const url = (page.url() || "").toLowerCase();

  if (
    url.includes("/checkpoint/") ||
    url.includes("two_step_verification") ||
    url.includes("/recover/")
  ) {
    throw new StepError(
      "CHECKPOINT_DETECTED",
      "Facebook security checkpoint or 2FA prompt detected. Pausing queue — please complete verification manually in the browser."
    );
  }

  if (url.includes("/login") || url.includes("business.facebook.com/login")) {
    throw new StepError(
      "LOGIN_REQUIRED",
      "Facebook session is logged out. Run 'npm run login' (or click Open Login Browser) to sign in."
    );
  }

  let pageSignals = { hasCheckpointText: false, hasRateBlock: false, hasFullLoginForm: false };
  for (let i = 0; i < 3; i++) {
    try {
      pageSignals = await page.evaluate(() => {
        const bodyText = (document.body?.innerText || "").slice(0, 4000);
        const lower = bodyText.toLowerCase();

        const hasCheckpointText =
          lower.includes("confirm it's you") ||
          lower.includes("confirm your identity") ||
          lower.includes("we suspended your account") ||
          lower.includes("enter the code from your authentication app");

        const hasRateBlock =
          lower.includes("you're temporarily blocked") ||
          lower.includes("you’re temporarily blocked") ||
          lower.includes("we limit how often you can post");

        const email = document.querySelector('form input[name="email"]');
        const pass = document.querySelector('form input[name="pass"]');
        let hasFullLoginForm = false;
        if (email && pass) {
          const r = email.getBoundingClientRect();
          hasFullLoginForm = r.width > 80 && r.height > 20 && !document.querySelector('[role="main"] [role="button"]');
        }

        return { hasCheckpointText, hasRateBlock, hasFullLoginForm };
      });
      break;
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
      await sleep(700);
    }
  }

  if (pageSignals.hasCheckpointText) {
    throw new StepError(
      "CHECKPOINT_DETECTED",
      "Facebook displayed an identity confirmation / security challenge. Queue paused for manual review."
    );
  }

  if (pageSignals.hasRateBlock) {
    throw new StepError(
      "RATE_LIMITED_24H",
      "Facebook reported a temporary posting rate block ('You're temporarily blocked'). Pausing queue for 24h."
    );
  }

  if (pageSignals.hasFullLoginForm) {
    throw new StepError(
      "LOGIN_REQUIRED",
      "Facebook login form detected. Please sign in manually once using login mode."
    );
  }
}

/**
 * Switch into the Facebook Page identity if viewing the Page as personal profile (Feature A5).
 */
export async function ensureActingAsPage(page) {
  await dismissPopups(page);
  const switched = await clickRuleMatch(page, SELECTORS.switchProfile);
  if (switched) {
    await sleep(3800);
    await clickRuleMatch(page, SELECTORS.switchConfirmDialog, { inDialogOnly: true });
    await sleep(3000);
  }
}

/**
 * Export session cookies as a local JSON backup in cookies/<pageKey>.json (Feature A4).
 */
export async function exportCookiesBackup(page, pageKey = "main") {
  try {
    const client = await page.createCDPSession();
    const { cookies } = await client.send("Network.getAllCookies");
    const fbCookies = (cookies || []).filter((c) => (c.domain || "").includes("facebook.com"));
    if (fbCookies.length > 0) {
      const outPath = path.join(COOKIES_DIR, `${pageKey}.cookies.json`);
      fs.writeFileSync(outPath, JSON.stringify(fbCookies, null, 2), "utf-8");
      return outPath;
    }
  } catch {}
  return null;
}

export async function importCookiesBackup(page, pageKey = "main") {
  const inPath = path.join(COOKIES_DIR, `${pageKey}.cookies.json`);
  if (!fs.existsSync(inPath)) return false;
  try {
    const cookies = JSON.parse(fs.readFileSync(inPath, "utf-8"));
    if (Array.isArray(cookies) && cookies.length > 0) {
      const client = await page.createCDPSession();
      await client.send("Network.setCookies", { cookies });
      return true;
    }
  } catch {}
  return false;
}

/**
 * Idempotency & Post-Publish Verification (Features G2 & G7):
 * Checks the Page feed to see if a post containing the first ~45 chars of `caption`
 * already exists near the top of the Page, preventing duplicate posts after a crash.
 */
export async function verifyPostAlreadyOnPage(browser, pageCfg, caption) {
  const cleanSnippet = (caption || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
  if (!cleanSnippet || cleanSnippet.length < 12 || !pageCfg.url) {
    return { exists: false, postUrl: null };
  }

  let checkPage = null;
  try {
    checkPage = await preparePage(browser);
    await checkPage.goto(pageCfg.url, { waitUntil: "domcontentloaded", timeout: 35000 });
    await sleep(3500);
    await assertHealthySession(checkPage);

    const found = await checkPage.evaluate((needle) => {
      const lowerNeedle = needle.toLowerCase();
      const bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").toLowerCase();
      if (!bodyText.includes(lowerNeedle)) return { exists: false, postUrl: null };

      // Attempt to locate permalink anchor near matching article
      const links = Array.from(document.querySelectorAll('a[href*="/posts/"], a[href*="/videos/"], a[href*="/reel/"], a[href*="story_fbid="]'));
      return {
        exists: true,
        postUrl: links.length > 0 ? links[0].href : null,
      };
    }, cleanSnippet);

    return found;
  } catch {
    return { exists: false, postUrl: null };
  } finally {
    if (checkPage) {
      try {
        await checkPage.close();
      } catch {}
    }
  }
}

/**
 * Open a visible login browser for one-time manual login & 2FA (Feature A2).
 */
export async function openManualLoginBrowser(pageKey = "main") {
  const pageCfg = getPageConfig(pageKey);
  const targetUrl = pageCfg.business_suite_url || pageCfg.url || "https://www.facebook.com/";

  const { browser } = await launchOrConnectBrowser({
    profileDir: pageCfg.resolved_profile_dir,
    forceHeadful: true,
  });

  try {
    const page = await openSettledPage(browser, targetUrl);
    await importCookiesBackup(page, pageKey);
  } finally {
    await releaseBrowser(browser, { keepOpen: true });
  }

  return {
    ok: true,
    pageKey,
    targetUrl,
    profileDir: pageCfg.resolved_profile_dir,
  };
}

/**
 * Selector Health Check in non-destructive dry-run mode (Feature G8).
 */
export async function runSelectorHealthCheck(pageKey = "main") {
  const pageCfg = getPageConfig(pageKey);
  const report = {
    pageKey,
    checkedAt: new Date().toISOString(),
    sessionOk: false,
    businessSuiteCreateReel: false,
    pageFeedComposer: false,
    errors: [],
  };

  const { browser } = await launchOrConnectBrowser({
    profileDir: pageCfg.resolved_profile_dir,
    forceHeadful: true,
  });

  let page = null;
  try {
    page = await preparePage(browser);
    if (pageCfg.business_suite_url) {
      await page.goto(pageCfg.business_suite_url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await sleep(3500);
      await assertHealthySession(page);
      report.sessionOk = true;
      report.businessSuiteCreateReel = await hasVisibleLabels(page, ["Create Reel", "Create reel", "Create Post"]);
      await exportCookiesBackup(page, pageKey);
    }

    if (pageCfg.url) {
      await page.goto(pageCfg.url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await sleep(3500);
      await assertHealthySession(page);
      report.sessionOk = true;
      await ensureActingAsPage(page);
      report.pageFeedComposer = await hasVisibleLabels(page, ["Photo/video", "Create a post", "Manage"]);
    }
  } catch (err) {
    report.errors.push(`${err.code || "ERR"}: ${err.message}`);
  } finally {
    if (page) {
      try {
        await page.close();
      } catch {}
    }
    await releaseBrowser(browser, { keepOpen: true });
  }

  return report;
}
