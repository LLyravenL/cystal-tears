// Hennessey's player frame is sandboxed: it can play, but cannot open popups or navigate this page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const line = app.match(/hennessey: \{ label: "Hennessey".*sandbox: "([^"]*)" \}/);
assert.ok(line, "Hennessey has a sandbox");
const tokens = line[1].split(/\s+/);
const cases = [
  ["allows scripts so the player runs", () => assert.ok(tokens.includes("allow-scripts"))],
  ["allows the player's own storage", () => assert.ok(tokens.includes("allow-same-origin"))],
  ["does not allow popups", () => assert.ok(!tokens.includes("allow-popups") && !tokens.includes("allow-popups-to-escape-sandbox"))],
  ["does not allow navigating this page", () => assert.ok(!tokens.includes("allow-top-navigation") && !tokens.includes("allow-top-navigation-by-user-activation"))],
  ["Hennessey uses the sandbox", () => assert.ok(line)],
  ["all three player frames pass the provider sandbox", () => {
    const frames = app.split("\n").filter((l) => l.includes("<iframe") || (l.includes("allowFullScreen") && l.includes("referrerPolicy")));
    const withSandbox = frames.filter((l) => l.includes("sandbox={p.sandbox}"));
    assert.equal(withSandbox.length, 3);
  }],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
