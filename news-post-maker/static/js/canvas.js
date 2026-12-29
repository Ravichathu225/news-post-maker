/**
 * Multi-template resolution-independent Canvas renderer:
 *   1. "world_news" (DEFAULT) — 4:5 Portrait Broadcast Card (1122x1402 logical -> 1638x2048 HD PNG / 1080x1350 Reel MP4)
 *   2. "classic_navy"         — 1:1 Square Dark Card (1080x1080 logical -> 2048x2048 HD PNG / 1080x1080 Reel MP4)
 */
(function () {
  const VIDEO_DURATION = 10.0;

  const TEMPLATES = {
    world_news: {
      id: "world_news",
      logicalWidth: 1122,
      logicalHeight: 1402,
      hdWidth: 1638,
      hdHeight: 2048,
      videoWidth: 1080,
      videoHeight: 1350,
    },
    classic_navy: {
      id: "classic_navy",
      logicalWidth: 1080,
      logicalHeight: 1080,
      hdWidth: 2048,
      hdHeight: 2048,
      videoWidth: 1080,
      videoHeight: 1080,
    },
  };

  const UNICODE_FALLBACK_FONTS =
    '"Noto Sans Sinhala", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Bengali", ' +
    '"Noto Sans Thai", "Noto Sans Arabic", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", ' +
    '"Noto Sans", "Nirmala UI", "Iskoola Pota", "Segoe UI", sans-serif';

  const FONT_WEIGHTS = {
    "Montserrat": "800",
    "Bebas Neue": "400",
    "Anton": "400",
    "Archivo Black": "400",
    "Oswald": "700",
    "Barlow Condensed": "700",
    "Inter": "600",
  };

  let worldNewsBgImg = null;
  let worldNewsBgPromise = null;

  function setWorldNewsBgImage(imgEl) {
    worldNewsBgImg = imgEl;
    worldNewsBgPromise = Promise.resolve(imgEl);
  }

  function loadWorldNewsBg() {
    if (worldNewsBgImg) return Promise.resolve(worldNewsBgImg);
    if (worldNewsBgPromise) return worldNewsBgPromise;
    worldNewsBgPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        worldNewsBgImg = img;
        resolve(img);
      };
      img.onerror = () => {
        worldNewsBgPromise = null;
        resolve(null);
      };
      img.src = "/img/world-news-bg.png";
    });
    return worldNewsBgPromise;
  }

  function getTemplateSpec(templateId) {
    return TEMPLATES[templateId] || TEMPLATES.world_news;
  }

  function formatDefaultPostDate(dateObj) {
    const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const mon = months[d.getMonth()];
    const day = d.getDate();
    const yr = d.getFullYear();
    let hr = d.getHours();
    const ampm = hr >= 12 ? "PM" : "AM";
    hr = hr % 12 || 12;
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${mon} ${day}, ${yr} | ${hr}:${min} ${ampm}`;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function easeOutCubic(x) {
    const t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }

  function easeOutBack(x) {
    const t = clamp(x, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  async function ensureFontsLoaded(headlineFont, templateId = "world_news") {
    const tasks = [];
    if (templateId !== "classic_navy") {
      tasks.push(loadWorldNewsBg());
    }
    if (document.fonts && document.fonts.load) {
      const font = headlineFont || "Montserrat";
      const weight = FONT_WEIGHTS[font] || "700";
      tasks.push(
        document.fonts.load(`${weight} 72px "${font}"`),
        document.fonts.load('800 72px "Montserrat"'),
        document.fonts.load('700 36px "Barlow Condensed"'),
        document.fonts.load('600 38px "Inter"'),
        document.fonts.load('700 36px "Inter"')
      );
    }
    try {
      await Promise.all(tasks);
    } catch (_) {}
  }

  function breakLongWord(ctx, word, maxW) {
    const parts = [];
    let current = "";
    for (const ch of word) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxW && current.length > 0) {
        parts.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) parts.push(current);
    return parts;
  }

  function wrapLines(ctx, text, maxW) {
    const words = (text || "").trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const expanded = [];
    for (const w of words) {
      if (ctx.measureText(w).width > maxW) {
        expanded.push(...breakLongWord(ctx, w, maxW));
      } else {
        expanded.push(w);
      }
    }

    const lines = [];
    let current = expanded[0];
    for (let i = 1; i < expanded.length; i++) {
      const next = expanded[i];
      const candidate = `${current} ${next}`;
      if (ctx.measureText(candidate).width <= maxW) {
        current = candidate;
      } else {
        lines.push(current);
        current = next;
      }
    }
    lines.push(current);
    return lines;
  }

  function drawPhotoPlaceholderBox(ctx, boxX, boxY, boxW, boxH) {
    const grad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    grad.addColorStop(0, "#152b54");
    grad.addColorStop(1, "#09152e");
    ctx.fillStyle = grad;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 2;
    for (let x = boxX + 80; x < boxX + boxW; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, boxY);
      ctx.lineTo(x, boxY + boxH);
      ctx.stroke();
    }
    for (let y = boxY + 80; y < boxY + boxH; y += 80) {
      ctx.beginPath();
      ctx.moveTo(boxX, y);
      ctx.lineTo(boxX + boxW, y);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    ctx.font = '600 28px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("UPLOAD OR SELECT AN ARTICLE PHOTO", boxX + boxW / 2, boxY + boxH / 2);
    ctx.restore();
  }

  function drawCoverPhotoBox(ctx, img, boxX, boxY, boxW, boxH, totalZoom, posYNorm) {
    const iw = img && (img.naturalWidth || img.width);
    const ih = img && (img.naturalHeight || img.height);
    if (!iw || !ih) {
      drawPhotoPlaceholderBox(ctx, boxX, boxY, boxW, boxH);
      return;
    }

    const baseScale = Math.max(boxW / iw, boxH / ih);
    const scale = baseScale * totalZoom;
    const drawW = iw * scale;
    const drawH = ih * scale;

    const dx = boxX + (boxW - drawW) * 0.5;
    const extraY = Math.max(0, drawH - boxH);
    const dy = boxY - extraY * clamp(posYNorm, 0, 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  }

  // ---------------- Template 1: WORLD NEWS (4:5 Broadcast Card) ----------------

  function fitWorldNewsHeadline(ctx, rawText, fontName, maxW, maxH) {
    const clean = (rawText || "").replace(/\*/g, "").trim().toUpperCase();
    if (!clean) {
      return { size: 84, lines: ["YOUR NEWS", "HEADLINE GOES HERE"], lineHeight: 94 };
    }

    const weight = FONT_WEIGHTS[fontName] || "800";
    const lineMult = 1.15;

    for (let size = 84; size >= 40; size -= 2) {
      ctx.font = `${weight} ${size}px "${fontName}", "Montserrat", ${UNICODE_FALLBACK_FONTS}`;
      const lines = wrapLines(ctx, clean, maxW);
      const lineHeight = Math.round(size * lineMult);
      const maxLinesAllowed = size >= 52 ? 3 : 4;
      if (lines.length <= maxLinesAllowed && lines.length * lineHeight <= maxH) {
        return { size, lines, lineHeight };
      }
    }

    const minSize = 38;
    ctx.font = `${weight} ${minSize}px "${fontName}", "Montserrat", ${UNICODE_FALLBACK_FONTS}`;
    let lines = wrapLines(ctx, clean, maxW);
    if (lines.length > 4) {
      lines = lines.slice(0, 4);
      let last = lines[3];
      while (last.length > 3 && ctx.measureText(last + "…").width > maxW) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[3] = last + "…";
    }
    return { size: minSize, lines, lineHeight: Math.round(minSize * lineMult) };
  }

  function computeHighlightedWordMask(lines, customHighlight) {
    // Unicode-safe word & CJK phrase highlighter (returns tokenized segments + yellow boolean masks + joiner)
    const isUnspacedCjk =
      lines.length > 0 && lines.every((ln) => !ln.includes(" ") && ln.length >= 6);

    if (isUnspacedCjk) {
      // Split Line 2 into highlighted lead segment + white remainder without inserting spaces
      const tokenized = lines.map((ln, idx) => {
        if (idx === 1 && ln.length >= 4) {
          const cut = Math.max(2, Math.floor(ln.length * 0.45));
          return [ln.slice(0, cut), ln.slice(cut)];
        }
        return [ln];
      });
      const masks = tokenized.map((segs, idx) =>
        segs.map((_, si) => (idx === 1 && si === 0) || (tokenized.length === 1 && idx === 0 && si === 0))
      );
      return { tokenized, masks, joinWithSpace: false };
    }

    const tokenized = lines.map((ln) => ln.split(/\s+/).filter(Boolean));
    const masks = tokenized.map((words) => words.map(() => false));

    const cleanToken = (w) =>
      w.replace(/[.,!?;:()\[\]{}"'“”‘’«»/\\|—–\-•]+/g, "").toUpperCase();
    const custom = (customHighlight || "").trim();

    if (custom) {
      const targetWords = new Set(
        custom
          .split(/\s+/)
          .map(cleanToken)
          .filter(Boolean)
      );
      let matchedAny = false;
      for (let li = 0; li < tokenized.length; li++) {
        for (let wi = 0; wi < tokenized[li].length; wi++) {
          if (targetWords.has(cleanToken(tokenized[li][wi]))) {
            masks[li][wi] = true;
            matchedAny = true;
          }
        }
      }
      if (matchedAny) return { tokenized, masks, joinWithSpace: true };
    }

    if (tokenized.length >= 2 && tokenized[1].length > 0) {
      const wCount = tokenized[1].length;
      const take = wCount === 1 ? 1 : Math.min(3, Math.max(1, Math.floor(wCount * 0.55)));
      for (let wi = 0; wi < take; wi++) {
        masks[1][wi] = true;
      }
    } else if (tokenized.length === 1 && tokenized[0].length > 0) {
      const wCount = tokenized[0].length;
      const start = Math.max(0, wCount - Math.min(2, Math.ceil(wCount / 2)));
      for (let wi = start; wi < wCount; wi++) {
        masks[0][wi] = true;
      }
    }

    return { tokenized, masks, joinWithSpace: true };
  }

  function fitSummaryParagraph(ctx, text, maxW, maxH) {
    const clean = (text || "").replace(/\s+/g, " ").trim();
    if (!clean) return null;

    for (let size = 42; size >= 26; size -= 1) {
      ctx.font = `600 ${size}px "Inter", ${UNICODE_FALLBACK_FONTS}`;
      const lines = wrapLines(ctx, clean, maxW);
      const lineHeight = Math.round(size * 1.3);
      const maxLines = size >= 34 ? 3 : 4;
      if (lines.length <= maxLines && lines.length * lineHeight <= maxH) {
        return { size, lines, lineHeight };
      }
    }

    const minSize = 25;
    ctx.font = `600 ${minSize}px "Inter", ${UNICODE_FALLBACK_FONTS}`;
    let lines = wrapLines(ctx, clean, maxW);
    if (lines.length > 4) {
      lines = lines.slice(0, 4);
      let last = lines[3];
      while (last.length > 3 && ctx.measureText(last + "…").width > maxW) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[3] = last + "…";
    }
    return { size: minSize, lines, lineHeight: Math.round(minSize * 1.3) };
  }

  function drawFittedSingleLine(ctx, text, x, y, maxW, startSize, minSize, fontFamily, weight, color) {
    let size = startSize;
    while (size > minSize) {
      ctx.font = `${weight} ${size}px ${fontFamily}`;
      if (ctx.measureText(text).width <= maxW) break;
      size -= 1;
    }
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y, maxW);
  }

  function drawWorldNewsPost(ctx, state, scaleX, scaleY) {
    const W = TEMPLATES.world_news.logicalWidth;   // 1122
    const H = TEMPLATES.world_news.logicalHeight;  // 1402

    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // 1. Background template artwork (3D Globe, WORLD NEWS, dotted map, LATEST UPDATE //, diagonal ribbons & footer icons)
    if (worldNewsBgImg) {
      ctx.drawImage(worldNewsBgImg, 0, 0, W, H);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, "#042258");
      bgGrad.addColorStop(1, "#021437");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Optional custom red ribbon badge text (if edited away from default "LATEST UPDATE")
    const rawBadge = (state.badgeText == null ? "LATEST UPDATE" : String(state.badgeText)).trim().toUpperCase();
    if (rawBadge && rawBadge !== "LATEST UPDATE") {
      ctx.save();
      const ribGrad = ctx.createLinearGradient(0, 242, 0, 312);
      ribGrad.addColorStop(0, "#DF0713");
      ribGrad.addColorStop(1, "#9E0108");
      ctx.fillStyle = ribGrad;
      ctx.beginPath();
      ctx.moveTo(0, 242);
      ctx.lineTo(466, 242);
      ctx.lineTo(431, 312);
      ctx.lineTo(0, 312);
      ctx.closePath();
      ctx.fill();

      drawFittedSingleLine(
        ctx,
        rawBadge,
        56,
        278,
        368,
        40,
        22,
        `"Montserrat", "Barlow Condensed", ${UNICODE_FALLBACK_FONTS}`,
        "italic 800",
        "#FFFFFF"
      );
      ctx.restore();
    }

    // 3. Multi-line Bold Headline with #FFE600 Yellow Highlight phrase (y = 338 .. 548)
    const isRtl = Boolean(state.rtl);
    const fontName = state.font || "Montserrat";
    const weight = FONT_WEIGHTS[fontName] || "800";
    const headBoxTop = 338;
    const headBoxBottom = 550;
    const headMaxH = headBoxBottom - headBoxTop;
    const headMaxW = 1004;
    const headLeftX = 58;
    const headRightX = 1064;

    let explicitHighlight = (state.highlightText || "").trim();
    if (!explicitHighlight && /\*([^*]+)\*/.test(state.headline || "")) {
      const starMatches = Array.from((state.headline || "").matchAll(/\*([^*]+)\*/g)).map((m) => m[1]);
      explicitHighlight = starMatches.join(" ");
    }

    const fittedHead = fitWorldNewsHeadline(ctx, state.headline, fontName, headMaxW, headMaxH);
    const { tokenized, masks, joinWithSpace } = computeHighlightedWordMask(
      fittedHead.lines,
      explicitHighlight
    );

    const totalHeadH = fittedHead.lines.length * fittedHead.lineHeight;
    const firstBaselineY = headBoxTop + (headMaxH - totalHeadH) / 2 + fittedHead.size * 0.84;

    ctx.save();
    ctx.font = `${weight} ${fittedHead.size}px "${fontName}", "Montserrat", ${UNICODE_FALLBACK_FONTS}`;
    ctx.direction = isRtl ? "rtl" : "ltr";
    ctx.textAlign = isRtl ? "right" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0, 8, 26, 0.72)";
    ctx.shadowBlur = 8 * scaleX;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 3 * scaleY;

    const spaceW = joinWithSpace ? ctx.measureText(" ").width : 0;
    for (let li = 0; li < tokenized.length; li++) {
      let curX = isRtl ? headRightX : headLeftX;
      const baseY = firstBaselineY + li * fittedHead.lineHeight;
      const words = tokenized[li];
      for (let wi = 0; wi < words.length; wi++) {
        const word = words[wi];
        ctx.fillStyle = masks[li][wi] ? "#FFE600" : "#FFFFFF";
        ctx.fillText(word, curX, baseY);
        const adv = ctx.measureText(word).width + spaceW;
        curX += isRtl ? -adv : adv;
      }
    }
    ctx.restore();

    // 4. Framed Hero Photo Window [inner: x=29, y=572, w=1066, h=522; white border: 25..1098, 568..1097]
    const userZoom = clamp(Number(state.zoom) || 1.0, 1.0, 2.5);
    const posYNorm = clamp((Number(state.posY) ?? 25) / 100, 0, 1);

    if (state.image) {
      drawCoverPhotoBox(ctx, state.image, 29, 572, 1066, 522, userZoom, posYNorm);
    } else {
      drawPhotoPlaceholderBox(ctx, 29, 572, 1066, 522);
    }

    ctx.save();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 4;
    ctx.strokeRect(27, 570, 1070, 526);
    ctx.restore();

    // 5. Yellow Vertical Accent Bar + Short News Summary Below Photo (y = 1122 .. 1272)
    const sumRaw =
      state.summaryText === undefined
        ? "Add a short summary of your news here to keep readers informed."
        : String(state.summaryText || "").trim();

    if (sumRaw) {
      const sumBoxTop = 1120;
      const sumBoxBottom = 1274;
      const sumMaxH = sumBoxBottom - sumBoxTop;
      const fittedSum = fitSummaryParagraph(ctx, sumRaw, 948, sumMaxH);

      if (fittedSum && fittedSum.lines.length > 0) {
        const sumBlockH = fittedSum.lines.length * fittedSum.lineHeight;
        const blockTopY = sumBoxTop + (sumMaxH - sumBlockH) / 2;

        // Bright yellow accent bar (left for LTR, right for RTL)
        ctx.save();
        ctx.fillStyle = "#FFE600";
        const barH = Math.max(72, sumBlockH - 4);
        const barY = sumBoxTop + (sumMaxH - barH) / 2;
        ctx.fillRect(isRtl ? 1055 : 46, barY, 19, barH);
        ctx.restore();

        // Summary text lines
        ctx.save();
        ctx.font = `600 ${fittedSum.size}px "Inter", ${UNICODE_FALLBACK_FONTS}`;
        ctx.direction = isRtl ? "rtl" : "ltr";
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = isRtl ? "right" : "left";
        ctx.textBaseline = "alphabetic";
        ctx.shadowColor = "rgba(0, 8, 26, 0.65)";
        ctx.shadowBlur = 6 * scaleX;
        ctx.shadowOffsetY = 2 * scaleY;

        const firstSumY = blockTopY + fittedSum.size * 0.88;
        const sumX = isRtl ? 1025 : 98;
        for (let i = 0; i < fittedSum.lines.length; i++) {
          ctx.fillText(fittedSum.lines[i], sumX, firstSumY + i * fittedSum.lineHeight);
        }
        ctx.restore();
      }
    }

    // 6. Bottom Footer Bar: Left Verified Source Label + Right Live Date & Time
    const footerCenterY = 1351;
    const verifiedSuffix = ((state.verifiedLabel || "").trim() || "VERIFIED UPDATES").toUpperCase();

    let leftFooter = "";
    if (state.showSource !== false) {
      const rawSrc = (state.sourceText || "").replace(/^Source:\s*/i, "").trim();
      if (rawSrc) {
        leftFooter =
          rawSrc.includes("•") || rawSrc.length > 22
            ? rawSrc.toUpperCase()
            : `${rawSrc.toUpperCase()} • ${verifiedSuffix}`;
      } else {
        leftFooter = `NEWS • ${verifiedSuffix}`;
      }
    } else {
      leftFooter = `NEWS • ${verifiedSuffix}`;
    }

    drawFittedSingleLine(
      ctx,
      leftFooter,
      130,
      footerCenterY,
      446,
      35,
      19,
      `"Barlow Condensed", "Inter", ${UNICODE_FALLBACK_FONTS}`,
      "700",
      "#071B46"
    );

    const rightDate = ((state.dateText || "").trim() || formatDefaultPostDate()).toUpperCase();
    drawFittedSingleLine(
      ctx,
      rightDate,
      746,
      1343,
      348,
      35,
      20,
      `"Barlow Condensed", "Inter", ${UNICODE_FALLBACK_FONTS}`,
      "700",
      "#FFFFFF"
    );

    ctx.restore();
  }

  // ---------------- Template 2: CLASSIC NAVY (1:1 Square Card) ----------------

  function fitClassicHeadline(ctx, rawText, fontName, maxW, maxH) {
    const upper = (rawText || "").replace(/\*/g, "").trim().toUpperCase();
    if (!upper) {
      return { size: 76, lines: ["YOUR HEADLINE HERE"], lineHeight: 82 };
    }

    const weight = FONT_WEIGHTS[fontName] || "700";
    const lineMult = fontName === "Montserrat" || fontName === "Archivo Black" ? 1.14 : 1.07;

    for (let size = 92; size >= 48; size -= 2) {
      ctx.font = `${weight} ${size}px "${fontName}", Impact, sans-serif`;
      const lines = wrapLines(ctx, upper, maxW);
      const lineHeight = Math.round(size * lineMult);
      if (lines.length <= 4 && lines.length * lineHeight <= maxH) {
        return { size, lines, lineHeight };
      }
    }

    const minSize = 48;
    ctx.font = `${weight} ${minSize}px "${fontName}", Impact, sans-serif`;
    let lines = wrapLines(ctx, upper, maxW);
    if (lines.length > 4) {
      lines = lines.slice(0, 4);
      let last = lines[3];
      while (last.length > 3 && ctx.measureText(last + "…").width > maxW) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[3] = last + "…";
    }
    return { size: minSize, lines, lineHeight: Math.round(minSize * lineMult) };
  }

  function drawHeartIcon(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = "#E0223A";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    const s = r * 0.52;
    const topY = cy - s * 0.32;
    const bottomY = cy + s * 0.88;

    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.moveTo(cx, bottomY);
    ctx.bezierCurveTo(cx - s * 1.35, cy + s * 0.12, cx - s * 1.15, cy - s * 0.98, cx - s * 0.48, cy - s * 0.92);
    ctx.bezierCurveTo(cx - s * 0.16, cy - s * 0.89, cx - s * 0.03, cy - s * 0.62, cx, topY);
    ctx.bezierCurveTo(cx + s * 0.03, cy - s * 0.62, cx + s * 0.16, cy - s * 0.89, cx + s * 0.48, cy - s * 0.92);
    ctx.bezierCurveTo(cx + s * 1.15, cy - s * 0.98, cx + s * 1.35, cy + s * 0.12, cx, bottomY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawThumbsUpIcon(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = "#2A6FDA";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    const u = r / 34;

    ctx.beginPath();
    ctx.roundRect(cx - 17 * u, cy - 4 * u, 7.5 * u, 18 * u, 2.2 * u);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - 7 * u, cy - 3.5 * u);
    ctx.lineTo(cx - 1 * u, cy - 15.5 * u);
    ctx.quadraticCurveTo(cx + 2 * u, cy - 19 * u, cx + 4.8 * u, cy - 16.5 * u);
    ctx.quadraticCurveTo(cx + 6.8 * u, cy - 14.5 * u, cx + 5.2 * u, cy - 9.5 * u);
    ctx.lineTo(cx + 4 * u, cy - 5 * u);
    ctx.lineTo(cx + 14.5 * u, cy - 5 * u);
    ctx.quadraticCurveTo(cx + 18.2 * u, cy - 5 * u, cx + 17.4 * u, cy - 0.5 * u);
    ctx.lineTo(cx + 14.4 * u, cy + 11.2 * u);
    ctx.quadraticCurveTo(cx + 13.4 * u, cy + 14.2 * u, cx + 9.5 * u, cy + 14.2 * u);
    ctx.lineTo(cx - 5.5 * u, cy + 14.2 * u);
    ctx.quadraticCurveTo(cx - 7 * u, cy + 14.2 * u, cx - 7 * u, cy + 12 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawClassicNavyPost(ctx, state, t, scaleFactor) {
    const LOGICAL_SIZE = 1080;
    const PHOTO_HEIGHT = 596;
    const PANEL_TOP = 590;
    const PANEL_COLOR = "#0A152B";

    const isAnimated = Boolean(state && state.animateVideo) && typeof t === "number";
    const timeSec = isAnimated ? clamp(t, 0, VIDEO_DURATION) : VIDEO_DURATION;

    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.fillStyle = PANEL_COLOR;
    ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    const userZoom = clamp(Number(state.zoom) || 1.0, 1.0, 2.5);
    const animZoom = isAnimated ? 1.0 + 0.07 * (timeSec / VIDEO_DURATION) : 1.0;
    const effectiveZoom = userZoom * animZoom;
    const posYNorm = clamp((Number(state.posY) ?? 25) / 100, 0, 1);

    if (state.image) {
      drawCoverPhotoBox(ctx, state.image, 0, 0, LOGICAL_SIZE, PHOTO_HEIGHT, effectiveZoom, posYNorm);
    } else {
      drawPhotoPlaceholderBox(ctx, 0, 0, LOGICAL_SIZE, PHOTO_HEIGHT);
    }

    const fadeTop = 468;
    const fadeGrad = ctx.createLinearGradient(0, fadeTop, 0, PANEL_TOP + 6);
    fadeGrad.addColorStop(0, "rgba(10, 21, 43, 0)");
    fadeGrad.addColorStop(0.65, "rgba(10, 21, 43, 0.72)");
    fadeGrad.addColorStop(1, PANEL_COLOR);
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, fadeTop, LOGICAL_SIZE, PANEL_TOP + 8 - fadeTop);

    ctx.fillStyle = PANEL_COLOR;
    ctx.fillRect(0, PANEL_TOP, LOGICAL_SIZE, LOGICAL_SIZE - PANEL_TOP);

    if (state.showSource && (state.sourceText || "").trim()) {
      const srcLabel = /^source:/i.test(state.sourceText.trim())
        ? state.sourceText.trim()
        : `Source: ${state.sourceText.trim()}`;
      ctx.save();
      ctx.font = '600 22px "Inter", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
      ctx.shadowBlur = 8 * scaleFactor;
      ctx.shadowOffsetY = 2 * scaleFactor;
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.fillText(srcLabel, 36, 558);
      ctx.restore();
    }

    const headlineProgress = isAnimated ? easeOutCubic((timeSec - 0.3) / 0.7) : 1.0;
    if (headlineProgress > 0) {
      const showReactions = Boolean(state.showReactions);
      const boxTop = showReactions ? 624 : 655;
      const boxBottom = showReactions ? 888 : 940;
      const maxH = boxBottom - boxTop;
      const maxW = LOGICAL_SIZE - 144;
      const fontName = state.font || "Bebas Neue";
      const weight = FONT_WEIGHTS[fontName] || "700";

      const fitted = fitClassicHeadline(ctx, state.headline, fontName, maxW, maxH);
      const blockH = fitted.lines.length * fitted.lineHeight;
      const startY = boxTop + (maxH - blockH) / 2 + fitted.lineHeight * 0.78;
      const slideOffset = (1 - headlineProgress) * 28;

      ctx.save();
      ctx.globalAlpha = headlineProgress;
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `${weight} ${fitted.size}px "${fontName}", Impact, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";

      for (let i = 0; i < fitted.lines.length; i++) {
        ctx.fillText(fitted.lines[i], LOGICAL_SIZE / 2, startY + i * fitted.lineHeight + slideOffset);
      }
      ctx.restore();
    }

    const wipeProgress = isAnimated ? easeOutCubic((timeSec - 1.0) / 0.5) : 1.0;
    if (wipeProgress > 0) {
      const divY = state.showReactions ? 930 : 988;
      const divStartX = 162;
      const divEndX = 918;
      const divTotalW = divEndX - divStartX;
      const segW = divTotalW / 3;
      const divH = 5;

      ctx.save();
      ctx.beginPath();
      ctx.rect(divStartX, divY - 2, divTotalW * wipeProgress, divH + 4);
      ctx.clip();

      ctx.fillStyle = "#2B4FAA";
      ctx.fillRect(divStartX, divY, segW + 1, divH);

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(divStartX + segW, divY, segW + 1, divH);

      ctx.fillStyle = "#D2352B";
      ctx.fillRect(divStartX + segW * 2, divY, segW, divH);
      ctx.restore();
    }

    if (state.showReactions) {
      const reactRaw = isAnimated ? clamp((timeSec - 1.5) / 0.5, 0, 1) : 1.0;
      if (reactRaw > 0) {
        const popScale = isAnimated ? easeOutBack(reactRaw) : 1.0;
        const alpha = isAnimated ? easeOutCubic(reactRaw) : 1.0;
        const rowY = 1008;
        const circleR = 33;

        const leftText = ((state.reactLeft || "").trim() || "YES").toUpperCase();
        const rightText = ((state.reactRight || "").trim() || "NO").toUpperCase();

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(LOGICAL_SIZE / 2, rowY);
        ctx.scale(popScale, popScale);
        ctx.translate(-LOGICAL_SIZE / 2, -rowY);

        drawHeartIcon(ctx, 333, rowY, circleR);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = '700 34px "Inter", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(leftText, 438, rowY + 2, 138);

        ctx.fillStyle = "rgba(255, 255, 255, 0.26)";
        ctx.fillRect(532, rowY - 24, 2, 48);

        drawThumbsUpIcon(ctx, 630, rowY, circleR);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(rightText, 745, rowY + 2, 150);

        ctx.restore();
      }
    }

    ctx.restore();
  }

  function syncCanvasDimensions(canvas, templateId, forVideo = false) {
    const spec = getTemplateSpec(templateId);
    const targetW = forVideo ? spec.videoWidth : spec.hdWidth;
    const targetH = forVideo ? spec.videoHeight : spec.hdHeight;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return spec;
  }

  function drawPost(ctx, state, t = null) {
    const tplId = (state && state.template) || "world_news";
    const spec = getTemplateSpec(tplId);
    const scaleX = ctx.canvas.width / spec.logicalWidth;
    const scaleY = ctx.canvas.height / spec.logicalHeight;

    if (tplId === "classic_navy") {
      drawClassicNavyPost(ctx, state || {}, t, scaleX);
    } else {
      drawWorldNewsPost(ctx, state || {}, scaleX, scaleY);
    }
  }

  window.PostCanvas = {
    TEMPLATES,
    LOGICAL_SIZE: 1080,
    HD_EXPORT_SIZE: 2048,
    VIDEO_EXPORT_SIZE: 1080,
    VIDEO_DURATION,
    getTemplateSpec,
    syncCanvasDimensions,
    formatDefaultPostDate,
    setWorldNewsBgImage,
    ensureFontsLoaded,
    drawPost,
  };
})();
