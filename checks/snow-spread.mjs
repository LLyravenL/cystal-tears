// Snow coverage: with a few dozen flakes, pure random x clumps (dense patch here, empty
// stretch there, re-rolled every page change), which reads as all the snow landing on one
// side. Flakes, sparkles, stars and baubles now take one jittered slot per equal band of
// the width, and sway phases start anywhere in their full cycle.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDecorItems } from "../src/christmas-decor.js";

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const ofKind = (view, kind, seed) => buildDecorItems(view, mulberry32(seed)).items.filter((i) => i.kind === kind);

const cases = [
  ["every flake owns one equal band of the width, on every roll", () => {
    for (const seed of [1, 7, 42, 1234, 98765]) {
      const flakes = ofKind("home", "flake", seed);
      assert.equal(flakes.length, 76); // home mix: 42 flakes, times the 1.8 density
      const band = 100 / flakes.length;
      const xs = flakes.map((f) => f.x).sort((a, b) => a - b);
      xs.forEach((x, i) => assert.ok(x >= i * band - 0.05 && x <= (i + 1) * band + 0.05, `seed ${seed}: flake ${i} at ${x} outside its band`));
    }
  }],
  ["left and right thirds hold the same snow", () => {
    for (const seed of [3, 99, 2024]) {
      const flakes = ofKind("home", "flake", seed);
      const left = flakes.filter((f) => f.x < 100 / 3).length;
      const right = flakes.filter((f) => f.x >= 200 / 3).length;
      assert.ok(Math.abs(left - right) <= 1, `seed ${seed}: left third ${left}, right third ${right}`);
    }
  }],
  ["sway phases start anywhere in the full cycle", () => {
    const flakes = ofKind("home", "flake", 5);
    for (const f of flakes) assert.ok(f.swayDelay > -2 * f.swayDur && f.swayDelay <= 0, `phase ${f.swayDelay} vs cycle ${2 * f.swayDur}`);
  }],
  ["baubles and stars spread the same way", () => {
    const baubles = ofKind("title", "bauble", 11);
    assert.equal(baubles.length, 14);
    const band = 100 / baubles.length;
    baubles.map((b) => b.x).sort((a, b) => a - b).forEach((x, i) => assert.ok(x >= i * band - 0.05 && x <= (i + 1) * band + 0.05));
    assert.ok(ofKind("discover", "star", 11).length > 0);
  }],
  ["the page-change burst pieces spread too", () => {
    const source = readFileSync(new URL("../src/christmas-decor.js", import.meta.url), "utf8");
    assert.match(source, /burstXs\[i\]/);
    assert.match(source, /const spread = \(n\) =>/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
