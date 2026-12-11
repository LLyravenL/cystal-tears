import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anigatoCommandMessages, anigatoRoomTarget, anigatoSnapshot } from "../src/anigato-room-sync.js";

assert.deepEqual(anigatoSnapshot({ type: "watching-log", currentTime: 42, duration: 120 }), { time: 42, playing: null });
assert.deepEqual(anigatoSnapshot({ type: "PLAYER_EVENT", data: { event: "timeupdate", currentTime: 42, duration: 120, paused: false } }), { time: 42, playing: true });
assert.deepEqual(anigatoSnapshot(JSON.stringify({ event: "pause", time: 43 })), { time: 43, playing: false });
assert.equal(anigatoSnapshot({ type: "PLAYER_EVENT", data: { event: "timeupdate", currentTime: -1 } }), null);
assert.equal(anigatoSnapshot({ type: "PLAYER_EVENT", data: { event: "timeupdate", currentTime: 90000 } }), null);
assert.deepEqual(anigatoCommandMessages("seek", { time: 12 }).map(message => message.type || message.event), ["PLAYER_COMMAND", "command"]);
assert.equal(anigatoRoomTarget({ time: 10, playing: true, updatedAt: 1000, serverTime: 2000 }, 100, 1100), 12);

const component = readFileSync(new URL("../src/AnigatoRoom.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
assert.match(component, /event\.origin !== origin \|\| event\.source !== frame\.current\?\.contentWindow/, "only messages from the embedded Anigato origin and iframe are used");
assert.match(app, /provider === "astonmartin"\)[\s\S]*?return <AnigatoRoom/, "Aston Martin room playback uses the best-effort adapter");
assert.match(server, /\["mclaren", "astonmartin"\]\.includes\(sel\.provider\)/, "the room server relays host telemetry for Aston Martin too");
assert.match(community, /const roomFullscreenable[^\n]*selection\.provider === "astonmartin"/, "Aston Martin gets the Watch2Gether fullscreen button");
console.log("PASS: Anigato best-effort room bridge and guarded telemetry");
