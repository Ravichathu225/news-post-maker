/**
 * 2048x2048 native Facebook HD PNG rendering, 10-second 30fps 1080p video recording,
 * local downloads, and media blobs for direct Facebook Page upload.
 */
(function () {
  function buildTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
      `${pad(d.getHours())}${pad(d.getMinutes())}`
    );
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function renderPNGBlob(canvas, state) {
    const tplId = (state && state.template) || "world_news";
    await window.PostCanvas.ensureFontsLoaded(state.font, tplId);

    const spec = window.PostCanvas.getTemplateSpec(tplId);
    let targetCanvas = canvas;
    if (canvas.width !== spec.hdWidth || canvas.height !== spec.hdHeight) {
      targetCanvas = document.createElement("canvas");
      targetCanvas.width = spec.hdWidth;
      targetCanvas.height = spec.hdHeight;
    }
    const ctx = targetCanvas.getContext("2d");
    window.PostCanvas.drawPost(ctx, state, null);

    return new Promise((resolve, reject) => {
      try {
        targetCanvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error("Canvas PNG export returned an empty blob."));
        }, "image/png");
      } catch (err) {
        reject(err);
      }
    });
  }

  async function downloadPNG(canvas, state) {
    const blob = await renderPNGBlob(canvas, state);
    triggerBlobDownload(blob, `news-post-${buildTimestamp()}.png`);
  }

  function pickSupportedMimeType() {
    if (typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is not supported in this browser.");
    }
    const candidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const found = candidates.find((m) => MediaRecorder.isTypeSupported(m));
    if (!found) {
      throw new Error("No supported video recording codec found in this browser.");
    }
    return found;
  }

  async function recordRawVideoBlob(previewCanvas, state, onProgress) {
    // Default behavior: do NOT animate the post visual — render a crisp static 2048x2048 PNG
    // so FFmpeg instantly turns it into a sharp 10s H.264 + AAC Reel MP4 with background music!
    if (!state || !state.animateVideo) {
      if (onProgress) onProgress(45, "Rendering static HD Reel frame…");
      const pngBlob = await renderPNGBlob(previewCanvas, state);
      if (onProgress) onProgress(85, "Encoding 10s Reel MP4 with music…");
      return { blob: pngBlob, mimeType: "image/png" };
    }

    const previewCtx = previewCanvas.getContext("2d");
    const durationSec = window.PostCanvas.VIDEO_DURATION;
    const tplId = (state && state.template) || "world_news";
    const spec = window.PostCanvas.getTemplateSpec(tplId);
    await window.PostCanvas.ensureFontsLoaded(state.font, tplId);

    // Record on a dedicated 1080p offscreen canvas at 14 Mbps for smooth 30fps capture,
    // while mirroring live frames onto the visible preview canvas.
    const recCanvas = document.createElement("canvas");
    recCanvas.width = spec.videoWidth;
    recCanvas.height = spec.videoHeight;
    const recCtx = recCanvas.getContext("2d");

    const mimeType = pickSupportedMimeType();
    const stream = recCanvas.captureStream(30);
    const chunks = [];

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 14_000_000,
    });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const stopPromise = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = (ev) => reject(ev.error || new Error("Video recording failed."));
    });

    window.PostCanvas.drawPost(recCtx, state, 0);
    window.PostCanvas.drawPost(previewCtx, state, 0);
    recorder.start(250);

    const startMs = performance.now();
    await new Promise((resolve) => {
      function tick(nowMs) {
        const elapsedSec = (nowMs - startMs) / 1000;
        if (elapsedSec >= durationSec) {
          window.PostCanvas.drawPost(recCtx, state, durationSec);
          window.PostCanvas.drawPost(previewCtx, state, durationSec);
          if (onProgress) onProgress(100, "Finalizing video frames…");
          resolve();
          return;
        }
        window.PostCanvas.drawPost(recCtx, state, elapsedSec);
        window.PostCanvas.drawPost(previewCtx, state, elapsedSec);
        const pct = Math.min(99, Math.round((elapsedSec / durationSec) * 100));
        if (onProgress) {
          const left = Math.max(1, Math.ceil(durationSec - elapsedSec));
          onProgress(pct, `Recording 10s video… (${left}s left)`);
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });

    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    stream.getTracks().forEach((tr) => tr.stop());

    const rawBlob = await stopPromise;
    window.PostCanvas.drawPost(previewCtx, state, null);
    return { blob: rawBlob, mimeType };
  }

  function appendMusicFields(formData, state) {
    const track = String(state.musicTrack || "breaking-news.mp3").trim();
    const enabled = state.musicEnabled !== false && track.toLowerCase() !== "none";
    formData.append("music_track", track);
    formData.append("music_enabled", enabled ? "1" : "0");
    formData.append("music_volume", String(typeof state.musicVolume === "number" ? state.musicVolume : 0.85));
    formData.append("music_start_sec", String(typeof state.musicStartSec === "number" ? state.musicStartSec : 0));
    if (enabled && state.customMusicFile) {
      formData.append("custom_audio", state.customMusicFile, state.customMusicFile.name || "track.mp3");
    }
  }

  async function exportVideoMP4(canvas, state, onProgress) {
    const { blob, mimeType } = await recordRawVideoBlob(canvas, state, onProgress);

    // Always send through /api/convert so FFmpeg optimizes file size AND muxes the chosen music track!
    const hasMusic =
      state.musicEnabled !== false && String(state.musicTrack || "").trim().toLowerCase() !== "none";
    const trackLabel = state.musicTrackLabel || "background music";
    if (onProgress) {
      onProgress(
        100,
        hasMusic
          ? `Mixing ${trackLabel} & encoding H.264 MP4…`
          : "Encoding optimized H.264 MP4…"
      );
    }
    const ext =
      mimeType === "image/png"
        ? "png"
        : mimeType.startsWith("video/mp4")
          ? "mp4"
          : "webm";
    const form = new FormData();
    form.append("video", blob, `recording.${ext}`);
    appendMusicFields(form, state);

    const resp = await fetch("/api/convert", {
      method: "POST",
      body: form,
    });

    if (!resp.ok) {
      let msg = `MP4 conversion failed (HTTP ${resp.status})`;
      try {
        const errJson = await resp.json();
        if (errJson.error) msg = errJson.error;
      } catch (_) {}
      throw new Error(msg);
    }
    const finalBlob = await resp.blob();
    triggerBlobDownload(finalBlob, `news-post-${buildTimestamp()}.mp4`);
  }

  window.PostExport = {
    renderPNGBlob,
    recordRawVideoBlob,
    appendMusicFields,
    downloadPNG,
    exportVideoMP4,
  };
})();
