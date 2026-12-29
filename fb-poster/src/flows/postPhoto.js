import { SELECTORS, typeHumanMultiline, waitAndClickRule } from "../browser/selectors.js";
import { sleep } from "../utils/sleep.js";
import {
  attachFilesToDialogInput,
  finalizeFeedComposerPublish,
  findComposerTextbox,
  openPageAndPrepareFeed,
  pollComposerUploadProgress,
} from "./postHelpers.js";

/**
 * Handles single-photo (C2) and multi-photo album (C3) Page posts.
 */
export async function runPostPhotoFlow({ page, pageCfg, job, config, onStep }) {
  await openPageAndPrepareFeed(page, pageCfg, onStep);

  onStep("opening_photo_composer");
  await waitAndClickRule(page, SELECTORS.pageComposer.openPhotoOrVideo, {
    timeoutMs: 15000,
    errorCode: "STEP_OPEN_COMPOSER_TIMEOUT",
    errorMessage: "Could not find 'Photo/video' composer button on Page.",
  });

  await sleep(2000);

  onStep("attaching_photos", { count: job.media_paths.length });
  await attachFilesToDialogInput(page, job.media_paths, "image");
  await sleep(1800);

  if (job.caption && job.caption.trim()) {
    const textbox = await findComposerTextbox(page, { inDialogPreferred: true });
    if (textbox) {
      onStep("typing_caption");
      try {
        await typeHumanMultiline(page, textbox, job.caption);
      } finally {
        await textbox.dispose();
      }
    }
  }

  await pollComposerUploadProgress(page, onStep, 90000);
  await sleep(2500);

  return finalizeFeedComposerPublish(page, {
    pageCfg,
    job,
    mode: config.mode,
    onStep,
  });
}
