// One sign-in everywhere: the Settings buttons start the same OAuth the list editor uses,
// a live session links the device profile on load (so Profile, Settings and the editor all
// show the same connection), the panel's "connected" follows the session, and the cookie
// secret is kept in the durable store when no env secret is set — so a sign-in survives
// deploys and restarts instead of dying with the process.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const cases = [
  ["the cookie secret is reused from the durable store when no env secret is set", () => {
    const index = read("../server/index.mjs");
    assert.match(index, /sessions\.client\.get\("ct:session-secret"\)/);
    assert.match(index, /sessions\.client\.set\("ct:session-secret", sessionSecret\)/);
    assert.match(index, /secret: sessionSecret \|\| process\.env\.SESSION_SECRET/);
    // The production guard is unchanged: production still demands the env secret.
    assert.match(index, /Set SESSION_SECRET before starting production/);
  }],
  ["Settings and the editor start the same OAuth sign-ins", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /endpoint: "\/api\/auth\/login"/);
    assert.match(settings, /endpoint: "\/api\/mal-auth\/login"/);
    const editor = read("../src/ListEditor.jsx");
    assert.match(editor, /loadSession\("\/api\/auth\/me"/);
    assert.match(editor, /loadSession\("\/api\/mal-auth\/me"/);
  }],
  ["a live session links the device profile on load", () => {
    const app = read("../src/App.jsx");
    assert.match(app, /apiJson\("\/api\/auth\/me"\)/);
    assert.match(app, /apiJson\("\/api\/mal-auth\/me"\)/);
    assert.match(app, /saveSavedAccount\(localStorage, provider,/);
    assert.match(app, /readSavedAccount\(localStorage\)/);
    assert.match(app, /oauthSessions=\{oauthSessions\}/);
  }],
  ["the Connected accounts panel follows the session, not just the username link", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /oauthSessions/);
    assert.match(settings, /oauthSessions\?\.\[provider\.key\]/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
