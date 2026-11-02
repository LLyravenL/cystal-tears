import assert from "node:assert/strict";
import {
  supportsPlayerFullscreen,
  activeFullscreenElement,
  enterElementFullscreen,
  exitElementFullscreen,
} from "../src/player-fullscreen.js";

const specials = {
  1: { type: "youtube", id: "video" },
  2: { type: "list", ids: ["one", "two"] },
  3: { type: "playlist", id: "playlist" },
  4: { type: "bilibili", id: "bilibili" },
};
const providers = ["mclaren", "koenigsegg", "bugatti", "astonmartin", "pagani", "hennessey", "porsche", "ferrari", "unknown"];
const cases = [
  ["only Ferrari is eligible among ordinary anime providers", () => {
    for (const provider of providers) {
      assert.equal(supportsPlayerFullscreen({ type: "anime", animeId: 99, provider }, specials), provider === "ferrari", provider);
    }
  }],
  ["all three YouTube special forms are eligible, regardless of the saved provider", () => {
    for (const provider of providers) for (const animeId of [1, 2, 3]) {
      assert.equal(supportsPlayerFullscreen({ type: "anime", animeId, provider }, specials), true);
    }
  }],
  ["Bilibili never acquires the new control, even with Ferrari selected", () => {
    for (const provider of providers) assert.equal(supportsPlayerFullscreen({ type: "anime", animeId: 4, provider }, specials), false);
  }],
  ["synchronized room YouTube is eligible; empty and unknown selections are not", () => {
    assert.equal(supportsPlayerFullscreen({ type: "youtube", videoId: "dQw4w9WgXcQ" }, specials), true);
    for (const value of [null, undefined, {}, { type: "unknown" }, { type: "anime" }]) {
      assert.equal(supportsPlayerFullscreen(value, specials), false);
    }
    assert.equal(supportsPlayerFullscreen({ type: "anime", animeId: 99, provider: "ferrari" }), true);
    assert.equal(supportsPlayerFullscreen({ type: "anime", animeId: 1, provider: "mclaren" }, null), false);
  }],
  ["native fullscreen keeps the element as the method receiver", async () => {
    const doc = { fullscreenElement: null };
    const element = { ownerDocument: doc, requestFullscreen() {
      assert.equal(this, element);
      doc.fullscreenElement = this;
      return Promise.resolve();
    } };
    assert.equal(await enterElementFullscreen(element), true);
    assert.equal(activeFullscreenElement(doc), element);
    assert.equal(await exitElementFullscreen(element), false); // no exit method
    doc.exitFullscreen = function () { assert.equal(this, doc); this.fullscreenElement = null; return Promise.resolve(); };
    assert.equal(await exitElementFullscreen(element), true);
    assert.equal(activeFullscreenElement(doc), null);
  }],
  ["legacy WebKit methods and undefined returns are supported", async () => {
    const doc = { webkitFullscreenElement: null };
    const element = { ownerDocument: doc, webkitRequestFullscreen() {
      assert.equal(this, element);
      doc.webkitFullscreenElement = this; // old WebKit returns undefined
    } };
    assert.equal(await enterElementFullscreen(element), true);
    doc.webkitExitFullscreen = function () { assert.equal(this, doc); this.webkitFullscreenElement = null; };
    assert.equal(await exitElementFullscreen(element), true);
  }],
  ["older capitalised WebKit full-screen aliases are supported", async () => {
    const doc = { webkitCurrentFullScreenElement: null };
    const element = { ownerDocument: doc, webkitRequestFullScreen() {
      assert.equal(this, element);
      doc.webkitCurrentFullScreenElement = this;
    } };
    assert.equal(await enterElementFullscreen(element), true);
    doc.webkitCancelFullScreen = function () { assert.equal(this, doc); this.webkitCurrentFullScreenElement = null; };
    assert.equal(await exitElementFullscreen(element), true);
    assert.equal(activeFullscreenElement(doc), null);
  }],
  ["missing APIs and permission rejection report failure for the viewport fallback", async () => {
    assert.equal(await enterElementFullscreen(null), false);
    assert.equal(await enterElementFullscreen({ ownerDocument: {} }), false);
    const doc = {};
    const element = { ownerDocument: doc, requestFullscreen: () => Promise.reject(new Error("Permissions policy")) };
    assert.equal(await enterElementFullscreen(element), false);
    element.requestFullscreen = () => { throw new Error("unsupported"); };
    assert.equal(await enterElementFullscreen(element), false);
  }],
  ["exit never touches another element's fullscreen session", async () => {
    let calls = 0;
    const other = {};
    const doc = { fullscreenElement: other, exitFullscreen() { calls++; } };
    const element = { ownerDocument: doc };
    assert.equal(await exitElementFullscreen(element), false);
    assert.equal(calls, 0);
    assert.equal(activeFullscreenElement(doc), other);
    doc.fullscreenElement = element;
    doc.exitFullscreen = () => Promise.reject(new Error("denied"));
    assert.equal(await exitElementFullscreen(element), false);
    assert.equal(activeFullscreenElement(doc), element);
  }],
];

let failed = 0;
for (const [name, test] of cases) {
  try { await test(); console.log("ok   -", name); }
  catch (error) { failed++; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
