"use strict";

const runtimeApi = globalThis.browser && globalThis.browser.runtime ? globalThis.browser.runtime : chrome.runtime;
const tabsApi = globalThis.browser && globalThis.browser.tabs ? globalThis.browser.tabs : chrome.tabs;
const HOST_URL = "http://127.0.0.1:37425";

const detectBrowser = () => {
  const ua = navigator.userAgent;
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Edg\//i.test(ua)) return "Microsoft Edge";
  if (/OPR\//i.test(ua)) return "Opera";
  if (/Chrome\//i.test(ua)) return "Chromium";
  return "Browser";
};

const postPresence = async (payload) => {
  try {
    await fetch(`${HOST_URL}/api/presence`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn("YouTube Discord Presence host is not reachable", err);
  }
};

const sendStopped = (tabId) => {
  postPresence({
    source: {
      browser: detectBrowser(),
      tabId: String(tabId),
    },
    status: "stopped",
    updatedAt: Date.now(),
  });
};

runtimeApi.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "YOUTUBE_DISCORD_PRESENCE") return false;

  const incomingPayload = message.payload || {};
  const tabId = sender && sender.tab && sender.tab.id != null
    ? sender.tab.id
    : incomingPayload.source && incomingPayload.source.tabId;
  const payload = {
    ...incomingPayload,
    source: {
      browser: detectBrowser(),
      tabId: String(tabId == null ? "unknown" : tabId),
    },
    updatedAt: Date.now(),
  };

  postPresence(payload);
  return false;
});

if (tabsApi && tabsApi.onRemoved) {
  tabsApi.onRemoved.addListener((tabId) => {
    sendStopped(tabId);
  });
}
