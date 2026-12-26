// Settings arrangement: one Watching home (defaults, history, playback shortcuts),
// no duplicated panels or settings, and panel ids the switch still resolves.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../src/SettingsPage.jsx", import.meta.url), "utf8");
const groupsBlock = page.slice(page.indexOf("const GROUPS"), page.indexOf("const PANELS"));
const count = (text, needle) => text.split(needle).length - 1;

const cases = [
  ["groups run account, watching, then preferences", () => {
    const order = [...groupsBlock.matchAll(/\{ title: "([^"]+)", items:/g)].map((m) => m[1]);
    assert.deepEqual(order, ["Your account", "Watching", "Preferences"]);
  }],
  ["there is only one Watching panel, named Defaults inside the Watching group", () => {
    assert.equal(count(groupsBlock, 'label: "Watching"'), 0);
    assert.match(groupsBlock, /label: "Defaults"/);
    assert.match(groupsBlock, /label: "Playback shortcuts"/);
    assert.match(groupsBlock, /label: "Keyboard shortcuts"/);
  }],
  ["the duplicated Default audio setting is gone; Preferred audio remains once", () => {
    assert.equal(count(page, 'label="Default audio"'), 0);
    assert.equal(count(page, 'label="Preferred audio"'), 1);
    assert.equal(count(page, 'label="Preferred player"'), 1);
  }],
  ["playback shortcuts hold the provider rows and no settings selects", () => {
    const panel = page.slice(page.indexOf('case "shortcuts-watching"'), page.indexOf('case "shortcuts-player"', page.indexOf('case "shortcuts-watching"')));
    const block = panel === "" ? page.slice(page.indexOf('case "shortcuts-watching"'), page.indexOf("default:", page.indexOf('case "shortcuts-watching"'))) : panel;
    assert.match(block, /FULL SCREEN/);
    assert.match(block, /CAPTIONS & AUDIO/);
    assert.match(block, /PLAYBACK SEEK/);
    assert.doesNotMatch(block, /SettingsSelect/);
  }],
  ["the old Player shortcuts panel is merged away, ids still resolve", () => {
    assert.doesNotMatch(groupsBlock, /shortcuts-player/);
    assert.doesNotMatch(page, /case "shortcuts-player"/);
    assert.match(page, /PANELS\[activeId\] \|\| PANELS\.graphics/, "unknown saved panel falls back safely");
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
