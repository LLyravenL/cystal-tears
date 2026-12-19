// Christmas wishes: validation, private reading, and nothing shown publicly.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import { cleanWish, installWishes } from "../server/wishes.mjs";

const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const csrf = (req, res, next) => (safeEqual(req.get("X-CSRF-Token"), "token-ok") ? next() : res.status(403).json({ error: "csrf" }));

const dir = mkdtempSync(path.join(tmpdir(), "wishes-"));
const file = path.join(dir, "wishes.jsonl");
const app = express();
app.use(express.json({ limit: "24kb" }));
installWishes(app, { csrf, safeEqual, rateLimit, file });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.ADMIN_TOKEN = "secret-admin-token-123";

const post = (body, token = "token-ok") => fetch(`${base}/api/wishes`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
  body: JSON.stringify(body),
});

const tests = [
  ["a clean wish is trimmed and named Anonymous without a name", () => {
    assert.deepEqual(cleanWish({ message: "  merry christmas  ", name: "" }), { message: "merry christmas", name: "Anonymous" });
  }],
  ["empty, over-long or wrong-type wishes are refused", () => {
    assert.equal(cleanWish({ message: "   " }), null);
    assert.equal(cleanWish({ message: "x".repeat(601) }), null);
    assert.equal(cleanWish({ message: "ok", name: "n".repeat(41) }), null);
    assert.equal(cleanWish({ message: 42 }), null);
    assert.equal(cleanWish(null), null);
  }],
  ["a wish without the security token is refused and nothing is saved", async () => {
    const r = await post({ message: "hello" }, "wrong");
    assert.equal(r.status, 403);
    assert.equal(existsSync(file), false);
  }],
  ["a valid wish is saved privately (201)", async () => {
    const r = await post({ message: "A happy Christmas to you", name: "Mika" });
    assert.equal(r.status, 201);
    const saved = JSON.parse(readFileSync(file, "utf8").trim());
    assert.equal(saved.message, "A happy Christmas to you");
    assert.equal(saved.name, "Mika");
    assert.ok(saved.id && saved.at);
  }],
  ["reading wishes needs the secret admin token; without it the route is hidden", async () => {
    assert.equal((await fetch(`${base}/api/admin/wishes`)).status, 404);
    assert.equal((await fetch(`${base}/api/admin/wishes`, { headers: { "X-Admin-Token": "nope" } })).status, 404);
    const ok = await fetch(`${base}/api/admin/wishes`, { headers: { "X-Admin-Token": "secret-admin-token-123" } });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.count, 1);
    assert.equal(body.wishes[0].message, "A happy Christmas to you");
    assert.equal(ok.headers.get("cache-control"), "no-store");
  }],
  ["there is no public route that lists wishes", async () => {
    assert.equal((await fetch(`${base}/api/wishes`)).status, 404);
  }],
];

let passed = 0;
try {
  for (const [name, run] of tests) {
    await run();
    passed += 1;
    console.log(`ok  ${name}`);
  }
} finally {
  server.close();
}
console.log(`\n${passed}/${tests.length} checks pass`);
