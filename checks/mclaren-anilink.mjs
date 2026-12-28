// McLaren frames AniLink again (the AniKino AA trial did not work out): the anilink.cc
// watch route by AniList id, its anilink-player progress beats feeding the episode bars,
// resume through AniLink's `start=` second, and rooms through AniLinkRoom's manual
// catch-up (host telemetry out, guest reloads at the host position). No AniKino code
// remains in the tree.
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const entry = app.match(/mclaren:\s*\{.*$/m)?.[0] || "";

// 1. Entry points at AniLink's watch route, keyed by AniList id.
assert.ok(entry.includes("https://anilink.cc/watch/${id}/${ep}"), "mclaren uses anilink watch route");
// 2. Sub/dub pass-through preserved.
assert.ok(entry.includes("variant=") && entry.includes('"dub"') && entry.includes('"sub"'), "variant param");
// 3. Autoplay on, provider auto-next off: the app owns advancement.
assert.ok(entry.includes("autoplay=1") && entry.includes("autonext=false"), "autoplay=1 & autonext=false");
// 4. The anilink progress protocol feeds the episode bars.
assert.ok(entry.includes('progress: "anilink"'), "anilink progress protocol");
// 5. No AniKino remnants in the app shell.
assert.ok(!app.includes("anikino.net") && !app.includes("AniKino"), "no anikino in App.jsx");
// 6. Resume rides AniLink's start= second; the AniKino startAt= branch for mclaren is gone.
assert.ok(app.includes('provider === "mclaren") src += `&start=${resumeAt}`'), "mclaren start= resume branch");
assert.ok(!app.includes('provider === "mclaren") src += `&startAt=${resumeAt}`'), "no mclaren startAt branch");
// 7. The progress reader: AniLink's envelope is recognised and dispatched, AniKino's is gone.
const wp = read("src/watch-progress.js");
assert.ok(wp.includes('startsWith("anilink-player:")'), "anilink envelope check");
assert.ok(wp.includes('if (protocol === "anilink") return anilinkDetail(message);'), "anilink dispatch");
assert.ok(!wp.includes("anikinoDetail"), "anikino protocol removed");
// 8. Rooms: McLaren mounts AniLinkRoom again.
assert.match(app, /if \(!special && provider === "mclaren"\)[\s\S]*?return <AniLinkRoom/, "mclaren room uses AniLinkRoom");
assert.ok(!app.includes("<AniKinoRoom"), "AniKinoRoom no longer mounted");
// 9. AniLinkRoom: AniLink src, origin gate, host telemetry, catch-up reloads with start=.
const room = read("src/AniLinkRoom.jsx");
assert.ok(room.includes("https://anilink.cc/watch/${selection.animeId}/${selection.episode}"), "room anilink src");
assert.ok(room.includes('event.origin !== "https://anilink.cc"'), "room origin gate");
assert.ok(room.includes("&start=${resume.at}"), "catch-up reloads with start=");
assert.ok(room.includes("playing: last.current.playing"), "host publishes playing state");
// 10. Room semantics: McLaren still counts as catch-up synced, and the server still lets
// it publish telemetry.
assert.ok(read("src/Community.jsx").includes("SYNCHRONIZED MCLAREN"), "mclaren catch-up badge retained");
assert.ok(read("server/index.mjs").includes('"mclaren", "porsche", "pagani"'), "server synced providers unchanged");
// 11. The AniKino trial's files are gone.
assert.ok(!existsSync(new URL("../src/AniKinoRoom.jsx", import.meta.url)), "AniKinoRoom removed");
assert.ok(!existsSync(new URL("../checks/anikino-mclaren.mjs", import.meta.url)), "anikino check removed");

console.log("mclaren-anilink: 17/17 checks passed");
