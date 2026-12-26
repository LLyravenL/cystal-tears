// Parental controls stay off by default, stay on once a parent turns them on, and can
// only be turned off or loosened with the 6-digit PIN set when they were enabled —
// including through the reset-all and settings-import shortcuts around the switch.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSixDigitPin, hashParentalPin } from "../src/parental-pin.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const cases = [
  ["only six digits count as a PIN", () => {
    assert.equal(isSixDigitPin("123456"), true);
    assert.equal(isSixDigitPin("000000"), true);
    assert.equal(isSixDigitPin("12345"), false);
    assert.equal(isSixDigitPin("1234567"), false);
    assert.equal(isSixDigitPin("12a456"), false);
    assert.equal(isSixDigitPin(""), false);
    assert.equal(isSixDigitPin(123456), false);
    assert.equal(isSixDigitPin(null), false);
  }],
  ["PINs are hashed, deterministically, never stored plain", async () => {
    const a = await hashParentalPin("123456");
    const b = await hashParentalPin("123456");
    const c = await hashParentalPin("654321");
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.notEqual(a, "123456");
    assert.match(a, /^[0-9a-f]{64}$/);
  }],
  ["controls default off with no PIN until a parent turns them on", () => {
    const prefs = read("../src/site-preferences.js");
    assert.match(prefs, /parentalEnabled: false/);
    assert.match(prefs, /parentalPinHash: ""/);
  }],
  ["turning on sets a PIN; turning off needs it and clears it", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /hashParentalPin\(pin\)/);
    assert.match(settings, /parentalEnabled: true, parentalPinHash/);
    assert.match(settings, /parentalEnabled: false, parentalPinHash: ""/);
  }],
  ["loosening the rating needs the PIN; tightening is free", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /AGE_RATING_LEVELS\.indexOf\(value\) > AGE_RATING_LEVELS\.indexOf\(watchPreferences\.parentalMax\)/);
    assert.match(settings, /raising && pinProtected\(\)/);
  }],
  ["reset-all and import cannot bypass the PIN", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /askPinVerify\(\(\) => doResetSettings\(\)\)/);
    assert.match(settings, /pinProtected\(\) && data\.watchPreferences/);
  }],
  ["signed-out parents get a sign-in path to the reset instead of a dead end", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /onSignInToReset/);
    assert.match(settings, /window\.location\.assign\("\/api\/auth\/login"\)/);
  }],
  ["the pad takes exactly six digits, then submits or repeats", () => {
    const settings = read("../src/SettingsPage.jsx");
    assert.match(settings, /next\.length !== 6/);
    assert.match(settings, /stage === "enter"/);
    assert.match(settings, /Wrong PIN/);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
