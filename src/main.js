"use strict";

const { readConfig, validateConfig } = require("./config");
const { PlatformDiscordPresenceController } = require("./platform-discord-presence");
const { createPresenceServer } = require("./server");
const { PresenceState } = require("./presence-state");

const config = readConfig();
validateConfig(config);

const logger = console;
const controller = new PlatformDiscordPresenceController({
  clientId: config.clientId,
  youtubeClientId: config.youtubeClientId,
  youtubeMusicClientId: config.youtubeMusicClientId,
  logger,
});
const state = new PresenceState({ staleMs: config.staleMs });
const { server, syncPresence } = createPresenceServer({
  config,
  controller,
  state,
  logger,
});

controller.connect();

const staleTimer = setInterval(async () => {
  const pruned = state.pruneStale();
  if (!pruned) return;

  try {
    await syncPresence(state.getActive());
  } catch (err) {
    logger.warn("Failed to sync presence after stale cleanup", err);
  }
}, Math.max(1000, Math.floor(config.staleMs / 3)));
staleTimer.unref();

server.listen(config.port, config.host, () => {
  logger.log(`YouTube Discord Presence host listening on http://${config.host}:${config.port}`);
  logger.log("Load the browser extension from ./extension, then open YouTube or YouTube Music.");
});

const shutdown = async () => {
  clearInterval(staleTimer);
  server.close(async () => {
    try {
      await controller.clearActivity();
      await controller.close();
    } catch (err) {
      logger.warn("Failed to cleanly shut down Discord RPC", err);
    } finally {
      process.exit(0);
    }
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
