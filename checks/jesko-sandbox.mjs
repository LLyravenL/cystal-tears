// Jesko (MegaPlay) must not inherit a provider's sandbox: its player breaks when sandboxed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const guarded = app.split('sandbox={special?.type === "megaplay" ? undefined : p.sandbox}').length - 1;
const unguarded = app.split("sandbox={p.sandbox}").length - 1;
const cases = [
  ["every player frame skips the sandbox for MegaPlay", () => assert.equal(guarded, 3)],
  ["no frame applies the provider sandbox unguarded", () => assert.equal(unguarded, 0)],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
