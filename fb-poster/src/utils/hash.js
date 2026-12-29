import crypto from "node:crypto";
import fs from "node:fs";

/**
 * Compute a deterministic SHA-256 content hash across media files + normalized caption + page + type
 * to prevent accidental duplicate queueing (Feature B7).
 */
export function computeContentHash({ pageKey = "main", type = "photo", mediaPaths = [], caption = "", linkUrl = "" }) {
  const h = crypto.createHash("sha256");
  h.update(`${pageKey}|${type}|${(linkUrl || "").trim()}|${(caption || "").trim()}\n`);

  for (const p of mediaPaths) {
    if (p && fs.existsSync(p)) {
      const stat = fs.statSync(p);
      // Hash size + first/last 64KB so multi-hundred-MB videos hash in <2ms
      h.update(`file:${stat.size}:`);
      const fd = fs.openSync(p, "r");
      try {
        const chunk = Buffer.alloc(Math.min(65536, stat.size));
        if (stat.size > 0) {
          fs.readSync(fd, chunk, 0, chunk.length, 0);
          h.update(chunk);
        }
        if (stat.size > 65536) {
          fs.readSync(fd, chunk, 0, chunk.length, stat.size - chunk.length);
          h.update(chunk);
        }
      } finally {
        fs.closeSync(fd);
      }
    } else if (p) {
      h.update(`path:${p}`);
    }
  }

  return h.digest("hex").slice(0, 32);
}
