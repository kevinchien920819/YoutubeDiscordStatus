"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { PlatformDiscordPresenceController } = require("../src/platform-discord-presence");

const makeControllerFactory = () => {
  const controllers = new Map();

  const factory = (clientId) => {
    const calls = [];
    const controller = {
      clientId,
      calls,
      ready: false,
      connect: async () => {
        calls.push(["connect"]);
        controller.ready = true;
      },
      isReady: () => controller.ready,
      setActivity: async (activity) => calls.push(["set", activity]),
      clearActivity: async () => calls.push(["clear"]),
      close: async () => calls.push(["close"]),
    };
    controllers.set(clientId, controller);
    return controller;
  };

  return { factory, controllers };
};

test("routes YouTube and YouTube Music to separate Discord client IDs", async () => {
  const { factory, controllers } = makeControllerFactory();
  const controller = new PlatformDiscordPresenceController({
    clientId: "default",
    youtubeClientId: "youtube",
    youtubeMusicClientId: "music",
    controllerFactory: factory,
    logger: { log() {}, warn() {}, error() {} },
  });

  await controller.setActivity({ name: "YouTube", type: 3 }, { platform: "youtube", kind: "video" });
  await controller.setActivity({ name: "YouTube Music", type: 2 }, { platform: "youtube-music", kind: "music" });

  assert.equal(controllers.get("youtube").calls[0][0], "connect");
  assert.equal(controllers.get("youtube").calls[1][0], "set");
  assert.equal(controllers.get("youtube").calls[2][0], "clear");
  assert.equal(controllers.get("music").calls[0][0], "connect");
  assert.equal(controllers.get("music").calls[1][0], "set");
});

test("falls back to default client ID when platform-specific IDs are not configured", async () => {
  const { factory, controllers } = makeControllerFactory();
  const controller = new PlatformDiscordPresenceController({
    clientId: "default",
    controllerFactory: factory,
    logger: { log() {}, warn() {}, error() {} },
  });

  await controller.setActivity({ name: "YouTube Music", type: 2 }, { platform: "youtube-music", kind: "music" });

  assert.equal(controllers.has("default"), true);
  assert.equal(controllers.get("default").calls[1][0], "set");
});
