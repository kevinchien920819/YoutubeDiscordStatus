"use strict";

const ACTIVITY_TYPES = {
  PLAYING: 0,
  STREAMING: 1,
  LISTENING: 2,
  WATCHING: 3,
};

const VALID_STATUSES = new Set(["playing", "paused", "stopped"]);
const VALID_KINDS = new Set(["music", "video"]);
const DETAILS_MAX_LENGTH = 34;
const STATE_MAX_LENGTH = 42;

const truncate = (value, maxLength = 128) => {
  const text = String(value || "").trim().replace(/\s+/g, " ");
  return text.length > maxLength ? text.slice(0, maxLength - 1).trimEnd() : text;
};

const cleanTitle = (value) => {
  return truncate(value)
    .replace(/^\(\d+\)\s*/, "")
    .replace(/\s+-\s+YouTube Music$/i, "")
    .replace(/\s+-\s+YouTube$/i, "")
    .trim();
};

const cleanCreator = (value) => {
  const text = truncate(value, 96);
  if (!text) return "";

  const parts = text
    .split(/\s*[•·・|]\s*|\s{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/(觀看次數|views?|觀看|收看|播放次數|premiere|首播)/i.test(part));

  return parts[0] || text;
};

const splitTitleForDisplay = (title) => {
  const text = truncate(title, DETAILS_MAX_LENGTH + STATE_MAX_LENGTH + 1);
  if (text.length <= DETAILS_MAX_LENGTH) {
    return {
      details: text,
      stateTitle: "",
    };
  }

  const slice = text.slice(0, DETAILS_MAX_LENGTH + 1);
  const splitIndex = slice.lastIndexOf(" ");
  const useWordSplit = splitIndex >= Math.floor(DETAILS_MAX_LENGTH * 0.55);
  const index = useWordSplit ? splitIndex : DETAILS_MAX_LENGTH;
  const details = text.slice(0, index).trim();
  const stateTitle = truncate(text.slice(index).trim(), STATE_MAX_LENGTH);

  return {
    details,
    stateTitle,
  };
};

const normalizeNumber = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return undefined;
  return number;
};

const parseUrl = (value) => {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol)) return undefined;
    if (url.hostname !== "www.youtube.com" && url.hostname !== "music.youtube.com") {
      return undefined;
    }
    return url.toString();
  } catch (_err) {
    return undefined;
  }
};

const parseImageUrl = (value) => {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return undefined;
    if (url.toString().length > 300) return undefined;
    return url.toString();
  } catch (_err) {
    return undefined;
  }
};

const parseImageCandidates = (value) => {
  if (!Array.isArray(value)) return [];

  return Array.from(
    new Set(
      value
        .map(parseImageUrl)
        .filter(Boolean),
    ),
  );
};

const inferKind = (payload, url) => {
  if (VALID_KINDS.has(payload.kind)) return payload.kind;
  if (payload.platform === "youtube-music") return "music";
  if (url) {
    try {
      return new URL(url).hostname === "music.youtube.com" ? "music" : "video";
    } catch (_err) {
      return "video";
    }
  }
  return "video";
};

const inferPlatform = (payload, url) => {
  if (payload.platform === "youtube-music" || payload.platform === "youtube") {
    return payload.platform;
  }

  if (url) {
    try {
      return new URL(url).hostname === "music.youtube.com" ? "youtube-music" : "youtube";
    } catch (_err) {
      return "youtube";
    }
  }

  return payload.kind === "music" ? "youtube-music" : "youtube";
};

const makeTabKey = (payload, url) => {
  const source = payload.source && typeof payload.source === "object" ? payload.source : {};
  const browser = truncate(source.browser || "unknown", 48).toLowerCase();
  const tabId = source.tabId != null ? String(source.tabId) : "";
  return `${browser}:${tabId || url || "unknown"}`;
};

const normalizePayload = (payload, now = Date.now()) => {
  if (!payload || typeof payload !== "object") {
    throw new Error("payload must be an object");
  }

  const status = VALID_STATUSES.has(payload.status) ? payload.status : "playing";
  const url = parseUrl(payload.url);
  const platform = inferPlatform(payload, url);
  const kind = inferKind({ ...payload, platform }, url);
  const title = cleanTitle(payload.title);
  const artist = cleanCreator(payload.artist);
  const channel = cleanCreator(payload.channel);
  const thumbnailCandidates = parseImageCandidates(payload.thumbnailCandidates);
  const thumbnailUrl = parseImageUrl(payload.thumbnailUrl) || thumbnailCandidates[0];
  const positionSec = normalizeNumber(payload.positionSec);
  const durationSec = normalizeNumber(payload.durationSec);
  const updatedAt = normalizeNumber(payload.updatedAt) || now;
  const tabKey = makeTabKey(payload, url);
  const source = payload.source && typeof payload.source === "object" ? payload.source : {};

  if (status !== "stopped" && !url) {
    throw new Error("url must be a YouTube or YouTube Music URL");
  }

  if (status !== "stopped" && !title) {
    throw new Error("title is required for active presence payloads");
  }

  return {
    tabKey,
    source: {
      browser: truncate(source.browser || "unknown", 48),
      tabId: source.tabId != null ? String(source.tabId) : undefined,
    },
    platform,
    kind,
    status,
    title,
    artist,
    channel,
    thumbnailUrl,
    thumbnailCandidates,
    url,
    positionSec,
    durationSec,
    updatedAt,
  };
};

const buildProgressTimestamps = (payload, now) => {
  if (payload.status !== "playing") return undefined;
  if (payload.positionSec == null || payload.durationSec == null) return undefined;
  if (payload.durationSec <= 0 || payload.positionSec > payload.durationSec) return undefined;

  return {
    start: now - Math.round(payload.positionSec * 1000),
    end: now + Math.round((payload.durationSec - payload.positionSec) * 1000),
  };
};

const buildActivity = (payload, options = {}, now = Date.now()) => {
  if (!payload || payload.status === "stopped") return null;

  const isMusic = payload.kind === "music";
  const activityName = isMusic ? "YouTube Music" : "YouTube";
  const creator = isMusic ? payload.artist || payload.channel : payload.channel || payload.artist;
  const titleDisplay = splitTitleForDisplay(payload.title);
  const state = titleDisplay.stateTitle || creator || (payload.status === "paused" ? "Paused" : activityName);
  const timestamps = buildProgressTimestamps(payload, now);
  const activity = {
    name: activityName,
    type: isMusic ? ACTIVITY_TYPES.LISTENING : ACTIVITY_TYPES.WATCHING,
    details: titleDisplay.details,
    details_url: payload.url,
    state: truncate(state, STATE_MAX_LENGTH),
    state_url: payload.url,
    instance: false,
  };

  if (timestamps) activity.timestamps = timestamps;

  const largeImage = payload.thumbnailUrl || options.largeImageKey;
  if (largeImage || options.largeImageText) {
    activity.assets = {
      large_image: largeImage || undefined,
      large_text: truncate(options.largeImageText || payload.title || "YouTube", 128),
      large_url: payload.url,
    };
  }

  if (payload.url) {
    activity.buttons = [
      {
        label: isMusic ? "Open music" : "Open video",
        url: payload.url,
      },
    ];
  }

  return activity;
};

module.exports = {
  ACTIVITY_TYPES,
  buildActivity,
  cleanCreator,
  cleanTitle,
  normalizePayload,
  splitTitleForDisplay,
  truncate,
};
