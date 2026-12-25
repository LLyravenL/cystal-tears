# Playback integration: what is and isn't synchronized

## YouTube

The official YouTube iframe API controls play/pause/seeking for the host and followers, with periodic drift correction. Autoplay and embedding restrictions still apply. The two-client synchronization logic is tested with a controlled SDK substitute; live cross-device audiovisual synchronization isn't certified.

## AniLink / McLaren

The room player uses `https://anilink.cc/watch/{anilistId}/{episode}?variant={sub|dub}&autonext=false[&start=N]`. The integration follows the AniLink embed contract in [AniLink Docs](https://www.anilink.cc/docs): events are posted as `{type: "anilink-player:{event}", payload: {...}}` from origin `https://anilink.cc`. AniLink accepts only three host commands (`ready`, `analyticsconsent`, `selectserver`) — there is no play/pause/seek command, so guest sync uses manual catch-up via URL reload with the `start` parameter.

- Every message is checked against the exact iframe `contentWindow` and origin `https://anilink.cc`. Messages with a different `type` prefix or missing `payload` are ignored.
- The host listens for `anilink-player:progress`, `play`, `pause`, and `ended`, reads `payload.position`, and publishes its own position and play state through the existing room telemetry event. The backend accepts telemetry only from the host, only for the active McLaren selection, and validates anime ID, episode, audio variant, and position.
- Guests see the host's live position in the catch-up panel. Clicking "Catch up to host" reloads their iframe with `start=` set to the host's current position. Play and pause remain manual for guests — AniLink's public contract has no playback-control commands.
- Stale room updates are aged using server timestamps. Selection changes remount the room player.
- AniLink reports `progress` events during playback. Loading and network latency mean catch-up is approximate, not frame-perfect. Browsers may require a user gesture to allow playback.

## AniEmbed / Porsche

Porsche serves `https://plyr.animex.one/e/{anilistId}/{episode}?autoplay=1` and follows the AniEmbed PostMessage contract: messages use `source: "aniembed"`, commands use `version: 1`, `type: "command"`, `name`, `requestId`, and `data`, with `command-result` replies. The host listens for `progress`, `play`, `pause`, `seeked`, and `ended`, publishes its position through the room telemetry event, and guests send documented `seek`, `play`, and `pause` commands to their own iframe with drift correction. The backend accepts Porsche telemetry through the same `SYNCED_PROVIDERS` gate as McLaren and Pagani. The watch page reads the same protocol for the per-episode progress bars (`progress: "aniembed"`), gated on the exact iframe origin and source.

## Resume playback (solo watch page)

Opening an episode again resumes where it was left off on this device, for every server that offers a
way to ask for it. The last reported position is kept beside the progress fraction (in seconds) by
`src/watch-progress.js`, and `resumeSecondsFor` returns it unless the episode was barely started
(under 15 seconds) or essentially finished (95% or more). Each server is then asked in its own way:

- McLaren (AniLink): `start=` in the embed URL (the documented room catch-up parameter).
- Aston Martin (AniGato): `t=` in the embed URL (the start offset its embed docs describe).
- Hennessey (PlayAPI): `startAt=` in the embed URL.
- Pagani (ani.pm): `start=` in the embed URL, the same extra key the room player uses.
- Bugatti (VidStuck): `progress=` in the embed URL, its documented start position in seconds.
- Porsche (AniEmbed): a `seek` command once the player announces `ready`, repeated while its progress beats still report the start of the episode (a seek sent before the media loads is dropped).
- Koenigsegg (anixo): a `{ command: "seek", time }` message once the player announces `ready`.
- Ferrari (VidRift): a `vidrift:resume` command with `currentTime`, sent on the player's first report.

## Solo episode progress bars

The watch page stores the last reported position per episode on this device only when the McLaren (AniLink) or Porsche (AniEmbed) iframe sends a valid `anilink-player:progress` event with both a finite `position` and `duration` in its payload. Opening an episode is not playback progress. Unsupported providers and events without a duration remain unknown, although a previously reported position remains visible as the last known value. The same origin (`https://anilink.cc`) and iframe-source checks apply; storage is optional.

## Other anime providers

Anime, episode, server, and audio selection is shared. Third-party embeds other than AniLink play independently unless a separate, verified provider adapter or screen-share path is used. The room UI labels these independently rather than promising universal synchronization.

## Test boundary

Browser checks use a controlled AniLink iframe fixture at the expected origin. They cover valid and spoofed messages, host-only telemetry reporting, guest catch-up via URL reload, and continued YouTube sync. They don't certify live AniLink availability, current provider endpoints, or frame-perfect audiovisual sync.
