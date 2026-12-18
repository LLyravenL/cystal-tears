// Watch-together room codes: supercar names, with -1, -2 for a name already in use.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const server = readFileSync(new URL("../server/index.mjs", import.meta.url), "utf8");
const community = readFileSync(new URL("../src/Community.jsx", import.meta.url), "utf8");
const names = [...server.matchAll(/"([A-Z0-9-]+)"/g)].map((m) => m[1]);
const block = server.slice(server.indexOf("export const ROOM_NAMES"), server.indexOf("export function roomId"));
const list = [...block.matchAll(/"([A-Z0-9-]+)"/g)].map((m) => m[1]);
const cases = [
  ["there are 20 distinct supercar names", () => { assert.equal(list.length, 20); assert.equal(new Set(list).size, 20); }],
  ["every name is short enough for the join box with a -N suffix", () => { assert.ok(list.every((n) => n.length + 3 <= 24)); assert.ok(community.includes("maxLength={24}")); }],
  ["the old 10-character hex code is gone", () => assert.equal(server.includes('randomBytes(5).toString("hex")'), false)],
  ["the server draws the names with randomInt", () => assert.ok(server.includes("randomInt(ROOM_NAMES.length)"))],
];
let failed = 0;
for (const [name, fn] of cases) {
  try { fn(); console.log("ok   -", name); } catch (error) { failed += 1; console.log("FAIL -", name, "\n     ", error.message); }
}
console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
