import { SELECTORS, StepError, typeHumanMultiline, waitAndClickRule } from "../browser/selectors.js";
import { sleep } from "../utils/sleep.js";
import {
  finalizeFeedComposerPublish,
  findComposerTextbox,
  openPageAndPrepareFeed,
} from "./postHelpers.js";

/**
 * Handles text-only posts (C1) and link-preview posts (C6).
 */
export async function runPostTextOrLinkFlow({ page, pageCfg, job, config, onStep }) {
  await openPageAndPrepareFeed(page, pageCfg, onStep);

  onStep("opening_text_composer");
  await waitAndClickRule(page, SELECTORS.pageComposer.openTextOrLink, {
    timeoutMs: 15000,
    errorCode: "STEP_OPEN_COMPOSER_TIMEOUT",
    errorMessage: "Could not find 'What's on your mind / Create post' composer on Page.",
  });

  await sleep(2000);

  const textbox = await findComposerTextbox(page, { inDialogPreferred: true });
  if (!textbox) {
    throw new StepError("STEP_TEXTBOX_NOT_FOUND", "Composer opened, but Lexical text box was not found.");
  }

  try {
    if (job.type === "link" && job.link_url) {
      onStep("attaching_link_preview", { link_url: job.link_url });
      await typeHumanMultiline(page, textbox, job.link_url);
      await page.keyboard.press("Space");
      // Wait for Facebook to fetch & attach the OpenGraph link preview card
      await sleep(4200);
      if (job.caption && job.caption.trim()) {
        await page.keyboard.down("Control");
        await page.keyboard.press("KeyA");
        await page.keyboard.up("Control");
        await page.keyboard.press("Backspace");
        await sleep(300);
        await typeHumanMultiline(page, textbox, job.caption);
      }
    } else {
      onStep("typing_caption");
      await typeHumanMultiline(page, textbox, job.caption || "");
    }
  } finally {
    await textbox.dispose();
  }

  await sleep(1500);
  return finalizeFeedComposerPublish(page, {
    pageCfg,
    job,
    mode: config.mode,
    onStep,
  });
}
