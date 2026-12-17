// Best-guess progress for the Hennessey embed. Its message format is unknown, so this accepts the
// common shapes and proves that only the embed's own frame and origin can move the bar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { progressFromMessage } from "../src/watch-progress.js";

const ORIGIN = "https://anime.playapi.cyou";
const frameWindow = { name: "embed" };
const frame = { contentWindow: frameWindow };
const from = (data, { source = frameWindow, origin = ORIGIN } = {}) => ({ data, source, origin });
const read = (event, f = frame, o = ORIGIN) => progressFromMessage(event, f, o, "playapi");

const cases = [
  ["a flat timeupdate with time and duration gives the fraction", () => {
    assert.equal(read(from({ type: "timeupdate", currentTime: 300, duration: 1200 })), 0.25);
  }],
  ["the common envelope with a data object is read", () => {
    assert.equal(read(from({ event: "timeupdate", data: { currentTime: 600, duration: 1200 } })), 0.5);
  }],
  ["a JSON string is read the same as an object", () => {
    assert.equal(read(from(JSON.stringify({ event: "timeupdate", currentTime: 120, duration: 240 }))), 0.5);
  }],
  ["a message from another origin is ignored", () => {
    assert.equal(read(from({ type: "timeupdate", currentTime: 300, duration: 1200 }, { origin: "https://evil.example" })), null);
  }],
  ["a message from a window other than the embed is ignored", () => {
    assert.equal(read(from({ type: "timeupdate", currentTime: 300, duration: 1200 }, { source: { name: "other" } })), null);
  }],
  ["nonsense values never move the bar", () => {
    assert.equal(read(from({ type: "timeupdate", currentTime: NaN, duration: 1200 })), null);
    assert.equal(read(from({ type: "timeupdate", currentTime: 10, duration: 0 })), null);
    assert.equal(read(from({ type: "timeupdate", currentTime: 10, duration: 1e9 })), null);
    assert.equal(read(from("not json")), null);
  }],
  ["a fraction never passes 1", () => {
    assert.equal(read(from({ type: "timeupdate", currentTime: 2000, duration: 1200 })), 1);
  }],
  ["the other protocols are unchanged", () => {
    const event = from({ type: "timeupdate", currentTime: 300, duration: 1200 });
    assert.equal(progressFromMessage(event, frame, ORIGIN, "anigato"), 0.25);
    assert.equal(progressFromMessage(event, frame, ORIGIN, "aniembed"), null);
  }],
  ["the Hennessey provider uses this protocol", () => {
    const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    assert.match(app, /hennessey: \{ label: "Hennessey".*progress: "playapi" \}/);
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); }
  catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
