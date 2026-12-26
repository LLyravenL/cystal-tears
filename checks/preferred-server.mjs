// Two tap-and-stick fixes: the Discover summaries no longer flash the browser's default
// blue tap highlight, and picking a server in the player saves it as the preferred one
// (the same ct-watch-preferences record the Settings choice uses), so it survives reloads
// and new deploys instead of resetting to the default.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const cases = [
  ["summaries and labels get the transparent tap highlight", () => {
    const css = read("../src/App.css");
    assert.match(css, /summary,[\s\S]{0,60}-webkit-tap-highlight-color: transparent/, "summary taps do not flash blue");
    assert.match(css, /label\s*\{[^}]*-webkit-tap-highlight-color: transparent/, "label taps do not flash either");
  }],
  ["the preference is loaded from and written to local storage", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /preferenceObject\("ct-watch-preferences", WATCH_DEFAULTS\)/);
    assert.match(app, /write\("ct-watch-preferences", watchPreferences\)/);
  }],
  ["picking a server in the player saves it as the preferred player", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /onProvider=\{\(nextProvider\) => \{[\s\S]{0,400}defaultProvider: nextProvider/, "picker writes the preference");
    assert.match(app, /setProvider\(PROVIDERS\[watchPreferences\.defaultProvider\]/, "new titles still open on the saved preference");
  }],
  ["the Settings preferred-player choice is still there and still saves", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /label="Preferred player"[\s\S]{0,500}setWatchPref\("defaultProvider", value\)/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
