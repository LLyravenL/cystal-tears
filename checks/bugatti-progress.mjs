// Bugatti progress: only the vidstuck player's JSON messages from its own origin move the episode bar.
import assert from "node:assert/strict";
import { progressFromMessage } from "../src/watch-progress.js";

const text = JSON.stringify({ id: 54390, type: "tv", progress: 25, timestamp: 300, duration: 1200, season: 1, episode: 1 });
const ok = { origin: "https://vidstuck.cc", data: text };
const cases = [
  ["reads timestamp over duration from the JSON text", () => assert.equal(progressFromMessage(ok, null, "", "vidstuck"), 0.25)],
  ["accepts an object as well as text", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.parse(text) }, null, "", "vidstuck"), 0.25)],
  ["accepts the documented shape from any origin", () => assert.equal(progressFromMessage({ ...ok, origin: "https://other-host.example" }, null, "", "vidstuck"), 0.25)],
  ["ignores messages without a content type", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ timestamp: 300, duration: 1200 }) }, null, "", "vidstuck"), null)],
  ["ignores text that is not JSON", () => assert.equal(progressFromMessage({ ...ok, data: "hello" }, null, "", "vidstuck"), null)],
  ["bad numbers never move the bar", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ timestamp: NaN, duration: 1200 }) }, null, "", "vidstuck"), null)],
  ["falls back to the documented percentage when time fields are missing", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ type: "movie", progress: 40 }) }, null, "", "vidstuck"), 0.4)],
  ["rejects an out-of-range percentage", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ type: "movie", progress: 250 }) }, null, "", "vidstuck"), null)],
  ["reads the VIDEO_PROGRESS message the player really sends", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ type: "VIDEO_PROGRESS", payload: { currentTime: 773.336115, duration: 1450.109229, tmdbId: 26201, media_type: "tv", season: 1, episode: 1 } }) }, null, "", "vidstuck"), 773.336115 / 1450.109229)],
  ["VIDEO_PROGRESS with no duration does not move the bar", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ type: "VIDEO_PROGRESS", payload: { currentTime: 5 } }) }, null, "", "vidstuck"), null)],
  ["the other protocols are unchanged", () => assert.equal(progressFromMessage(ok, null, "", "vidrift"), null)],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
