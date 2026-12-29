import { launchOrConnectBrowser, preparePage, releaseBrowser } from "../browser/launch.js";
import { capturePageArtifacts } from "../browser/selectors.js";
import { exportCookiesBackup, verifyPostAlreadyOnPage } from "../browser/session.js";
import { getPageConfig } from "../config.js";
import { runPostPhotoFlow } from "../flows/postPhoto.js";
import { runPostReelFlow } from "../flows/postReel.js";
import { runPostTextOrLinkFlow } from "../flows/postText.js";
import { runPostVideoFlow } from "../flows/postVideo.js";
import { Publisher } from "./Publisher.js";

export class PuppeteerPublisher extends Publisher {
  async publish(job, { onStep = () => {}, checkIdempotency = false } = {}) {
    const pageCfg = getPageConfig(job.page_key, this.config);
    const forceHeadful = Boolean(this.config.mode?.require_approval);

    const { browser } = await launchOrConnectBrowser({
      profileDir: pageCfg.resolved_profile_dir,
      forceHeadful,
    });

    let activePage = null;
    let keepOpen = Boolean(this.config.browser?.keep_open_after_post);

    try {
      // Idempotency guard (Feature G2): if recovering after an earlier attempt/crash, check Page first!
      if (checkIdempotency && job.caption) {
        onStep("idempotency_verify_before_retry");
        const existing = await verifyPostAlreadyOnPage(browser, pageCfg, job.caption);
        if (existing.exists) {
          onStep("idempotency_post_already_live", { postUrl: existing.postUrl });
          return {
            result: "success",
            postUrl: existing.postUrl || pageCfg.url,
            message: "Idempotency check confirmed post was already live on Page; skipped duplicate upload.",
          };
        }
      }

      activePage = await preparePage(browser);
      await activePage.bringToFront();

      let outcome;
      if (job.type === "reel") {
        outcome = await runPostReelFlow({
          browser,
          page: activePage,
          pageCfg,
          job,
          config: this.config,
          onStep,
        });
        if (outcome.activePage) {
          activePage = outcome.activePage;
        }
      } else if (job.type === "photo" || job.type === "photos") {
        outcome = await runPostPhotoFlow({
          page: activePage,
          pageCfg,
          job,
          config: this.config,
          onStep,
        });
      } else if (job.type === "video") {
        outcome = await runPostVideoFlow({
          page: activePage,
          pageCfg,
          job,
          config: this.config,
          onStep,
        });
      } else {
        outcome = await runPostTextOrLinkFlow({
          page: activePage,
          pageCfg,
          job,
          config: this.config,
          onStep,
        });
      }

      if (outcome.keepBrowserOpen) {
        keepOpen = true;
      }

      await exportCookiesBackup(activePage, job.page_key);

      if (!keepOpen && activePage) {
        try {
          await activePage.close();
          activePage = null;
        } catch {}
      }

      return outcome;
    } catch (err) {
      // Capture failure screenshot + HTML dump (Feature G3) before unwinding
      const artifacts = await capturePageArtifacts(activePage, `job-${job.id}-err-${err.code || "fail"}`);
      err.screenshot = artifacts.screenshot;
      err.htmlDump = artifacts.htmlDump;
      keepOpen = true; // Leave browser accessible on checkpoint/login errors
      throw err;
    } finally {
      await releaseBrowser(browser, { keepOpen });
    }
  }
}
