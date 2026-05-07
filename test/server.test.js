"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createPresenceServer } = require("../src/server");
const { PresenceState } = require("../src/presence-state");

const listen = (server) => {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
};

const close = (server) => {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
};

const makeController = () => {
  const calls = [];
  return {
    calls,
    isReady: () => true,
    setActivity: async (activity) => calls.push(["set", activity]),
    clearActivity: async () => calls.push(["clear"]),
  };
};

const activePayload = {
  source: { browser: "Chromium", tabId: 1 },
  platform: "youtube",
  kind: "video",
  status: "playing",
  title: "Video title",
  channel: "Channel",
  url: "https://www.youtube.com/watch?v=abc",
  positionSec: 1,
  durationSec: 10,
};

test("health endpoint returns current state", async () => {
  const controller = makeController();
  const { server } = createPresenceServer({
    config: { staleMs: 15000 },
    controller,
    state: new PresenceState({ staleMs: 15000 }),
    logger: { warn() {} },
  });

  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.rpcReady, true);
    assert.equal(body.tabCount, 0);
  } finally {
    await close(server);
  }
});

test("presence endpoint sets activity and delete clears it", async () => {
  const controller = makeController();
  const { server } = createPresenceServer({
    config: { staleMs: 15000, largeImageText: "YouTube" },
    controller,
    state: new PresenceState({ staleMs: 15000 }),
    logger: { warn() {} },
  });

  const port = await listen(server);
  try {
    const postResponse = await fetch(`http://127.0.0.1:${port}/api/presence`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
      body: JSON.stringify(activePayload),
    });
    const postBody = await postResponse.json();

    assert.equal(postResponse.status, 200);
    assert.equal(postBody.ok, true);
    assert.equal(postBody.active.title, "Video title");
    assert.equal(controller.calls.length, 1);
    assert.equal(controller.calls[0][0], "set");
    assert.equal(controller.calls[0][1].details, "Video title");

    const deleteResponse = await fetch(`http://127.0.0.1:${port}/api/presence`, {
      method: "DELETE",
      headers: { origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
    });
    const deleteBody = await deleteResponse.json();

    assert.equal(deleteResponse.status, 200);
    assert.equal(deleteBody.active, null);
    assert.equal(controller.calls.at(-1)[0], "clear");
  } finally {
    await close(server);
  }
});

test("presence endpoint rejects disallowed origins", async () => {
  const controller = makeController();
  const { server } = createPresenceServer({
    config: { staleMs: 15000 },
    controller,
    state: new PresenceState({ staleMs: 15000 }),
    logger: { warn() {} },
  });

  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/presence`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://example.com",
      },
      body: JSON.stringify(activePayload),
    });
    const body = await response.json();

    assert.equal(response.status, 403);
    assert.equal(body.ok, false);
    assert.equal(controller.calls.length, 0);
  } finally {
    await close(server);
  }
});

test("presence endpoint validates JSON payloads", async () => {
  const controller = makeController();
  const { server } = createPresenceServer({
    config: { staleMs: 15000 },
    controller,
    state: new PresenceState({ staleMs: 15000 }),
    logger: { warn() {} },
  });

  const port = await listen(server);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/presence`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "playing", title: "No URL" }),
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.ok, false);
    assert.match(body.error, /url must be a YouTube/);
  } finally {
    await close(server);
  }
});
