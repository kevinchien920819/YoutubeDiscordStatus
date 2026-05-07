"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { PresenceState } = require("../src/presence-state");

const basePayload = (overrides = {}) => ({
  source: { browser: "Chromium", tabId: overrides.tabId || 1 },
  platform: "youtube",
  kind: "video",
  status: "paused",
  title: "Video",
  channel: "Channel",
  url: `https://www.youtube.com/watch?v=${overrides.tabId || 1}`,
  ...overrides,
});

test("playing tabs win over newer paused tabs", () => {
  let now = 1000;
  const state = new PresenceState({ staleMs: 10000, now: () => now });

  state.upsert(basePayload({ tabId: 1, status: "paused", title: "Paused one" }));
  now = 2000;
  state.upsert(basePayload({ tabId: 2, status: "playing", title: "Playing one" }));
  now = 3000;
  state.upsert(basePayload({ tabId: 3, status: "paused", title: "Paused two" }));

  assert.equal(state.getActive().title, "Playing one");
});

test("newest paused tab is selected when nothing is playing", () => {
  let now = 1000;
  const state = new PresenceState({ staleMs: 10000, now: () => now });

  state.upsert(basePayload({ tabId: 1, status: "paused", title: "Older paused" }));
  now = 2000;
  state.upsert(basePayload({ tabId: 2, status: "paused", title: "Newer paused" }));

  assert.equal(state.getActive().title, "Newer paused");
});

test("stopped payload removes the tab", () => {
  const state = new PresenceState({ staleMs: 10000, now: () => 1000 });

  state.upsert(basePayload({ tabId: 1, status: "playing", title: "Playing" }));
  assert.equal(state.getActive().title, "Playing");

  state.upsert({
    source: { browser: "Chromium", tabId: 1 },
    status: "stopped",
    url: "https://www.youtube.com/watch?v=1",
  });

  assert.equal(state.getActive(), null);
});

test("stale tabs are pruned", () => {
  let now = 1000;
  const state = new PresenceState({ staleMs: 500, now: () => now });

  state.upsert(basePayload({ tabId: 1, status: "playing", title: "Stale" }));
  now = 1600;

  assert.equal(state.pruneStale(), 1);
  assert.equal(state.getActive(), null);
});
