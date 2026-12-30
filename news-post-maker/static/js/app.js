/**
 * Application controller: Start screen, Top Stories popup, AI Summary popup,
 * Post Editor, and Facebook Page Connection & Direct Upload.
 */
(function () {
  const dom = {
    brandCountryBadge: document.getElementById("brand-country-badge"),
    envStatus: document.getElementById("env-status"),
    setupAlert: document.getElementById("setup-alert"),
    btnOpenAutopost: document.getElementById("btn-open-autopost"),
    btnOpenQueue: document.getElementById("btn-open-queue"),
    btnBrowserConfig: document.getElementById("btn-browser-config"),
    btnFbConnect: document.getElementById("btn-fb-connect"),
    btnReopenStories: document.getElementById("btn-reopen-stories"),

    // Start screen
    screenStart: document.getElementById("screen-start"),
    heroTitle: document.getElementById("hero-title"),
    heroSub: document.getElementById("hero-sub"),
    selectCountry: document.getElementById("select-country"),
    countryLangPill: document.getElementById("country-lang-pill"),
    btnSaveCountry: document.getElementById("btn-save-country"),
    optTopicAll: document.getElementById("opt-topic-all"),
    selectHours: document.getElementById("select-hours"),
    selectTopic: document.getElementById("select-topic"),
    selectModel: document.getElementById("select-model"),
    btnStart: document.getElementById("btn-start"),
    btnStartLabel: document.getElementById("btn-start-label"),
    btnStartSpinner: document.getElementById("btn-start-spinner"),
    startProgressMsg: document.getElementById("start-progress-msg"),
    btnManualEditor: document.getElementById("btn-manual-editor"),
    btnHeroBrowserConfig: document.getElementById("btn-hero-browser-config"),
    btnHeroAutopost: document.getElementById("btn-hero-autopost"),

    // Daily 3-Post Random Background Task screen
    screenAutopost: document.getElementById("screen-autopost"),
    btnBackFromAutopost: document.getElementById("btn-back-from-autopost"),
    autopostStatusPill: document.getElementById("autopost-status-pill"),
    btnRefreshAutopost: document.getElementById("btn-refresh-autopost"),
    autopostAlert: document.getElementById("autopost-alert"),
    autopostBannerTitle: document.getElementById("autopost-banner-title"),
    autopostBannerSub: document.getElementById("autopost-banner-sub"),
    btnToggleAutopost: document.getElementById("btn-toggle-autopost"),
    btnAutopostReroll: document.getElementById("btn-autopost-reroll"),
    btnAutopostRunNow: document.getElementById("btn-autopost-run-now"),
    apDateLabel: document.getElementById("ap-date-label"),
    autopostSlotsTbody: document.getElementById("autopost-slots-tbody"),
    apPostsPerDay: document.getElementById("ap-posts-per-day"),
    apTimezone: document.getElementById("ap-timezone"),
    apMinGap: document.getElementById("ap-min-gap"),
    apStartHour: document.getElementById("ap-start-hour"),
    apEndHour: document.getElementById("ap-end-hour"),
    apCountry: document.getElementById("ap-country"),
    apTopic: document.getElementById("ap-topic"),
    apMediaType: document.getElementById("ap-media-type"),
    apMusicTrack: document.getElementById("ap-music-track"),
    apFont: document.getElementById("ap-font"),
    apTotalPosted: document.getElementById("ap-total-posted"),
    btnSaveAutopost: document.getElementById("btn-save-autopost"),
    autopostLogList: document.getElementById("autopost-log-list"),

    // Browser Automation Config screen
    screenBrowserConfig: document.getElementById("screen-browser-config"),
    btnBackFromConfig: document.getElementById("btn-back-from-config"),
    browserSessionPill: document.getElementById("browser-session-pill"),
    browserConfigAlert: document.getElementById("browser-config-alert"),
    sessionStatusTitle: document.getElementById("session-status-title"),
    sessionStatusSub: document.getElementById("session-status-sub"),
    btnLaunchLoginBrowser: document.getElementById("btn-launch-login-browser"),
    btnToggleCookieImport: document.getElementById("btn-toggle-cookie-import"),
    btnExportCookies: document.getElementById("btn-export-cookies"),
    btnResetBrowserProfile: document.getElementById("btn-reset-browser-profile"),
    cookieImportPanel: document.getElementById("cookie-import-panel"),
    inputCookieFile: document.getElementById("input-cookie-file"),
    inputFbCookiesJson: document.getElementById("input-fb-cookies-json"),
    btnCancelCookieImport: document.getElementById("btn-cancel-cookie-import"),
    btnConfirmCookieImport: document.getElementById("btn-confirm-cookie-import"),
    cfgTargetSurface: document.getElementById("cfg-target-surface"),
    cfgPageName: document.getElementById("cfg-page-name"),
    cfgPageUrlWrap: document.getElementById("cfg-page-url-wrap"),
    cfgPageUrl: document.getElementById("cfg-page-url"),
    cfgBrowserChannel: document.getElementById("cfg-browser-channel"),
    cfgSubmitMode: document.getElementById("cfg-submit-mode"),
    cfgSettleSec: document.getElementById("cfg-settle-sec"),
    cfgScheduleEnabled: document.getElementById("cfg-schedule-enabled"),
    cfgScheduleOffset: document.getElementById("cfg-schedule-offset"),
    cfgAutoSwitch: document.getElementById("cfg-auto-switch"),
    cfgKeepOpen: document.getElementById("cfg-keep-open"),
    cfgHeadless: document.getElementById("cfg-headless"),
    btnSaveBrowserConfig: document.getElementById("btn-save-browser-config"),

    // Editor screen
    screenEditor: document.getElementById("screen-editor"),
    btnBackStart: document.getElementById("btn-back-start"),
    btnPreviewAnim: document.getElementById("btn-preview-anim"),
    canvas: document.getElementById("post-canvas"),
    exportOverlay: document.getElementById("export-overlay"),
    exportStatusText: document.getElementById("export-status-text"),
    exportProgressBar: document.getElementById("export-progress-bar"),
    photoQualityBadge: document.getElementById("photo-quality-badge"),
    photoWarning: document.getElementById("photo-warning"),

    selectTemplate: document.getElementById("select-template"),
    inputHeadline: document.getElementById("input-headline"),
    headlineWordCount: document.getElementById("headline-word-count"),
    worldNewsHighlightSection: document.getElementById("world-news-highlight-section"),
    inputHighlight: document.getElementById("input-highlight"),
    selectFont: document.getElementById("select-font"),
    toggleHdEnhance: document.getElementById("toggle-hd-enhance"),
    btnUseArticleImg: document.getElementById("btn-use-article-img"),
    inputUploadImg: document.getElementById("input-upload-img"),
    sliderZoom: document.getElementById("slider-zoom"),
    valZoom: document.getElementById("val-zoom"),
    sliderPosY: document.getElementById("slider-pos-y"),
    valPosY: document.getElementById("val-pos-y"),
    worldNewsSummarySection: document.getElementById("world-news-summary-section"),
    inputPostSummary: document.getElementById("input-post-summary"),
    worldNewsMetaSection: document.getElementById("world-news-meta-section"),
    inputBadge: document.getElementById("input-badge"),
    inputPostDate: document.getElementById("input-post-date"),
    toggleSource: document.getElementById("toggle-source"),
    inputSource: document.getElementById("input-source"),
    classicReactionSection: document.getElementById("classic-reaction-section"),
    toggleReactions: document.getElementById("toggle-reactions"),
    reactionInputs: document.getElementById("reaction-inputs"),
    inputReactLeft: document.getElementById("input-react-left"),
    inputReactRight: document.getElementById("input-react-right"),
    selectMusicTrack: document.getElementById("select-music-track"),
    btnPreviewMusic: document.getElementById("btn-preview-music"),
    inputUploadMusic: document.getElementById("input-upload-music"),
    musicControls: document.getElementById("music-controls"),
    sliderMusicVol: document.getElementById("slider-music-vol"),
    valMusicVol: document.getElementById("val-music-vol"),
    sliderMusicStart: document.getElementById("slider-music-start"),
    valMusicStart: document.getElementById("val-music-start"),
    inputCaption: document.getElementById("input-caption"),
    btnCopyCaption: document.getElementById("btn-copy-caption"),
    btnDownloadPng: document.getElementById("btn-download-png"),
    btnExportVideo: document.getElementById("btn-export-video"),
    btnOpenQueueAdd: document.getElementById("btn-open-queue-add"),
    btnOpenBrowserPost: document.getElementById("btn-open-browser-post"),
    btnOpenFbPost: document.getElementById("btn-open-fb-post"),

    // Queue Dashboard screen
    screenQueue: document.getElementById("screen-queue"),
    btnBackFromQueue: document.getElementById("btn-back-from-queue"),
    queueWorkerPill: document.getElementById("queue-worker-pill"),
    btnToggleWorker: document.getElementById("btn-toggle-worker"),
    btnTogglePause: document.getElementById("btn-toggle-pause"),
    btnRefreshQueue: document.getElementById("btn-refresh-queue"),
    queueInboxHint: document.getElementById("queue-inbox-hint"),
    queuePauseBanner: document.getElementById("queue-pause-banner"),
    qStatPending: document.getElementById("q-stat-pending"),
    qStatRunning: document.getElementById("q-stat-running"),
    qStatPosted: document.getElementById("q-stat-posted"),
    qStatFailed: document.getElementById("q-stat-failed"),
    qStatNextSlot: document.getElementById("q-stat-next-slot"),
    queueTbody: document.getElementById("queue-tbody"),

    // Popup 6: Add to Queue
    modalQueueAdd: document.getElementById("modal-queue-add"),
    btnCloseQueueAdd: document.getElementById("btn-close-queue-add"),
    btnCancelQueueAdd: document.getElementById("btn-cancel-queue-add"),
    queueAddError: document.getElementById("queue-add-error"),
    qaMediaType: document.getElementById("qa-media-type"),
    qaPostType: document.getElementById("qa-post-type"),
    qaScheduleMode: document.getElementById("qa-schedule-mode"),
    qaCustomDatetime: document.getElementById("qa-custom-datetime"),
    qaNativeSchedule: document.getElementById("qa-native-schedule"),
    qaCaption: document.getElementById("qa-caption"),
    qaFirstComment: document.getElementById("qa-first-comment"),
    qaProgress: document.getElementById("qa-progress"),
    qaProgressText: document.getElementById("qa-progress-text"),
    qaProgressBar: document.getElementById("qa-progress-bar"),
    btnConfirmQueueAdd: document.getElementById("btn-confirm-queue-add"),

    // Popup 1: Stories
    modalStories: document.getElementById("modal-stories"),
    storiesSubtitle: document.getElementById("stories-subtitle"),
    storiesList: document.getElementById("stories-list"),
    btnRefreshStories: document.getElementById("btn-refresh-stories"),
    btnCloseStories: document.getElementById("btn-close-stories"),

    // Popup 2: Summary
    modalSummary: document.getElementById("modal-summary"),
    summaryArticleMeta: document.getElementById("summary-article-meta"),
    summaryLoading: document.getElementById("summary-loading"),
    summaryError: document.getElementById("summary-error"),
    summaryContent: document.getElementById("summary-content"),
    sumHeadline: document.getElementById("sum-headline"),
    sumBody: document.getElementById("sum-body"),
    sumCaption: document.getElementById("sum-caption"),
    sumOriginalLinkWrap: document.getElementById("sum-original-link-wrap"),
    sumOriginalLink: document.getElementById("sum-original-link"),
    btnCloseSummary: document.getElementById("btn-close-summary"),
    btnBackToStories: document.getElementById("btn-back-to-stories"),
    btnRegenerate: document.getElementById("btn-regenerate"),
    btnUseSummary: document.getElementById("btn-use-summary"),

    // Popup 3: Connect Facebook Page
    modalFbConnect: document.getElementById("modal-fb-connect"),
    btnCloseFbConnect: document.getElementById("btn-close-fb-connect"),
    btnCancelFbConnect: document.getElementById("btn-cancel-fb-connect"),
    fbConnectedBanner: document.getElementById("fb-connected-banner"),
    fbConnectedName: document.getElementById("fb-connected-name"),
    btnFbDisconnect: document.getElementById("btn-fb-disconnect"),
    fbConnectError: document.getElementById("fb-connect-error"),
    fbTokenForm: document.getElementById("fb-token-form"),
    inputFbToken: document.getElementById("input-fb-token"),
    inputFbPageId: document.getElementById("input-fb-page-id"),
    inputFbAppId: document.getElementById("input-fb-app-id"),
    inputFbAppSecret: document.getElementById("input-fb-app-secret"),
    fbPagePicker: document.getElementById("fb-page-picker"),
    selectFbPage: document.getElementById("select-fb-page"),
    btnSaveFbPage: document.getElementById("btn-save-fb-page"),
    btnVerifyFbToken: document.getElementById("btn-verify-fb-token"),

    // Popup 4: Direct Upload to Facebook Page
    modalFbPublish: document.getElementById("modal-fb-publish"),
    fbTargetPageName: document.getElementById("fb-target-page-name"),
    btnSwitchFbPage: document.getElementById("btn-switch-fb-page"),
    btnCloseFbPublish: document.getElementById("btn-close-fb-publish"),
    btnCancelFbPublish: document.getElementById("btn-cancel-fb-publish"),
    fbPublishError: document.getElementById("fb-publish-error"),
    fbPublishSuccess: document.getElementById("fb-publish-success"),
    fbPublishSuccessTitle: document.getElementById("fb-publish-success-title"),
    fbPublishLink: document.getElementById("fb-publish-link"),
    inputFbModalCaption: document.getElementById("input-fb-modal-caption"),
    fbUploadProgress: document.getElementById("fb-upload-progress"),
    fbUploadStatus: document.getElementById("fb-upload-status"),
    fbUploadBar: document.getElementById("fb-upload-bar"),
    btnConfirmFbUpload: document.getElementById("btn-confirm-fb-upload"),

    // Popup 5: Browser Automation Upload
    modalBrowserPost: document.getElementById("modal-browser-post"),
    browserPostTargetLabel: document.getElementById("browser-post-target-label"),
    btnJumpBrowserConfig: document.getElementById("btn-jump-browser-config"),
    btnCloseBrowserPost: document.getElementById("btn-close-browser-post"),
    btnCancelBrowserPost: document.getElementById("btn-cancel-browser-post"),
    browserPostError: document.getElementById("browser-post-error"),
    browserPostSuccess: document.getElementById("browser-post-success"),
    browserPostSuccessText: document.getElementById("browser-post-success-text"),
    baScheduleEnabled: document.getElementById("ba-schedule-enabled"),
    baScheduleDatetime: document.getElementById("ba-schedule-datetime"),
    inputBaModalCaption: document.getElementById("input-ba-modal-caption"),
    baUploadProgress: document.getElementById("ba-upload-progress"),
    baUploadStatus: document.getElementById("ba-upload-status"),
    baUploadBar: document.getElementById("ba-upload-bar"),
    btnConfirmBrowserPost: document.getElementById("btn-confirm-browser-post"),

    toast: document.getElementById("toast"),
  };

  const ctx = dom.canvas.getContext("2d");

  const editorState = {
    template: "world_news",
    headline: "US SENATE PASSES BIPARTISAN INFRASTRUCTURE FUNDING BILL",
    highlightText: "",
    summaryText: "Add a short summary of your news here to keep readers informed.",
    badgeText: "LATEST UPDATE",
    verifiedLabel: "VERIFIED UPDATES",
    rtl: false,
    dateText: window.PostCanvas.formatDefaultPostDate(),
    font: "Montserrat",
    image: null,
    articleThumbUrl: null,
    uploadedObjectUrl: null,
    proxiedObjectUrl: null,
    hdEnhance: true,
    zoom: 1.0,
    posY: 25,
    showSource: true,
    sourceText: "NEWS • VERIFIED UPDATES",
    showReactions: true,
    reactLeft: "YES",
    reactRight: "NO",
    animateVideo: false,
    musicTrack: "breaking-news.mp3",
    musicTrackLabel: "Breaking News Theme (Krasnoshchok)",
    musicEnabled: true,
    musicVolume: 0.85,
    musicStartSec: 0,
    customMusicFile: null,
    customMusicUrl: null,
  };

  const DEFAULT_MUSIC_URL = "/audio/breaking-news.mp3";
  let previewAudio = null;
  let auditionAudio = null;
  let availableMusicTracks = [
    {
      id: "breaking-news.mp3",
      label: "Breaking News Theme (Krasnoshchok)",
      url: "/audio/breaking-news.mp3",
      duration_sec: 141.7,
      builtin: true,
    },
    {
      id: "classic-news-pulse.mp3",
      label: "Classic News Pulse (Original Track)",
      url: "/audio/classic-news-pulse.mp3",
      duration_sec: 9.88,
      builtin: true,
    },
  ];

  function getSelectedMusicTrackMeta() {
    if (!editorState.musicEnabled || editorState.musicTrack === "none") return null;
    return (
      availableMusicTracks.find((t) => t.id === editorState.musicTrack) || {
        id: editorState.musicTrack,
        label: editorState.musicTrackLabel || editorState.musicTrack,
        url: `/audio/${encodeURIComponent(editorState.musicTrack)}`,
        duration_sec: 10,
      }
    );
  }

  function stopAuditionAudio() {
    if (auditionAudio) {
      try {
        auditionAudio.pause();
      } catch (_) {}
      auditionAudio = null;
    }
    if (dom.btnPreviewMusic) {
      dom.btnPreviewMusic.textContent = "▶ Listen";
    }
  }

  function syncMusicControlsForTrack() {
    const isMuted = !editorState.musicEnabled || editorState.musicTrack === "none";
    if (dom.musicControls) {
      dom.musicControls.style.opacity = isMuted ? "0.45" : "1";
    }
    if (dom.sliderMusicVol) dom.sliderMusicVol.disabled = isMuted;
    if (dom.btnPreviewMusic) dom.btnPreviewMusic.disabled = isMuted;

    const meta = getSelectedMusicTrackMeta();
    const dur = meta ? Number(meta.duration_sec) || 10 : 10;
    const maxStart = Math.max(0, Math.floor(dur - 4));
    if (dom.sliderMusicStart) {
      dom.sliderMusicStart.max = String(maxStart);
      dom.sliderMusicStart.disabled = isMuted || maxStart === 0;
      if (editorState.musicStartSec > maxStart) {
        editorState.musicStartSec = 0;
      }
      dom.sliderMusicStart.value = String(editorState.musicStartSec);
    }
    if (dom.valMusicStart) {
      dom.valMusicStart.textContent = `${editorState.musicStartSec}s`;
    }
    if (isMuted) {
      stopAuditionAudio();
      stopPreviewAudio();
    }
  }

  function renderMusicTrackOptions(tracks, selectedId) {
    if (Array.isArray(tracks) && tracks.length > 0) {
      availableMusicTracks = tracks;
    }
    if (!dom.selectMusicTrack) return;

    const targetId =
      selectedId ||
      editorState.musicTrack ||
      (availableMusicTracks[0] ? availableMusicTracks[0].id : "breaking-news.mp3");

    dom.selectMusicTrack.innerHTML = "";
    for (const tr of availableMusicTracks) {
      const opt = document.createElement("option");
      opt.value = tr.id;
      const durSec = Math.round(Number(tr.duration_sec) || 0);
      const durText =
        durSec >= 60
          ? `${Math.floor(durSec / 60)}m${String(durSec % 60).padStart(2, "0")}s`
          : durSec > 0
            ? `${durSec}s`
            : "";
      opt.textContent = durText ? `${tr.label} (${durText})` : tr.label;
      dom.selectMusicTrack.appendChild(opt);
    }

    const muteOpt = document.createElement("option");
    muteOpt.value = "none";
    muteOpt.textContent = "No Background Music (Mute Video)";
    dom.selectMusicTrack.appendChild(muteOpt);

    const validIds = new Set([...availableMusicTracks.map((t) => t.id), "none"]);
    const finalId = validIds.has(targetId)
      ? targetId
      : availableMusicTracks[0]
        ? availableMusicTracks[0].id
        : "none";

    dom.selectMusicTrack.value = finalId;
    editorState.musicTrack = finalId;
    editorState.musicEnabled = finalId !== "none";
    const chosenMeta = availableMusicTracks.find((t) => t.id === finalId);
    editorState.musicTrackLabel = chosenMeta ? chosenMeta.label : "No Music";
    syncMusicControlsForTrack();
  }

  async function loadMusicTracks(selectTrackId) {
    try {
      const resp = await fetch("/api/music/tracks");
      const data = await resp.json();
      if (resp.ok && Array.isArray(data.tracks)) {
        renderMusicTrackOptions(data.tracks, selectTrackId || editorState.musicTrack);
        return;
      }
    } catch (_) {}
    renderMusicTrackOptions(availableMusicTracks, selectTrackId || editorState.musicTrack);
  }

  function toggleAuditionMusic() {
    if (auditionAudio) {
      stopAuditionAudio();
      return;
    }
    stopPreviewAnimation();
    const meta = getSelectedMusicTrackMeta();
    if (!meta) return;

    try {
      const audio = new Audio(meta.url || DEFAULT_MUSIC_URL);
      audio.loop = true;
      audio.volume = Math.min(1, editorState.musicVolume);
      audio.currentTime = editorState.musicStartSec || 0;
      auditionAudio = audio;
      if (dom.btnPreviewMusic) dom.btnPreviewMusic.textContent = "■ Stop";
      audio.play().catch(() => {
        stopAuditionAudio();
        showToast("Could not play audio preview in browser.");
      });
    } catch (_) {
      stopAuditionAudio();
    }
  }

  let fbState = {
    connected: false,
    page_id: "",
    page_name: "",
  };
  let browserAutoState = {
    configured: false,
    profile_initialized: false,
    browser_open: false,
    config: {
      page_url: "https://business.facebook.com/latest/home?asset_id=1520361057826293",
      page_name: "PulseWire News",
      target_surface: "business_suite_reel",
      browser_channel: "chrome",
      submit_mode: "auto_post",
      schedule_enabled: true,
      schedule_offset_min: 60,
      headless: false,
      auto_switch_profile: true,
      keep_browser_open: false,
      upload_settle_sec: 7,
    },
  };

  const REQUIRED_HASHTAGS = ["#newsfeed", "#news", "#trending"];

  function normalizeCaptionHashtagsJs(rawText) {
    const seen = new Set();
    const lines = String(rawText || "")
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const hasTag = /(^|\s)#[^\s#.,!?;:()\[\]{}"'“”‘’«»/\\]+/.test(line);
        let updated = line.replace(
          /(^|\s)#([^\s#.,!?;:()\[\]{}"'“”‘’«»/\\]+)/g,
          (_, prefix, word) => {
            const tag = `#${word.toLowerCase()}`;
            if (seen.has(tag)) return prefix;
            seen.add(tag);
            return `${prefix}${tag}`;
          }
        );
        if (hasTag) {
          updated = updated.replace(/[ \t]{2,}/g, " ").trim();
        }
        return updated;
      })
      .filter((line, idx, arr) => !(line === "" && idx > 0 && arr[idx - 1] === ""));

    let out = lines.join("\n").trim();
    const missing = REQUIRED_HASHTAGS.filter((t) => !seen.has(t));
    if (missing.length > 0) {
      const missingStr = missing.join(" ");
      if (!out) {
        out = missingStr;
      } else {
        const outLines = out.split("\n");
        if (/(^|\s)#[^\s#.,!?;:()\[\]{}"'“”‘’«»/\\]+/.test(outLines[outLines.length - 1])) {
          outLines[outLines.length - 1] = `${outLines[outLines.length - 1].trimEnd()} ${missingStr}`;
          out = outLines.join("\n");
        } else {
          out = `${out}\n\n${missingStr}`;
        }
      }
    }
    return out;
  }

  let countriesCatalog = [];
  let savedCountryProfile = {
    code: "us",
    name: "United States",
    language_code: "en",
    language_name: "English",
    native_language_name: "English",
    badge_text: "LATEST UPDATE",
    verified_label: "VERIFIED UPDATES",
    rtl: false,
  };

  function formatCountryLanguageDisplay(prof) {
    if (!prof) return "English";
    return prof.native_language_name && prof.native_language_name !== prof.language_name
      ? `${prof.language_name} (${prof.native_language_name})`
      : prof.language_name || "English";
  }

  function findCountryInCatalog(code) {
    const clean = (code || "").trim().toLowerCase();
    return countriesCatalog.find((c) => c.code === clean) || savedCountryProfile;
  }

  function populateCountryDropdowns(catalog, activeProfile) {
    if (Array.isArray(catalog) && catalog.length > 0) {
      countriesCatalog = catalog;
    }
    if (activeProfile && activeProfile.code) {
      savedCountryProfile = activeProfile;
    }

    const buildOptions = (selectEl, selectedCode) => {
      if (!selectEl || countriesCatalog.length === 0) return;
      selectEl.innerHTML = "";
      for (const c of countriesCatalog) {
        const opt = document.createElement("option");
        opt.value = c.code;
        const langDisp = formatCountryLanguageDisplay(c);
        opt.textContent = `${c.name} (${c.code.toUpperCase()}) — ${langDisp}`;
        selectEl.appendChild(opt);
      }
      selectEl.value = countriesCatalog.some((c) => c.code === selectedCode)
        ? selectedCode
        : savedCountryProfile.code;
    };

    buildOptions(dom.selectCountry, savedCountryProfile.code);
    buildOptions(dom.apCountry, savedCountryProfile.code);
    applyCountryBrandingToUI(savedCountryProfile, true);
  }

  function applyCountryBrandingToUI(prof, isSaved = true) {
    if (!prof) return;
    const langDisp = formatCountryLanguageDisplay(prof);
    if (dom.brandCountryBadge) {
      dom.brandCountryBadge.textContent = (prof.code || "us").toUpperCase();
    }
    if (dom.heroTitle) {
      dom.heroTitle.textContent = `Turn Today’s Biggest ${prof.name} News Into Ready-to-Post Graphics & Reels`;
    }
    if (dom.heroSub) {
      dom.heroSub.textContent =
        `Fetches news relevant to ${prof.name}, ranks the top 5 stories with AI, and writes the post headline, summary & caption in ${langDisp}.`;
    }
    if (dom.optTopicAll) {
      dom.optTopicAll.textContent = `All ${prof.name} News`;
    }
    if (dom.countryLangPill) {
      dom.countryLangPill.textContent = `Post Language: ${langDisp}`;
      dom.countryLangPill.className = isSaved ? "status-pill status-ok" : "status-pill status-warn";
    }
    if (dom.btnSaveCountry) {
      dom.btnSaveCountry.textContent = isSaved ? "Country Saved ✓" : "Save Country";
      dom.btnSaveCountry.className = isSaved ? "btn btn-secondary btn-sm" : "btn btn-primary btn-sm";
    }
  }

  async function saveSelectedCountry(countryCode, silent = false) {
    const clean = (countryCode || (dom.selectCountry && dom.selectCountry.value) || "us")
      .trim()
      .toLowerCase();
    if (dom.btnSaveCountry) dom.btnSaveCountry.disabled = true;
    try {
      const resp = await fetch("/api/settings/country", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country_code: clean }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not save country.");
      }
      populateCountryDropdowns(data.countries || countriesCatalog, data.country);
      editorState.badgeText = data.country.badge_text || "LATEST UPDATE";
      editorState.verifiedLabel = data.country.verified_label || "VERIFIED UPDATES";
      editorState.rtl = Boolean(data.country.rtl);
      if (dom.inputBadge) dom.inputBadge.value = editorState.badgeText;

      if (!silent) {
        const langDisp = formatCountryLanguageDisplay(data.country);
        showToast(`Saved country: ${data.country.name} — posts will be generated in ${langDisp}!`);
      }
      return data.country;
    } catch (err) {
      if (!silent) showToast(err.message || "Failed to save country.");
      return null;
    } finally {
      if (dom.btnSaveCountry) dom.btnSaveCountry.disabled = false;
    }
  }
  let previousScreenBeforeConfig = "start";
  let openPublishAfterConnect = false;

  let fetchedStories = [];
  let activeStory = null;
  let activeSummary = null;
  let previewAnimId = null;
  let isExporting = false;
  let toastTimer = null;

  function showToast(message, durationMs = 3600) {
    dom.toast.textContent = message;
    dom.toast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add("hidden");
    }, durationMs);
  }

  function formatTimeAgo(isoStr) {
    if (!isoStr) return "Recent";
    const ts = Date.parse(isoStr);
    if (Number.isNaN(ts)) return "Recent";
    const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 48) return `${diffHr}h ago`;
    return `${Math.round(diffHr / 24)}d ago`;
  }

  function proxiedImageUrl(rawUrl, enhance = false) {
    if (!rawUrl) return "";
    const enh = enhance ? "&enhance=1" : "";
    return `/api/image?url=${encodeURIComponent(rawUrl)}${enh}`;
  }

  function setQualityBadge(origW, origH, enhanced, isCustomUpload = false) {
    if (!dom.photoQualityBadge) return;
    if (!origW || !origH) {
      dom.photoQualityBadge.classList.add("hidden");
      return;
    }
    dom.photoQualityBadge.classList.remove("hidden");
    const spec = window.PostCanvas.getTemplateSpec(editorState.template);
    const dimNote = `${spec.hdWidth} × ${spec.hdHeight}`;
    if (origW >= 1200) {
      const srcLabel = isCustomUpload ? "Custom HD Photo" : "HD Article Photo";
      dom.photoQualityBadge.className = "photo-quality-badge quality-hd";
      dom.photoQualityBadge.textContent =
        `✓ ${srcLabel}: ${origW} × ${origH} px → exporting crisp ${dimNote} HD post`;
    } else {
      const enhNote = enhanced ? "Lanczos upscaled & sharpened to 2048px" : "unenhanced";
      dom.photoQualityBadge.className = "photo-quality-badge quality-low";
      dom.photoQualityBadge.textContent =
        `Publisher image is low-res (${origW} × ${origH} px — ${enhNote}). Upload a higher-res photo if it still looks soft.`;
    }
  }

  function updateWordCount() {
    const words = (dom.inputHeadline.value || "").trim().split(/\s+/).filter(Boolean);
    dom.headlineWordCount.textContent = `${words.length} ${words.length === 1 ? "word" : "words"}`;
  }

  function syncTemplateControlPanels() {
    const isWorld = editorState.template !== "classic_navy";
    if (dom.worldNewsHighlightSection) dom.worldNewsHighlightSection.classList.toggle("hidden", !isWorld);
    if (dom.worldNewsSummarySection) dom.worldNewsSummarySection.classList.toggle("hidden", !isWorld);
    if (dom.worldNewsMetaSection) dom.worldNewsMetaSection.classList.toggle("hidden", !isWorld);
    if (dom.classicReactionSection) dom.classicReactionSection.classList.toggle("hidden", isWorld);
  }

  async function redrawStatic() {
    stopPreviewAnimation();
    window.PostCanvas.syncCanvasDimensions(dom.canvas, editorState.template, false);
    await window.PostCanvas.ensureFontsLoaded(editorState.font, editorState.template);
    window.PostCanvas.drawPost(ctx, editorState, null);
  }

  function stopPreviewAudio() {
    if (previewAudio) {
      try {
        previewAudio.pause();
      } catch (_) {}
      previewAudio = null;
    }
  }

  function stopPreviewAnimation() {
    stopPreviewAudio();
    if (previewAnimId !== null) {
      cancelAnimationFrame(previewAnimId);
      previewAnimId = null;
      dom.btnPreviewAnim.textContent = "▶ Preview 10s Reel";
    }
  }

  async function togglePreviewAnimation() {
    if (isExporting) return;
    if (previewAnimId !== null) {
      stopPreviewAnimation();
      window.PostCanvas.drawPost(ctx, editorState, null);
      return;
    }

    stopAuditionAudio();
    window.PostCanvas.syncCanvasDimensions(dom.canvas, editorState.template, false);
    await window.PostCanvas.ensureFontsLoaded(editorState.font, editorState.template);
    dom.btnPreviewAnim.textContent = "■ Stop Preview";

    const trackMeta = getSelectedMusicTrackMeta();
    if (trackMeta && editorState.musicVolume > 0.001) {
      try {
        previewAudio = new Audio(editorState.customMusicUrl || trackMeta.url || DEFAULT_MUSIC_URL);
        previewAudio.loop = true;
        previewAudio.volume = Math.min(1, editorState.musicVolume);
        previewAudio.currentTime = editorState.musicStartSec || 0;
        previewAudio.play().catch(() => {});
      } catch (_) {}
    }

    const startMs = performance.now();
    const duration = window.PostCanvas.VIDEO_DURATION;

    function frame(nowMs) {
      const elapsed = (nowMs - startMs) / 1000;
      if (elapsed >= duration) {
        stopPreviewAudio();
        previewAnimId = null;
        dom.btnPreviewAnim.textContent = "▶ Preview 10s Reel";
        window.PostCanvas.drawPost(ctx, editorState, null);
        return;
      }
      if (previewAudio) {
        const baseVol = Math.min(1, editorState.musicVolume);
        if (elapsed < 0.25) {
          previewAudio.volume = baseVol * (elapsed / 0.25);
        } else if (elapsed > 8.9) {
          previewAudio.volume = Math.max(0, baseVol * (1 - (elapsed - 8.9) / 1.05));
        } else {
          previewAudio.volume = baseVol;
        }
      }
      window.PostCanvas.drawPost(ctx, editorState, elapsed);
      previewAnimId = requestAnimationFrame(frame);
    }

    previewAnimId = requestAnimationFrame(frame);
  }

  function loadCanvasImage(srcUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image failed to load."));
      img.src = srcUrl;
    });
  }

  async function applyArticleThumbnail(rawThumbUrl) {
    dom.photoWarning.classList.add("hidden");
    if (dom.photoQualityBadge) dom.photoQualityBadge.classList.add("hidden");

    if (!rawThumbUrl) {
      editorState.image = null;
      dom.photoWarning.classList.remove("hidden");
      await redrawStatic();
      return;
    }

    try {
      const useEnhance = Boolean(editorState.hdEnhance);
      const resp = await fetch(proxiedImageUrl(rawThumbUrl, useEnhance));
      if (!resp.ok) throw new Error(`Image proxy HTTP ${resp.status}`);

      const origHeaderW = Number(resp.headers.get("X-Original-Width")) || 0;
      const origHeaderH = Number(resp.headers.get("X-Original-Height")) || 0;
      const blob = await resp.blob();

      if (editorState.proxiedObjectUrl) {
        URL.revokeObjectURL(editorState.proxiedObjectUrl);
      }
      const objUrl = URL.createObjectURL(blob);
      editorState.proxiedObjectUrl = objUrl;

      const img = await loadCanvasImage(objUrl);
      editorState.image = img;
      dom.photoWarning.classList.add("hidden");
      setQualityBadge(
        origHeaderW || img.naturalWidth,
        origHeaderH || img.naturalHeight,
        useEnhance,
        false
      );
    } catch (_) {
      editorState.image = null;
      dom.photoWarning.classList.remove("hidden");
    }
    await redrawStatic();
  }

  function updateFacebookUI(fbInfo) {
    fbState = {
      connected: Boolean(fbInfo && fbInfo.connected),
      page_id: (fbInfo && fbInfo.page_id) || "",
      page_name: (fbInfo && fbInfo.page_name) || "",
    };

    if (fbState.connected) {
      dom.btnFbConnect.textContent = `Graph API: ${fbState.page_name}`;
      dom.btnFbConnect.className = "btn btn-fb-connected btn-sm";
      dom.fbConnectedBanner.classList.remove("hidden");
      dom.fbConnectedName.textContent = `${fbState.page_name} (ID: ${fbState.page_id})`;
      dom.btnOpenFbPost.textContent = `Post via Graph API (${fbState.page_name})`;
    } else {
      dom.btnFbConnect.textContent = "FB Graph API";
      dom.btnFbConnect.className = "btn btn-fb-outline btn-sm";
      dom.fbConnectedBanner.classList.add("hidden");
      dom.btnOpenFbPost.textContent = "Post via Facebook Graph API";
    }
  }

  function updateBrowserAutomationUI(baInfo) {
    if (!baInfo) return;
    browserAutoState = {
      configured: Boolean(baInfo.configured),
      profile_initialized: Boolean(baInfo.profile_initialized),
      browser_open: Boolean(baInfo.browser_open),
      config: Object.assign({}, browserAutoState.config, baInfo.config || {}),
    };

    const cfg = browserAutoState.config;
    dom.cfgTargetSurface.value = cfg.target_surface || "business_suite_reel";
    dom.cfgPageName.value = cfg.page_name || "";
    dom.cfgPageUrl.value = cfg.page_url || "";
    dom.cfgBrowserChannel.value = cfg.browser_channel || "chrome";
    dom.cfgSubmitMode.value = cfg.submit_mode || "review";
    dom.cfgSettleSec.value = String(cfg.upload_settle_sec ?? 7);
    if (dom.cfgScheduleEnabled) {
      dom.cfgScheduleEnabled.checked = cfg.schedule_enabled !== false;
    }
    if (dom.cfgScheduleOffset) {
      dom.cfgScheduleOffset.value = String(cfg.schedule_offset_min ?? 60);
    }
    dom.cfgAutoSwitch.checked = Boolean(cfg.auto_switch_profile);
    dom.cfgKeepOpen.checked = Boolean(cfg.keep_browser_open);
    dom.cfgHeadless.checked = Boolean(cfg.headless);
    dom.cfgPageUrlWrap.style.opacity = "1";

    const labelName =
      cfg.page_name ||
      (cfg.target_surface === "business_suite_reel" ? "Business Suite Reel" : cfg.page_url);

    if (browserAutoState.configured && browserAutoState.profile_initialized) {
      dom.btnBrowserConfig.textContent = cfg.page_name
        ? `Browser Auto: ${cfg.page_name}`
        : "Browser Auto: Ready";
      dom.btnBrowserConfig.className = "btn btn-fb-connected btn-sm";
    } else {
      dom.btnBrowserConfig.textContent = "Browser Automation";
      dom.btnBrowserConfig.className = "btn btn-browser-auto btn-sm";
    }

    if (browserAutoState.profile_initialized) {
      dom.browserSessionPill.textContent = browserAutoState.browser_open
        ? "Session Ready · Browser Open"
        : "Session Profile Saved";
      dom.browserSessionPill.className = "status-pill status-ok";
      dom.sessionStatusTitle.textContent = browserAutoState.browser_open
        ? "Automation Browser Window Is Currently Open"
        : "Persistent Facebook Session Profile Ready (.browser_profile)";
      dom.sessionStatusSub.textContent =
        "You can click 'Open Browser & Sign In' anytime to verify your Facebook Page login or switch Pages.";
    } else {
      dom.browserSessionPill.textContent = "Login Needed Once";
      dom.browserSessionPill.className = "status-pill status-warn";
      dom.sessionStatusTitle.textContent = "Session Profile Not Initialized Yet";
      dom.sessionStatusSub.textContent =
        "Click 'Open Browser & Sign In', log into Facebook once, and switch into your Facebook Page profile.";
    }

    if (dom.btnOpenBrowserPost) {
      dom.btnOpenBrowserPost.textContent = labelName
        ? `Upload via Browser (${cfg.page_name || "Configured Page"})`
        : "Upload to FB via Browser Automation";
    }
  }

  function populateModelSelector(availableModels, resolvedModel) {
    if (!dom.selectModel) return;
    const prevValue = dom.selectModel.value || "auto";
    dom.selectModel.innerHTML = "";

    const autoOpt = document.createElement("option");
    autoOpt.value = "auto";
    autoOpt.textContent = resolvedModel
      ? `Auto (${resolvedModel})`
      : "Auto (Best Active Model)";
    dom.selectModel.appendChild(autoOpt);

    if (Array.isArray(availableModels)) {
      for (const m of availableModels) {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        dom.selectModel.appendChild(opt);
      }
    }

    if (prevValue !== "auto" && Array.isArray(availableModels) && availableModels.includes(prevValue)) {
      dom.selectModel.value = prevValue;
    } else {
      dom.selectModel.value = "auto";
    }
  }

  async function checkHealth() {
    try {
      const resp = await fetch("/api/health");
      const data = await resp.json();
      populateModelSelector(data.available_models || [], data.groq_model || "");
      if (data.facebook) {
        updateFacebookUI(data.facebook);
      }
      if (data.browser_automation) {
        updateBrowserAutomationUI(data.browser_automation);
      }
      if (data.autopost) {
        updateAutopostTopbarPill(data.autopost);
      }
      if (data.countries || data.country) {
        populateCountryDropdowns(data.countries || [], data.country);
      }
      if (data.has_news_key && data.has_groq_key) {
        const activeLabel = data.groq_model && data.groq_model !== "auto" ? ` · ${data.groq_model}` : "";
        dom.envStatus.textContent = `API Keys Ready${activeLabel}`;
        dom.envStatus.className = "status-pill status-ok";
        dom.setupAlert.classList.add("hidden");
      } else {
        const missing = [];
        if (!data.has_news_key) missing.push("FREENEWSAPI_KEY");
        if (!data.has_groq_key) missing.push("GROQ_API_KEY");
        dom.envStatus.textContent = "Setup Needed (.env)";
        dom.envStatus.className = "status-pill status-warn";
        dom.setupAlert.textContent =
          `Add ${missing.join(" and ")} to news-post-maker/.env to fetch live news & AI summaries (no server restart required). ` +
          `You can also open the Post Editor directly below to test the template and MP4 export right away.`;
        dom.setupAlert.classList.remove("hidden");
      }
    } catch (_) {
      dom.envStatus.textContent = "Server Offline";
      dom.envStatus.className = "status-pill status-warn";
    }
  }

  async function fetchTopStories(refresh = false) {
    const hours = Number(dom.selectHours.value) || 48;
    const topic = dom.selectTopic.value || "all";
    const model = dom.selectModel ? dom.selectModel.value || "auto" : "auto";
    const country = (dom.selectCountry && dom.selectCountry.value) || savedCountryProfile.code || "us";

    if (country !== savedCountryProfile.code) {
      await saveSelectedCountry(country, true);
    }
    const activeCountry = findCountryInCatalog(country);

    dom.btnStart.disabled = true;
    dom.btnRefreshStories.disabled = true;
    dom.btnStartSpinner.classList.remove("hidden");
    dom.btnStartLabel.textContent = "Fetching…";
    dom.startProgressMsg.textContent =
      `Fetching recent ${activeCountry.name} headlines and picking the top 5 stories (takes ~5–10s)…`;
    dom.startProgressMsg.classList.remove("hidden");

    try {
      const resp = await fetch("/api/news/top", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours, topic, model, country, refresh }),
      });
      const data = await resp.json();

      if (!resp.ok) {
        throw new Error(data.error || `Failed to load stories (HTTP ${resp.status}).`);
      }

      await checkHealth();

      fetchedStories = Array.isArray(data.stories) ? data.stories : [];
      const cName = (data.country && data.country.name) || activeCountry.name;
      const langDisp = formatCountryLanguageDisplay(data.country || activeCountry);
      if (fetchedStories.length === 0) {
        showToast(data.message || `No ${cName} stories matched that timeframe/topic.`);
        return;
      }

      dom.btnReopenStories.classList.remove("hidden");
      const modelNote = data.model_used ? ` (${data.model_used})` : "";
      const rankBadge = data.used_ai_ranking
        ? `Ranked from ${data.candidate_count} recent ${cName} headlines by AI${modelNote}`
        : `Showing ${fetchedStories.length} newest ${cName} stories`;
      dom.storiesSubtitle.textContent = `${rankBadge} · Click a card to generate post in ${langDisp}.`;

      renderStoryCards(fetchedStories);
      dom.modalSummary.classList.add("hidden");
      dom.modalStories.classList.remove("hidden");
    } catch (err) {
      showToast(err.message || "Could not fetch top stories.", 5000);
    } finally {
      dom.btnStart.disabled = false;
      dom.btnRefreshStories.disabled = false;
      dom.btnStartSpinner.classList.add("hidden");
      dom.btnStartLabel.textContent = "Start";
      dom.startProgressMsg.classList.add("hidden");
    }
  }

  function renderStoryCards(stories) {
    dom.storiesList.innerHTML = "";
    for (const story of stories) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "story-card";

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "story-thumb-wrap";

      if (story.thumbnail) {
        const img = document.createElement("img");
        img.className = "story-thumb";
        img.alt = "";
        img.loading = "lazy";
        img.src = proxiedImageUrl(story.thumbnail);
        img.onerror = () => {
          thumbWrap.innerHTML = '<span class="story-thumb-placeholder">No Photo</span>';
        };
        thumbWrap.appendChild(img);
      } else {
        thumbWrap.innerHTML = '<span class="story-thumb-placeholder">No Photo</span>';
      }

      const body = document.createElement("div");
      body.className = "story-body";

      const meta = document.createElement("div");
      meta.className = "story-meta";

      const pub = document.createElement("span");
      pub.className = "story-publisher";
      pub.textContent = story.publisher || "US News";

      const dot = document.createElement("span");
      dot.textContent = "•";

      const age = document.createElement("span");
      age.textContent = formatTimeAgo(story.published_at);

      meta.append(pub, dot, age);

      const title = document.createElement("h3");
      title.className = "story-title";
      title.textContent = story.title;

      body.append(meta, title);

      if (story.why) {
        const why = document.createElement("div");
        why.className = "story-why";
        why.textContent = `Why picked: ${story.why}`;
        body.appendChild(why);
      }

      card.append(thumbWrap, body);
      card.addEventListener("click", () => openSummaryModal(story));
      dom.storiesList.appendChild(card);
    }
  }

  async function openSummaryModal(story) {
    activeStory = story;
    activeSummary = null;

    dom.modalStories.classList.add("hidden");
    dom.modalSummary.classList.remove("hidden");
    dom.summaryArticleMeta.textContent = `${story.publisher || "News"} · ${story.title}`;

    await runSummarizeRequest(story.uuid);
  }

  async function runSummarizeRequest(uuid) {
    dom.summaryLoading.classList.remove("hidden");
    dom.summaryError.classList.add("hidden");
    dom.summaryContent.classList.add("hidden");
    dom.btnUseSummary.disabled = true;
    dom.btnRegenerate.disabled = true;

    try {
      const model = dom.selectModel ? dom.selectModel.value || "auto" : "auto";
      const country = (dom.selectCountry && dom.selectCountry.value) || savedCountryProfile.code || "us";
      const resp = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid, model, country }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Summary failed (HTTP ${resp.status}).`);
      }

      activeSummary = data;
      if (data.model && activeStory) {
        const langNote = data.language_name ? ` in ${data.language_name}` : "";
        dom.summaryArticleMeta.textContent = `${activeStory.publisher || "News"} · Generated${langNote} with ${data.model}`;
      }
      dom.sumHeadline.textContent = data.headline;
      dom.sumBody.textContent = data.summary;
      dom.sumCaption.textContent = data.caption;

      if (data.original_url) {
        dom.sumOriginalLink.href = data.original_url;
        dom.sumOriginalLinkWrap.classList.remove("hidden");
      } else {
        dom.sumOriginalLinkWrap.classList.add("hidden");
      }

      dom.summaryLoading.classList.add("hidden");
      dom.summaryContent.classList.remove("hidden");
      dom.btnUseSummary.disabled = false;
    } catch (err) {
      dom.summaryLoading.classList.add("hidden");
      dom.summaryError.textContent = err.message || "Could not summarize this story.";
      dom.summaryError.classList.remove("hidden");
    } finally {
      dom.btnRegenerate.disabled = false;
    }
  }

  async function openEditorWithSummary() {
    if (!activeSummary) return;

    dom.modalSummary.classList.add("hidden");
    dom.screenStart.classList.add("hidden");
    dom.screenBrowserConfig.classList.add("hidden");
    if (dom.screenQueue) dom.screenQueue.classList.add("hidden");
    if (dom.screenAutopost) dom.screenAutopost.classList.add("hidden");
    dom.screenEditor.classList.remove("hidden");

    editorState.headline = activeSummary.headline || "";
    editorState.highlightText = "";
    editorState.summaryText = activeSummary.summary || "";
    editorState.badgeText = activeSummary.badge_text || savedCountryProfile.badge_text || "LATEST UPDATE";
    editorState.verifiedLabel =
      activeSummary.verified_label || savedCountryProfile.verified_label || "VERIFIED UPDATES";
    editorState.rtl = Boolean(
      activeSummary.rtl !== undefined ? activeSummary.rtl : savedCountryProfile.rtl
    );
    editorState.dateText = window.PostCanvas.formatDefaultPostDate();
    editorState.articleThumbUrl = activeSummary.thumbnail || (activeStory && activeStory.thumbnail) || null;
    editorState.zoom = 1.0;
    editorState.posY = 25;
    editorState.sourceText = activeSummary.publisher || editorState.verifiedLabel;

    dom.inputHeadline.value = editorState.headline;
    if (dom.inputHighlight) dom.inputHighlight.value = "";
    if (dom.inputPostSummary) dom.inputPostSummary.value = editorState.summaryText;
    if (dom.inputBadge) dom.inputBadge.value = editorState.badgeText;
    if (dom.inputPostDate) dom.inputPostDate.value = editorState.dateText;
    dom.sliderZoom.value = "100";
    dom.valZoom.textContent = "100%";
    dom.sliderPosY.value = "25";
    dom.valPosY.textContent = "25%";
    dom.inputSource.value = editorState.sourceText;
    dom.inputCaption.value = activeSummary.caption || "";
    dom.btnUseArticleImg.disabled = !editorState.articleThumbUrl;

    syncTemplateControlPanels();
    updateWordCount();
    await applyArticleThumbnail(editorState.articleThumbUrl);
  }

  async function openManualEditor() {
    dom.screenStart.classList.add("hidden");
    dom.screenBrowserConfig.classList.add("hidden");
    if (dom.screenQueue) dom.screenQueue.classList.add("hidden");
    if (dom.screenAutopost) dom.screenAutopost.classList.add("hidden");
    dom.screenEditor.classList.remove("hidden");

    if (!editorState.dateText) {
      editorState.dateText = window.PostCanvas.formatDefaultPostDate();
    }
    dom.inputHeadline.value = editorState.headline;
    if (dom.inputPostSummary) dom.inputPostSummary.value = editorState.summaryText;
    if (dom.inputBadge) dom.inputBadge.value = editorState.badgeText;
    if (dom.inputPostDate) dom.inputPostDate.value = editorState.dateText;
    dom.inputSource.value = editorState.sourceText || "NEWS • VERIFIED UPDATES";
    editorState.sourceText = dom.inputSource.value;
    dom.btnUseArticleImg.disabled = !editorState.articleThumbUrl;

    syncTemplateControlPanels();
    updateWordCount();
    await redrawStatic();
  }

  // ---------------- fb-poster Queue & US-Timezone Scheduler UI ----------------

  let queueOverviewCache = null;
  let previousScreenBeforeQueue = "start";

  function formatDualTz(isoStr) {
    if (!isoStr) return "—";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return isoStr;
    try {
      const usFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(dt);
      const localFmt = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(dt);
      return `${usFmt} ET · (${localFmt} local)`;
    } catch (_) {
      return dt.toLocaleString();
    }
  }

  async function refreshQueueBadgeOnly() {
    try {
      const resp = await fetch("/api/queue");
      if (!resp.ok) return;
      const data = await resp.json();
      queueOverviewCache = data;
      const pending = data?.stats?.counts?.pending || 0;
      if (dom.btnOpenQueue) {
        dom.btnOpenQueue.textContent = pending > 0 ? `Post Queue (${pending})` : "Post Queue";
      }
    } catch (_) {}
  }

  async function loadQueueDashboard() {
    try {
      const resp = await fetch("/api/queue");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not load queue.");
      queueOverviewCache = data;
      renderQueueDashboard(data);
    } catch (err) {
      showToast(err.message || "Failed to load fb-poster queue.");
    }
  }

  function renderQueueDashboard(data) {
    const counts = data?.stats?.counts || {};
    const pause = data?.stats?.pause || {};
    const worker = data?.worker || {};

    if (dom.btnOpenQueue) {
      const pCount = counts.pending || 0;
      dom.btnOpenQueue.textContent = pCount > 0 ? `Post Queue (${pCount})` : "Post Queue";
    }

    dom.qStatPending.textContent = String(counts.pending || 0);
    dom.qStatRunning.textContent = String(counts.running || 0);
    dom.qStatPosted.textContent = String(counts.posted || 0);
    dom.qStatFailed.textContent = String((counts.failed || 0) + (counts.paused || 0));
    dom.qStatNextSlot.textContent = formatDualTz(data.next_slot);

    if (dom.queueInboxHint && data.inbox_dir) {
      dom.queueInboxHint.textContent =
        `Watch folder active when worker runs: drop any .mp4/.png + .txt caption into ${data.inbox_dir} to auto-queue.`;
    }

    if (worker.running) {
      dom.queueWorkerPill.textContent = `Worker Running (PID ${worker.pid})`;
      dom.queueWorkerPill.className = "status-pill status-ok";
      dom.btnToggleWorker.textContent = "Stop Worker";
    } else {
      dom.queueWorkerPill.textContent = "Worker Stopped";
      dom.queueWorkerPill.className = "status-pill status-warn";
      dom.btnToggleWorker.textContent = "Start Worker";
    }

    if (pause.paused) {
      dom.btnTogglePause.textContent = "Resume Queue";
      dom.queuePauseBanner.textContent = `Queue Paused: ${pause.reason || "Paused manually"}`;
      dom.queuePauseBanner.classList.remove("hidden");
    } else {
      dom.btnTogglePause.textContent = "Pause Queue";
      dom.queuePauseBanner.classList.add("hidden");
    }

    const runsByJob = {};
    for (const r of data.recent_runs || []) {
      if (!runsByJob[r.job_id]) runsByJob[r.job_id] = r;
    }

    const jobs = data.jobs || [];
    dom.queueTbody.innerHTML = "";
    if (jobs.length === 0) {
      dom.queueTbody.innerHTML =
        '<tr><td colspan="6" class="queue-empty">No queued posts yet. Use "Schedule / Add to Auto-Post Queue" in the Post Editor or drop files into content/inbox/.</td></tr>';
      return;
    }

    for (const job of jobs) {
      const tr = document.createElement("tr");
      const lastRun = runsByJob[job.id];

      const tdId = document.createElement("td");
      tdId.textContent = `#${job.id}`;

      const tdType = document.createElement("td");
      tdType.textContent = `${job.type.toUpperCase()} (${job.page_key})`;

      const tdCap = document.createElement("td");
      const capDiv = document.createElement("div");
      capDiv.className = "q-caption-preview";
      capDiv.textContent = (job.caption || "").replace(/\s+/g, " ").trim() || "(No caption)";
      tdCap.appendChild(capDiv);
      if (job.error) {
        const errDiv = document.createElement("div");
        errDiv.className = "q-sub-error";
        errDiv.textContent = job.error;
        tdCap.appendChild(errDiv);
      }
      if (lastRun && lastRun.screenshot_name) {
        const scLink = document.createElement("a");
        scLink.href = `/api/queue/screenshot?name=${encodeURIComponent(lastRun.screenshot_name)}`;
        scLink.target = "_blank";
        scLink.rel = "noopener noreferrer";
        scLink.style.fontSize = "11.5px";
        scLink.style.color = "#84b3ff";
        scLink.textContent = `View Screenshot (${lastRun.step || lastRun.result}) ↗`;
        tdCap.appendChild(scLink);
      }

      const tdSched = document.createElement("td");
      tdSched.textContent = formatDualTz(job.scheduled_at);

      const tdStatus = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `q-badge q-${job.status}`;
      badge.textContent = `${job.status} (${job.attempts})`;
      tdStatus.appendChild(badge);
      if (job.post_url) {
        const pLink = document.createElement("div");
        const a = document.createElement("a");
        a.href = job.post_url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.style.fontSize = "11.5px";
        a.style.color = "#88f5c5";
        a.textContent = "Open Post ↗";
        pLink.appendChild(a);
        tdStatus.appendChild(pLink);
      }

      const tdAct = document.createElement("td");
      const actWrap = document.createElement("div");
      actWrap.className = "q-actions";

      if (job.status === "pending" || job.status === "paused") {
        const btnRun = document.createElement("button");
        btnRun.className = "btn btn-primary btn-xs";
        btnRun.textContent = "Run Now";
        btnRun.addEventListener("click", () => runQueueJobAction(job.id, false));

        const btnDry = document.createElement("button");
        btnDry.className = "btn btn-secondary btn-xs";
        btnDry.textContent = "Dry-Run";
        btnDry.addEventListener("click", () => runQueueJobAction(job.id, true));

        actWrap.append(btnRun, btnDry);
      }

      if (job.status === "failed" || job.status === "paused") {
        const btnRetry = document.createElement("button");
        btnRetry.className = "btn btn-secondary btn-xs";
        btnRetry.textContent = "Retry";
        btnRetry.addEventListener("click", () => simpleQueuePost(`/api/queue/job/${job.id}/retry`, "Job queued for retry."));
        actWrap.appendChild(btnRetry);
      }

      const btnDel = document.createElement("button");
      btnDel.className = "btn btn-ghost btn-xs";
      btnDel.textContent = "Delete";
      btnDel.addEventListener("click", () => simpleQueuePost(`/api/queue/job/${job.id}/delete`, `Deleted job #${job.id}.`));
      actWrap.appendChild(btnDel);

      tdAct.appendChild(actWrap);
      tr.append(tdId, tdType, tdCap, tdSched, tdStatus, tdAct);
      dom.queueTbody.appendChild(tr);
    }
  }

  async function simpleQueuePost(url, toastMsg, bodyObj = null) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: bodyObj ? { "Content-Type": "application/json" } : undefined,
        body: bodyObj ? JSON.stringify(bodyObj) : undefined,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Action failed.");
      showToast(toastMsg);
      await loadQueueDashboard();
    } catch (err) {
      showToast(err.message || "Queue operation failed.");
    }
  }

  async function runQueueJobAction(jobId, dryRun = false) {
    showToast(dryRun ? `Starting dry-run for job #${jobId}…` : `Running job #${jobId} via Puppeteer…`);
    try {
      const resp = await fetch(`/api/queue/job/${jobId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dry_run: dryRun }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Job run failed.");
      showToast(dryRun ? `Dry-run completed for job #${jobId}!` : `Job #${jobId} finished!`);
    } catch (err) {
      showToast(err.message || "Job execution error.", 5000);
    } finally {
      await loadQueueDashboard();
    }
  }

  function openQueueScreen() {
    if (isExporting) return;
    stopPreviewAnimation();
    if (!dom.screenEditor.classList.contains("hidden")) {
      previousScreenBeforeQueue = "editor";
    } else if (!dom.screenStart.classList.contains("hidden")) {
      previousScreenBeforeQueue = "start";
    }

    dom.screenStart.classList.add("hidden");
    dom.screenEditor.classList.add("hidden");
    dom.screenBrowserConfig.classList.add("hidden");
    if (dom.screenAutopost) dom.screenAutopost.classList.add("hidden");
    dom.screenQueue.classList.remove("hidden");
    loadQueueDashboard();
  }

  function closeQueueScreen() {
    dom.screenQueue.classList.add("hidden");
    if (previousScreenBeforeQueue === "editor") {
      dom.screenEditor.classList.remove("hidden");
      redrawStatic();
    } else {
      dom.screenStart.classList.remove("hidden");
    }
  }

  function openQueueAddModal() {
    if (isExporting) return;
    stopPreviewAnimation();
    dom.queueAddError.classList.add("hidden");
    dom.qaProgress.classList.add("hidden");
    dom.inputCaption.value = normalizeCaptionHashtagsJs(dom.inputCaption.value || "");
    dom.qaCaption.value = dom.inputCaption.value;
    dom.qaCustomDatetime.value = buildDefaultScheduleLocalValue(60);
    dom.qaCustomDatetime.disabled = dom.qaScheduleMode.value !== "custom";
    dom.btnConfirmQueueAdd.disabled = false;
    dom.modalQueueAdd.classList.remove("hidden");
  }

  async function handleConfirmQueueAdd() {
    if (isExporting) return;
    const mediaType = dom.qaMediaType.value || "photo";
    const postType = dom.qaPostType.value || "reel";
    const scheduleMode = dom.qaScheduleMode.value || "next_slot";
    const customLocal = dom.qaCustomDatetime.value || "";
    const nativeSched = dom.qaNativeSchedule.checked;
    const caption = normalizeCaptionHashtagsJs(dom.qaCaption.value || "");
    const firstComment = (dom.qaFirstComment.value || "").trim();

    dom.qaCaption.value = caption;
    dom.inputCaption.value = caption;

    isExporting = true;
    dom.queueAddError.classList.add("hidden");
    dom.qaProgress.classList.remove("hidden");
    dom.qaProgressBar.style.width = "10%";
    dom.btnConfirmQueueAdd.disabled = true;
    dom.btnCancelQueueAdd.disabled = true;
    dom.btnCloseQueueAdd.disabled = true;

    try {
      const form = new FormData();
      form.append("media_type", mediaType);
      form.append("post_type", postType);
      form.append("schedule_mode", scheduleMode);
      if (scheduleMode === "custom" && customLocal) {
        form.append("scheduled_at", new Date(customLocal).toISOString());
      }
      form.append("native_fb_schedule", nativeSched ? "1" : "0");
      form.append("caption", caption);
      form.append("first_comment", firstComment);

      if (mediaType === "video") {
        dom.qaProgressText.textContent = "Recording 10s video from canvas…";
        const { blob, mimeType } = await window.PostExport.recordRawVideoBlob(
          dom.canvas,
          editorState,
          (pct, label) => {
            dom.qaProgressBar.style.width = `${5 + Math.round(pct * 0.7)}%`;
            if (label) dom.qaProgressText.textContent = label;
          }
        );
        const ext =
          mimeType === "image/png"
            ? "png"
            : mimeType.startsWith("video/mp4")
              ? "mp4"
              : "webm";
        form.append("media", blob, `queued-post.${ext}`);
        window.PostExport.appendMusicFields(form, editorState);
        dom.qaProgressBar.style.width = "82%";
        const qTrack =
          editorState.musicEnabled && editorState.musicTrack !== "none"
            ? `Mixing ${editorState.musicTrackLabel || "background music"}`
            : "Encoding H.264 MP4";
        dom.qaProgressText.textContent = `${qTrack} & saving to fb-poster queue…`;
      } else {
        dom.qaProgressText.textContent = "Rendering 2048×2048 HD PNG & saving to fb-poster queue…";
        const pngBlob = await window.PostExport.renderPNGBlob(dom.canvas, editorState);
        form.append("media", pngBlob, "queued-post.png");
        dom.qaProgressBar.style.width = "65%";
      }

      const resp = await fetch("/api/queue/add", { method: "POST", body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to add post to queue.");

      dom.qaProgressBar.style.width = "100%";
      dom.modalQueueAdd.classList.add("hidden");
      showToast(`Queued Job #${data.job.id} (${formatDualTz(data.job.scheduled_at)})!`);
      refreshQueueBadgeOnly();
    } catch (err) {
      dom.qaProgress.classList.add("hidden");
      dom.queueAddError.textContent = err.message || "Could not enqueue post.";
      dom.queueAddError.classList.remove("hidden");
    } finally {
      isExporting = false;
      dom.btnConfirmQueueAdd.disabled = false;
      dom.btnCancelQueueAdd.disabled = false;
      dom.btnCloseQueueAdd.disabled = false;
    }
  }

  // ---------------- Browser Automation Config Page & Upload ----------------

  function readBrowserConfigFormPayload() {
    return {
      target_surface: dom.cfgTargetSurface.value || "business_suite_reel",
      page_name: (dom.cfgPageName.value || "").trim(),
      page_url: (dom.cfgPageUrl.value || "").trim(),
      browser_channel: dom.cfgBrowserChannel.value || "chrome",
      submit_mode: dom.cfgSubmitMode.value || "review",
      upload_settle_sec: Number(dom.cfgSettleSec.value) || 7,
      schedule_enabled: dom.cfgScheduleEnabled ? dom.cfgScheduleEnabled.checked : true,
      schedule_offset_min: dom.cfgScheduleOffset ? Number(dom.cfgScheduleOffset.value) || 60 : 60,
      auto_switch_profile: dom.cfgAutoSwitch.checked,
      keep_browser_open: dom.cfgKeepOpen.checked,
      headless: dom.cfgHeadless.checked,
    };
  }

  function buildDefaultScheduleLocalValue(offsetMin) {
    const mins = Math.max(25, Number(offsetMin) || 60);
    const future = new Date(Date.now() + mins * 60000);
    // Round up neatly to next 5-minute mark
    const rem = future.getMinutes() % 5;
    if (rem !== 0) future.setMinutes(future.getMinutes() + (5 - rem));
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}` +
      `T${pad(future.getHours())}:${pad(future.getMinutes())}`
    );
  }

  async function openBrowserConfigScreen() {
    if (isExporting) return;
    stopPreviewAnimation();

    if (!dom.screenEditor.classList.contains("hidden")) {
      previousScreenBeforeConfig = "editor";
    } else if (!dom.screenStart.classList.contains("hidden")) {
      previousScreenBeforeConfig = "start";
    }

    dom.modalBrowserPost.classList.add("hidden");
    dom.modalFbPublish.classList.add("hidden");
    dom.modalFbConnect.classList.add("hidden");
    dom.browserConfigAlert.classList.add("hidden");

    dom.screenStart.classList.add("hidden");
    dom.screenEditor.classList.add("hidden");
    if (dom.screenQueue) dom.screenQueue.classList.add("hidden");
    if (dom.screenAutopost) dom.screenAutopost.classList.add("hidden");
    dom.screenBrowserConfig.classList.remove("hidden");

    try {
      const resp = await fetch("/api/fb/browser/config");
      if (resp.ok) {
        updateBrowserAutomationUI(await resp.json());
      }
    } catch (_) {}
  }

  function closeBrowserConfigScreen() {
    dom.screenBrowserConfig.classList.add("hidden");
    if (previousScreenBeforeConfig === "editor") {
      dom.screenEditor.classList.remove("hidden");
      redrawStatic();
    } else {
      dom.screenStart.classList.remove("hidden");
    }
  }

  async function handleSaveBrowserConfig() {
    dom.browserConfigAlert.classList.add("hidden");
    dom.btnSaveBrowserConfig.disabled = true;
    dom.btnSaveBrowserConfig.textContent = "Saving…";

    try {
      const resp = await fetch("/api/fb/browser/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readBrowserConfigFormPayload()),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not save Browser Automation settings.");
      }
      updateBrowserAutomationUI(data);
      showToast("Browser Automation configuration saved.");
    } catch (err) {
      dom.browserConfigAlert.textContent = err.message || "Failed to save configuration.";
      dom.browserConfigAlert.className = "alert-box alert-error";
      dom.browserConfigAlert.classList.remove("hidden");
    } finally {
      dom.btnSaveBrowserConfig.disabled = false;
      dom.btnSaveBrowserConfig.textContent = "Save Configuration";
    }
  }

  async function handleLaunchLoginBrowser() {
    dom.browserConfigAlert.classList.add("hidden");
    dom.btnLaunchLoginBrowser.disabled = true;
    dom.btnLaunchLoginBrowser.textContent = "Launching Browser…";

    try {
      const resp = await fetch("/api/fb/browser/open-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readBrowserConfigFormPayload()),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (data.code === "headless_server_use_cookies" && dom.cookieImportPanel) {
          dom.cookieImportPanel.classList.remove("hidden");
        }
        throw new Error(data.error || "Failed to open login browser.");
      }
      if (data.status) {
        updateBrowserAutomationUI(data.status);
      }
      dom.browserConfigAlert.textContent =
        data.message || "Browser opened! Sign into Facebook and switch to your Page profile.";
      dom.browserConfigAlert.className = "alert-box";
      dom.browserConfigAlert.classList.remove("hidden");
      showToast("Automation browser opened.");
    } catch (err) {
      dom.browserConfigAlert.textContent = err.message || "Could not launch browser.";
      dom.browserConfigAlert.className = "alert-box alert-error";
      dom.browserConfigAlert.classList.remove("hidden");
    } finally {
      dom.btnLaunchLoginBrowser.disabled = false;
      dom.btnLaunchLoginBrowser.textContent = "Open Browser & Sign In";
    }
  }

  async function handleImportCookies() {
    const raw = (dom.inputFbCookiesJson && dom.inputFbCookiesJson.value || "").trim();
    if (!raw) {
      showToast("Paste your Facebook cookies JSON array first.");
      return;
    }
    dom.browserConfigAlert.classList.add("hidden");
    dom.btnConfirmCookieImport.disabled = true;
    dom.btnConfirmCookieImport.textContent = "Verifying in Headless Chrome…";

    try {
      const resp = await fetch("/api/fb/browser/import-cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cookies: raw,
          config: readBrowserConfigFormPayload(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Failed to import cookies.");
      }
      if (data.status) {
        updateBrowserAutomationUI(data.status);
      }
      dom.inputFbCookiesJson.value = "";
      dom.cookieImportPanel.classList.add("hidden");
      dom.browserConfigAlert.textContent =
        data.message || "Facebook session cookies imported and verified!";
      dom.browserConfigAlert.className = "alert-box";
      dom.browserConfigAlert.classList.remove("hidden");
      showToast("Facebook session cookies imported & verified!", 4500);
    } catch (err) {
      dom.browserConfigAlert.textContent = err.message || "Cookie import failed.";
      dom.browserConfigAlert.className = "alert-box alert-error";
      dom.browserConfigAlert.classList.remove("hidden");
    } finally {
      dom.btnConfirmCookieImport.disabled = false;
      dom.btnConfirmCookieImport.textContent = "Verify & Save Session Cookies";
    }
  }

  async function handleExportCookies() {
    if (dom.btnExportCookies) {
      dom.btnExportCookies.disabled = true;
      dom.btnExportCookies.textContent = "Exporting…";
    }
    try {
      const resp = await fetch("/api/fb/browser/export-cookies");
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not export session cookies.");
      }
      const jsonStr = JSON.stringify(data.cookies || [], null, 2);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fb-session-cookies.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(`Exported ${data.count} Facebook cookies to fb-session-cookies.json!`);
    } catch (err) {
      dom.browserConfigAlert.textContent = err.message || "Could not export cookies.";
      dom.browserConfigAlert.className = "alert-box alert-error";
      dom.browserConfigAlert.classList.remove("hidden");
    } finally {
      if (dom.btnExportCookies) {
        dom.btnExportCookies.disabled = false;
        dom.btnExportCookies.textContent = "Export Cookies";
      }
    }
  }

  async function handleResetBrowserProfile() {
    dom.btnResetBrowserProfile.disabled = true;
    try {
      const resp = await fetch("/api/fb/browser/reset-profile", { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Reset failed.");
      if (data.status) updateBrowserAutomationUI(data.status);
      showToast("Saved browser session profile reset.");
    } catch (err) {
      showToast(err.message || "Could not reset browser profile.");
    } finally {
      dom.btnResetBrowserProfile.disabled = false;
    }
  }

  function openBrowserPostModal() {
    if (isExporting) return;
    stopPreviewAnimation();

    const cfg = browserAutoState.config;
    if (cfg.target_surface === "page_feed" && !cfg.page_url) {
      showToast("Set your Facebook Page URL & sign in once in Browser Automation Config first.");
      openBrowserConfigScreen();
      return;
    }

    const engineLabel = cfg.browser_channel === "msedge" ? "Edge" : "Chrome";
    const targetName =
      cfg.page_name ||
      (cfg.target_surface === "business_suite_reel" ? "Meta Business Suite Reel" : cfg.page_url);
    dom.browserPostTargetLabel.textContent = `${targetName} (${engineLabel})`;

    const modeInput = document.querySelector(
      `input[name="ba-submit-mode"][value="${cfg.submit_mode || "review"}"]`
    );
    if (modeInput) modeInput.checked = true;

    const schedOn = cfg.schedule_enabled !== false;
    if (dom.baScheduleEnabled) {
      dom.baScheduleEnabled.checked = schedOn;
    }
    if (dom.baScheduleDatetime) {
      dom.baScheduleDatetime.value = buildDefaultScheduleLocalValue(cfg.schedule_offset_min ?? 60);
      dom.baScheduleDatetime.disabled = !schedOn;
      dom.baScheduleDatetime.style.opacity = schedOn ? "1" : "0.45";
    }

    dom.inputCaption.value = normalizeCaptionHashtagsJs(dom.inputCaption.value || "");
    dom.inputBaModalCaption.value = dom.inputCaption.value;
    dom.browserPostError.classList.add("hidden");
    dom.browserPostSuccess.classList.add("hidden");
    dom.baUploadProgress.classList.add("hidden");
    dom.btnConfirmBrowserPost.disabled = false;
    dom.modalBrowserPost.classList.remove("hidden");
  }

  async function handleConfirmBrowserPost() {
    if (isExporting) return;

    const mediaRadio = document.querySelector('input[name="ba-media-type"]:checked');
    const modeRadio = document.querySelector('input[name="ba-submit-mode"]:checked');
    const mediaType = mediaRadio ? mediaRadio.value : "photo";
    const submitMode = modeRadio ? modeRadio.value : "review";
    const caption = normalizeCaptionHashtagsJs(dom.inputBaModalCaption.value || "");
    const scheduleEnabled = dom.baScheduleEnabled ? dom.baScheduleEnabled.checked : true;
    const scheduleLocalVal = dom.baScheduleDatetime ? dom.baScheduleDatetime.value : "";

    dom.inputBaModalCaption.value = caption;
    dom.inputCaption.value = caption;

    isExporting = true;
    dom.browserPostError.classList.add("hidden");
    dom.browserPostSuccess.classList.add("hidden");
    dom.baUploadProgress.classList.remove("hidden");
    dom.baUploadBar.style.width = "10%";
    dom.btnConfirmBrowserPost.disabled = true;
    dom.btnCancelBrowserPost.disabled = true;
    dom.btnCloseBrowserPost.disabled = true;

    try {
      const form = new FormData();
      form.append("media_type", mediaType);
      form.append("submit_mode", submitMode);
      form.append("caption", caption);
      form.append("schedule_enabled", scheduleEnabled ? "1" : "0");
      if (scheduleEnabled && scheduleLocalVal) {
        form.append("schedule_datetime", new Date(scheduleLocalVal).toISOString());
      }

      if (mediaType === "video") {
        dom.baUploadStatus.textContent = "Rendering static HD post for 10s Reel…";
        const { blob, mimeType } = await window.PostExport.recordRawVideoBlob(
          dom.canvas,
          editorState,
          (pct, label) => {
            const scaled = 5 + Math.round(pct * 0.65);
            dom.baUploadBar.style.width = `${scaled}%`;
            if (label) dom.baUploadStatus.textContent = label;
          }
        );
        const ext =
          mimeType === "image/png"
            ? "png"
            : mimeType.startsWith("video/mp4")
              ? "mp4"
              : "webm";
        form.append("media", blob, `news-post.${ext}`);
        window.PostExport.appendMusicFields(form, editorState);
        dom.baUploadBar.style.width = "76%";
        const baTrack =
          editorState.musicEnabled && editorState.musicTrack !== "none"
            ? `Mixing ${editorState.musicTrackLabel || "background music"}`
            : "Encoding H.264 MP4";
        dom.baUploadStatus.textContent =
          `${baTrack}, launching browser & uploading Facebook Reel…`;
      } else {
        dom.baUploadStatus.textContent =
          "Rendering 2048×2048 HD PNG, launching browser & filling Facebook composer…";
        const pngBlob = await window.PostExport.renderPNGBlob(dom.canvas, editorState);
        form.append("media", pngBlob, "news-post.png");
        dom.baUploadBar.style.width = "50%";
      }

      const resp = await fetch("/api/fb/browser/post", {
        method: "POST",
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Browser upload failed (HTTP ${resp.status}).`);
      }

      dom.baUploadBar.style.width = "100%";
      dom.baUploadProgress.classList.add("hidden");
      dom.modalBrowserPost.classList.add("hidden");
      showToast(
        data.message ||
          (data.mode === "auto_post"
            ? "Post uploaded & browser closed automatically!"
            : "Composer filled in Chrome — review & click Post!"),
        4500
      );
      checkHealth();
    } catch (err) {
      dom.baUploadProgress.classList.add("hidden");
      dom.browserPostError.textContent = err.message || "Browser automation failed.";
      dom.browserPostError.classList.remove("hidden");
    } finally {
      isExporting = false;
      dom.btnConfirmBrowserPost.disabled = false;
      dom.btnCancelBrowserPost.disabled = false;
      dom.btnCloseBrowserPost.disabled = false;
    }
  }

  // ---------------- Facebook Graph API Connect & Direct Upload ----------------

  function openFbConnectModal(chainToPublish = false) {
    if (isExporting) return;
    openPublishAfterConnect = Boolean(chainToPublish);
    dom.fbConnectError.classList.add("hidden");
    dom.fbPagePicker.classList.add("hidden");
    dom.fbTokenForm.classList.remove("hidden");
    dom.btnSaveFbPage.classList.add("hidden");
    dom.btnVerifyFbToken.classList.remove("hidden");
    dom.inputFbToken.value = "";
    dom.modalFbPublish.classList.add("hidden");
    dom.modalFbConnect.classList.remove("hidden");
  }

  function openFbPublishModal() {
    if (isExporting) return;
    stopPreviewAnimation();

    if (!fbState.connected) {
      openFbConnectModal(true);
      return;
    }

    dom.fbTargetPageName.textContent = fbState.page_name;
    dom.inputCaption.value = normalizeCaptionHashtagsJs(dom.inputCaption.value || "");
    dom.inputFbModalCaption.value = dom.inputCaption.value;
    dom.fbPublishError.classList.add("hidden");
    dom.fbPublishSuccess.classList.add("hidden");
    dom.fbUploadProgress.classList.add("hidden");
    dom.btnConfirmFbUpload.disabled = false;
    dom.modalFbConnect.classList.add("hidden");
    dom.modalFbPublish.classList.remove("hidden");
  }

  async function handleVerifyFbToken() {
    const token = (dom.inputFbToken.value || "").trim();
    if (!token) {
      dom.fbConnectError.textContent = "Please paste a Facebook User or Page Access Token.";
      dom.fbConnectError.classList.remove("hidden");
      return;
    }

    dom.fbConnectError.classList.add("hidden");
    dom.btnVerifyFbToken.disabled = true;
    dom.btnVerifyFbToken.textContent = "Verifying…";

    try {
      const resp = await fetch("/api/fb/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: token,
          page_id: (dom.inputFbPageId.value || "").trim(),
          app_id: (dom.inputFbAppId.value || "").trim(),
          app_secret: (dom.inputFbAppSecret.value || "").trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Connection failed (HTTP ${resp.status}).`);
      }

      if (data.needs_page_selection && Array.isArray(data.pages)) {
        dom.selectFbPage.innerHTML = "";
        for (const p of data.pages) {
          const opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.category ? `${p.name} (${p.category})` : p.name;
          dom.selectFbPage.appendChild(opt);
        }
        dom.fbTokenForm.classList.add("hidden");
        dom.fbPagePicker.classList.remove("hidden");
        dom.btnVerifyFbToken.classList.add("hidden");
        dom.btnSaveFbPage.classList.remove("hidden");
        return;
      }

      updateFacebookUI(data);
      dom.modalFbConnect.classList.add("hidden");
      showToast(`Connected Facebook Page: ${data.page_name}`);

      if (openPublishAfterConnect) {
        openPublishAfterConnect = false;
        openFbPublishModal();
      }
    } catch (err) {
      dom.fbConnectError.textContent = err.message || "Could not connect Facebook Page.";
      dom.fbConnectError.classList.remove("hidden");
    } finally {
      dom.btnVerifyFbToken.disabled = false;
      dom.btnVerifyFbToken.textContent = "Verify & Connect";
    }
  }

  async function handleSelectFbPage() {
    const selectedId = dom.selectFbPage.value;
    if (!selectedId) return;

    dom.fbConnectError.classList.add("hidden");
    dom.btnSaveFbPage.disabled = true;
    dom.btnSaveFbPage.textContent = "Connecting…";

    try {
      const resp = await fetch("/api/fb/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selected_page_id: selectedId }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Could not select Facebook Page.");
      }

      updateFacebookUI(data);
      dom.modalFbConnect.classList.add("hidden");
      showToast(`Connected Facebook Page: ${data.page_name}`);

      if (openPublishAfterConnect) {
        openPublishAfterConnect = false;
        openFbPublishModal();
      }
    } catch (err) {
      dom.fbConnectError.textContent = err.message || "Page selection failed.";
      dom.fbConnectError.classList.remove("hidden");
    } finally {
      dom.btnSaveFbPage.disabled = false;
      dom.btnSaveFbPage.textContent = "Connect Selected Page";
    }
  }

  async function handleFbDisconnect() {
    dom.btnFbDisconnect.disabled = true;
    try {
      const resp = await fetch("/api/fb/disconnect", { method: "POST" });
      const data = await resp.json();
      updateFacebookUI(data);
      showToast("Facebook Page disconnected.");
    } catch (_) {
      showToast("Failed to disconnect Facebook Page.");
    } finally {
      dom.btnFbDisconnect.disabled = false;
    }
  }

  async function handleConfirmFbUpload() {
    if (isExporting) return;

    const mediaRadio = document.querySelector('input[name="fb-media-type"]:checked');
    const modeRadio = document.querySelector('input[name="fb-publish-mode"]:checked');
    const mediaType = mediaRadio ? mediaRadio.value : "photo";
    const publishMode = modeRadio ? modeRadio.value : "publish";
    const caption = (dom.inputFbModalCaption.value || "").trim();

    // Sync caption back to editor box
    dom.inputCaption.value = caption;

    isExporting = true;
    dom.fbPublishError.classList.add("hidden");
    dom.fbPublishSuccess.classList.add("hidden");
    dom.fbUploadProgress.classList.remove("hidden");
    dom.fbUploadBar.style.width = "10%";
    dom.btnConfirmFbUpload.disabled = true;
    dom.btnCancelFbPublish.disabled = true;
    dom.btnCloseFbPublish.disabled = true;

    try {
      const form = new FormData();
      form.append("media_type", mediaType);
      form.append("publish_mode", publishMode);
      form.append("caption", caption);

      if (mediaType === "video") {
        dom.fbUploadStatus.textContent = "Rendering static HD post for 10s Reel…";
        const { blob, mimeType } = await window.PostExport.recordRawVideoBlob(
          dom.canvas,
          editorState,
          (pct, label) => {
            // Map recording 0..100% into 5..75% of overall upload bar
            const scaled = 5 + Math.round(pct * 0.7);
            dom.fbUploadBar.style.width = `${scaled}%`;
            if (label) dom.fbUploadStatus.textContent = label;
          }
        );
        const ext =
          mimeType === "image/png"
            ? "png"
            : mimeType.startsWith("video/mp4")
              ? "mp4"
              : "webm";
        form.append("media", blob, `news-post.${ext}`);
        window.PostExport.appendMusicFields(form, editorState);
        dom.fbUploadBar.style.width = "82%";
        dom.fbUploadStatus.textContent = `Mixing music track & uploading MP4 to ${fbState.page_name}…`;
      } else {
        dom.fbUploadStatus.textContent = `Rendering 2048×2048 HD PNG & uploading to ${fbState.page_name}…`;
        const pngBlob = await window.PostExport.renderPNGBlob(dom.canvas, editorState);
        form.append("media", pngBlob, "news-post.png");
        dom.fbUploadBar.style.width = "60%";
      }

      const resp = await fetch("/api/fb/post", {
        method: "POST",
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `Facebook upload failed (HTTP ${resp.status}).`);
      }

      dom.fbUploadBar.style.width = "100%";
      dom.fbUploadProgress.classList.add("hidden");
      dom.modalFbPublish.classList.add("hidden");

      const actionWord = data.published ? "Published live" : "Saved as Draft";
      const typeWord = data.media_type === "video" ? "10s MP4 Video" : "PNG Photo";
      showToast(`${typeWord} ${actionWord} on ${data.page_name}!`, 4500);
    } catch (err) {
      dom.fbUploadProgress.classList.add("hidden");
      dom.fbPublishError.textContent = err.message || "Upload to Facebook failed.";
      dom.fbPublishError.classList.remove("hidden");
    } finally {
      isExporting = false;
      dom.btnConfirmFbUpload.disabled = false;
      dom.btnCancelFbPublish.disabled = false;
      dom.btnCloseFbPublish.disabled = false;
    }
  }

  // ---------------- Daily 3-Post Random Background Task UI ----------------

  let autopostCache = null;
  let previousScreenBeforeAutopost = "start";
  let autopostPollTimer = null;

  function formatSlotTime(isoStr, tzSetting) {
    if (!isoStr) return "—";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return isoStr;
    try {
      const localFmt = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(dt);
      if (tzSetting === "America/New_York" || tzSetting === "UTC") {
        const tzFmt = new Intl.DateTimeFormat("en-US", {
          timeZone: tzSetting,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(dt);
        const label = tzSetting === "America/New_York" ? "ET" : "UTC";
        return `${tzFmt} ${label} · (${localFmt} local)`;
      }
      return localFmt;
    } catch (_) {
      return dt.toLocaleString();
    }
  }

  function updateAutopostTopbarPill(ap) {
    if (!ap || !dom.btnOpenAutopost) return;
    const enabled = Boolean(ap.config && ap.config.enabled);
    const perDay = Number(ap.config && ap.config.posts_per_day) || 3;
    const slots = Array.isArray(ap.daily_slots) ? ap.daily_slots : [];
    const postedToday = slots.filter((s) => s.status === "posted").length;

    if (ap.is_uploading_now) {
      dom.btnOpenAutopost.textContent = "Auto-Post: Uploading…";
      dom.btnOpenAutopost.className = "btn btn-autopost-active btn-sm";
    } else if (enabled) {
      dom.btnOpenAutopost.textContent = `Auto-Post: ON (${postedToday}/${perDay})`;
      dom.btnOpenAutopost.className = "btn btn-autopost-active btn-sm";
    } else {
      dom.btnOpenAutopost.textContent = `Auto-Post (${perDay}/Day)`;
      dom.btnOpenAutopost.className = "btn btn-autopost-top btn-sm";
    }
  }

  function populateAutopostMusicOptions(tracks, selectedVal) {
    if (!dom.apMusicTrack) return;
    const current = selectedVal || dom.apMusicTrack.value || "random";
    dom.apMusicTrack.innerHTML = "";

    const randOpt = document.createElement("option");
    randOpt.value = "random";
    randOpt.textContent = "Random Track (Rotate Library)";
    dom.apMusicTrack.appendChild(randOpt);

    const list = Array.isArray(tracks) && tracks.length > 0 ? tracks : availableMusicTracks;
    for (const tr of list) {
      const opt = document.createElement("option");
      opt.value = tr.id;
      opt.textContent = tr.label || tr.id;
      dom.apMusicTrack.appendChild(opt);
    }

    const muteOpt = document.createElement("option");
    muteOpt.value = "none";
    muteOpt.textContent = "No Background Music (Mute)";
    dom.apMusicTrack.appendChild(muteOpt);

    const valid = new Set(["random", "none", ...list.map((t) => t.id)]);
    dom.apMusicTrack.value = valid.has(current) ? current : "random";
  }

  function renderAutopostScreen(ap, syncInputs = true) {
    if (!ap) return;
    autopostCache = ap;
    updateAutopostTopbarPill(ap);

    const cfg = ap.config || {};
    const enabled = Boolean(cfg.enabled);
    const perDay = Number(cfg.posts_per_day) || 3;

    if (dom.autopostStatusPill) {
      if (ap.is_uploading_now) {
        dom.autopostStatusPill.textContent = "Uploading Post Now…";
        dom.autopostStatusPill.className = "status-pill status-ok";
      } else if (enabled) {
        dom.autopostStatusPill.textContent = `Background Task: ACTIVE (${perDay}/day)`;
        dom.autopostStatusPill.className = "status-pill status-ok";
      } else {
        dom.autopostStatusPill.textContent = "Background Task: OFF";
        dom.autopostStatusPill.className = "status-pill status-warn";
      }
    }

    if (dom.autopostBannerTitle && dom.autopostBannerSub && dom.btnToggleAutopost) {
      if (enabled) {
        dom.autopostBannerTitle.textContent = `Active — Uploading ${perDay} Random Posts Per Date`;
        dom.autopostBannerSub.textContent = ap.is_uploading_now
          ? "Currently generating and uploading a news Reel in the background…"
          : "Background worker is monitoring today’s random timestamps and will automatically roll new times tomorrow.";
        dom.btnToggleAutopost.textContent = "Stop Background Task";
        dom.btnToggleAutopost.className = "btn btn-ghost";
      } else {
        dom.autopostBannerTitle.textContent = "Daily Background Task Is Currently Disabled";
        dom.autopostBannerSub.textContent =
          `Click "Enable Daily Task" to automatically schedule and upload ${perDay} fresh news posts at random times once per date.`;
        dom.btnToggleAutopost.textContent = "Enable Daily Task";
        dom.btnToggleAutopost.className = "btn btn-browser-solid";
      }
    }

    if (dom.btnAutopostRunNow) {
      dom.btnAutopostRunNow.disabled = Boolean(ap.is_uploading_now);
      dom.btnAutopostRunNow.textContent = ap.is_uploading_now ? "Uploading…" : "Upload 1 Post Now";
    }

    if (dom.apDateLabel) {
      dom.apDateLabel.textContent = ap.schedule_date || "Not scheduled yet";
    }
    if (dom.apTotalPosted) {
      dom.apTotalPosted.textContent = String(ap.posted_count_total || 0);
    }

    if (syncInputs) {
      if (dom.apPostsPerDay) dom.apPostsPerDay.value = String(cfg.posts_per_day ?? 3);
      if (dom.apTimezone) dom.apTimezone.value = cfg.timezone || "local";
      if (dom.apMinGap) dom.apMinGap.value = String(cfg.min_gap_minutes ?? 90);
      if (dom.apStartHour) dom.apStartHour.value = String(cfg.window_start_hour ?? 8);
      if (dom.apEndHour) dom.apEndHour.value = String(cfg.window_end_hour ?? 22);
      if (dom.apCountry) dom.apCountry.value = cfg.country || savedCountryProfile.code || "us";
      if (dom.apTopic) dom.apTopic.value = cfg.topic || "all";
      if (dom.apMediaType) dom.apMediaType.value = cfg.media_type || "video";
      if (dom.apFont) dom.apFont.value = cfg.font || "Montserrat";
      populateAutopostMusicOptions(ap.music_tracks || availableMusicTracks, cfg.music_track || "random");
    }

    if (dom.autopostSlotsTbody) {
      const slots = Array.isArray(ap.daily_slots) ? ap.daily_slots : [];
      dom.autopostSlotsTbody.innerHTML = "";
      if (slots.length === 0) {
        dom.autopostSlotsTbody.innerHTML =
          '<tr><td colspan="4" class="queue-empty">Enable the background task (or click Re-roll) to generate today’s 3 random upload times.</td></tr>';
      } else {
        for (const s of slots) {
          const tr = document.createElement("tr");
          const tdIdx = document.createElement("td");
          tdIdx.innerHTML = `<strong>Post #${Number(s.slot_index) || 1}</strong>`;

          const tdTime = document.createElement("td");
          tdTime.textContent = formatSlotTime(s.scheduled_at, cfg.timezone || "local");

          const tdStatus = document.createElement("td");
          const st = String(s.status || "pending").toLowerCase();
          const badge = document.createElement("span");
          badge.className =
            st === "posted"
              ? "q-badge q-posted"
              : st === "running"
                ? "q-badge q-running"
                : st === "failed"
                  ? "q-badge q-failed"
                  : "q-badge q-pending";
          badge.textContent = st === "pending" ? "scheduled" : st;
          tdStatus.appendChild(badge);

          const tdInfo = document.createElement("td");
          if (s.headline) {
            const titleDiv = document.createElement("div");
            titleDiv.className = "q-caption-preview";
            titleDiv.style.maxWidth = "380px";
            titleDiv.textContent = s.publisher ? `[${s.publisher}] ${s.headline}` : s.headline;
            tdInfo.appendChild(titleDiv);
          } else if (st === "running") {
            tdInfo.textContent = "Fetching news, rendering static Reel & uploading via Chrome…";
          } else {
            tdInfo.innerHTML = '<span class="muted-meta">Waiting for random time slot…</span>';
          }
          if (s.error) {
            const errDiv = document.createElement("div");
            errDiv.className = "q-sub-error";
            errDiv.textContent = s.error;
            tdInfo.appendChild(errDiv);
          }

          tr.append(tdIdx, tdTime, tdStatus, tdInfo);
          dom.autopostSlotsTbody.appendChild(tr);
        }
      }
    }

    if (dom.autopostLogList) {
      const logs = Array.isArray(ap.activity_log) ? ap.activity_log : [];
      dom.autopostLogList.innerHTML = "";
      if (logs.length === 0) {
        dom.autopostLogList.innerHTML = '<div class="muted-meta">No background runs recorded yet.</div>';
      } else {
        for (const item of logs.slice(0, 15)) {
          const row = document.createElement("div");
          row.className = "ap-log-item";

          const meta = document.createElement("div");
          meta.className = "ap-log-meta";
          meta.textContent = formatSlotTime(item.timestamp, "local");

          const msg = document.createElement("div");
          msg.className =
            item.level === "success"
              ? "ap-log-success"
              : item.level === "error"
                ? "ap-log-error"
                : "";
          msg.textContent = item.headline
            ? `${item.message} — "${item.headline}"`
            : item.message || "";

          row.append(meta, msg);
          dom.autopostLogList.appendChild(row);
        }
      }
    }
  }

  function readAutopostFormPayload() {
    const rawStart = dom.apStartHour ? Number(dom.apStartHour.value) : 8;
    return {
      posts_per_day: Number(dom.apPostsPerDay && dom.apPostsPerDay.value) || 3,
      timezone: (dom.apTimezone && dom.apTimezone.value) || "local",
      min_gap_minutes: Number(dom.apMinGap && dom.apMinGap.value) || 90,
      window_start_hour: Number.isNaN(rawStart) ? 8 : rawStart,
      window_end_hour: Number(dom.apEndHour && dom.apEndHour.value) || 22,
      country: (dom.apCountry && dom.apCountry.value) || savedCountryProfile.code || "us",
      topic: (dom.apTopic && dom.apTopic.value) || "all",
      media_type: (dom.apMediaType && dom.apMediaType.value) || "video",
      music_track: (dom.apMusicTrack && dom.apMusicTrack.value) || "random",
      font: (dom.apFont && dom.apFont.value) || "Montserrat",
    };
  }

  async function loadAutopostDashboard(syncInputs = true) {
    try {
      const resp = await fetch("/api/autopost/status");
      const data = await resp.json();
      if (resp.ok) {
        renderAutopostScreen(data, syncInputs);
      }
    } catch (_) {}
  }

  function stopAutopostPolling() {
    if (autopostPollTimer) {
      clearInterval(autopostPollTimer);
      autopostPollTimer = null;
    }
  }

  function openAutopostScreen() {
    if (isExporting) return;
    stopAuditionAudio();
    stopPreviewAnimation();

    if (!dom.screenEditor.classList.contains("hidden")) {
      previousScreenBeforeAutopost = "editor";
    } else if (!dom.screenStart.classList.contains("hidden")) {
      previousScreenBeforeAutopost = "start";
    }

    dom.screenStart.classList.add("hidden");
    dom.screenEditor.classList.add("hidden");
    dom.screenBrowserConfig.classList.add("hidden");
    if (dom.screenQueue) dom.screenQueue.classList.add("hidden");
    dom.screenAutopost.classList.remove("hidden");

    loadAutopostDashboard(true);
    stopAutopostPolling();
    autopostPollTimer = setInterval(() => {
      if (!dom.screenAutopost.classList.contains("hidden")) {
        loadAutopostDashboard(false);
      } else {
        stopAutopostPolling();
      }
    }, 4000);
  }

  function closeAutopostScreen() {
    stopAutopostPolling();
    dom.screenAutopost.classList.add("hidden");
    if (previousScreenBeforeAutopost === "editor") {
      dom.screenEditor.classList.remove("hidden");
      redrawStatic();
    } else {
      dom.screenStart.classList.remove("hidden");
    }
  }

  async function handleToggleAutopost() {
    const currentlyOn = Boolean(autopostCache && autopostCache.config && autopostCache.config.enabled);
    const payload = Object.assign(readAutopostFormPayload(), { enabled: !currentlyOn });
    dom.btnToggleAutopost.disabled = true;
    try {
      const resp = await fetch("/api/autopost/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not update background task.");
      renderAutopostScreen(data, true);
      showToast(
        !currentlyOn
          ? `Daily background task ENABLED (${data.config.posts_per_day} random posts/day)!`
          : "Daily background task stopped."
      );
    } catch (err) {
      showToast(err.message || "Failed to toggle background task.");
    } finally {
      dom.btnToggleAutopost.disabled = false;
    }
  }

  async function handleSaveAutopostSettings() {
    const payload = readAutopostFormPayload();
    dom.btnSaveAutopost.disabled = true;
    try {
      const resp = await fetch("/api/autopost/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not save settings.");
      renderAutopostScreen(data, true);
      if (payload.country) {
        await checkHealth();
      }
      showToast("Daily auto-post settings & country saved!");
    } catch (err) {
      showToast(err.message || "Failed to save settings.");
    } finally {
      dom.btnSaveAutopost.disabled = false;
    }
  }

  async function handleRerollAutopostTimes() {
    dom.btnAutopostReroll.disabled = true;
    try {
      const resp = await fetch("/api/autopost/reroll", { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not re-roll times.");
      renderAutopostScreen(data, false);
      showToast("Generated new random posting times for today!");
    } catch (err) {
      showToast(err.message || "Failed to re-roll random times.");
    } finally {
      dom.btnAutopostReroll.disabled = false;
    }
  }

  async function handleRunAutopostNow() {
    dom.btnAutopostRunNow.disabled = true;
    try {
      const resp = await fetch("/api/autopost/run-now", { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not trigger background post.");
      showToast("Started 1 automatic background post! Watch live status below.", 4500);
      setTimeout(() => loadAutopostDashboard(false), 800);
    } catch (err) {
      showToast(err.message || "Could not run background post.");
      dom.btnAutopostRunNow.disabled = false;
    }
  }

  // ---------------- Event Listeners ----------------

  if (dom.btnOpenAutopost) dom.btnOpenAutopost.addEventListener("click", openAutopostScreen);
  if (dom.btnHeroAutopost) dom.btnHeroAutopost.addEventListener("click", openAutopostScreen);
  if (dom.btnBackFromAutopost) dom.btnBackFromAutopost.addEventListener("click", closeAutopostScreen);
  if (dom.btnRefreshAutopost) dom.btnRefreshAutopost.addEventListener("click", () => loadAutopostDashboard(false));
  if (dom.btnToggleAutopost) dom.btnToggleAutopost.addEventListener("click", handleToggleAutopost);
  if (dom.btnSaveAutopost) dom.btnSaveAutopost.addEventListener("click", handleSaveAutopostSettings);
  if (dom.btnAutopostReroll) dom.btnAutopostReroll.addEventListener("click", handleRerollAutopostTimes);
  if (dom.btnAutopostRunNow) dom.btnAutopostRunNow.addEventListener("click", handleRunAutopostNow);

  if (dom.selectCountry) {
    dom.selectCountry.addEventListener("change", () => {
      const chosen = findCountryInCatalog(dom.selectCountry.value);
      applyCountryBrandingToUI(chosen, chosen.code === savedCountryProfile.code);
    });
  }
  if (dom.btnSaveCountry) {
    dom.btnSaveCountry.addEventListener("click", () => {
      saveSelectedCountry(dom.selectCountry ? dom.selectCountry.value : "us", false);
    });
  }

  dom.btnStart.addEventListener("click", () => fetchTopStories(false));
  dom.btnRefreshStories.addEventListener("click", () => fetchTopStories(true));
  dom.btnManualEditor.addEventListener("click", openManualEditor);

  if (dom.btnOpenQueue) dom.btnOpenQueue.addEventListener("click", openQueueScreen);
  if (dom.btnBackFromQueue) dom.btnBackFromQueue.addEventListener("click", closeQueueScreen);
  if (dom.btnRefreshQueue) dom.btnRefreshQueue.addEventListener("click", loadQueueDashboard);
  if (dom.btnToggleWorker) {
    dom.btnToggleWorker.addEventListener("click", () => {
      const running = Boolean(queueOverviewCache?.worker?.running);
      simpleQueuePost(
        "/api/queue/worker",
        running ? "Scheduler worker stopped." : "Scheduler worker started!",
        { action: running ? "stop" : "start" }
      );
    });
  }
  if (dom.btnTogglePause) {
    dom.btnTogglePause.addEventListener("click", () => {
      const paused = Boolean(queueOverviewCache?.stats?.pause?.paused);
      simpleQueuePost(
        "/api/queue/pause",
        paused ? "Queue resumed." : "Queue paused.",
        { paused: !paused }
      );
    });
  }

  if (dom.btnOpenQueueAdd) dom.btnOpenQueueAdd.addEventListener("click", openQueueAddModal);
  if (dom.qaScheduleMode) {
    dom.qaScheduleMode.addEventListener("change", () => {
      const isCustom = dom.qaScheduleMode.value === "custom";
      dom.qaCustomDatetime.disabled = !isCustom;
    });
  }
  if (dom.qaMediaType && dom.qaPostType) {
    dom.qaMediaType.addEventListener("change", () => {
      if (dom.qaMediaType.value === "video" && dom.qaPostType.value === "photo") {
        dom.qaPostType.value = "reel";
      } else if (dom.qaMediaType.value === "photo" && dom.qaPostType.value === "video") {
        dom.qaPostType.value = "reel";
      }
    });
  }
  if (dom.btnConfirmQueueAdd) dom.btnConfirmQueueAdd.addEventListener("click", handleConfirmQueueAdd);
  [dom.btnCloseQueueAdd, dom.btnCancelQueueAdd].forEach((b) => {
    if (b) {
      b.addEventListener("click", () => {
        if (!isExporting) dom.modalQueueAdd.classList.add("hidden");
      });
    }
  });

  dom.btnBrowserConfig.addEventListener("click", openBrowserConfigScreen);
  if (dom.btnHeroBrowserConfig) {
    dom.btnHeroBrowserConfig.addEventListener("click", openBrowserConfigScreen);
  }
  dom.btnBackFromConfig.addEventListener("click", closeBrowserConfigScreen);
  dom.btnSaveBrowserConfig.addEventListener("click", handleSaveBrowserConfig);
  dom.btnLaunchLoginBrowser.addEventListener("click", handleLaunchLoginBrowser);
  if (dom.btnToggleCookieImport && dom.cookieImportPanel) {
    dom.btnToggleCookieImport.addEventListener("click", () => {
      dom.cookieImportPanel.classList.toggle("hidden");
    });
  }
  if (dom.btnCancelCookieImport && dom.cookieImportPanel) {
    dom.btnCancelCookieImport.addEventListener("click", () => {
      dom.cookieImportPanel.classList.add("hidden");
    });
  }
  if (dom.btnConfirmCookieImport) {
    dom.btnConfirmCookieImport.addEventListener("click", handleImportCookies);
  }
  if (dom.btnExportCookies) {
    dom.btnExportCookies.addEventListener("click", handleExportCookies);
  }
  if (dom.inputCookieFile && dom.inputFbCookiesJson) {
    dom.inputCookieFile.addEventListener("change", async () => {
      const f = dom.inputCookieFile.files && dom.inputCookieFile.files[0];
      if (!f) return;
      try {
        dom.inputFbCookiesJson.value = await f.text();
        showToast(`Loaded ${f.name} — click 'Verify & Save Session Cookies'.`);
      } catch (_) {
        showToast("Could not read cookie JSON file.");
      }
      dom.inputCookieFile.value = "";
    });
  }
  dom.btnResetBrowserProfile.addEventListener("click", handleResetBrowserProfile);
  dom.cfgTargetSurface.addEventListener("change", () => {
    dom.cfgPageUrlWrap.style.opacity =
      dom.cfgTargetSurface.value === "business_suite" ? "0.6" : "1";
  });

  dom.btnOpenBrowserPost.addEventListener("click", openBrowserPostModal);
  dom.btnJumpBrowserConfig.addEventListener("click", openBrowserConfigScreen);
  dom.btnConfirmBrowserPost.addEventListener("click", handleConfirmBrowserPost);
  if (dom.baScheduleEnabled && dom.baScheduleDatetime) {
    dom.baScheduleEnabled.addEventListener("change", () => {
      const on = dom.baScheduleEnabled.checked;
      dom.baScheduleDatetime.disabled = !on;
      dom.baScheduleDatetime.style.opacity = on ? "1" : "0.45";
    });
  }
  dom.inputBaModalCaption.addEventListener("input", () => {
    dom.inputCaption.value = dom.inputBaModalCaption.value;
  });
  [dom.btnCloseBrowserPost, dom.btnCancelBrowserPost].forEach((b) => {
    b.addEventListener("click", () => {
      if (!isExporting) dom.modalBrowserPost.classList.add("hidden");
    });
  });

  dom.btnFbConnect.addEventListener("click", () => openFbConnectModal(false));
  dom.btnOpenFbPost.addEventListener("click", openFbPublishModal);
  dom.btnSwitchFbPage.addEventListener("click", () => openFbConnectModal(true));

  dom.btnVerifyFbToken.addEventListener("click", handleVerifyFbToken);
  dom.btnSaveFbPage.addEventListener("click", handleSelectFbPage);
  dom.btnFbDisconnect.addEventListener("click", handleFbDisconnect);
  dom.btnConfirmFbUpload.addEventListener("click", handleConfirmFbUpload);

  dom.inputFbModalCaption.addEventListener("input", () => {
    dom.inputCaption.value = dom.inputFbModalCaption.value;
  });

  [dom.btnCloseFbConnect, dom.btnCancelFbConnect].forEach((b) => {
    b.addEventListener("click", () => {
      openPublishAfterConnect = false;
      dom.modalFbConnect.classList.add("hidden");
    });
  });

  [dom.btnCloseFbPublish, dom.btnCancelFbPublish].forEach((b) => {
    b.addEventListener("click", () => {
      if (!isExporting) dom.modalFbPublish.classList.add("hidden");
    });
  });

  dom.btnReopenStories.addEventListener("click", () => {
    if (fetchedStories.length > 0) {
      dom.modalSummary.classList.add("hidden");
      dom.modalStories.classList.remove("hidden");
    }
  });

  dom.btnCloseStories.addEventListener("click", () => {
    dom.modalStories.classList.add("hidden");
  });

  dom.btnCloseSummary.addEventListener("click", () => {
    dom.modalSummary.classList.add("hidden");
  });

  dom.btnBackToStories.addEventListener("click", () => {
    dom.modalSummary.classList.add("hidden");
    dom.modalStories.classList.remove("hidden");
  });

  dom.btnRegenerate.addEventListener("click", () => {
    if (activeStory && activeStory.uuid) {
      runSummarizeRequest(activeStory.uuid);
    }
  });

  dom.btnUseSummary.addEventListener("click", openEditorWithSummary);

  // Close modals on Escape or clicking backdrop outside dialog
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !isExporting) {
      for (const m of [
        dom.modalQueueAdd,
        dom.modalBrowserPost,
        dom.modalFbPublish,
        dom.modalFbConnect,
        dom.modalSummary,
        dom.modalStories,
      ]) {
        if (m && !m.classList.contains("hidden")) {
          m.classList.add("hidden");
          break;
        }
      }
    }
  });

  [
    dom.modalStories,
    dom.modalSummary,
    dom.modalFbConnect,
    dom.modalFbPublish,
    dom.modalBrowserPost,
    dom.modalQueueAdd,
  ].forEach((backdrop) => {
    if (backdrop) {
      backdrop.addEventListener("click", (ev) => {
        if (ev.target === backdrop && !isExporting) backdrop.classList.add("hidden");
      });
    }
  });

  // Editor controls
  dom.btnBackStart.addEventListener("click", () => {
    if (isExporting) return;
    stopAuditionAudio();
    stopPreviewAnimation();
    dom.screenEditor.classList.add("hidden");
    dom.screenStart.classList.remove("hidden");
  });

  dom.btnPreviewAnim.addEventListener("click", togglePreviewAnimation);

  if (dom.selectTemplate) {
    dom.selectTemplate.addEventListener("change", () => {
      editorState.template = dom.selectTemplate.value || "world_news";
      if (editorState.template === "world_news" && dom.selectFont && dom.selectFont.value === "Bebas Neue") {
        editorState.font = "Montserrat";
        dom.selectFont.value = "Montserrat";
      } else if (editorState.template === "classic_navy" && dom.selectFont && dom.selectFont.value === "Montserrat") {
        editorState.font = "Bebas Neue";
        dom.selectFont.value = "Bebas Neue";
      }
      syncTemplateControlPanels();
      redrawStatic();
    });
  }

  dom.inputHeadline.addEventListener("input", () => {
    editorState.headline = dom.inputHeadline.value;
    updateWordCount();
    redrawStatic();
  });

  if (dom.inputHighlight) {
    dom.inputHighlight.addEventListener("input", () => {
      editorState.highlightText = dom.inputHighlight.value;
      redrawStatic();
    });
  }

  if (dom.inputPostSummary) {
    dom.inputPostSummary.addEventListener("input", () => {
      editorState.summaryText = dom.inputPostSummary.value;
      redrawStatic();
    });
  }

  if (dom.inputBadge) {
    dom.inputBadge.addEventListener("input", () => {
      editorState.badgeText = dom.inputBadge.value;
      redrawStatic();
    });
  }

  if (dom.inputPostDate) {
    dom.inputPostDate.addEventListener("input", () => {
      editorState.dateText = dom.inputPostDate.value;
      redrawStatic();
    });
  }

  dom.selectFont.addEventListener("change", () => {
    editorState.font = dom.selectFont.value;
    redrawStatic();
  });

  if (dom.toggleHdEnhance) {
    dom.toggleHdEnhance.addEventListener("change", () => {
      editorState.hdEnhance = dom.toggleHdEnhance.checked;
      if (editorState.articleThumbUrl && !editorState.uploadedObjectUrl) {
        applyArticleThumbnail(editorState.articleThumbUrl);
      }
    });
  }

  dom.btnUseArticleImg.addEventListener("click", () => {
    if (editorState.articleThumbUrl) {
      if (editorState.uploadedObjectUrl) {
        URL.revokeObjectURL(editorState.uploadedObjectUrl);
        editorState.uploadedObjectUrl = null;
      }
      applyArticleThumbnail(editorState.articleThumbUrl);
    }
  });

  dom.inputUploadImg.addEventListener("change", async () => {
    const file = dom.inputUploadImg.files && dom.inputUploadImg.files[0];
    if (!file) return;

    if (editorState.uploadedObjectUrl) {
      URL.revokeObjectURL(editorState.uploadedObjectUrl);
    }
    const objUrl = URL.createObjectURL(file);
    editorState.uploadedObjectUrl = objUrl;

    try {
      const img = await loadCanvasImage(objUrl);
      editorState.image = img;
      dom.photoWarning.classList.add("hidden");
      setQualityBadge(img.naturalWidth, img.naturalHeight, false, true);
      await redrawStatic();
      showToast("Custom photo loaded.");
    } catch (_) {
      showToast("Could not decode that image file.");
    }
    dom.inputUploadImg.value = "";
  });

  dom.sliderZoom.addEventListener("input", () => {
    const pct = Number(dom.sliderZoom.value) || 100;
    dom.valZoom.textContent = `${pct}%`;
    editorState.zoom = pct / 100;
    redrawStatic();
  });

  dom.sliderPosY.addEventListener("input", () => {
    const pct = Number(dom.sliderPosY.value);
    dom.valPosY.textContent = `${pct}%`;
    editorState.posY = pct;
    redrawStatic();
  });

  dom.toggleSource.addEventListener("change", () => {
    editorState.showSource = dom.toggleSource.checked;
    dom.inputSource.disabled = !editorState.showSource;
    redrawStatic();
  });

  dom.inputSource.addEventListener("input", () => {
    editorState.sourceText = dom.inputSource.value;
    redrawStatic();
  });

  dom.toggleReactions.addEventListener("change", () => {
    editorState.showReactions = dom.toggleReactions.checked;
    dom.reactionInputs.style.opacity = editorState.showReactions ? "1" : "0.45";
    dom.inputReactLeft.disabled = !editorState.showReactions;
    dom.inputReactRight.disabled = !editorState.showReactions;
    redrawStatic();
  });

  dom.inputReactLeft.addEventListener("input", () => {
    editorState.reactLeft = dom.inputReactLeft.value;
    redrawStatic();
  });

  dom.inputReactRight.addEventListener("input", () => {
    editorState.reactRight = dom.inputReactRight.value;
    redrawStatic();
  });

  if (dom.selectMusicTrack) {
    dom.selectMusicTrack.addEventListener("change", () => {
      const wasAuditioning = Boolean(auditionAudio);
      stopAuditionAudio();
      stopPreviewAudio();
      const val = dom.selectMusicTrack.value || "breaking-news.mp3";
      editorState.musicTrack = val;
      editorState.musicEnabled = val !== "none";
      const chosenMeta = availableMusicTracks.find((t) => t.id === val);
      editorState.musicTrackLabel = chosenMeta ? chosenMeta.label : "No Music";
      syncMusicControlsForTrack();
      if (wasAuditioning && editorState.musicEnabled) {
        toggleAuditionMusic();
      }
    });
  }

  if (dom.btnPreviewMusic) {
    dom.btnPreviewMusic.addEventListener("click", toggleAuditionMusic);
  }

  if (dom.sliderMusicVol) {
    dom.sliderMusicVol.addEventListener("input", () => {
      const pct = Number(dom.sliderMusicVol.value) || 0;
      dom.valMusicVol.textContent = `${pct}%`;
      editorState.musicVolume = pct / 100;
      if (previewAudio) previewAudio.volume = Math.min(1, editorState.musicVolume);
      if (auditionAudio) auditionAudio.volume = Math.min(1, editorState.musicVolume);
    });
  }

  if (dom.sliderMusicStart) {
    dom.sliderMusicStart.addEventListener("input", () => {
      const sec = Number(dom.sliderMusicStart.value) || 0;
      dom.valMusicStart.textContent = `${sec}s`;
      editorState.musicStartSec = sec;
      if (auditionAudio) {
        try {
          auditionAudio.currentTime = sec;
        } catch (_) {}
      }
    });
  }

  if (dom.inputUploadMusic) {
    dom.inputUploadMusic.addEventListener("change", async () => {
      const file = dom.inputUploadMusic.files && dom.inputUploadMusic.files[0];
      if (!file) return;
      dom.inputUploadMusic.value = "";

      const form = new FormData();
      form.append("audio", file, file.name);
      try {
        showToast(`Adding "${file.name}" to music tracks…`);
        const resp = await fetch("/api/music/upload", {
          method: "POST",
          body: form,
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || `Audio upload failed (HTTP ${resp.status}).`);
        }
        const newId = data.track && data.track.id ? data.track.id : undefined;
        renderMusicTrackOptions(data.tracks || [], newId);
        showToast(`Added & selected music track: ${(data.track && data.track.label) || file.name}`);
      } catch (err) {
        showToast(err.message || "Failed to upload music track.", 4500);
      }
    });
  }

  dom.btnCopyCaption.addEventListener("click", async () => {
    const text = (dom.inputCaption.value || "").trim();
    if (!text) {
      showToast("Caption box is empty.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      dom.btnCopyCaption.textContent = "Copied!";
      setTimeout(() => {
        dom.btnCopyCaption.textContent = "Copy Caption";
      }, 1800);
      showToast("Facebook caption copied to clipboard.");
    } catch (_) {
      dom.inputCaption.select();
      document.execCommand("copy");
      showToast("Facebook caption copied.");
    }
  });

  dom.btnDownloadPng.addEventListener("click", async () => {
    if (isExporting) return;
    stopPreviewAnimation();
    dom.btnDownloadPng.disabled = true;
    try {
      await window.PostExport.downloadPNG(dom.canvas, editorState);
      showToast("2048×2048 HD PNG downloaded.");
    } catch (err) {
      showToast(err.message || "PNG export failed.");
    } finally {
      dom.btnDownloadPng.disabled = false;
    }
  });

  dom.btnExportVideo.addEventListener("click", async () => {
    if (isExporting) return;
    stopAuditionAudio();
    stopPreviewAnimation();
    isExporting = true;
    dom.btnExportVideo.disabled = true;
    dom.btnDownloadPng.disabled = true;
    dom.btnPreviewAnim.disabled = true;
    dom.exportProgressBar.style.width = "10%";
    dom.exportStatusText.textContent = "Encoding static 10s Reel MP4…";
    dom.exportOverlay.classList.remove("hidden");

    try {
      await window.PostExport.exportVideoMP4(dom.canvas, editorState, (pct, statusLabel) => {
        dom.exportProgressBar.style.width = `${pct}%`;
        if (statusLabel) dom.exportStatusText.textContent = statusLabel;
      });
      showToast("MP4 video exported and downloaded!");
    } catch (err) {
      showToast(err.message || "Video export failed.", 5000);
    } finally {
      isExporting = false;
      dom.exportOverlay.classList.add("hidden");
      dom.btnExportVideo.disabled = false;
      dom.btnDownloadPng.disabled = false;
      dom.btnPreviewAnim.disabled = false;
    }
  });

  // Boot
  checkHealth();
  loadMusicTracks();
  refreshQueueBadgeOnly();
})();
