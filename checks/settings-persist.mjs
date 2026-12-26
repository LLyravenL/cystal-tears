// Every setting is saved, two ways: locally in this browser the moment it changes (the
// ct-* records below), and — signed in with AniList — as one bundle on the account, so the
// settings follow the person to a new browser or device instead of starting from defaults.
// This check locks both halves: the local audit (every setting's record) and the account
// sync (server routes behind sign-in + CSRF, client pull-once / debounced push).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanSettings, settingsUserKey, SETTINGS_LIMIT_BYTES } from "../server/settings-store.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const cases = [
  ["a settings bundle must be one object within the body limit", () => {
    assert.deepEqual(cleanSettings({ settings: { language: "en" } }), { language: "en" });
    assert.equal(cleanSettings(null), null);
    assert.equal(cleanSettings({}), null);
    assert.equal(cleanSettings({ settings: [1, 2] }), null);
    assert.equal(cleanSettings({ settings: "x" }), null);
    assert.equal(cleanSettings({ settings: { blob: "x".repeat(SETTINGS_LIMIT_BYTES) } }), null);
  }],
  ["the account key comes from the signed-in viewer", () => {
    assert.equal(settingsUserKey({ id: 42 }), "anilist:42");
    assert.equal(settingsUserKey({ provider: "mal", name: "Kai" }), "mal:Kai");
    assert.equal(settingsUserKey({ name: "Kai" }), "anilist:Kai");
    assert.equal(settingsUserKey(null), null);
    assert.equal(settingsUserKey({}), null);
  }],
  ["the routes sit behind sign-in, and saving behind CSRF too", () => {
    const store = read("../server/settings-store.mjs");
    assert.match(store, /app\.get\("\/api\/settings", authenticated/);
    assert.match(store, /app\.put\("\/api\/settings", csrf, authenticated/);
    const index = read("../server/index.mjs");
    assert.match(index, /installSettings\(app, \{ csrf, authenticated, redis: sessions\.client/);
  }],
  ["every setting keeps its local record in this browser", () => {
    const app = read("../src/App.jsx");
    for (const key of ["ct-watch-preferences", "ct-graphics-preferences", "ct-music-enabled", "ct-music-volume", "ct-interface-sounds", "ct-interface-volume", "ct-reduced-motion"]) {
      assert.ok(app.includes(`"${key}"`), `${key} is wired in App`);
    }
    assert.match(read("../src/i18n.js"), /LANGUAGE_STORAGE_KEY = "ct-language"/);
    const theme = read("../src/site-theme.js");
    assert.match(theme, /"ct-christmas-decor"/);
    assert.match(theme, /"ct-xmas-lights"/);
    assert.match(read("../src/SettingsPage.jsx"), /ADDONS_KEY = "ct-addons-open"/);
  }],
  ["the client pulls the account bundle once, then pushes changes debounced", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /apiJson\("\/api\/auth\/me"\)/);
    assert.match(app, /apiJson\("\/api\/settings"\)/);
    assert.match(app, /method: "PUT"[\s\S]{0,300}X-CSRF-Token/);
    assert.match(app, /lastSynced === settingsBundleJson/);
    assert.match(app, /setTimeout\(async \(\) => \{[\s\S]{0,600}800/);
  }],
  ["the bundle carries every settings family", () => {
    const app = read("../src/App.jsx");
    for (const field of ["graphics", "watchPreferences", "interfaceSounds", "interfaceVolume", "reducedMotion", "language", "christmas", "xmasLights", "musicEnabled", "musicVolume"]) {
      assert.ok(app.includes(field), `${field} travels in the bundle`);
    }
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
