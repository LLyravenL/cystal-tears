# Playback integration: what is and isn't synchronized

## YouTube

The official YouTube iframe API controls play/pause/seeking for the host and followers, with periodic drift correction. Autoplay and embedding restrictions still apply. The two-client synchronization logic is tested with a controlled SDK substitute; live cross-device audiovisual synchronization isn't certified.

## AniEmbed / McLaren

The room player uses `https://aniembed.se/e/{anilistId}/{episode}?autoplay=1`. The integration follows the AniEmbed PostMessage contract in [AniEmbed API Docs](https://plyr.animex.one/#docs): messages use `source: "aniembed"`, commands use `version: 1`, `type: "command"`, `name`, `requestId`, and `data`, and replies arrive as `command-result` with the matching request ID.

- Every message is checked against the exact iframe `contentWindow` and the origin derived from the iframe URL. Messages with a different `source` or unsupported version are ignored.
- The host listens for `progress`, `play`, `pause`, `seeked`, and `ended`, then publishes only its own current position and play state through the existing room telemetry event. The backend accepts telemetry only from the host, only for the active McLaren/AniEmbed selection, and validates anime ID, episode, audio variant, and position.
- Guests send the documented `seek`, `play`, and `pause` commands to their own AniEmbed iframe. They follow the host’s timestamp with drift correction; they do not relay player messages or issue commands to another participant’s iframe.
- Commands use request IDs and bounded response timeouts. Stale room updates are aged using server timestamps. Selection changes remount the room player.
- AniEmbed reports progress snapshots every five seconds. The room corrects on each update and periodically while playing. Loading and network latency mean this is synchronized playback, not frame-perfect playback. Browsers may require a user gesture to allow playback.

The available API summary identifies the event names and command envelope, but doesn't specify detailed event payload fields. The adapter validates the protocol envelope and accepts common state fields (`time`/`currentTime`/`position` and `playing`/`isPlaying`/`paused`/`isPaused`/`status`). Verify the live embed's `progress` and `getState` payload fields against the docs/player before release; if they use different names, update `snapshotFrom` and the fixture together.

## Solo episode progress bars

The landscape watch page stores the last reported position per episode on this device only when the McLaren iframe sends a valid AniEmbed event with both a finite position and duration. Opening an episode is not playback progress. Unsupported providers and events without a duration remain unknown, although a previously reported position remains visible as the last known value. The same origin and iframe-source checks apply; storage is optional. Payload field names and live progress reporting have not been verified against the current live embed, so bars may remain empty even while playback works.

## Other anime providers

Anime, episode, server, and audio selection is shared. Third-party embeds other than AniEmbed play independently unless a separate, verified provider adapter or screen-share path is used. The room UI labels these independently rather than promising universal synchronization.

## Test boundary

Browser checks use a controlled AniEmbed iframe fixture at the expected origin. They cover valid and spoofed messages, host-only reporting, guest play/pause/seek commands, and continued YouTube sync. They don't certify live AniEmbed availability, current provider endpoints, payload details that aren't specified in the screenshots, or frame-perfect audiovisual sync.
