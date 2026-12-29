/**
 * Headless HD post graphic renderer using static/js/canvas.js inside isolated headless Chrome/Edge.
 * Supports both "world_news" (1638x2048 4:5 Portrait) and "classic_navy" (2048x2048 1:1 Square).
 * Does NOT touch .browser_profile so it never conflicts with the logged-in Facebook session.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const CANVAS_JS_PATH = path.join(ROOT_DIR, "static", "js", "canvas.js");
const WORLD_NEWS_BG_PATH = path.join(ROOT_DIR, "static", "img", "world-news-bg.png");

function findBrowserExecutable(channel = "chrome") {
  const pf = process.env["ProgramFiles"] || "C:\\Program Files";
  const pfx86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localApp = process.env["LOCALAPPDATA"] || "";

  const chromePaths = [
    path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
    localApp ? path.join(localApp, "Google", "Chrome", "Application", "chrome.exe") : "",
  ].filter(Boolean);

  const edgePaths = [
    path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    localApp ? path.join(localApp, "Microsoft", "Edge", "Application", "msedge.exe") : "",
  ].filter(Boolean);

  const ordered = channel === "msedge" ? [...edgePaths, ...chromePaths] : [...chromePaths, ...edgePaths];
  for (const p of ordered) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Could not find installed Google Chrome or Microsoft Edge for headless canvas rendering.");
}

async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  return raw ? JSON.parse(raw) : {};
}

async function main() {
  const input = await readStdinJson();
  const outPngPath = input.out_png_path;
  if (!outPngPath) {
    throw new Error("Missing out_png_path.");
  }

  const canvasJsCode = fs.readFileSync(CANVAS_JS_PATH, "utf-8");
  let imageDataUri = "";
  if (input.image_path && fs.existsSync(input.image_path)) {
    const imgBytes = fs.readFileSync(input.image_path);
    const mime = input.image_mime || "image/jpeg";
    imageDataUri = `data:${mime};base64,${imgBytes.toString("base64")}`;
  }

  let bgDataUri = "";
  if (fs.existsSync(WORLD_NEWS_BG_PATH)) {
    const bgBytes = fs.readFileSync(WORLD_NEWS_BG_PATH);
    bgDataUri = `data:image/png;base64,${bgBytes.toString("base64")}`;
  }

  const exePath = findBrowserExecutable(input.browser_channel || "chrome");
  const browser = await puppeteer.launch({
    executablePath: exePath,
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1122, height: 1402, deviceScaleFactor: 1 });

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo+Black&family=Barlow+Condensed:wght@700&family=Bebas+Neue&family=Inter:wght@400;500;600;700&family=Montserrat:ital,wght@0,800;1,800&family=Noto+Sans+Arabic:wght@600;800&family=Noto+Sans+Bengali:wght@600;800&family=Noto+Sans+Devanagari:wght@600;800&family=Noto+Sans+JP:wght@600;800&family=Noto+Sans+KR:wght@600;800&family=Noto+Sans+SC:wght@600;800&family=Noto+Sans+Sinhala:wght@600;800&family=Noto+Sans+Tamil:wght@600;800&family=Noto+Sans+Thai:wght@600;800&family=Noto+Sans:wght@600;800&family=Oswald:wght@700&display=swap">
</head>
<body style="margin:0;background:#06142E;">
  <canvas id="c" width="1638" height="2048"></canvas>
  <script>${canvasJsCode}</script>
</body>
</html>`;

    await page.setContent(html, { waitUntil: "networkidle0", timeout: 20000 }).catch(async () => {
      await page.setContent(html, { waitUntil: "domcontentloaded", timeout: 10000 });
    });

    const b64Png = await page.evaluate(
      async ({ state, dataUri, tplBgUri }) => {
        const canvas = document.getElementById("c");
        const tplId = state.template || "world_news";
        window.PostCanvas.syncCanvasDimensions(canvas, tplId, false);
        const ctx = canvas.getContext("2d");

        if (tplBgUri) {
          const bgEl = await new Promise((resolve) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = tplBgUri;
          });
          if (bgEl) {
            window.PostCanvas.setWorldNewsBgImage(bgEl);
          }
        }

        await window.PostCanvas.ensureFontsLoaded(state.font || "Montserrat", tplId);

        let img = null;
        if (dataUri) {
          img = await new Promise((resolve) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = dataUri;
          });
        }

        window.PostCanvas.drawPost(
          ctx,
          {
            template: tplId,
            headline: state.headline || "",
            highlightText: state.highlightText || "",
            summaryText: state.summaryText || "",
            badgeText: state.badgeText || "LATEST UPDATE",
            verifiedLabel: state.verifiedLabel || "VERIFIED UPDATES",
            rtl: Boolean(state.rtl),
            dateText: state.dateText || "",
            font: state.font || "Montserrat",
            image: img,
            zoom: Number(state.zoom) || 1.0,
            posY: Number(state.posY ?? 25),
            showSource: state.showSource !== false,
            sourceText: state.sourceText || "",
            showReactions: state.showReactions !== false,
            reactLeft: state.reactLeft || "YES",
            reactRight: state.reactRight || "NO",
            animateVideo: false,
          },
          null
        );

        const url = canvas.toDataURL("image/png");
        return url.replace(/^data:image\/png;base64,/, "");
      },
      {
        state: input.state || {},
        dataUri: imageDataUri,
        tplBgUri: bgDataUri,
      }
    );

    fs.writeFileSync(outPngPath, Buffer.from(b64Png, "base64"));
    process.stdout.write(JSON.stringify({ ok: true, out_png_path: outPngPath }) + "\n");
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((err) => {
  process.stdout.write(
    JSON.stringify({
      ok: false,
      error: err && err.message ? err.message : String(err),
    }) + "\n"
  );
  process.exit(0);
});
