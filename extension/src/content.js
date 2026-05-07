"use strict";

const runtimeApi = globalThis.browser && globalThis.browser.runtime ? globalThis.browser.runtime : chrome.runtime;

const HEARTBEAT_MS = 5000;
const POLL_MS = 1000;
const THUMBNAIL_MIN_SIZE = 300;
const THUMBNAIL_LOAD_TIMEOUT_MS = 2500;
let lastPayloadKey = "";
let lastSentAt = 0;
let isRunning = true;
let pollTimer = null;
let boundVideo = null;
const thumbnailCache = new Map();

const VIDEO_EVENTS = ["play", "pause", "ended", "timeupdate", "loadedmetadata"];

const isContextInvalidatedError = (err) => {
  return /Extension context invalidated/i.test(String(err && err.message ? err.message : err));
};

const cleanup = () => {
  isRunning = false;

  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  if (boundVideo) {
    VIDEO_EVENTS.forEach((eventName) => {
      boundVideo.removeEventListener(eventName, onVideoEvent);
    });
    boundVideo = null;
  }

  window.removeEventListener("yt-navigate-finish", onNavigateFinish);
  window.removeEventListener("pagehide", onPageHide);
};

const hasRuntimeContext = () => {
  try {
    return Boolean(runtimeApi && runtimeApi.id);
  } catch (err) {
    if (isContextInvalidatedError(err)) cleanup();
    return false;
  }
};

const textFrom = (selectors) => {
  for (const selector of selectors) {
    const node = document.querySelector(selector);
    const text = node && node.textContent ? cleanText(node.textContent) : "";
    if (text) return text;
  }
  return "";
};

const cleanText = (value) => {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/^\(\d+\)\s*/, "")
    .replace(/\s+-\s+YouTube Music$/i, "")
    .replace(/\s+-\s+YouTube$/i, "")
    .trim();
};

const cleanCreatorText = (value) => {
  const text = cleanText(value);
  if (!text) return "";

  const parts = text
    .split(/\s*[•·・|]\s*|\s{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/(觀看次數|views?|觀看|收看|播放次數|premiere|首播)/i.test(part));

  return parts[0] || text;
};

const getPlatform = () => {
  return location.hostname === "music.youtube.com" ? "youtube-music" : "youtube";
};

const getVideoElement = () => {
  const videos = Array.from(document.querySelectorAll("video"));
  return videos.find((video) => Number.isFinite(video.duration) || !video.paused) || videos[0] || null;
};

const absoluteUrl = (value) => {
  if (!value) return "";
  try {
    return new URL(value, location.href).toString();
  } catch (_err) {
    return "";
  }
};

const uniqueUrls = (urls) => {
  return Array.from(new Set(urls.map(absoluteUrl).filter(Boolean)));
};

const upscaleGoogleImageUrl = (value) => {
  const url = absoluteUrl(value);
  if (!url) return "";

  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith("googleusercontent.com")) return url;
  } catch (_err) {
    return url;
  }

  const upgraded = url.replace(/=(?:w\d+-h\d+|s\d+)(?:-[^/?#]+)?(?=($|[?#]))/, "=w1024-h1024-l90-rj");
  if (upgraded !== url) return upgraded;

  const markerIndex = url.search(/[?#]/);
  if (markerIndex === -1) return `${url}=w1024-h1024-l90-rj`;
  return `${url.slice(0, markerIndex)}=w1024-h1024-l90-rj${url.slice(markerIndex)}`;
};

const getVideoId = () => {
  return new URLSearchParams(location.search).get("v") || "";
};

const extractVideoIdFromUrl = (value) => {
  const url = absoluteUrl(value);
  if (!url) return "";

  try {
    const parsed = new URL(url);
    const watchId = parsed.searchParams.get("v");
    if (watchId) return watchId;

    const embedMatch = parsed.pathname.match(/\/(?:embed|shorts)\/([^/?#]+)/);
    if (embedMatch) return decodeURIComponent(embedMatch[1]);

    const thumbnailMatch = parsed.pathname.match(/\/vi(?:_webp)?\/([^/?#]+)/);
    if (thumbnailMatch) return decodeURIComponent(thumbnailMatch[1]);
  } catch (_err) {
    return "";
  }

  return "";
};

const videoIdFromLinks = (selectors) => {
  for (const selector of selectors) {
    const node = document.querySelector(selector);
    if (!node) continue;

    const value = node.href
      || node.src
      || node.content
      || node.getAttribute("href")
      || node.getAttribute("src")
      || node.getAttribute("content");
    const videoId = extractVideoIdFromUrl(value);
    if (videoId) return videoId;
  }

  return "";
};

const getCurrentVideoId = (metadata = {}) => {
  return getVideoId()
    || videoIdFromLinks([
      "ytmusic-player-bar a[href*='watch?v=']",
      "ytmusic-player-page a[href*='watch?v=']",
      "a.ytp-title-link[href*='watch?v=']",
      "link[rel='canonical']",
      "meta[property='og:url']",
      "meta[itemprop='url']",
    ])
    || extractVideoIdFromUrl(metadata.thumbnailUrl)
    || "";
};

const buildWatchUrl = (platform, videoId) => {
  if (!videoId) {
    if (location.pathname === "/watch" && new URLSearchParams(location.search).get("v")) {
      return location.href;
    }

    return "";
  }

  const host = platform === "youtube-music" ? "music.youtube.com" : "www.youtube.com";
  return `https://${host}/watch?v=${encodeURIComponent(videoId)}`;
};

const videoThumbnailCandidates = (videoId = getCurrentVideoId()) => {
  if (!videoId) return [];

  const encodedId = encodeURIComponent(videoId);
  return [
    `https://i.ytimg.com/vi/${encodedId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${encodedId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${encodedId}/hqdefault.jpg`,
  ];
};

const imageFrom = (selectors) => {
  for (const selector of selectors) {
    const node = document.querySelector(selector);
    if (!node) continue;

    const value = node.currentSrc
      || node.src
      || node.content
      || node.href
      || node.getAttribute("src")
      || node.getAttribute("content")
      || node.getAttribute("href");
    const url = absoluteUrl(value);
    if (url) return url;
  }

  return "";
};

const loadImageCandidate = (url) => {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => {
      image.onload = null;
      image.onerror = null;
      resolve(false);
    }, THUMBNAIL_LOAD_TIMEOUT_MS);

    image.onload = () => {
      clearTimeout(timer);
      resolve(image.naturalWidth >= THUMBNAIL_MIN_SIZE && image.naturalHeight >= THUMBNAIL_MIN_SIZE);
    };
    image.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    image.referrerPolicy = "no-referrer";
    image.src = url;
  });
};

const resolveBestThumbnail = async (cacheKey, candidates, fallbackUrl) => {
  for (const candidate of candidates) {
    if (!isRunning) return;
    if (candidate === fallbackUrl) continue;

    if (await loadImageCandidate(candidate)) {
      const entry = thumbnailCache.get(cacheKey);
      if (entry) {
        entry.thumbnailUrl = candidate;
        entry.status = "resolved";
        tick(true);
      }
      return;
    }
  }

  const entry = thumbnailCache.get(cacheKey);
  if (entry) {
    entry.thumbnailUrl = fallbackUrl;
    entry.status = "resolved";
  }
};

const selectThumbnail = (cacheKey, candidates) => {
  const cleanCandidates = uniqueUrls(candidates);
  const fallbackUrl = cleanCandidates[cleanCandidates.length - 1] || "";
  const cached = thumbnailCache.get(cacheKey);

  if (cached && cached.candidates.join("\n") === cleanCandidates.join("\n")) {
    return cached;
  }

  const entry = {
    thumbnailUrl: fallbackUrl,
    thumbnailCandidates: cleanCandidates,
    candidates: cleanCandidates,
    status: "pending",
  };
  thumbnailCache.set(cacheKey, entry);

  resolveBestThumbnail(cacheKey, cleanCandidates, fallbackUrl);
  return entry;
};

const getMusicMetadata = () => {
  const title = textFrom([
    "ytmusic-player-bar .title",
    "ytmusic-player-bar yt-formatted-string.title",
    ".ytmusic-player-bar .title",
  ]);
  const artist = cleanCreatorText(textFrom([
    "ytmusic-player-bar .subtitle yt-formatted-string",
    "ytmusic-player-bar .subtitle",
    ".ytmusic-player-bar .subtitle",
  ]));
  const thumbnailUrl = imageFrom([
    "ytmusic-player-bar img.image",
    "ytmusic-player-bar .thumbnail-image",
    "ytmusic-player-bar img",
    "meta[property='og:image']",
    "link[rel='image_src']",
  ]);
  const videoId = getCurrentVideoId({ thumbnailUrl });
  const thumbnail = selectThumbnail(
    `music:${title}:${artist}:${thumbnailUrl}`,
    [...videoThumbnailCandidates(videoId), upscaleGoogleImageUrl(thumbnailUrl), thumbnailUrl],
  );

  return {
    title: title || cleanText(document.title),
    artist,
    videoId,
    thumbnailUrl: thumbnail.thumbnailUrl,
    thumbnailCandidates: thumbnail.thumbnailCandidates,
  };
};

const getVideoMetadata = () => {
  const title = textFrom([
    "h1.ytd-watch-metadata yt-formatted-string",
    "h1.title yt-formatted-string",
    "h1",
  ]);
  const channel = cleanCreatorText(textFrom([
    "ytd-video-owner-renderer #channel-name a",
    "#owner #channel-name a",
    "#upload-info #channel-name a",
    "ytd-channel-name #text a",
  ]));
  const thumbnailUrl = imageFrom([
    "meta[property='og:image']",
    "link[rel='image_src']",
  ]);
  const videoId = getCurrentVideoId({ thumbnailUrl });
  const thumbnail = selectThumbnail(
    `video:${videoId || location.href}:${thumbnailUrl}`,
    [...videoThumbnailCandidates(videoId), thumbnailUrl],
  );

  return {
    title: title || cleanText(document.title),
    channel,
    videoId,
    thumbnailUrl: thumbnail.thumbnailUrl,
    thumbnailCandidates: thumbnail.thumbnailCandidates,
  };
};

const buildPayload = () => {
  const video = getVideoElement();
  const platform = getPlatform();
  const isMusic = platform === "youtube-music";
  const metadata = isMusic ? getMusicMetadata() : getVideoMetadata();
  const status = video ? (video.paused || video.ended ? "paused" : "playing") : "stopped";
  const positionSec = video && Number.isFinite(video.currentTime) ? video.currentTime : undefined;
  const durationSec = video && Number.isFinite(video.duration) ? video.duration : undefined;

  return {
    platform,
    kind: isMusic ? "music" : "video",
    status,
    title: metadata.title,
    artist: metadata.artist,
    channel: metadata.channel,
    thumbnailUrl: metadata.thumbnailUrl,
    thumbnailCandidates: metadata.thumbnailCandidates,
    url: buildWatchUrl(platform, metadata.videoId),
    positionSec,
    durationSec,
  };
};

const sendPayload = (payload, force = false) => {
  if (!isRunning || !hasRuntimeContext()) return;
  if (!payload.title && payload.status !== "stopped") return;
  if (!payload.url && payload.status !== "stopped") return;

  const now = Date.now();
  const payloadKey = JSON.stringify({
    platform: payload.platform,
    kind: payload.kind,
    status: payload.status,
    title: payload.title,
    artist: payload.artist,
    channel: payload.channel,
    thumbnailUrl: payload.thumbnailUrl,
    thumbnailCandidates: payload.thumbnailCandidates,
    url: payload.url,
    positionSec: Math.floor(payload.positionSec || 0),
    durationSec: Math.floor(payload.durationSec || 0),
  });

  if (!force && payloadKey === lastPayloadKey && now - lastSentAt < HEARTBEAT_MS) {
    return;
  }

  lastPayloadKey = payloadKey;
  lastSentAt = now;

  try {
    const result = runtimeApi.sendMessage({
      type: "YOUTUBE_DISCORD_PRESENCE",
      payload,
    });

    if (result && typeof result.catch === "function") {
      result.catch((err) => {
        if (isContextInvalidatedError(err)) {
          cleanup();
          return;
        }

        console.warn("Failed to send YouTube Discord Presence payload", err);
      });
    }
  } catch (err) {
    if (isContextInvalidatedError(err)) {
      cleanup();
      return;
    }

    console.warn("Failed to send YouTube Discord Presence payload", err);
  }
};

const tick = (force = false) => {
  if (!isRunning) return;
  bindVideoEvents();
  sendPayload(buildPayload(), force);
};

function onVideoEvent(event) {
  tick(event.type !== "timeupdate");
}

function bindVideoEvents() {
  const video = getVideoElement();
  if (!video || video === boundVideo) return;

  if (boundVideo) {
    VIDEO_EVENTS.forEach((eventName) => {
      boundVideo.removeEventListener(eventName, onVideoEvent);
    });
  }

  boundVideo = video;
  VIDEO_EVENTS.forEach((eventName) => {
    boundVideo.addEventListener(eventName, onVideoEvent, { passive: true });
  });
}

function onNavigateFinish() {
  bindVideoEvents();
  tick(true);
}

function onPageHide() {
  sendPayload({ status: "stopped", url: location.href }, true);
  cleanup();
}

bindVideoEvents();
window.addEventListener("yt-navigate-finish", onNavigateFinish, { passive: true });
window.addEventListener("pagehide", onPageHide);
pollTimer = setInterval(() => tick(false), POLL_MS);
tick(true);
