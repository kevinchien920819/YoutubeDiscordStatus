"use strict";

const { DiscordPresenceController } = require("./discord-presence");

class PlatformDiscordPresenceController {
  constructor(options) {
    this.logger = options.logger || console;
    this.clientIds = {
      youtube: options.youtubeClientId || options.clientId,
      music: options.youtubeMusicClientId || options.clientId,
    };
    this.controllerFactory = options.controllerFactory
      || ((clientId) => new DiscordPresenceController({ clientId, logger: this.logger }));
    this.controllers = new Map();
    this.activeClientId = null;
  }

  connect() {
    return this.getController(this.clientIds.youtube).connect();
  }

  isReady() {
    if (!this.activeClientId) return false;
    const controller = this.controllers.get(this.activeClientId);
    return Boolean(controller && controller.isReady());
  }

  selectClientId(payload) {
    const isMusic = payload && (payload.kind === "music" || payload.platform === "youtube-music");
    return isMusic ? this.clientIds.music : this.clientIds.youtube;
  }

  getController(clientId) {
    if (!this.controllers.has(clientId)) {
      this.controllers.set(clientId, this.controllerFactory(clientId));
    }

    return this.controllers.get(clientId);
  }

  async setActivity(activity, payload) {
    const clientId = this.selectClientId(payload);

    if (this.activeClientId && this.activeClientId !== clientId) {
      const previousController = this.controllers.get(this.activeClientId);
      if (previousController) {
        await previousController.clearActivity();
      }
    }

    this.activeClientId = clientId;
    const controller = this.getController(clientId);
    await controller.connect();
    await controller.setActivity(activity);
  }

  async clearActivity() {
    await Promise.all(
      Array.from(this.controllers.values()).map((controller) => controller.clearActivity()),
    );
  }

  async close() {
    await Promise.all(
      Array.from(this.controllers.values()).map((controller) => controller.close()),
    );
  }
}

module.exports = {
  PlatformDiscordPresenceController,
};
