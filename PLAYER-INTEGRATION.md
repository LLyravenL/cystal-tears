# Playback integration: what is and isn't synchronized

## YouTube

The existing official iframe API integration controls play/pause/seeking for the host and followers, with periodic drift correction. Autoplay/embedding restrictions still apply. The two-client synchronization logic is tested with a controlled SDK substitute; live cross-device audiovisual synchronization isn't certified.

## AniLink / McLaren

Documentation reviewed:
- https://anilink.cc/docs/player-events
- https://anilink.cc/docs/embed-parameters
- https://anilink.cc/docs/embed.md

The event listener snippet supplied by the user receives **events**. AniLink's documented parent commands are `anilink-host:ready`, `anilink-host:analyticsconsent`, and `anilink-host:selectserver`. Its contract does **not** expose parent play/pause/seek commands. There is therefore no honest way to label it fully synchronized using the provided interface.

### What v4 implements

1. The host's room iframe listens for `anilink-player:progress`, `play`, `pause` and `ended`.
2. Both exact `event.origin` and `event.source === iframe.contentWindow` are validated. Payload shape, supplied anime/episode/audio identifiers and finite position ranges are checked. Error events produce a local message.
3. Host updates are throttled and sent via a separate Socket.IO `room:telemetry` event. The backend checks host ownership, AniLink selection and matching anime/episode/audio; a guest cannot publish host progress.
4. The room shows the host's last reported position and observed play/pause state. If no play/pause event has been observed, state is explicitly unknown. After twenty seconds without a fresh report, catch-up is disabled.
5. A guest may explicitly click **Catch up to host**. This reloads that guest's AniLink iframe with the documented `start` parameter. It does not send an invented seek command and does not reload on every progress event. Browser loading delay can cause drift.
6. Play/pause remain manual. The panel is labeled **HOST POSITION · MANUAL CATCH-UP** and explains the limitation. AniLink auto-next is initially disabled in rooms to avoid silently changing the shared episode; if the player changes identity anyway, mismatched events aren't relayed. Host room controls remain authoritative.
7. Selection changes and host migration clear old telemetry. This room telemetry is temporary, not persisted into local watch history or AniList.

No analytics-consent grant is sent. No internal AniLink stream API is called, no iframe video element is accessed cross-origin, and no undocumented player commands are sent.

### Test boundary

Two browser clients were tested using an iframe served at the real expected origin by Playwright's route interception, emitting controlled messages. The checks cover acceptance, spoofed source rejection, mismatched episode rejection, guest catch-up URL construction and pause display—not actual provider video behavior or frame-perfect synchronization. Live provider availability may vary.

If AniLink later publishes real playback-control commands, add a versioned adapter for that documented contract and test it against live players before changing the UI to claim synchronization.

## Other anime providers

Anime/episode/server/audio selection is shared; native iframe controls are independent. No supported, verified remote-control adapter has been implemented for those providers.

## Corvette / WhoAPI (initial direct-stream integration)

Corvette uses a first-party HTML video player with lazily loaded `hls.js` (native HLS on Safari), native playback/seek/volume/fullscreen controls, a source/stream selector, optional WebVTT captions, and explicit retry/error states. It is available in solo playback and watch rooms. Room anime/episode/audio selection is shared; playback and Corvette's internal source selection are **independent**, not synchronized.

### Deployment

1. Deploy https://github.com/fahadulalim93-cloud/whoapi separately using its own instructions. No upstream code is vendored here; its repository currently declares no license, so review permissions before redistributing it.
2. Set `WHOAPI_BASE_URL=https://your-whoapi-host.example` on this application's Node backend and restart it. An internal address is also acceptable when both services share a private network. The browser only calls our existing `/api` origin for resolution; do not put a private address in frontend configuration.
3. Select **Corvette**, then a source and Sub/Dub. Missing configuration produces an actionable message rather than a broken iframe. Existing servers/defaults remain unchanged.

The backend calls `/watch/:provider/:anilistId/:episode?type=sub|dub`, with fixed provider and numeric identifier validation, a 25-second timeout and no redirects. The initial source list is animeparadise, anikoto, aniwaves and anizone. Streams must allow HTTPS browser access and CDN CORS. Only direct streams without a required Referer are offered; embed-only/fileId results, DASH, and header-protected streams are deliberately excluded. No open URL/media proxy is exposed. External SRT captions are not converted; only WebVTT tracks are offered. Provider availability is not guaranteed, and no browser Referer spoofing or challenge bypass is attempted.

`npm run test:corvette` tests the adapter using a fake upstream, including bad inputs, missing configuration, audio filtering, unsupported sources and upstream failures. The production build also compiles the React player and lazy HLS chunks. Live streams have **not** been verified: this workspace's network access does not include provider/CDN hosts and no WhoAPI deployment is configured.
