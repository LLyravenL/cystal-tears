// Koenigsegg frames the VidCloud embed (vidcloud.sbs): AniList-ID route with
// track + AniSkip, app-owned auto-next (autoNext=0), resume via the documented
// start= second plus the anixo seek command. The route serves the same player
// as the previous source, so the anixo progress protocol feeds the episode
// bars again. This player family is documented to refuse sandboxed frames,
// so the frame mounts sandboxed only under a probe (kept only if a real
// timeupdate beat proves playback works that way) over KoenigseggFrame's
// click guard (play/pause forwarded by postMessage, self-disabling if the
// player ignores commands; full-surface while unsandboxed). The previous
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
// 13. The click-guard frame exists and wraps the player iframe.
const guardAt = app.indexOf("function KoenigseggFrame");
assert.ok(guardAt > 0, "KoenigseggFrame defined");
const guardBody = app.slice(guardAt, app.indexOf("\nfunction ", guardAt + 10));
assert.ok(guardBody.includes("<iframe"), "guard wraps an iframe");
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
// 18. No overlay fullscreen button on the frame; fullscreen is the below-player button the
// watch page already shows for Ferrari/Porsche, now including Koenigsegg (both layouts).
assert.ok(!guardBody.includes("koenigsegg-fs") && !guardBody.includes("toggleFullscreen"), "no overlay fullscreen button");
assert.equal(app.split('p.ferrari || p.porsche || provider === "koenigsegg"').length - 1, 2, "below-player fullscreen includes koenigsegg");
// 19. The sandbox probe: permissive tokens without popups, applied unless the verdict is "off".
assert.ok(app.includes('const GUARD_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock"'), "probe sandbox tokens");
assert.ok(guardBody.includes('sandboxMode === "off" ? undefined : GUARD_SANDBOX'), "sandbox applied while probing/on");
// 20. The probe only settles on proof: a timeupdate beat turns it on, silence or an ignored
// play command turns it off, and the verdict persists across episodes.
assert.ok(guardBody.includes('if (parsed.name === "timeupdate") decideSandbox("on")'), "timeupdate proves sandbox");
assert.ok(guardBody.includes('decideSandbox("off")'), "probe can fail over");
assert.ok(app.includes('localStorage.getItem("ct-koenigsegg-sandbox")'), "verdict persisted");
assert.ok(guardBody.includes('sandboxMode === "off" ? "off" : "sandboxed"'), "probe->on does not remount the playing frame");

// 21. An "off" verdict expires after a day (a slow first load can earn one unfairly) and the
// first frame to settle the probe wins for the page instead of racing instances overwriting it.
assert.ok(app.includes("GUARD_OFF_TTL_MS") && app.includes('raw.startsWith("off:")'), "off verdict expires and re-probes");
assert.ok(app.includes("off:${Date.now()}"), "off verdict stored with timestamp");
assert.ok(guardBody.includes("const settled = sandboxVerdict"), "first settled verdict wins across frames");
// 22. The probe is patient: it re-arms while the player answers beats instead of failing the
// mount on one timer, and a play command gets a generous window to start playback.
assert.ok(guardBody.includes("else arm()"), "probe re-arms while the player answers");
assert.ok(app.includes("const GUARD_CLICK_MS = 10000"), "play-command test window is generous");
// 23. While unsandboxed, the guard covers the player's control strip too — those clicks are
// the remaining pop-under source — instead of leaving the strip exposed.
assert.ok(guardBody.includes("koenigsegg-guard-full"), "unsandboxed guard covers the strip too");
assert.ok(read("src/App.css").includes(".koenigsegg-guard-full"), "full guard CSS present");
// 24. Seeking stays available through the full guard: documented seek commands from
// double-clicks on either side and the arrow keys, clamped to the reported position.
assert.ok(guardBody.includes('{ command: "seek", time: target }'), "guard forwards seek commands");
assert.ok(guardBody.includes("seekBy(e.clientX"), "double-click seeks from the guard");

console.log("koenigsegg-vidcloud: 24/24 checks passed");
