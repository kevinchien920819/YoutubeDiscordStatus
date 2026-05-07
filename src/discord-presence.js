"use strict";

const { Client, register } = require("discord-rpc");

const SET_ACTIVITY = "SET_ACTIVITY";

class DiscordPresenceController {
  constructor(options) {
    this.clientId = options.clientId;
    this.logger = options.logger || console;
    this.clientFactory = options.clientFactory || (() => new Client({ transport: "ipc" }));
    this.reconnectMs = options.reconnectMs || 5000;
    this.rpc = null;
    this.ready = false;
    this.connecting = false;
    this.reconnectTimer = null;
    this.pendingActivity = undefined;
  }

  isReady() {
    return this.ready;
  }

  async connect() {
    if (this.ready || this.connecting) return;
    this.connecting = true;

    try {
      register(this.clientId);
      this.rpc = this.clientFactory();
      this.rpc.on("ready", () => {
        this.ready = true;
        this.logger.log("Discord RPC ready");
        this.flushPending();
      });
      this.rpc.on("disconnected", () => this.handleDisconnect("disconnected"));
      this.rpc.on("close", (reason) => this.handleDisconnect(reason || "closed"));
      this.rpc.on("error", (err) => this.logger.warn("Discord RPC error", err));

      await this.rpc.login({ clientId: this.clientId });
    } catch (err) {
      this.logger.error("Failed to connect to Discord RPC", err);
      this.handleDisconnect("login failed");
    } finally {
      this.connecting = false;
    }
  }

  handleDisconnect(reason) {
    if (this.ready || this.connecting) {
      this.logger.warn("Discord RPC disconnected", reason);
    }

    this.ready = false;

    if (!this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, this.reconnectMs);
      this.reconnectTimer.unref();
    }
  }

  async flushPending() {
    if (this.pendingActivity === undefined || !this.ready) return;
    const activity = this.pendingActivity;
    this.pendingActivity = undefined;

    try {
      if (activity) {
        await this.setActivity(activity);
      } else {
        await this.clearActivity();
      }
    } catch (err) {
      this.logger.warn("Failed to flush pending Discord activity", err);
    }
  }

  async setActivity(activity) {
    if (!activity) {
      await this.clearActivity();
      return;
    }

    if (!this.ready || !this.rpc) {
      this.pendingActivity = activity;
      return;
    }

    try {
      await this.requestSetActivity(activity);
    } catch (err) {
      if (!activity.assets) throw err;
      this.logger.warn("Failed to set activity with assets, retrying without assets", err.message);
      const fallback = { ...activity };
      delete fallback.assets;
      await this.requestSetActivity(fallback);
    }
  }

  async clearActivity() {
    if (!this.ready || !this.rpc) {
      this.pendingActivity = null;
      return;
    }

    await this.rpc.clearActivity();
  }

  requestSetActivity(activity) {
    return this.rpc.request(SET_ACTIVITY, {
      pid: process.pid,
      activity,
    });
  }

  async close() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.ready = false;

    if (this.rpc && this.rpc.transport && typeof this.rpc.transport.close === "function") {
      this.rpc.transport.close();
    }
  }
}

module.exports = {
  DiscordPresenceController,
};
