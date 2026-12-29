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
 * Handles Page Feed video posts (C4) with long upload progress polling.
 */
export async function runPostVideoFlow({ page, pageCfg, job, config, onStep }) {
  await openPageAndPrepareFeed(page, pageCfg, onStep);

  onStep("opening_video_composer");
  await waitAndClickRule(page, SELECTORS.pageComposer.openPhotoOrVideo, {
    timeoutMs: 15000,
    errorCode: "STEP_OPEN_COMPOSER_TIMEOUT",
    errorMessage: "Could not find 'Photo/video' composer button on Page.",
  });

  await sleep(2200);

  onStep("attaching_video", { file: job.media_paths[0] });
  await attachFilesToDialogInput(page, [job.media_paths[0]], "video");
  await sleep(2000);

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

  const maxWaitMs = (Number(config.browser?.upload_timeout_sec) || 240) * 1000;
  await pollComposerUploadProgress(page, onStep, maxWaitMs);
  await sleep(3500);

  return finalizeFeedComposerPublish(page, {
    pageCfg,
    job,
    mode: config.mode,
    onStep,
  });
}
