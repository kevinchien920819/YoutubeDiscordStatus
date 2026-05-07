"use strict";

const http = require("http");
const { buildActivity } = require("./activity");
const { PresenceState } = require("./presence-state");

const MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_ALLOWED_ORIGIN_PATTERNS = [
  /^chrome-extension:\/\/[a-z]{32}$/i,
  /^moz-extension:\/\/[0-9a-f-]+$/i,
];

const jsonResponse = (res, statusCode, payload, headers = {}) => {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
};

const readJsonBody = (req) => {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(new Error("request body is too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (_err) {
        reject(new Error("request body must be valid JSON"));
      }
    });

    req.on("error", reject);
  });
};

const isAllowedOrigin = (origin, config) => {
  if (!origin) return true;
  if (config.allowedOrigins && config.allowedOrigins.includes(origin)) return true;
  return DEFAULT_ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
};

const corsHeaders = (origin, config) => {
  if (!origin || !isAllowedOrigin(origin, config)) return {};

  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
};

const createPresenceServer = (options = {}) => {
  const config = options.config || {};
  const state = options.state || new PresenceState({ staleMs: config.staleMs });
  const controller = options.controller;
  const logger = options.logger || console;

  if (!controller) {
    throw new Error("controller is required");
  }

  let lastActivity = null;

  const syncPresence = async (activePayload) => {
    if (!activePayload) {
      lastActivity = null;
      await controller.clearActivity();
      return null;
    }

    const activity = buildActivity(activePayload, config);
    lastActivity = activity;
    await controller.setActivity(activity, activePayload);
    return activity;
  };

  const handleRequest = async (req, res) => {
    const origin = req.headers.origin;
    const headers = corsHeaders(origin, config);

    if (origin && !isAllowedOrigin(origin, config)) {
      jsonResponse(res, 403, { ok: false, error: "origin is not allowed" });
      return;
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204, headers);
      res.end();
      return;
    }

    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

    try {
      if (req.method === "GET" && url.pathname === "/health") {
        jsonResponse(
          res,
          200,
          {
            ok: true,
            rpcReady: Boolean(controller.isReady && controller.isReady()),
            active: state.getActive(),
            tabCount: state.tabs.size,
          },
          headers,
        );
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/presence") {
        if (!String(req.headers["content-type"] || "").includes("application/json")) {
          jsonResponse(res, 415, { ok: false, error: "content-type must be application/json" }, headers);
          return;
        }

        const payload = await readJsonBody(req);
        const active = state.upsert(payload);
        const activity = await syncPresence(active);
        jsonResponse(res, 200, { ok: true, active, activity }, headers);
        return;
      }

      if (req.method === "DELETE" && url.pathname === "/api/presence") {
        state.clear();
        await syncPresence(null);
        jsonResponse(res, 200, { ok: true, active: null }, headers);
        return;
      }

      jsonResponse(res, 404, { ok: false, error: "not found" }, headers);
    } catch (err) {
      logger.warn("request failed", err);
      jsonResponse(res, 400, { ok: false, error: err.message }, headers);
    }
  };

  const server = http.createServer((req, res) => {
    handleRequest(req, res);
  });

  return {
    server,
    state,
    getLastActivity: () => lastActivity,
    syncPresence,
  };
};

module.exports = {
  createPresenceServer,
  isAllowedOrigin,
};
