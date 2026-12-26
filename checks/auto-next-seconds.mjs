// Autoplay next episode counts seconds from the end, not percentages:
// 99% is the last 2 seconds, 98% the last 3, 97% the last 4, and so on.
// Players that never report a duration still cross by percentage.
import assert from "node:assert/strict";
import {
  autoNextSecondsLeft, crossedAutoNextSeconds, crossedAutoNext, autoNextThreshold,
} from "../src/watch-progress.js";

const cases = [
  ["99% means the last 2 seconds", () => assert.equal(autoNextSecondsLeft(0.99), 2)],
  ["98% means the last 3 seconds", () => assert.equal(autoNextSecondsLeft(0.98), 3)],
  ["97% means the last 4 seconds", () => assert.equal(autoNextSecondsLeft(0.97), 4)],
  ["the pattern continues down the choices", () => {
    assert.equal(autoNextSecondsLeft(0.95), 6);
    assert.equal(autoNextSecondsLeft(0.90), 11);
    assert.equal(autoNextSecondsLeft(0.85), 16);
    assert.equal(autoNextSecondsLeft(0.80), 21);
  }],
  ["crossing into the final seconds fires", () => {
    assert.equal(crossedAutoNextSeconds(10, 2, 0.99), true);
    assert.equal(crossedAutoNextSeconds(3.1, 3, 0.98), true);
    assert.equal(crossedAutoNextSeconds(30, 0.5, 0.98), true);
  }],
  ["still outside the final seconds does not fire", () => {
    assert.equal(crossedAutoNextSeconds(10, 3, 0.99), false);
    assert.equal(crossedAutoNextSeconds(4, 3.5, 0.98), false);
  }],
  ["already inside the final seconds does not fire again on open", () => {
    assert.equal(crossedAutoNextSeconds(3, 3, 0.98), false);
    assert.equal(crossedAutoNextSeconds(2, 1, 0.99), false);
    assert.equal(crossedAutoNextSeconds(1, 0, 0.99), false);
  }],
  ["missing numbers never cross", () => {
    assert.equal(crossedAutoNextSeconds(null, 1, 0.99), false);
    assert.equal(crossedAutoNextSeconds(5, undefined, 0.99), false);
    assert.equal(crossedAutoNextSeconds("5", 1, 0.99), false);
  }],
  ["the percentage fallback is unchanged for duration-less players", () => {
    assert.equal(crossedAutoNext(0.9, 0.99, 0.98), true);
    assert.equal(crossedAutoNext(0.99, 0.995, 0.98), false);
  }],
  ["saved thresholds are still clamped to the safe range", () => {
    assert.equal(autoNextThreshold(0.1), 0.5);
    assert.equal(autoNextThreshold(2), 0.995);
    assert.equal(autoNextThreshold("nope"), 0.98);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
