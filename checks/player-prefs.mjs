// Checks for src/player-prefs.js. No network.
import assert from "node:assert/strict";
import { readSkipOpEd, writeSkipOpEd, withSkipSetting, supportsSkipSetting, SKIP_OP_ED_KEY } from "../src/player-prefs.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
};

const cases = [
  ["skip is on when the viewer has never chosen", () => {
    assert.equal(readSkipOpEd(memory()), true);
    assert.equal(readSkipOpEd(null), true);
  }],
  ["a turned-off choice is remembered across visits", () => {
    const store = memory();
    writeSkipOpEd(store, false);
    assert.equal(store._m.get(SKIP_OP_ED_KEY), "false");
    assert.equal(readSkipOpEd(store), false);
    writeSkipOpEd(store, true);
    assert.equal(readSkipOpEd(store), true);
  }],
  ["broken stored values fall back to on", () => {
    const store = memory();
    store.setItem(SKIP_OP_ED_KEY, "{not json");
    assert.equal(readSkipOpEd(store), true);
  }],
  ["storage that throws is treated as on, and writes do not throw", () => {
    const broken = { getItem() { throw Error("denied"); }, setItem() { throw Error("denied"); } };
    assert.equal(readSkipOpEd(broken), true);
    assert.doesNotThrow(() => writeSkipOpEd(broken, false));
  }],
  ["Koenigsegg and Hennessey get their documented parameters", () => {
    assert.equal(withSkipSetting("koenigsegg", "https://anixo.buzz/embed/ani/1/2/sub?player=custom", false), "https://anixo.buzz/embed/ani/1/2/sub?player=custom&autoSkipIntro=0&autoSkipOutro=0");
    assert.equal(withSkipSetting("hennessey", "https://x.test/embed/ani/1/2/sub?server=flow", true), "https://x.test/embed/ani/1/2/sub?server=flow&autoskipIntro=1&autoskipOutro=1");
  }],
  ["other servers keep their URL unchanged", () => {
    const url = "https://anilink.cc/watch/1/2?variant=sub";
    assert.equal(withSkipSetting("mclaren", url, false), url);
    assert.equal(supportsSkipSetting("mclaren"), false);
    assert.equal(withSkipSetting("koenigsegg", "", false), "");
  }],
];

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log("ok   -", name);
  } catch (e) {
    failed++;
    console.log("FAIL -", name, "\n     ", e.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
