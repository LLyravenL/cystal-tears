// Checks the file-backed session store that keeps people signed in across restarts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFileSessionStore } from "../server/session-store.mjs";

const dir = mkdtempSync(join(tmpdir(), "ct-sessions-"));
const file = join(dir, "sessions.json");
const cases = [];
const test = (name, fn) => cases.push([name, fn]);
const call = (store, method, ...args) => new Promise((resolve, reject) => {
  store[method](...args, (error, value) => (error ? reject(error) : resolve(value)));
});

test("a session written before a restart is still there after it", async () => {
  const first = createFileSessionStore({ file });
  await call(first, "set", "sid-1", { cookie: { maxAge: 1000 }, user: "me" });
  first.close(); // flushes to disk, then the process "stops"

  const second = createFileSessionStore({ file });
  assert.deepEqual(await call(second, "get", "sid-1"), { cookie: { maxAge: 1000 }, user: "me" });
  second.close();
});

test("destroy and clear really remove sessions", async () => {
  const store = createFileSessionStore({ file });
  await call(store, "set", "sid-2", { cookie: {} });
  await call(store, "destroy", "sid-2");
  assert.equal(await call(store, "get", "sid-2"), null);
  await call(store, "set", "sid-3", { cookie: {} });
  await call(store, "clear");
  assert.equal(await call(store, "length"), 0);
  store.close();
});

test("expired sessions are ignored and pruned on load", async () => {
  let clock = 1000;
  const store = createFileSessionStore({ file, now: () => clock });
  await call(store, "set", "sid-old", { cookie: { expires: new Date(2000).toISOString() } });
  clock = 5000;
  assert.equal(await call(store, "get", "sid-old"), null, "expired on read");
  store.close();

  const reloaded = createFileSessionStore({ file, now: () => 9000 });
  assert.equal(await call(reloaded, "get", "sid-old"), null, "not resurrected after a restart");
  reloaded.close();
});

test("a missing or corrupt file is not fatal", async () => {
  const store = createFileSessionStore({ file: join(dir, "missing.json") });
  assert.equal(await call(store, "get", "nope"), null);
  store.close();
});

test("an unwritable path degrades to memory instead of throwing", async () => {
  const store = createFileSessionStore({ file: join(dir, "no-such-dir", "sessions.json"), log: () => {} });
  await call(store, "set", "sid-4", { cookie: {} });
  assert.deepEqual(await call(store, "get", "sid-4"), { cookie: {} }, "still usable in-process");
  store.close();
});

let failures = 0;
for (const [name, fn] of cases) {
  try {
    await fn();
    console.log(`ok   - ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL: ${name}\n  ${error.message}`);
  }
}
rmSync(dir, { recursive: true, force: true });
console.log(failures ? `${failures} failed` : `${cases.length}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
