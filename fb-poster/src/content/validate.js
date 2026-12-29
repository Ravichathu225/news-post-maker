import fs from "node:fs";
import path from "node:path";

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".m4v"]);

const MAX_IMAGE_BYTES = 30 * 1024 * 1024;          // 30 MB
const MAX_VIDEO_BYTES = 1500 * 1024 * 1024;        // 1.5 GB

export function inferPostTypeFromFiles(mediaPaths = [], defaultType = "auto") {
  if (defaultType && defaultType !== "auto") return defaultType;
  if (!mediaPaths || mediaPaths.length === 0) return "text";
  if (mediaPaths.length > 1) return "photos";
  const ext = path.extname(mediaPaths[0]).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return "reel";
  if (IMAGE_EXTS.has(ext)) return "reel"; // Meta Business Suite Create Reel supports both video & photo!
  return "photo";
}

/**
 * Pre-flight validation for job definition & media files (Feature B6).
 */
export function validateJobInput({ type, mediaPaths = [], caption = "", linkUrl = "" }) {
  const validTypes = new Set(["text", "link", "photo", "photos", "video", "reel"]);
  if (!validTypes.has(type)) {
    throw new Error(`Invalid post type '${type}'. Must be one of: ${Array.from(validTypes).join(", ")}`);
  }

  if (type === "text" && !(caption || "").trim()) {
    throw new Error("Text-only post requires a non-empty caption.");
  }

  if (type === "link" && !(linkUrl || "").trim()) {
    throw new Error("Link post requires a valid link_url.");
  }

  if (["photo", "photos", "video", "reel"].includes(type)) {
    if (!Array.isArray(mediaPaths) || mediaPaths.length === 0) {
      throw new Error(`Post type '${type}' requires at least one media file.`);
    }

    for (const filePath of mediaPaths) {
      if (!fs.existsSync(filePath)) {
        throw new Error(`Media file does not exist: ${filePath}`);
      }
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size === 0) {
        throw new Error(`Media file is empty or invalid: ${filePath}`);
      }

      const ext = path.extname(filePath).toLowerCase();
      if (type === "photo" || type === "photos") {
        if (!IMAGE_EXTS.has(ext)) {
          throw new Error(`Unsupported image format '${ext}' for ${filePath}.`);
        }
        if (stat.size > MAX_IMAGE_BYTES) {
          throw new Error(`Image exceeds 30 MB limit: ${filePath}`);
        }
      } else if (type === "video") {
        if (!VIDEO_EXTS.has(ext)) {
          throw new Error(`Unsupported video format '${ext}' for ${filePath}.`);
        }
        if (stat.size > MAX_VIDEO_BYTES) {
          throw new Error(`Video exceeds 1.5 GB limit: ${filePath}`);
        }
      } else if (type === "reel") {
        if (!VIDEO_EXTS.has(ext) && !IMAGE_EXTS.has(ext)) {
          throw new Error(`Unsupported Reel media format '${ext}' for ${filePath}.`);
        }
        if (stat.size > MAX_VIDEO_BYTES) {
          throw new Error(`Reel media exceeds 1.5 GB limit: ${filePath}`);
        }
      }
    }
  }

  return true;
}
