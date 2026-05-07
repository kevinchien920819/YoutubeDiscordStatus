"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { ACTIVITY_TYPES, buildActivity, cleanCreator, normalizePayload, splitTitleForDisplay } = require("../src/activity");

test("normalizes YouTube Music payloads and builds listening activity", () => {
  const now = 1700000000000;
  const payload = normalizePayload(
    {
      source: { browser: "Chromium", tabId: 7 },
      platform: "youtube-music",
      status: "playing",
      title: "(1) Song title - YouTube Music",
      artist: "Artist name",
      thumbnailUrl: "https://lh3.googleusercontent.com/album-art=w512-h512",
      thumbnailCandidates: [
        "https://lh3.googleusercontent.com/album-art=w1024-h1024-l90-rj",
        "https://lh3.googleusercontent.com/album-art=w512-h512",
      ],
      url: "https://music.youtube.com/watch?v=abc",
      positionSec: 42,
      durationSec: 180,
    },
    now,
  );

  assert.equal(payload.tabKey, "chromium:7");
  assert.equal(payload.kind, "music");
  assert.equal(payload.title, "Song title");
  assert.equal(payload.thumbnailCandidates.length, 2);

  const activity = buildActivity(payload, { largeImageKey: "youtube", largeImageText: "YouTube Music" }, now);
  assert.equal(activity.name, "YouTube Music");
  assert.equal(activity.type, ACTIVITY_TYPES.LISTENING);
  assert.equal(activity.details, "Song title");
  assert.equal(activity.details_url, "https://music.youtube.com/watch?v=abc");
  assert.equal(activity.state, "Artist name");
  assert.equal(activity.state_url, "https://music.youtube.com/watch?v=abc");
  assert.equal(activity.timestamps.start, now - 42000);
  assert.equal(activity.timestamps.end, now + 138000);
  assert.equal(activity.assets.large_image, "https://lh3.googleusercontent.com/album-art=w512-h512");
  assert.equal(activity.assets.large_text, "YouTube Music");
  assert.equal(activity.assets.large_url, "https://music.youtube.com/watch?v=abc");
  assert.equal(activity.buttons[0].label, "Open music");
});

test("normalizes YouTube video payloads and builds paused watching activity", () => {
  const payload = normalizePayload({
    source: { browser: "Firefox", tabId: 3 },
    platform: "youtube",
    status: "paused",
    title: "Video title - YouTube",
    channel: "Channel name",
    url: "https://www.youtube.com/watch?v=xyz",
    positionSec: 10,
    durationSec: 100,
  });

  const activity = buildActivity(payload, {}, 1700000000000);
  assert.equal(activity.name, "YouTube");
  assert.equal(activity.type, ACTIVITY_TYPES.WATCHING);
  assert.equal(activity.details, "Video title");
  assert.equal(activity.details_url, "https://www.youtube.com/watch?v=xyz");
  assert.equal(activity.state, "Channel name");
  assert.equal(activity.state_url, "https://www.youtube.com/watch?v=xyz");
  assert.equal(activity.timestamps, undefined);
  assert.equal(activity.buttons[0].label, "Open video");
});

test("rejects non-YouTube active payloads", () => {
  assert.throws(
    () => normalizePayload({ status: "playing", title: "Bad", url: "https://example.com/watch" }),
    /url must be a YouTube/,
  );
});

test("falls back to configured image key when thumbnail URL is invalid", () => {
  const payload = normalizePayload({
    source: { browser: "Chromium", tabId: 4 },
    platform: "youtube",
    status: "playing",
    title: "Video title",
    channel: "Channel name",
    thumbnailUrl: "http://insecure.example.com/thumb.jpg",
    url: "https://www.youtube.com/watch?v=xyz",
  });

  const activity = buildActivity(payload, { largeImageKey: "youtube", largeImageText: "YouTube" });
  assert.equal(payload.thumbnailUrl, undefined);
  assert.equal(activity.assets.large_image, "youtube");
});

test("uses first valid thumbnail candidate when direct thumbnail is missing", () => {
  const payload = normalizePayload({
    source: { browser: "Chromium", tabId: 5 },
    platform: "youtube",
    status: "playing",
    title: "Video title",
    channel: "Channel name",
    thumbnailCandidates: [
      "https://i.ytimg.com/vi/xyz/maxresdefault.jpg",
      "http://insecure.example.com/thumb.jpg",
    ],
    url: "https://www.youtube.com/watch?v=xyz",
  });

  const activity = buildActivity(payload, {});
  assert.equal(payload.thumbnailUrl, "https://i.ytimg.com/vi/xyz/maxresdefault.jpg");
  assert.equal(activity.assets.large_image, "https://i.ytimg.com/vi/xyz/maxresdefault.jpg");
});

test("cleans creator metadata and keeps Discord card strings compact", () => {
  const payload = normalizePayload({
    source: { browser: "Chromium", tabId: 6 },
    platform: "youtube-music",
    status: "playing",
    title: "Gummy B: THE CASTAWAY SEA WITH A VERY LONG TITLE THAT WOULD WRAP BADLY",
    artist: "Gummy B・觀看次數：32萬",
    url: "https://music.youtube.com/watch?v=long",
  });

  const activity = buildActivity(payload, {});
  assert.equal(cleanCreator("Gummy B・觀看次數：32萬"), "Gummy B");
  assert.equal(payload.artist, "Gummy B");
  assert.notEqual(activity.state, "Gummy B");
  assert.ok(activity.details.length <= 34);
  assert.ok(activity.state.length <= 42);
});

test("splits long titles across details and state display fields", () => {
  const title = "Gummy B: THE CASTAWAY SEA WITH A VERY LONG TITLE";
  const display = splitTitleForDisplay(title);

  assert.equal(display.details, "Gummy B: THE CASTAWAY SEA WITH A");
  assert.equal(display.stateTitle, "VERY LONG TITLE");

  const payload = normalizePayload({
    source: { browser: "Chromium", tabId: 8 },
    platform: "youtube-music",
    status: "playing",
    title,
    artist: "Gummy B",
    url: "https://music.youtube.com/watch?v=wrap",
  });
  const activity = buildActivity(payload, {});

  assert.equal(activity.details, display.details);
  assert.equal(activity.state, display.stateTitle);
});
