import {
  capturePageArtifacts,
  clickRuleMatch,
  dismissPopups,
  isTransientFrameError,
  SELECTORS,
  StepError,
  typeHumanMultiline,
  waitAndClickRule,
  waitForPageSettled,
} from "../browser/selectors.js";
import { assertHealthySession, ensureActingAsPage } from "../browser/session.js";
import { humanPause, sleep } from "../utils/sleep.js";

export async function openPageAndPrepareFeed(page, pageCfg, onStep) {
  if (!pageCfg.url) {
    throw new StepError("MISSING_PAGE_URL", `Page '${pageCfg.key}' is missing 'url' in config.yaml.`);
  }
  onStep("navigating_to_page", { url: pageCfg.url });
  await page.goto(pageCfg.url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await waitForPageSettled(page, 2600);
  await assertHealthySession(page);
  await ensureActingAsPage(page);
  await dismissPopups(page);
}

export async function findComposerTextbox(page, { inDialogPreferred = true } = {}) {
  const handle = await page.evaluateHandle((dlgPref) => {
    const isVisible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 30 && r.height >= 10;
    };
    if (dlgPref) {
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter(isVisible);
      if (dialogs.length > 0) {
        const boxes = Array.from(
          dialogs[dialogs.length - 1].querySelectorAll('div[contenteditable="true"][role="textbox"]')
        ).filter(isVisible);
        if (boxes.length > 0) return boxes[0];
      }
    }
    const all = Array.from(
      document.querySelectorAll('div[contenteditable="true"][role="textbox"]')
    ).filter(isVisible);
    return all.length > 0 ? all[all.length - 1] : null;
  }, inDialogPreferred);

  const elem = handle.asElement();
  if (!elem) await handle.dispose();
  return elem;
}

export async function attachFilesToDialogInput(page, mediaPaths, wantType = "image") {
  const findInput = async (dialogOnly) => {
    const h = await page.evaluateHandle(
      (kind, dlgOnly) => {
        let root = document;
        if (dlgOnly) {
          const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
          if (dialogs.length === 0) return null;
          root = dialogs[dialogs.length - 1];
        }
        const inputs = Array.from(root.querySelectorAll('input[type="file"]'));
        const matching = inputs.filter((inp) => {
          const acc = (inp.getAttribute("accept") || "").toLowerCase();
          return !acc || (kind === "video" ? acc.includes("video") : acc.includes("image"));
        });
        const pool = matching.length > 0 ? matching : inputs;
        return pool.length > 0 ? pool[pool.length - 1] : null;
      },
      wantType,
      dialogOnly
    );
    const el = h.asElement();
    if (!el) await h.dispose();
    return el;
  };

  let input = await findInput(true);
  if (!input) {
    await clickRuleMatch(page, SELECTORS.pageComposer.addMediaInsideDialog, { inDialogOnly: true });
    await sleep(1000);
    input = (await findInput(true)) || (await findInput(false));
  }

  if (!input) {
    throw new StepError("STEP_ATTACH_FILE_TIMEOUT", "Could not locate <input type='file'> in Page composer.");
  }

  try {
    await input.uploadFile(...mediaPaths);
  } finally {
    await input.dispose();
  }
}

export async function pollComposerUploadProgress(page, onStep, maxWaitMs = 240000) {
  const start = Date.now();
  let lastPctLogged = "";

  while (Date.now() - start < maxWaitMs) {
    let state;
    try {
      state = await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
      const root = dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;
      const text = (root.innerText || "").slice(0, 2500);
      const lower = text.toLowerCase();

      if (
        lower.includes("video couldn't be uploaded") ||
        lower.includes("something went wrong with your video") ||
        lower.includes("unsupported file")
      ) {
        return { error: "Facebook rejected the uploaded media file." };
      }

      const pctMatch = text.match(/\b(\d{1,3})%/);
      const pct = pctMatch ? `${pctMatch[1]}%` : "";

      const btns = Array.from(root.querySelectorAll('div[role="button"], button'));
      const postOrNext = btns.find((el) => {
        const t = (el.innerText || el.getAttribute("aria-label") || "")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .trim()
          .toLowerCase();
        return (t === "post" || t === "publish" || t === "next") && el.getAttribute("aria-disabled") !== "true";
      });

      return { ready: Boolean(postOrNext), pct };
      });
    } catch (err) {
      if (!isTransientFrameError(err)) throw err;
      await sleep(700);
      continue;
    }

    if (state.error) {
      throw new StepError("MEDIA_REJECTED", state.error);
    }
    if (state.pct && state.pct !== lastPctLogged) {
      lastPctLogged = state.pct;
      onStep(`upload_${state.pct}`);
    }
    if (state.ready) {
      return true;
    }
    await sleep(1500);
  }

  throw new StepError("STEP_UPLOAD_PROCESSING_TIMEOUT", "Timed out waiting for Facebook composer Post button to enable.");
}

export async function finalizeFeedComposerPublish(page, { pageCfg, job, mode, onStep }) {
  if (mode.dry_run) {
    onStep("dry_run_complete");
    const art = await capturePageArtifacts(page, `job-${job.id}-dry-run`);
    return {
      result: "dry_run",
      postUrl: null,
      screenshot: art.screenshot,
      message: "Dry-run completed cleanly before clicking Post.",
    };
  }

  if (mode.require_approval) {
    onStep("awaiting_manual_approval");
    const art = await capturePageArtifacts(page, `job-${job.id}-approval`);
    return {
      result: "awaiting_approval",
      postUrl: pageCfg.url,
      screenshot: art.screenshot,
      keepBrowserOpen: true,
      message: "Composer filled and paused for your manual Post click.",
    };
  }

  // Handle Facebook's optional 2-step Next -> Post flow
  const clickedNext = await clickRuleMatch(page, SELECTORS.pageComposer.nextButton, { inDialogOnly: true });
  if (clickedNext) {
    onStep("clicked_composer_next");
    await sleep(2200);
  }

  onStep("clicking_post");
  await waitAndClickRule(page, SELECTORS.pageComposer.publishButton, {
    inDialogOnly: true,
    pickLast: true,
    timeoutMs: 30000,
    errorCode: "STEP_CLICK_POST_TIMEOUT",
    errorMessage: "Post button did not become clickable within 30s.",
  });

  await sleep(job.type === "video" ? 10000 : 6000);
  onStep("capturing_post_url");
  const postUrl = await captureNewestPostPermalink(page, pageCfg);

  if (job.first_comment && job.first_comment.trim()) {
    await postFirstCommentOnFeed(page, postUrl || pageCfg.url, job.first_comment, onStep);
  }

  return {
    result: "success",
    postUrl: postUrl || pageCfg.url,
    message: "Published to Facebook Page feed.",
  };
}

export async function captureNewestPostPermalink(page, pageCfg) {
  try {
    if (pageCfg.url && !page.url().startsWith(pageCfg.url)) {
      await page.goto(pageCfg.url, { waitUntil: "domcontentloaded", timeout: 35000 });
      await sleep(3500);
    } else {
      await sleep(2000);
    }

    return await page.evaluate(() => {
      const anchors = Array.from(
        document.querySelectorAll('a[href*="/posts/"], a[href*="/videos/"], a[href*="/reel/"], a[href*="story_fbid="]')
      );
      for (const a of anchors) {
        if (a.href && a.href.startsWith("http")) {
          return a.href.split("?")[0];
        }
      }
      return null;
    });
  } catch {
    return null;
  }
}

export async function postFirstCommentOnFeed(page, targetUrl, commentText, onStep) {
  try {
    onStep("posting_first_comment");
    if (targetUrl && page.url() !== targetUrl) {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 35000 });
      await sleep(3500);
    }

    for (const css of SELECTORS.pageComposer.firstCommentBox) {
      const box = await page.$(css);
      if (box) {
        await typeHumanMultiline(page, box, commentText);
        await page.keyboard.press("Enter");
        await box.dispose();
        await humanPause(1500, 2500);
        onStep("first_comment_posted");
        return true;
      }
    }
  } catch {}
  return false;
}
