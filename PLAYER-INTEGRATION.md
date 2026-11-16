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

## Corvette / WhoAPI / Artplayer

Corvette uses lazily loaded Artplayer and hls.js (native HLS on Safari), native media play/pause/seek events, a source/stream selector, optional WebVTT captions, and explicit retry/error states. Gotaku (`gotaku` in WhoAPI) is the default; anikoto, animeparadise, aniwaves and anizone are alternatives. Gotaku requires FlareSolverr configured on the WhoAPI deployment (`FLARESOLVERR_URL`); without it, selecting Gotaku may return no streams. The anime title is forwarded to WhoAPI to avoid an unnecessary mapping lookup. Frontend/backend resolution timeouts are 100/90 seconds to allow Render cold starts. No keepalive or wake-on-site-open loop is implemented.

### Deployment and protected media

- Deploy WhoAPI independently and set `WHOAPI_BASE_URL=https://whoapi-crystal-tears.onrender.com/` on the Crystal Tears backend. No scraper code is vendored.
- The adapter calls `/watch/:provider/:anilistId/:episode?type=sub|dub&title=...` with validated identifiers and an allowlisted provider. A provider 404 now reports no streams, rather than an API outage.
- Referer metadata no longer causes a returned stream to be silently discarded. Artplayer attempts direct playback; browsers cannot forge the Referer header. HTTPS CDN access and CORS still determine whether HLS can play.
- A returned HTTPS `embed` is available via **Use embed fallback**, or used automatically for embed-only results. This is a sandboxed external iframe with independent controls, explicitly labeled **not synchronized**. FileId-only results and DASH are still unsupported.
- For protected HLS, optionally deploy WhoAPI's Go media proxy and set `WHOAPI_MEDIA_PROXY_URL=https://your-public-media-proxy.example/proxy`. The adapter encodes only resolved stream URLs into its `url` query parameter. The proxy must be HTTPS and browser reachable, rewrite child playlists/segments and supply required headers/CORS itself. IP-bound tokens require a compatible deployment network. This is not the WhoAPI Node service URL; do not set it unless the proxy actually exists. Captions currently remain direct CDN URLs. Secure/restrict the proxy deployment itself; Crystal Tears does not provide an arbitrary-URL fetch endpoint.

### Watch2Gether

Corvette direct streams publish host play/pause/seek and throttled progress through the existing `room:playback` event. The backend checks host ownership, supported provider and matching anime/episode/audio identity. Guests never publish; they apply host play/pause and correct drift greater than 1.5 seconds every two seconds. Late-ready players apply the most recent room state. Browser autoplay refusal exposes a join-playback button. Host migration recreates the adapter in the new role. Internal source choices remain local so viewers can pick a working source; episode/variant are authoritative room selections. Different stream edits may have different timelines, so matching source versions are recommended.

Embed fallback cannot synchronize through Artplayer; guests must control it independently. Live cross-device synchronization is not certified.

### Verification

The deployed API was inspected: `/providers` returned the supported roster; `/watch/animeparadise/21/1?type=sub` returned `no streams found`; `/watch/anikoto/21/1?type=sub&title=One%20Piece` returned Megaplay HLS, Referer metadata, subtitles and an embed. The old adapter discarded that entire valid result. Fetching its CDN manifest did not succeed, so live CDN playback is not claimed.

`npm run test:corvette` covers API routing/validation, protected metadata and fallback retention, optional proxy wrapping, provider misses, controlled-video host/guest play/pause/seek, drift correction, autoplay rejection and identity guards. These tests use fake upstream/video objects, not real media delivery.

### Empty Gotaku recovery

Gotaku remains the preferred source. When its resolution succeeds with an empty server list (including WhoAPI's `no streams found` 404 normalized by the backend), Corvette tries AniKoto once for the same AniList ID, episode, audio and title. The toolbar explicitly reports **Gotaku returned no streams · using AniKoto**. Other manually selected sources and authentication/configuration/network failures do not trigger automatic source changes. If both are empty, the error explains that both were tried. Retry starts again from the selected preference. Each resolution has its own cold-start timeout; fallback can add another wait.

Live inspection of Frieren episode 1 (`154587`) confirmed Gotaku returned `no streams found` while AniKoto returned an HLS URL, embed and captions. This confirms stream resolution, not successful CDN media delivery. Artplayer remains the direct-stream UI; no custom player is built. Thumbnail/preview VTT files are excluded from captions, and English captions are preferred when available. `checks/corvette-resolve.mjs` covers fallback, manual preference, request failures and subtitle normalization.
