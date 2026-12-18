// Bugatti progress: only the vidstuck player's JSON messages from its own origin move the episode bar.
import assert from "node:assert/strict";
import { progressFromMessage } from "../src/watch-progress.js";

const text = JSON.stringify({ id: 54390, type: "progress", progress: 25, timestamp: 300, duration: 1200, season: 1, episode: 1 });
const ok = { origin: "https://vidstuck.cc", data: text };
const cases = [
  ["reads timestamp over duration from the JSON text", () => assert.equal(progressFromMessage(ok, null, "", "vidstuck"), 0.25)],
  ["accepts an object as well as text", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.parse(text) }, null, "", "vidstuck"), 0.25)],
  ["ignores another origin", () => assert.equal(progressFromMessage({ ...ok, origin: "https://evil.example" }, null, "", "vidstuck"), null)],
  ["ignores text that is not JSON", () => assert.equal(progressFromMessage({ ...ok, data: "hello" }, null, "", "vidstuck"), null)],
  ["bad numbers never move the bar", () => assert.equal(progressFromMessage({ origin: "https://vidstuck.cc", data: JSON.stringify({ timestamp: NaN, duration: 1200 }) }, null, "", "vidstuck"), null)],
  ["the other protocols are unchanged", () => assert.equal(progressFromMessage(ok, null, "", "vidrift"), null)],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
