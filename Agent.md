# Agent Guide

## Project Goal

This project runs a local Node.js Discord Rich Presence host and a browser extension that reports YouTube and YouTube Music playback state. It must stay Electron-free. The host runs on macOS or Windows as a CLI process, and the extension covers Chromium-based browsers plus Firefox.

## Architecture

- `src/main.js` starts the pure Node host on `127.0.0.1`.
- `src/server.js` exposes `GET /health`, `POST /api/presence`, and `DELETE /api/presence`.
- `src/presence-state.js` keeps per-tab state, removes stale tabs, and chooses the active tab.
- `src/activity.js` validates extension payloads and builds Discord activity payloads.
- `src/discord-presence.js` owns Discord RPC login, reconnect, set activity, clear activity, and asset fallback.
- `extension/src/content.js` reads YouTube page and media state.
- `extension/src/background.js` attaches browser/tab identity and forwards payloads to the host.

## Runtime Contract

The extension sends JSON to `POST /api/presence`:

```json
{
  "source": { "browser": "Chromium", "tabId": "123" },
  "platform": "youtube-music",
  "kind": "music",
  "status": "playing",
  "title": "Song title",
  "artist": "Artist name",
  "channel": "Channel name",
  "thumbnailUrl": "https://i.ytimg.com/vi/example/hqdefault.jpg",
  "thumbnailCandidates": [
    "https://i.ytimg.com/vi/example/maxresdefault.jpg",
    "https://i.ytimg.com/vi/example/sddefault.jpg",
    "https://i.ytimg.com/vi/example/hqdefault.jpg"
  ],
  "url": "https://music.youtube.com/watch?v=...",
  "positionSec": 42,
  "durationSec": 180,
  "updatedAt": 1710000000000
}
```

`status` is one of `playing`, `paused`, or `stopped`. Playing tabs win over paused tabs. If no tab is playing, the newest paused tab is shown. Stale tabs are removed after `PRESENCE_STALE_MS`.

`thumbnailUrl` is optional. If it is a valid HTTPS URL, it becomes Discord `assets.large_image`; otherwise the host uses the first valid `thumbnailCandidates` URL, then `DISCORD_LARGE_IMAGE_KEY` when configured. The extension should validate high-resolution candidates before promoting them to `thumbnailUrl`.

When a payload has `url`, activity builder must map it to `details_url`, `state_url`, `assets.large_url`, and the visible button URL so the current Discord client has every supported path to open the source page.
The extension should send a track/video-specific `watch?v=...` URL. Do not send `https://music.youtube.com/` as the active URL for YouTube Music playback.
Discord does not expose CSS wrapping for Rich Presence text. For long titles, split the title across `details` and `state`; for short titles, keep `state` as artist/channel.

## Commands

- `npm start` starts the local Discord Presence host.
- `npm run check` runs syntax checks for host and extension JavaScript.
- `npm run build:firefox` writes a Firefox-loadable extension to `dist/firefox-extension`.
- `npm test` runs Node built-in tests.

## Environment

- `DISCORD_CLIENT_ID` is required.
- `DISCORD_YOUTUBE_CLIENT_ID` is optional and overrides the default client for regular YouTube.
- `DISCORD_YOUTUBE_MUSIC_CLIENT_ID` is optional and overrides the default client for YouTube Music.
- `DISCORD_LARGE_IMAGE_KEY` is optional and must match an asset key in the Discord Developer Portal.
- `DISCORD_LARGE_IMAGE_TEXT` defaults to `YouTube`.
- `PRESENCE_PORT` defaults to `37425`.
- `PRESENCE_STALE_MS` defaults to `15000`.
- `ALLOWED_EXTENSION_ORIGINS` can contain comma-separated exact extension origins for stricter CORS.

## Platform Notes

- Chrome, Edge, Arc, Brave, and other Chromium browsers load `extension/manifest.json`.
- Firefox uses `npm run build:firefox`, then loads `dist/firefox-extension/manifest.json`.
- Safari is not supported in this MVP because full Safari support needs a Safari Web Extension wrapper and a containing macOS app.
- The host binds only to `127.0.0.1` and accepts CORS requests from `chrome-extension://...` and `moz-extension://...` origins by default.

## Development Rules

- Do not add Electron for this project.
- Discord's top activity line uses the Discord application name; use separate app IDs if YouTube and YouTube Music need different names.
- Keep host modules testable without a live Discord client.
- Keep extension-to-host payloads small and explicit.
- Do not log `.env` values or Discord client IDs in normal output.
- Prefer adding tests for normalization, tab selection, stale cleanup, and HTTP API behavior when changing presence logic.
