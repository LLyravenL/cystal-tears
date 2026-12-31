// Koenigsegg frames NovusCloud's embed (hd-3 server) by AniList id: sub/dub are path
// segments, k=1 marks the embed, and its TIME_UPDATE bridge beats feed the episode bars
// through the "novus" progress protocol. The player refuses sandboxed iframes (its docs
// say so), so there is no sandbox and no probe: KoenigseggFrame's full-surface click
// guard forwards play/pause/seek with the documented JSON {cmd} bridge commands (the
// legacy anixo object shape rides along for the revert path) and self-disables only when
// a live player ignores them. Rooms are manual catch-up synced (KoenigseggRoom): the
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
// 4. Intro/outro skipping on (the documented replacements for autoSkip).
assert.ok(sync.includes("skipIntro=1") && sync.includes("skipOutro=1"), "skipIntro/skipOutro on");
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
// 13. The guard frame exists and wraps the player iframe.
const guardAt = app.indexOf("function KoenigseggFrame");
assert.ok(guardAt > 0, "KoenigseggFrame defined");
const guardBody = app.slice(guardAt, app.indexOf("\nfunction ", guardAt + 10));
assert.ok(guardBody.includes("<iframe"), "guard wraps an iframe");
// 14. The guard is mounted for Koenigsegg in the watch player.
assert.ok(app.includes('<KoenigseggFrame key={`${playerId}-${episode}-${provider}-${variant}`}'), "watch player uses the guard");
// 15. Surface clicks toggle playback through both command shapes: the legacy anixo object
// and NovusCloud's documented JSON {cmd} string.
assert.ok(guardBody.includes("[{ command }, novusCommandPayload(command)]"), "dual-format toggle commands");
assert.ok(guardBody.includes('const command = base ? "pause" : "play"'), "toggle picks play/pause from player state");
// 16. The guard gives the surface back only when a player that has already proven it answers
// beats ignores a command (play acked by ticks, pause acked by ticks stopping) — a click
// during loading must not strip the guard for the episode.
assert.ok(guardBody.includes("GUARD_ACK_MS") && guardBody.includes("aliveRef.current") && guardBody.includes("setGuarding(false)"), "guard self-disables only after live player ignores command");
// 17. No hint pill over the video.
assert.ok(!guardBody.includes("koenigsegg-guard-hint") && !app.includes("pop-up clicks are blocked"), "hint pill removed");
// 18. No overlay fullscreen button on the frame; fullscreen is the below-player button the
// watch page already shows for Ferrari/Porsche, now including Koenigsegg (both layouts).
assert.ok(!guardBody.includes("koenigsegg-fs") && !guardBody.includes("toggleFullscreen"), "no overlay fullscreen button");
assert.equal(app.split('p.ferrari || p.porsche || provider === "koenigsegg"').length - 1, 2, "below-player fullscreen includes koenigsegg");
// 19. No sandbox and no probe: the player refuses sandboxed iframes, so the frame mounts
// plain and the guard is the whole popup defence.
assert.ok(!app.includes("GUARD_SANDBOX") && !app.includes("ct-koenigsegg-sandbox"), "sandbox probe fully removed");
assert.ok(!guardBody.includes("sandbox="), "frame carries no sandbox attribute");
// 20. The guard always covers the control strip too — those clicks are the pop-under source.
assert.ok(guardBody.includes("koenigsegg-guard-full"), "guard covers the strip");
assert.ok(read("src/App.css").includes(".koenigsegg-guard-full"), "full guard CSS present");
// 21. The clock is NovusCloud's TIME_UPDATE beats, read through the novus-sync reader.
assert.ok(guardBody.includes("TIME_UPDATE") && guardBody.includes("readNovusMessage(event, frameRef.current, GUARD_ORIGINS)"), "TIME_UPDATE clock");
// 22. Seeking stays available through the full guard in both command shapes.
assert.ok(guardBody.includes('{ command: "seek", time: target }'), "legacy seek command sent");
assert.ok(guardBody.includes('novusCommandPayload("seek", { time: target })'), "novus seek command sent");
// 23. The progress reader recognises the novus envelope from its own origin.
const wp = read("src/watch-progress.js");
assert.ok(wp.includes("NOVUS_HOSTS") && wp.includes('"TIME_UPDATE"'), "novus envelope + origins");
assert.ok(wp.includes('if (protocol === "novus") return novusDetail(message);'), "novus dispatch");
// 24. Rooms are synced for Koenigsegg end to end: frame, community gate, server gate.
assert.ok(app.includes("<KoenigseggRoom"), "room player mounts KoenigseggRoom");
assert.match(read("src/Community.jsx"), /const isSynced =[^\n]*isKoenigsegg/, "community counts koenigsegg synced");
assert.ok(read("server/index.mjs").includes('"pagani", "koenigsegg"'), "server lets koenigsegg publish telemetry");
// 25. Catch-up reloads at the host's second via time=, and the frame publishes host telemetry.
assert.ok(app.includes("`&time=${resume.at}`"), "catch-up reloads with time=");
assert.ok(guardBody.includes("roomSelection") && guardBody.includes("publishTelemetry"), "host telemetry published from frame beats");

console.log("koenigsegg-vidcloud: 25/25 checks passed");
