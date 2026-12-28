// Koenigsegg frames the VidCloud embed (vidcloud.sbs): AniList-ID route with
// track + AniSkip, app-owned auto-next (autoNext=0), resume via the documented
// start= second plus the anixo seek command. The route serves the same player
// as the previous source, so the anixo progress protocol feeds the episode
// bars again. No sandbox attribute: this player family refuses sandboxed
// frames outright, so click pop-ups are handled by KoenigseggFrame's
// surface click guard (play/pause forwarded by postMessage, self-disabling
// if the player ignores commands) instead of a sandbox. The previous
// source's builder remains in src/anixo-sync.js for a one-line revert.
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const entry = app.match(/koenigsegg:\s*\{.*$/m)?.[0] || "";

// 1. Entry exists and points at the VidCloud AniList embed route.
assert.ok(entry.includes("https://vidcloud.sbs/embed/ani/"), "koenigsegg uses vidcloud AniList route");
// 2. Sub/dub track pass-through preserved.
assert.ok(entry.includes("track="), "track param present");
// 3. AniSkip on.
assert.ok(entry.includes("autoSkip=1"), "autoSkip=1");
// 4. Provider auto-next off — the app owns episode advancement.
assert.ok(entry.includes("autoNext=0"), "autoNext=0");
// 5. No sandbox field (this player family refuses sandboxed frames).
assert.ok(!entry.includes("sandbox:"), "no sandbox on koenigsegg entry");
// 6. Previous source's host fully out of the entry URL.
assert.ok(!entry.includes("anixo.buzz"), "no anixo.buzz in koenigsegg entry");
// 7. The anixo progress protocol feeds the episode bars again (same player underneath).
assert.ok(entry.includes('progress: "anixo"'), "anixo progress protocol restored");
// 8. Resume rides the documented start= second like the other start-param servers.
assert.ok(app.includes('provider === "koenigsegg") src += `&start=${resumeAt}`'), "koenigsegg start= resume branch");
// 9. The straight2u experiment is fully removed (no resolver file left behind).
assert.equal(existsSync(new URL("../server/straight2u.mjs", import.meta.url)), false, "straight2u.mjs removed");
// 10. No straight2u route registration remains in the server.
assert.ok(!read("server/index.mjs").includes("installStraight2u"), "no straight2u registration");
// 11. The protocol helpers the guard and the progress feed rely on are exported.
const sync = read("src/anixo-sync.js");
assert.ok(sync.includes("export function anixoUrl"), "anixoUrl retained");
assert.ok(sync.includes("export function readAnixoMessage"), "readAnixoMessage retained");
// 12. Rooms claim host-synced playback for Koenigsegg again now that its clock reports.
assert.ok(read("src/Community.jsx").includes("SYNCHRONIZED KOENIGSEGG"), "badge restored");
// 13. The click-guard frame exists and its own iframe carries no sandbox either.
const guardAt = app.indexOf("function KoenigseggFrame");
assert.ok(guardAt > 0, "KoenigseggFrame defined");
const guardBody = app.slice(guardAt, app.indexOf("\nfunction ", guardAt + 10));
assert.ok(!guardBody.includes("sandbox="), "guarded iframe stays unsandboxed");
// 14. The guard is mounted for Koenigsegg in the watch player.
assert.ok(app.includes('<KoenigseggFrame key={`${playerId}-${episode}-${provider}-${variant}`}'), "watch player uses the guard");
// 15. Surface clicks toggle playback through the player's postMessage commands.
assert.ok(guardBody.includes('.postMessage({ command }, origin)'), "play/pause commands posted");
assert.ok(guardBody.includes('const command = base ? "pause" : "play"'), "toggle picks play/pause from player state");
// 16. The guard gives the surface back only when a player that has already proven it answers
// beats ignores a command — a click during loading must not strip the guard for the episode.
assert.ok(guardBody.includes("GUARD_ACK_MS") && guardBody.includes("if (aliveRef.current) setGuarding(false)"), "guard self-disables only after live player ignores command");
// 17. No hint pill over the video.
assert.ok(!guardBody.includes("koenigsegg-guard-hint") && !app.includes("pop-up clicks are blocked"), "hint pill removed");
// 18. Our own fullscreen button (the player's sits in the click-through strip): it fullscreens
// the whole player box like the Ferrari/Porsche button does.
assert.ok(guardBody.includes("koenigsegg-fs") && guardBody.includes("enterFullscreen(rootRef.current"), "own fullscreen button");

console.log("koenigsegg-vidcloud: 18/18 checks passed");
