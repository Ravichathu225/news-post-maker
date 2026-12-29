/**
 * Meta Business Suite Create Reel flow (Features C5 & D6):
 *   1. Open Business Suite Home (`business.facebook.com/latest/home?asset_id=...`)
 *   2. Click "Create Reel" and switch onto the newly opened `reels_composer` tab
 *   3. Click "Add video" (video) or "Add photos" (photo) with trusted click + FileChooser
 *   4. Fill Reel details -> Description (`Write in the dialogue box to include text with your post.`)
 *   5. Monitor upload % up to `upload_timeout_sec` until "Next" enables
 *   6. Advance Create -> Next -> Edit -> Next -> Share
 *   7. Optional native UI Schedule: click "Schedule" + fill Date & React Aria hours/minutes spinbuttons
 *   8. Dry-run / Require-approval / Click final "Schedule" or "Share"
 */

import path from "node:path";
import { openSettledPage } from "../browser/launch.js";
import {
  capturePageArtifacts,
  clickRuleMatch,
  dismissPopups,
  hasVisibleLabels,
  isTransientFrameError,
  SELECTORS,
  StepError,
  typeHumanMultiline,
  waitAndClickRule,
  waitForPageSettled,
} from "../browser/selectors.js";
import { assertHealthySession } from "../browser/session.js";
import { sleep } from "../utils/sleep.js";
import { captureNewestPostPermalink, postFirstCommentOnFeed } from "./postHelpers.js";

function isVideoFile(filePath) {
  const ext = path.extname(filePath || "").toLowerCase();
  return [".mp4", ".mov", ".webm", ".m4v", ".avi"].includes(ext);
}

async function fillReelDescriptionBox(page, caption) {
  if (!caption || !caption.trim()) return;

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
    return;
  }
  try {
    await typeHumanMultiline(page, box, caption);
  } finally {
    await box.dispose();
  }
}

async function fillBusinessSuiteScheduleInputs(page, scheduledIso) {
  if (!scheduledIso) return;
  const dt = new Date(scheduledIso);
  if (Number.isNaN(dt.getTime()) || dt.getTime() < Date.now() + 20 * 60000) {
    // Meta Business Suite requires at least ~20 minutes in the future
    dt.setTime(Date.now() + 30 * 60000);
  }

  const yyyy = String(dt.getFullYear());
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hour24 = dt.getHours();
  const minStr = String(dt.getMinutes()).padStart(2, "0");
  const isPM = hour24 >= 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  const rs = SELECTORS.businessSuiteReel;
  const dateInp = await page.$(rs.dateInputCss);
  if (dateInp) {
    try {
      const ph = await dateInp.evaluate((el) => (el.placeholder || "").toLowerCase());
      const formatted = ph.startsWith("mm") ? `${mm}/${dd}/${yyyy}` : `${dd}/${mm}/${yyyy}`;
      await dateInp.click({ clickCount: 3 });
      await sleep(100);
      await page.keyboard.down("Control");
      await page.keyboard.press("KeyA");
      await page.keyboard.up("Control");
      await page.keyboard.press("Backspace");
      await page.keyboard.type(formatted, { delay: 35 });
      await page.keyboard.press("Tab");
      await sleep(300);
    } finally {
      await dateInp.dispose();
    }
  }

  const meridiemSpin = await page.$(rs.meridiemSpinCss);
  const use12Hour = Boolean(meridiemSpin);

  const hrSpin = await page.$(rs.hoursSpinCss);
  if (hrSpin) {
    try {
      await hrSpin.click();
      await sleep(80);
      await page.keyboard.type(String(use12Hour ? hour12 : hour24).padStart(2, "0"), { delay: 45 });
      await sleep(150);
    } finally {
      await hrSpin.dispose();
    }
  }

  const minSpin = await page.$(rs.minutesSpinCss);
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

export async function runPostReelFlow({ browser, page: initialPage, pageCfg, job, config, onStep }) {
  let page = initialPage;
  const rs = SELECTORS.businessSuiteReel;
  const mediaFile = job.media_paths[0];
  const mediaKind = isVideoFile(mediaFile) ? "video" : "photo";

  const suiteHomeUrl =
    pageCfg.business_suite_url ||
    (pageCfg.asset_id
      ? `https://business.facebook.com/latest/home?asset_id=${pageCfg.asset_id}`
      : "https://business.facebook.com/latest/home");

  const assetId =
    pageCfg.asset_id || (suiteHomeUrl.match(/[?&]asset_id=(\d+)/) || [])[1] || "";
  const directReelUrl = assetId
    ? `https://business.facebook.com/latest/reels_composer/?ref=biz_web_home_create_reel&asset_id=${assetId}&context_ref=HOME`
    : suiteHomeUrl;

  if (page) {
    try {
      await page.close();
    } catch {}
  }

  onStep("opening_reels_composer", { url: directReelUrl });
  page = await openSettledPage(browser, directReelUrl, 2800);
  await assertHealthySession(page);
  await dismissPopups(page);

  // Fallback: if URL landed on Business Suite Home instead of reels_composer, click Create Reel safely
  if (
    !page.url().includes("reels_composer") &&
    !(await hasVisibleLabels(page, ["Add video", "Add photos"]))
  ) {
    const beforePages = new Set(await browser.pages());
    onStep("clicking_create_reel");
    await waitAndClickRule(page, rs.createReelButton, {
      timeoutMs: 18000,
      errorCode: "STEP_CREATE_REEL_NOT_FOUND",
      errorMessage: "Could not find 'Create Reel' button on Meta Business Suite Home.",
    });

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

  // 2. Click "Add video" or "Add photos" with trusted CDP click + FileChooser
  const addButtons = mediaKind === "video" ? rs.addVideoButton : rs.addPhotosButton;
  for (let i = 0; i < 20; i++) {
    if (await hasVisibleLabels(page, mediaKind === "video" ? ["Add video"] : ["Add photos", "Add photo"])) {
      break;
    }
    await sleep(600);
  }

  onStep(`attaching_reel_${mediaKind}`, { file: mediaFile });
  const fcPromise = page.waitForFileChooser({ timeout: 10000 });
  const clickedAdd = await clickRuleMatch(page, addButtons);
  if (!clickedAdd) {
    fcPromise.catch(() => {});
    throw new StepError("STEP_REEL_ADD_MEDIA_NOT_FOUND", "Could not click 'Add video' / 'Add photos' button.");
  }
  const chooser = await fcPromise;
  await chooser.accept([mediaFile]);
  await sleep(1800);

  // 3. Poll upload % until Step 1 "Next" enables, THEN fill Reel Description via trusted Ctrl+V
  // so Thumbnail mounting never shifts or resets Draft.js EditorState!
  const maxWaitMs = (Number(config.browser?.upload_timeout_sec) || 240) * 1000;
  const uploadDeadline = Date.now() + maxWaitMs;
  let lastPct = "";
  let step1NextClicked = false;

  while (Date.now() < uploadDeadline) {
    let pct = "";
    try {
      pct = await page.evaluate(() => {
        const m = (document.body?.innerText || "").match(/\b(\d{1,3})%/);
        return m ? `${m[1]}%` : "";
      });
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
    }
    if (pct && pct !== lastPct) {
      lastPct = pct;
      onStep(`reel_upload_${pct}`);
    }

    const nextEnabled = await page
      .evaluate(() => {
        const clean = (s) =>
          (s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        const btns = Array.from(document.querySelectorAll('div[role="button"], button')).filter(
          (el) => el.getBoundingClientRect().width > 4 && clean(el.innerText) === "next"
        );
        const last = btns[btns.length - 1];
        return Boolean(last && last.getAttribute("aria-disabled") !== "true" && !last.disabled);
      })
      .catch(() => false);

    if (nextEnabled) {
      if (job.caption && job.caption.trim()) {
        onStep("typing_reel_description");
        await fillReelDescriptionBox(page, job.caption);
        await sleep(600);
      }

      if (await clickRuleMatch(page, rs.nextButton, { pickLast: true })) {
        step1NextClicked = true;
        break;
      }
    }
    await sleep(1500);
  }

  if (!step1NextClicked) {
    throw new StepError(
      "STEP_REEL_UPLOAD_TIMEOUT",
      "Reel upload did not enable the 'Next' button within the configured timeout."
    );
  }

  onStep("reel_edit_step");
  await sleep(2600);

  // 5. Advance Edit -> Share
  if (!(await hasVisibleLabels(page, ["Share now", "Save as draft"]))) {
    await waitAndClickRule(page, rs.nextButton, {
      pickLast: true,
      timeoutMs: 30000,
      errorCode: "STEP_REEL_EDIT_NEXT_TIMEOUT",
      errorMessage: "Could not advance from Reel Edit step to Share step.",
    });
    await sleep(2600);
  }

  onStep("reel_share_step");

  // 6. Optional Native Meta Business Suite UI Schedule (Feature D6)
  const useNativeSchedule = Boolean(job.native_fb_schedule || config.mode?.use_native_fb_schedule);
  if (useNativeSchedule) {
    onStep("ticking_reel_schedule");
    await waitAndClickRule(page, rs.scheduleToggle, {
      pickLast: false,
      timeoutMs: 15000,
      errorCode: "STEP_SCHEDULE_TOGGLE_NOT_FOUND",
      errorMessage: "Could not locate 'Schedule' option on Reel Share screen.",
    });
    await sleep(1400);
    await fillBusinessSuiteScheduleInputs(page, job.scheduled_at);
  }

  // 7. Dry-run / Approval / Final Submit
  if (config.mode?.dry_run) {
    onStep("dry_run_complete");
    const art = await capturePageArtifacts(page, `job-${job.id}-reel-dry-run`);
    return {
      activePage: page,
      result: "dry_run",
      postUrl: null,
      screenshot: art.screenshot,
      message: "Reel dry-run completed cleanly on Share screen without clicking submit.",
    };
  }

  if (config.mode?.require_approval) {
    onStep("awaiting_manual_approval");
    const art = await capturePageArtifacts(page, `job-${job.id}-reel-approval`);
    return {
      activePage: page,
      result: "awaiting_approval",
      postUrl: page.url(),
      screenshot: art.screenshot,
      keepBrowserOpen: true,
      message: useNativeSchedule
        ? "Reel uploaded and 'Schedule' ticked — waiting for your manual click in Chrome."
        : "Reel uploaded on Share screen — waiting for your manual click in Chrome.",
    };
  }

  const finalButtons = useNativeSchedule ? rs.finalScheduleSubmit : rs.finalShareSubmit;
  onStep(useNativeSchedule ? "clicking_final_schedule" : "clicking_final_share");

  await waitAndClickRule(page, finalButtons, {
    pickLast: true,
    timeoutMs: 25000,
    errorCode: "STEP_FINAL_SUBMIT_TIMEOUT",
    errorMessage: `Final Reel '${useNativeSchedule ? "Schedule" : "Share"}' button stayed disabled.`,
  });

  await sleep(7500);

  let postUrl = null;
  if (!useNativeSchedule && pageCfg.url) {
    postUrl = await captureNewestPostPermalink(page, pageCfg);
    if (job.first_comment && job.first_comment.trim()) {
      await postFirstCommentOnFeed(page, postUrl || pageCfg.url, job.first_comment, onStep);
    }
  }

  return {
    activePage: page,
    result: "success",
    postUrl: postUrl || suiteHomeUrl,
    message: useNativeSchedule
      ? "Reel scheduled in Meta Business Suite."
      : "Reel published via Meta Business Suite.",
  };
}
