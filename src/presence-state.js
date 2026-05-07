"use strict";

const { normalizePayload } = require("./activity");

class PresenceState {
  constructor(options = {}) {
    this.staleMs = options.staleMs || 15000;
    this.now = options.now || (() => Date.now());
    this.tabs = new Map();
  }

  upsert(rawPayload) {
    const payload = normalizePayload(rawPayload, this.now());

    if (payload.status === "stopped") {
      this.tabs.delete(payload.tabKey);
      return this.getActive();
    }

    this.tabs.set(payload.tabKey, payload);
    return this.getActive();
  }

  clear() {
    this.tabs.clear();
  }

  pruneStale() {
    const cutoff = this.now() - this.staleMs;
    let pruned = 0;

    for (const [tabKey, payload] of this.tabs.entries()) {
      if (payload.updatedAt < cutoff) {
        this.tabs.delete(tabKey);
        pruned += 1;
      }
    }

    return pruned;
  }

  getActive() {
    this.pruneStale();

    const candidates = Array.from(this.tabs.values());
    if (!candidates.length) return null;

    candidates.sort((left, right) => {
      if (left.status === "playing" && right.status !== "playing") return -1;
      if (right.status === "playing" && left.status !== "playing") return 1;
      return right.updatedAt - left.updatedAt;
    });

    return candidates[0];
  }

  snapshot() {
    const active = this.getActive();
    return {
      active,
      tabs: Array.from(this.tabs.values()),
      tabCount: this.tabs.size,
    };
  }
}

module.exports = {
  PresenceState,
};
