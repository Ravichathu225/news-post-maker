import fs from "node:fs";
import path from "node:path";
import { Publisher } from "./Publisher.js";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

/**
 * Official Meta Graph API swap-in driver (Section 3 recommendation).
 */
export class GraphApiPublisher extends Publisher {
  async publish(job, { onStep = () => {} } = {}) {
    const pageId = (process.env.FB_PAGE_ID || "").trim();
    const token = (process.env.FB_PAGE_ACCESS_TOKEN || "").trim();
    if (!pageId || !token) {
      throw new Error("GraphApiPublisher requires FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN in .env.");
    }

    if (this.config.mode?.dry_run) {
      onStep("graph_api_dry_run");
      return {
        result: "dry_run",
        postUrl: null,
        message: "GraphApiPublisher dry-run completed without calling Meta API.",
      };
    }

    onStep("graph_api_uploading", { type: job.type });

    if (job.type === "video" || job.type === "reel") {
      const filePath = job.media_paths[0];
      const buf = fs.readFileSync(filePath);
      const form = new FormData();
      form.append("access_token", token);
      form.append("description", job.caption || "");
      form.append("published", "true");
      form.append("source", new Blob([buf], { type: "video/mp4" }), path.basename(filePath));

      const resp = await fetch(`${GRAPH_BASE}/${pageId}/videos`, { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || `Graph API video HTTP ${resp.status}`);
      return {
        result: "success",
        postUrl: `https://www.facebook.com/${pageId}/videos/${data.id}`,
        message: "Published video via Meta Graph API.",
      };
    }

    if (job.type === "photo" || job.type === "photos") {
      const filePath = job.media_paths[0];
      const buf = fs.readFileSync(filePath);
      const form = new FormData();
      form.append("access_token", token);
      form.append("caption", job.caption || "");
      form.append("published", "true");
      form.append("source", new Blob([buf]), path.basename(filePath));

      const resp = await fetch(`${GRAPH_BASE}/${pageId}/photos`, { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || `Graph API photo HTTP ${resp.status}`);
      const postId = data.post_id || data.id;
      return {
        result: "success",
        postUrl: `https://www.facebook.com/${postId}`,
        message: "Published photo via Meta Graph API.",
      };
    }

    // Text or Link post
    const params = new URLSearchParams({
      access_token: token,
      message: job.caption || "",
    });
    if (job.link_url) params.set("link", job.link_url);

    const resp = await fetch(`${GRAPH_BASE}/${pageId}/feed`, {
      method: "POST",
      body: params,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error?.message || `Graph API feed HTTP ${resp.status}`);
    return {
      result: "success",
      postUrl: `https://www.facebook.com/${data.id}`,
      message: "Published feed post via Meta Graph API.",
    };
  }
}
