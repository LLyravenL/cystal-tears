import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anixoGuestCommands, anixoHostTarget, anixoPlayerEvent } from "../src/anixo-room-sync.js";

const frame = { contentWindow: {} };
const playMessage = { origin: "https://anixo.buzz", source: frame.contentWindow, data: { type: "aniembed:play", currentTime: 32.5 } };
assert.deepEqual(anixoPlayerEvent(playMessage, frame, "https://anixo.buzz"), { type: "play", time: 32.5 });
assert.deepEqual(anixoPlayerEvent({ ...playMessage, data: { type: "aniembed:ended" } }, frame, "https://anixo.buzz"), { type: "ended" });
assert.equal(anixoPlayerEvent({ ...playMessage, origin: "https://wrong.example" }, frame, "https://anixo.buzz"), null);
assert.equal(anixoPlayerEvent({ ...playMessage, source: {} }, frame, "https://anixo.buzz"), null);
assert.equal(anixoPlayerEvent({ ...playMessage, data: { type: "aniembed:play", currentTime: -1 } }, frame, "https://anixo.buzz"), null);
assert.equal(anixoHostTarget({ time: 10, playing: true, updatedAt: 1000 }, 3000), 12);
assert.deepEqual(anixoGuestCommands(12), [
  { type: "aniembed:seek", currentTime: 12 },
  { type: "aniembed:play", currentTime: 12 },
]);
assert.deepEqual(anixoGuestCommands(Infinity), []);

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
assert.match(app, /provider === "koenigsegg"\)[\s\S]*?return <AnixoRoom/, "Koenigsegg uses the Anixo room adapter");
assert.match(community, /onEpisodeEnded:[\s\S]*?selection\.episode \+ 1/, "a host ended event advances the shared room episode");
assert.match(community, /selection\.provider === "koenigsegg"[\s\S]*?ANIXO · BEST EFFORT/, "the room labels Anixo as best effort");
assert.match(server, /\["mclaren", "koenigsegg"\]\.includes\(sel\.provider\)/, "the room relays Anixo host telemetry");
console.log("PASS: guarded Anixo host events, timestamp telemetry, guest command attempt, and episode advance");
