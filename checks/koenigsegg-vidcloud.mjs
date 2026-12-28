// Koenigsegg frames the VidCloud embed (vidcloud.sbs): AniList-ID route with
// track + AniSkip, app-owned auto-next (autoNext=0), resume via the documented
// start= second. No sandbox attribute: VidCloud's anti-leech blocks sandboxed
// playback and the player ships without third-party redirects. The previous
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
// 5. No sandbox field (provider anti-leech blocks sandboxed playback).
assert.ok(!entry.includes("sandbox:"), "no sandbox on koenigsegg entry");
// 6. Previous source fully out of the entry.
assert.ok(!entry.includes("anixo.buzz"), "no anixo.buzz in koenigsegg entry");
// 7. Anixo progress protocol removed from the entry.
assert.ok(!entry.includes('progress: "anixo"'), "anixo progress protocol removed");
// 8. Resume rides the documented start= second like the other start-param servers.
assert.ok(app.includes('provider === "koenigsegg") src += `&start=${resumeAt}`'), "koenigsegg start= resume branch");
// 9. The straight2u experiment is fully removed (no resolver file left behind).
assert.equal(existsSync(new URL("../server/straight2u.mjs", import.meta.url)), false, "straight2u.mjs removed");
// 10. No straight2u route registration remains in the server.
assert.ok(!read("server/index.mjs").includes("installStraight2u"), "no straight2u registration");
// 11. Revert path intact: the previous builder still exists and is exported.
assert.ok(read("src/anixo-sync.js").includes("export function anixoUrl"), "anixoUrl retained");
// 12. Rooms no longer claim host-synced playback for Koenigsegg in this swap.
assert.ok(!read("src/Community.jsx").includes("SYNCHRONIZED KOENIGSEGG"), "badge corrected");

console.log("koenigsegg-vidcloud: 12/12 checks passed");
