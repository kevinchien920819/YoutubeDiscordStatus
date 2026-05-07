"use strict";

require("dotenv").config();

const DEFAULT_PORT = 37425;
const DEFAULT_STALE_MS = 15000;
const DEFAULT_LARGE_IMAGE_TEXT = "YouTube";

const parseInteger = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseBoolean = (value, fallback = false) => {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
};

const parseOriginList = (value) => {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const readConfig = (env = process.env) => {
  const clientId = String(env.DISCORD_CLIENT_ID || "").trim();

  return {
    clientId,
    youtubeClientId: String(env.DISCORD_YOUTUBE_CLIENT_ID || "").trim() || clientId,
    youtubeMusicClientId: String(env.DISCORD_YOUTUBE_MUSIC_CLIENT_ID || "").trim() || clientId,
    host: "127.0.0.1",
    port: parseInteger(env.PRESENCE_PORT || env.PORT, DEFAULT_PORT),
    staleMs: parseInteger(env.PRESENCE_STALE_MS, DEFAULT_STALE_MS),
    largeImageKey: String(env.DISCORD_LARGE_IMAGE_KEY || "").trim(),
    largeImageText: String(env.DISCORD_LARGE_IMAGE_TEXT || DEFAULT_LARGE_IMAGE_TEXT).trim(),
    allowedOrigins: parseOriginList(env.ALLOWED_EXTENSION_ORIGINS),
    debug: parseBoolean(env.DEBUG, false),
  };
};

const validateConfig = (config) => {
  if (!config.clientId) {
    throw new Error("DISCORD_CLIENT_ID is required in .env");
  }

  if (config.port < 1 || config.port > 65535) {
    throw new Error(`PRESENCE_PORT must be between 1 and 65535, got ${config.port}`);
  }
};

module.exports = {
  DEFAULT_PORT,
  DEFAULT_STALE_MS,
  readConfig,
  validateConfig,
};
