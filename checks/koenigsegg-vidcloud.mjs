// Koenigsegg frames NovusCloud's embed (hd-3 server) by AniList id: sub/dub are path
// segments, k=1 marks the embed, and its TIME_UPDATE bridge beats feed the episode bars
// through the "novus" progress protocol. The player refuses sandboxed iframes (its docs
// say so), so there is no sandbox, no probe and no overlay on top of the frame: the
// player's own seek bar, settings and fullscreen controls stay reachable. (A full-surface
// click guard used to cover it; it flashed blue on tap and blocked those controls, so it
// was removed.) Rooms are manual catch-up synced (KoenigseggRoom): the
// host publishes TIME_UPDATE telemetry and guests reload at the host's second via time=.
// The previous source's builder remains in src/anixo-sync.js for a one-line revert.
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const entry = app.match(/koenigsegg:\s*\{.*$/m)?.[0] || "";
const sync = read("src/novus-sync.js");

// 1. Entry points at NovusCloud's hd-3 AniList route via the shared builder.
assert.ok(entry.includes("novusUrl(id, ep, v)"), "koenigsegg uses novusUrl builder");
assert.ok(sync.includes("https://novuscloud.buzz/embed/hd-3/ani/"), "hd-3 ani embed route");
// 2. Sub/dub are path segments, not a track parameter.
assert.ok(sync.includes('variant === "dub" ? "dub" : "sub"'), "sub/dub path segment");
assert.ok(!entry.includes("track="), "no track param on novuscloud route");
// 3. Embed marker and autoplay are on.
assert.ok(sync.includes("k=1") && sync.includes("autoplay=1"), "k=1 embed marker and autoplay");
// 4. Intro/outro auto-skip off (episodes play their opening and ending).
assert.ok(sync.includes("skipIntro=0") && sync.includes("skipOutro=0"), "skipIntro/skipOutro off");
assert.ok(!sync.includes("skipIntro=1") && !sync.includes("skipOutro=1"), "no intro/outro auto-skip");
// 5. No sandbox field (the player refuses sandboxed iframes).
assert.ok(!entry.includes("sandbox:"), "no sandbox on koenigsegg entry");
// 6. The old backend is out of the entry URL itself (it survives only in the revert comment).
assert.ok(!entry.includes("vidcloud.sbs"), "no vidcloud.sbs in koenigsegg entry");
// 7. The novus progress protocol feeds the episode bars (TIME_UPDATE beats).
assert.ok(entry.includes('progress: "novus"'), "novus progress protocol");
// 8. Resume rides NovusCloud's documented time= second; the old start= branch is gone.
assert.ok(app.includes('provider === "koenigsegg") src += `&time=${resumeAt}`'), "koenigsegg time= resume branch");
assert.ok(!app.includes('provider === "koenigsegg") src += `&start=${resumeAt}`'), "old start= branch removed");
// 9. The straight2u experiment is fully removed (no resolver file left behind).
assert.equal(existsSync(new URL("../server/straight2u.mjs", import.meta.url)), false, "straight2u.mjs removed");
// 10. No straight2u route registration remains in the server.
assert.ok(!read("server/index.mjs").includes("installStraight2u"), "no straight2u registration");
// 11. The revert path's protocol helpers are exported and untouched.
const anixoSync = read("src/anixo-sync.js");
assert.ok(anixoSync.includes("export function anixoUrl"), "anixoUrl retained");
assert.ok(anixoSync.includes("export function readAnixoMessage"), "readAnixoMessage retained");
// 12. Rooms claim host-synced playback for Koenigsegg, and now actually sync (group 24).
assert.ok(read("src/Community.jsx").includes("SYNCHRONIZED KOENIGSEGG"), "badge present");
// 13. The frame component exists and wraps the player iframe.
const frameAt = app.indexOf("function KoenigseggFrame");
assert.ok(frameAt > 0, "KoenigseggFrame defined");
const frameBody = app.slice(frameAt, app.indexOf("\nfunction ", frameAt + 10));
assert.ok(frameBody.includes("<iframe"), "frame wraps an iframe");
// 14. The frame is mounted for Koenigsegg in the watch player.
assert.ok(app.includes('<KoenigseggFrame key={`${playerId}-${episode}-${provider}-${variant}`}'), "watch player uses KoenigseggFrame");
// 15. No click-guard overlay: nothing sits on top of the player intercepting taps, so the
// player's own seek bar, settings and fullscreen buttons receive their clicks, and there is
// no focusable overlay left to flash blue on tap.
assert.ok(!frameBody.includes("koenigsegg-guard") && !app.includes("koenigsegg-guard"), "no guard overlay markup");
assert.ok(!frameBody.includes('role="button"') && !frameBody.includes("tabIndex") && !frameBody.includes("onClick") && !frameBody.includes("onDoubleClick") && !frameBody.includes("onKeyDown"), "no tap/key handlers on the frame");
assert.ok(!frameBody.includes("postMessage") && !frameBody.includes("novusCommandPayload"), "no bridge commands sent through the frame");
// 16. No guard state machine remains (no ack timers, no pending-command bookkeeping).
assert.ok(!frameBody.includes("GUARD_ACK_MS") && !frameBody.includes("setGuarding") && !frameBody.includes("pendingRef") && !frameBody.includes("aliveRef"), "guard state fully removed");
// 17. No hint pill over the video.
assert.ok(!frameBody.includes("koenigsegg-guard-hint") && !app.includes("pop-up clicks are blocked"), "hint pill removed");
// 18. No overlay fullscreen button of ours on the frame, and no below-player Full screen
// button for Koenigsegg either (the player's own fullscreen button stays reachable); the
// below-player button remains for Ferrari/Porsche in both layouts.
assert.ok(!frameBody.includes("koenigsegg-fs") && !frameBody.includes("toggleFullscreen"), "no overlay fullscreen button");
assert.equal(app.split('p.ferrari || p.porsche || provider === "koenigsegg"').length - 1, 0, "below-player fullscreen excludes koenigsegg");
assert.equal(app.split("(p.ferrari || p.porsche)").length - 1, 2, "below-player fullscreen kept for ferrari/porsche");
// 19. No sandbox and no probe: the player refuses sandboxed iframes, so the frame mounts plain
// and exposes the player's native fullscreen.
assert.ok(!app.includes("GUARD_SANDBOX") && !app.includes("ct-koenigsegg-sandbox"), "sandbox probe fully removed");
assert.ok(!frameBody.includes("sandbox=") && frameBody.includes("allowFullScreen"), "plain frame with native fullscreen");
// 20. The guard's CSS is gone with the guard.
assert.ok(!read("src/App.css").includes("koenigsegg-guard"), "guard CSS removed");
// 21. The room clock is still NovusCloud's TIME_UPDATE beats, read through the novus-sync reader.
assert.ok(frameBody.includes("TIME_UPDATE") && frameBody.includes("readNovusMessage(event, frameRef.current, NOVUS_ORIGINS)"), "TIME_UPDATE clock");
// 22. Seeking is the player's own again: no wrapper seek gestures or commands.
assert.ok(!frameBody.includes("seekBy") && !frameBody.includes('{ command: "seek"'), "no wrapper seeking");
// 23. The progress reader recognises the novus envelope from its own origin.
const wp = read("src/watch-progress.js");
assert.ok(wp.includes("NOVUS_HOSTS") && wp.includes('"TIME_UPDATE"'), "novus envelope + origins");
assert.ok(wp.includes('if (protocol === "novus") return novusDetail(message);'), "novus dispatch");
// 24. Rooms are synced for Koenigsegg end to end: frame, community gate, server gate.
assert.ok(app.includes("<KoenigseggRoom"), "room player mounts KoenigseggRoom");
assert.match(read("src/Community.jsx"), /const isSynced =[^\n]*isKoenigsegg/, "community counts koenigsegg synced");
assert.ok(read("server/index.mjs").includes('"pagani", "koenigsegg"'), "server lets koenigsegg publish telemetry");
assert.ok(read("src/Community.jsx").includes("McLaren, Porsche, Pagani or Koenigsegg · synchronized"), "watch2gether explainer names koenigsegg synced");
assert.match(read("src/Community.jsx"), /On McLaren and Koenigsegg the host/, "explainer groups koenigsegg with mclaren catch-up");
// 25. Catch-up reloads at the host's second via time=, and the frame publishes host telemetry.
assert.ok(app.includes("`&time=${resume.at}`"), "catch-up reloads with time=");
assert.ok(frameBody.includes("roomSelection") && frameBody.includes("publishTelemetry"), "host telemetry published from frame beats");

console.log("koenigsegg-vidcloud: 25/25 checks passed");
