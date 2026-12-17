// Ferrari progress: only the embed's own vidrift:progress messages move the episode bar.
import assert from "node:assert/strict";
import { progressFromMessage } from "../src/watch-progress.js";

const ok = { origin: "https://embed.vidrift.net", data: { type: "vidrift:progress", currentTime: 300, duration: 1200, tmdbId: 1429, season: 1, episode: 1 } };
const cases = [
  ["reads currentTime over duration", () => assert.equal(progressFromMessage(ok, null, "", "vidrift"), 0.25)],
  ["accepts the JSON string form", () => assert.equal(progressFromMessage({ ...ok, data: JSON.stringify(ok.data) }, null, "", "vidrift"), 0.25)],
  ["ignores another origin", () => assert.equal(progressFromMessage({ ...ok, origin: "https://evil.example" }, null, "", "vidrift"), null)],
  ["ignores other message types", () => assert.equal(progressFromMessage({ ...ok, data: { type: "vidrift:paused", currentTime: 300 } }, null, "", "vidrift"), null)],
  ["bad numbers never move the bar", () => assert.equal(progressFromMessage({ ...ok, data: { type: "vidrift:progress", currentTime: NaN, duration: 1200 } }, null, "", "vidrift"), null)],
  ["the other protocols are unchanged", () => assert.equal(progressFromMessage(ok, null, "", "anigato"), null)],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
