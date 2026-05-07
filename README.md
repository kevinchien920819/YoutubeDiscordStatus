# YouTube Discord Presence

Local Discord Rich Presence for YouTube and YouTube Music browser tabs. The project is a pure Node.js CLI host plus a WebExtension. It does not use Electron.

## Features

- Shows the current YouTube Music song or YouTube video in Discord Rich Presence.
- Tracks title, artist or channel, thumbnail, URL, play or pause state, and progress timestamps when available.
- Keeps Discord card text compact. Long titles are split across Discord's details and state rows to simulate a wrapped title, while view-count metadata is removed.
- Supports multiple tabs by preferring the currently playing tab.
- Clears Discord Presence when the active tab closes or becomes stale.
- Supports Chromium-based browsers with the default extension manifest and Firefox with a Firefox manifest variant.

## Requirements

- Node.js 18+
- Discord desktop app running and logged in
- A Discord Application Client ID
- Chrome, Edge, Arc, Brave, or Firefox

Safari is not included in this MVP because complete support requires a Safari Web Extension wrapper and a containing macOS app.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env`:

```bash
cp .env.example .env
```

3. Fill in the Discord application ID:

```env
DISCORD_CLIENT_ID=your_discord_application_client_id
DISCORD_YOUTUBE_CLIENT_ID=
DISCORD_YOUTUBE_MUSIC_CLIENT_ID=
DISCORD_LARGE_IMAGE_KEY=
DISCORD_LARGE_IMAGE_TEXT=YouTube Music
PRESENCE_PORT=37425
PRESENCE_STALE_MS=15000
ALLOWED_EXTENSION_ORIGINS=
DEBUG=false
```

4. Start the local host:

```bash
npm start
```

The host listens on `http://127.0.0.1:37425`.

Discord shows the application name beside the activity type, for example `Watching YoutubePresent`. That application name comes from the Discord Developer Portal and cannot be removed by the Rich Presence payload. For the cleanest display, create or rename Discord applications like this:

- YouTube application name: `YouTube`, set its ID in `DISCORD_YOUTUBE_CLIENT_ID`.
- YouTube Music application name: `YouTube Music`, set its ID in `DISCORD_YOUTUBE_MUSIC_CLIENT_ID`.

If those optional IDs are empty, both platforms use `DISCORD_CLIENT_ID`. The program still sends YouTube as Watching and YouTube Music as Listening.

## Use The Browser Extension

The extension does not update Discord by itself. Keep the Node host running in a terminal first, then load the extension in your browser. The flow is:

1. Start Discord desktop.
2. Start this project:

```bash
npm start
```

3. Load the extension for your browser.
4. Open YouTube Music or a YouTube video tab.
5. Press play. Discord Presence should update after a few seconds.

You can confirm the host is alive in a browser:

```text
http://127.0.0.1:37425/health
```

If the extension is sending data, the `active` field in `/health` will contain the current tab payload.

The Discord image uses the current YouTube Music album art or YouTube video thumbnail when the page exposes a usable HTTPS image URL. The extension prefers high-resolution images: YouTube videos try `maxresdefault.jpg` first, then lower-resolution fallbacks; YouTube Music album art URLs are upgraded to a larger Google image size when possible. If no thumbnail is available, the host falls back to `DISCORD_LARGE_IMAGE_KEY`.

The title, subtitle, image, and Open button all point to the current `watch?v=...` URL when the Discord client supports clickable Rich Presence URL fields. On YouTube Music, the extension extracts the currently playing track ID instead of linking to the Music home page.

### Chrome, Edge, Arc, Brave

These browsers use the Chromium extension manifest at `extension/manifest.json`.

1. Open your browser's extension page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Arc: open Extensions, or use `arc://extensions` if available
   - Brave: `brave://extensions`
2. Enable developer mode.
3. Click Load unpacked.
4. Select this project's `extension/` directory.
5. Open one of these pages:
   - `https://music.youtube.com`
   - `https://www.youtube.com/watch?v=...`
6. Start playback and check Discord.

After changing files under `extension/src`, go back to the browser extension page and click Reload on the extension.

### Firefox

Build a Firefox load directory first:

```bash
npm run build:firefox
```

Then load it:

1. Open `about:debugging`.
2. Choose This Firefox.
3. Click Load Temporary Add-on.
4. Select `dist/firefox-extension/manifest.json`.
5. Open YouTube Music or a YouTube video page and start playback.

After changing extension files, run `npm run build:firefox` again and reload the temporary add-on.

## Troubleshooting

- If `npm start` fails, confirm `.env` contains `DISCORD_CLIENT_ID`.
- If Discord does not update, make sure the Discord desktop app is open before starting the host.
- If `/health` works but `active` is `null`, reload the extension and refresh the YouTube tab.
- If `/health` shows an active tab but Discord still does not update, check that your Discord Application ID is correct.
- If Discord still shows `Watching YoutubePresent`, rename the Discord application in the Developer Portal or use `DISCORD_YOUTUBE_CLIENT_ID` / `DISCORD_YOUTUBE_MUSIC_CLIENT_ID` with applications named `YouTube` and `YouTube Music`.
- If clicking the title does nothing, update Discord desktop and use the visible Open button as the fallback. The host sends `details_url`, `state_url`, `assets.large_url`, and a button URL, but older clients may only expose the button.
- If clicking opens the YouTube Music home page, refresh the YouTube Music tab after reloading the extension and check `/health`; `active.url` should be a `https://music.youtube.com/watch?v=...` URL.
- If you set `ALLOWED_EXTENSION_ORIGINS`, make sure it includes the actual extension origin shown in your browser extension details page.
- If the Discord image does not show or still looks low-resolution, open `/health` and check `active.thumbnailUrl` plus `active.thumbnailCandidates`. Discord accepts external Rich Presence image URLs, but the selected URL must be reachable over HTTPS and may take a few seconds to refresh in the client.
- If there is no thumbnail URL, the host falls back to `DISCORD_LARGE_IMAGE_KEY`; remove it or use an asset key that exists in the Discord Developer Portal.
- If the extension console shows `Extension context invalidated`, the extension was reloaded while an old YouTube tab still had the previous content script running. Reload the YouTube tab after reloading the extension.

## API

- `GET /health` returns host, RPC, and active tab status.
- `POST /api/presence` accepts YouTube playback payloads from the extension.
- `DELETE /api/presence` clears all tab state and Discord Presence.

The host binds only to `127.0.0.1`. CORS is limited to `chrome-extension://...` and `moz-extension://...` origins by default. Set `ALLOWED_EXTENSION_ORIGINS` to a comma-separated list of exact extension origins if you want a stricter allowlist.

## Development

```bash
npm run check
npm run build:firefox
npm test
```

See `Agent.md` for the architecture and maintenance rules.
