// Autoplay next episode + its threshold are saved like the preferred player: the Settings
// switch and select write the single ct-watch-preferences record, App loads that record
// (saved choices winning over the defaults) and writes it back on every change, and the
// watch page reads the saved values. So the choices survive reloads and new deploys on the
// site address where they were set — a PR preview is a different address with its own
// storage, which is why it always starts at the defaults there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AUTO_NEXT_CHOICES, autoNextThreshold } from "../src/watch-progress.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const cases = [
  ["the watch preferences load from and write to one local record", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /preferenceObject\("ct-watch-preferences", WATCH_DEFAULTS\)/);
    assert.match(app, /useEffect\(\(\) => \{ write\("ct-watch-preferences", watchPreferences\); \}, \[watchPreferences\]\)/);
  }],
  ["saved choices win over the defaults when the record loads", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /\{ \.\.\.fallback, \.\.\.saved \}/);
    const prefs = read("../src/site-preferences.js");
    assert.match(prefs, /autoNext: false, autoNextAt: 0\.98/);
  }],
  ["the Settings autoplay switch saves into the record", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /label="Autoplay next episode"[\s\S]{0,400}autoNext: value/);
  }],
  ["the Settings threshold select saves a number into the record", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /label="Autoplay threshold"[\s\S]{0,600}autoNextAt: Number\(value\)/);
  }],
  ["the watch page reads the saved switch and threshold", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /autoNext=\{!!watchPreferences\.autoNext\}/);
    assert.match(app, /autoNextAt=\{watchPreferences\.autoNextAt\}/);
  }],
  ["every threshold choice round-trips through the saved clamp unchanged", () => {
    for (const choice of AUTO_NEXT_CHOICES) {
      assert.equal(autoNextThreshold(choice), choice);
      assert.equal(String(autoNextThreshold(choice)), String(choice));
    }
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
