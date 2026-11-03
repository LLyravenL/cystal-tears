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

## Virtual browser (experimental)

Rooms can start a `type: "browser"` selection: the server launches one headless Chromium per room (`server/browser.mjs`, via `puppeteer-core` + `CHROME_PATH`; max `MAX_BROWSER_ROOMS`, default 3) and streams CDP screencast JPEGs to members as `room:screen` over the existing Socket.IO channel. Members render frames on a canvas.

- Input (`room:input`) is accepted only from sockets in the room's `controllers` set (the host by default). Mouse left/right/middle, double-click, drag, wheel and keyboard are dispatched through CDP; cursor positions are relayed to everyone as `room:cursor`.
- The host can grant/revoke control per member (`room:control`); a controller can release itself; host migration moves control to the new host. The host alone navigates (`room:navigate`).
- Sandboxing: fresh incognito context per room, only public http(s) documents, no `file:`/`chrome:`/devtools, downloads denied, popups closed, local/private/link-local hosts rejected (SSRF), virtual-browser URL fields validated by `normalizeBrowserUrl`. Pure validation logic is covered by `checks/virtual-browser.mjs`.
- The browser process is closed when the selection changes away from browser mode or the room empties/expires.
- Deployment note: the server needs a Chrome/Chromium binary (e.g. Render's Chromium buildpack) and `CHROME_PATH` set; without one, selecting a browser fails gracefully with a clear error.
