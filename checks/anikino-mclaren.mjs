// McLaren frames AniKino's anime embed (AA backend) by AniList id: the documented
// postMessage timeupdate beats feed the episode progress bars, resume rides the documented
// startAt= second, and rooms keep manual catch-up sync through AniKinoRoom (the player
// publishes events but accepts no commands). The AniLink-era pieces stay in the tree
// (src/AniLinkRoom.jsx, the anilink progress reader) so restoring anilink.cc is a revert
// of the entry, the progress protocol, the resume branch and the room component choice.
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const entry = app.match(/mclaren:\s*\{.*$/m)?.[0] || "";

// 1. Entry points at AniKino's anime embed route, keyed by AniList id.
assert.ok(entry.includes("https://anikino.net/embed/anime/anilist-"), "mclaren uses anikino anilist embed route");
// 2. The AA backend is the one being tried.
assert.ok(entry.includes("server=aa"), "anikino AA backend");
// 3. Sub/dub pass-through preserved.
assert.ok(entry.includes("audio=") && entry.includes('"dub"') && entry.includes('"sub"'), "audio track param");
// 4. Autoplay on (muted-retry fallback is the player's own), provider auto-next off: the app owns advancement.
assert.ok(entry.includes("autoplay=1"), "autoplay=1");
assert.ok(entry.includes("autonext=0"), "autonext=0");
// 5. The anikino progress protocol feeds the episode bars.
assert.ok(entry.includes('progress: "anikino"'), "anikino progress protocol");
// 6. The old backend is out of the entry URL itself (it survives only in the revert comment).
assert.ok(!entry.includes("anilink.cc"), "no anilink.cc in mclaren entry");
// 7. Resume rides AniKino's documented startAt= second; the old anilink start= branch is gone.
assert.ok(app.includes('provider === "mclaren") src += `&startAt=${resumeAt}`'), "mclaren startAt resume branch");
assert.ok(!app.includes('provider === "mclaren") src += `&start=${resumeAt}`'), "old start= branch removed");
// 8. The progress reader: documented envelope, its own origins, dispatched in the message reader.
const wp = read("src/watch-progress.js");
assert.ok(wp.includes('message.source !== "anikino-embed"'), "anikino envelope check");
assert.ok(wp.includes('["https://anikino.net", "https://www.anikino.net"]'), "anikino origin allowlist");
assert.ok(wp.includes('if (protocol === "anikino") return anikinoDetail(message);'), "anikino dispatch");
// 9. Rooms: McLaren now mounts AniKinoRoom (manual catch-up), not AniLinkRoom.
assert.match(app, /if \(!special && provider === "mclaren"\)[\s\S]*?return <AniKinoRoom/, "mclaren room uses AniKinoRoom");
assert.ok(!app.includes("<AniLinkRoom"), "AniLinkRoom no longer mounted");
// 10. AniKinoRoom: documented event envelope in, host telemetry out, catch-up reloads with startAt.
const room = read("src/AniKinoRoom.jsx");
assert.ok(room.includes('e.source !== "anikino-embed"'), "room listener envelope");
assert.ok(room.includes("&startAt=${resume.at}"), "catch-up reloads with startAt");
assert.ok(room.includes("playing: last.current.playing"), "host publishes playing state");
// 11. Revert path intact: the AniLink room component and backend URL are still in the tree.
assert.ok(existsSync(new URL("../src/AniLinkRoom.jsx", import.meta.url)), "AniLinkRoom retained");
assert.ok(read("src/AniLinkRoom.jsx").includes("https://anilink.cc/watch/"), "anilink room src retained");
assert.ok(app.includes("https://anilink.cc/watch/"), "revert URL documented in App.jsx");
// 12. Room semantics unchanged: McLaren still counts as catch-up synced, and the server
// still lets it publish telemetry (manual catch-up is still sync in this app's terms).
assert.ok(read("src/Community.jsx").includes("SYNCHRONIZED MCLAREN"), "mclaren catch-up badge retained");
assert.ok(read("server/index.mjs").includes('"mclaren", "porsche", "pagani"'), "server synced providers unchanged");

console.log("anikino-mclaren: 16/16 checks passed");
