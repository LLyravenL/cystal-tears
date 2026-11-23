# Visual novel shared screening rooms

Previously the VN title page handed Watch2Gether a single first-video ID. Rooms
had no collection context and could not offer subsequent episodes or routes.

## Flow

Watch2Gether now opens a themed start panel:

- **Start at beginning** selects the first supplied section/episode.
- **Resume saved place** reads the existing local VN bookmark, selecting its
  route, episode and saved seconds. It does not overwrite solo completion.
- **Routes / Episodes** (Chapters for Higurashi) lets the future host choose
  another starting point. Missing dynamic metadata has a retry state; no fake
  episode list or silent first-video fallback is supplied.

Creating a room seeds this structured selection. Joining an existing room
follows that room's host rather than replacing their selection.

In a VN room the themed browser sits beside the video on wide screens and
below it on narrow screens. Each title keeps its palette, local artwork, and
motif. The host chooses an episode or uses **Next episode**; guests may browse
without changing playback. End of section never automatically jumps to another
route. Ended status says to wait for/advance as host. Browser autoplay blocking
requires an explicit **Join playback** action, not repeated play attempts.

## Protocol and safeguards

Selections remain `type: youtube` for the existing official IFrame API player,
with a small `vn: {vnId,routeId,episode}` catalogue reference (zero-based episode),
plus optional bounded `startTime`. Only the host may select or publish playback.
The server validates catalogue references and video identity, resolving dynamic
CLANNAD/Higurashi metadata through the same cached loaders used by the API.
Tomoyo remains bounded to the 34 original-game videos.

A selection revision remounts the player even when two routes share the same
intro video. VN playback publications must match video ID and revision, so a
late event from the previous player cannot reset the new episode. Metadata
resolution checks the request generation, room membership and host identity
again before committing; failed/superseded selections leave playback intact.
Late join/reconnect and host transfer use the existing authoritative room state.

Generic YouTube/anime selections still work and clear VN browser context.
There is no client-supplied playlist queue, arbitrary artwork URL, forced
cross-route autoplay, or video proxy.

## Deployment and verification

Deploy **backend and frontend together** for the new selection context and
revision fields. Room state remains subject to the existing in-memory room
lifecycle. Dynamic playlist metadata needs upstream availability; live YouTube
embeddability and actual Android-device geometry still need real-device checks.

Checks: `vn-room-catalog.mjs`, `vn-room-ui.mjs`, and `vn-room-socket.mjs` cover
catalogues, source boundaries, start/resume, host/guest controls, explicit next,
metadata errors, autoplay blocking (stub API), and real local Socket.IO clients.
