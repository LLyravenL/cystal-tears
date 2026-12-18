// Bugatti room: the position reader and the wiring of the synced room player.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vidstuckPosition } from "../src/watch-progress.js";

const from = (data, origin = "https://vidstuck.cc") => ({ origin, data });
const real = JSON.stringify({ type: "VIDEO_PROGRESS", payload: { currentTime: 773.3, duration: 1450.1, season: 1, episode: 1 } });
const cases = [
  ["reads the real VIDEO_PROGRESS payload", () => assert.deepEqual(vidstuckPosition(from(real)), { time: 773.3, duration: 1450.1 })],
  ["reads the documented shape", () => assert.deepEqual(vidstuckPosition(from(JSON.stringify({ type: "tv", timestamp: 300, duration: 1200 }))), { time: 300, duration: 1200 })],
  ["ignores another origin", () => assert.equal(vidstuckPosition(from(real, "https://evil.example")), null)],
  ["ignores text that is not JSON", () => assert.equal(vidstuckPosition(from("hello")), null)],
  ["ignores a message without a duration", () => assert.equal(vidstuckPosition(from(JSON.stringify({ type: "VIDEO_PROGRESS", payload: { currentTime: 5 } }))), null)],
  ["ignores a negative position", () => assert.equal(vidstuckPosition(from(JSON.stringify({ type: "VIDEO_PROGRESS", payload: { currentTime: -1, duration: 100 } }))), null)],
  ["the room is wired into the room player for Bugatti", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.ok(app.includes("else if (p.bugatti) return <BugattiRoom"));
    assert.ok(app.includes("import BugattiRoom from './BugattiRoom.jsx';"));
  }],
  ["the room sends play, pause and seek only through the room's telemetry", () => {
    const room = readFileSync(new URL("../src/BugattiRoom.jsx", import.meta.url), "utf8");
    assert.ok(room.includes("publish(hostTime.current, false, true)"));
    assert.ok(room.includes("&progress=") || room.includes('progress=${start}'));
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
