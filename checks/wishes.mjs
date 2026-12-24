// Christmas wishes: validation, unlimited sending, photos, and private reading. Nothing is shown publicly.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import express from "express";
import { STARTER_WISHES, addStarterWishes, cleanWish, installWishes } from "../server/wishes.mjs";

const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const csrf = (req, res, next) => (safeEqual(req.get("X-CSRF-Token"), "token-ok") ? next() : res.status(403).json({ error: "csrf" }));

// A real 1x1 PNG, as a data URL.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const NOT_AN_IMAGE = `data:image/png;base64,${Buffer.from("hello, this is text").toString("base64")}`;

const dir = mkdtempSync(path.join(tmpdir(), "wishes-"));
const file = path.join(dir, "wishes.jsonl");
const photosDir = path.join(dir, "photos");
const app = express();
app.use(express.json({ limit: "8mb" }));
installWishes(app, { csrf, safeEqual, file, photosDir });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.ADMIN_TOKEN = "secret-admin-token-123";
const ADMIN = { "X-Admin-Token": "secret-admin-token-123" };

const post = (body, token = "token-ok") => fetch(`${base}/api/wishes`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
  body: JSON.stringify(body),
});

const tests = [
  ["a clean wish is trimmed and named Anonymous without a name", () => {
    assert.deepEqual(cleanWish({ message: "  merry christmas  ", name: "" }), { message: "merry christmas", name: "Anonymous", photos: [] });
  }],
  ["text can be up to 600 characters, names up to 40; longer is refused", () => {
    assert.ok(cleanWish({ message: "x".repeat(600) }));
    assert.equal(cleanWish({ message: "x".repeat(601) }), null);
    assert.equal(cleanWish({ message: "ok", name: "n".repeat(41) }), null);
    assert.equal(cleanWish({ message: 42 }), null);
    assert.equal(cleanWish(null), null);
  }],
  ["a wish needs text or a photo", () => {
    assert.equal(cleanWish({ message: "   " }), null);
    assert.ok(cleanWish({ message: "", photos: [PNG] }));
  }],
  ["photos must be real images, at most 4 per wish", () => {
    assert.equal(cleanWish({ message: "hi", photos: [NOT_AN_IMAGE] }), null);
    assert.equal(cleanWish({ message: "hi", photos: ["https://example.com/a.png"] }), null);
    assert.equal(cleanWish({ message: "hi", photos: [PNG, PNG, PNG, PNG, PNG] }), null);
    assert.equal(cleanWish({ message: "hi", photos: [PNG, PNG] }).photos.length, 2);
  }],
  ["a wish without the security token is refused and nothing is saved", async () => {
    const r = await post({ message: "hello" }, "wrong");
    assert.equal(r.status, 403);
    assert.equal(existsSync(file), false);
  }],
  ["there is no limit on how many wishes can be sent", async () => {
    for (let i = 0; i < 12; i += 1) {
      const r = await post({ message: `wish number ${i}` });
      assert.equal(r.status, 201, `wish ${i} was refused`);
    }
    const lines = readFileSync(file, "utf8").trim().split("\n");
    assert.equal(lines.length, 12);
  }],
  ["a wish with text and a photo is saved, and the photo is stored privately", async () => {
    const r = await post({ message: "a bike for Christmas", name: "Mika", photos: [PNG] });
    assert.equal(r.status, 201);
    const entries = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const last = entries[entries.length - 1];
    assert.equal(last.message, "a bike for Christmas");
    assert.equal(last.name, "Mika");
    assert.equal(last.photos.length, 1);
    assert.ok(existsSync(path.join(photosDir, last.photos[0])));
    assert.equal(readdirSync(photosDir).length, 1);
  }],
  ["reading wishes needs the secret admin token; without it the route is hidden", async () => {
    assert.equal((await fetch(`${base}/api/admin/wishes`)).status, 404);
    assert.equal((await fetch(`${base}/api/admin/wishes`, { headers: { "X-Admin-Token": "nope" } })).status, 404);
    const ok = await fetch(`${base}/api/admin/wishes`, { headers: ADMIN });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.count, 13);
    assert.equal(ok.headers.get("cache-control"), "no-store");
  }],
  ["a stored wish photo is served only to the owner", async () => {
    const body = await (await fetch(`${base}/api/admin/wishes`, { headers: ADMIN })).json();
    const photo = body.wishes.find((w) => w.photos.length).photos[0];
    assert.equal((await fetch(`${base}/api/admin/wish-photos/${photo}`)).status, 404);
    const ok = await fetch(`${base}/api/admin/wish-photos/${photo}`, { headers: ADMIN });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "image/png");
    assert.equal((await fetch(`${base}/api/admin/wish-photos/..%2Fwishes.jsonl`, { headers: ADMIN })).status, 404);
  }],
  ["the public count shows only the number of wishes, never their contents", async () => {
    const r = await fetch(`${base}/api/wishes/count`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.count, 13);
    assert.deepEqual(Object.keys(body), ["count"]);
  }],
  ["there is no public route that lists wishes", async () => {
    assert.equal((await fetch(`${base}/api/wishes`)).status, 404);
  }],
  ["with Redis, wishes and photos are kept there, so a restart with an empty disk loses nothing", async () => {
    const kept = new Map(), list = [];
    const redis = {
      set: async (k, v) => { kept.set(k, v); }, get: async (k) => kept.get(k) ?? null,
      rPush: async (_k, v) => { list.push(v); }, lRange: async () => [...list], lLen: async () => list.length,
    };
    const start = async () => {
      const other = express();
      other.use(express.json({ limit: "8mb" }));
      const empty = mkdtempSync(path.join(tmpdir(), "wishes-redis-"));
      installWishes(other, { csrf, safeEqual, redis, file: path.join(empty, "w.jsonl"), photosDir: path.join(empty, "p") });
      const listening = other.listen(0, "127.0.0.1");
      await new Promise((r) => listening.once("listening", r));
      return { listening, url: `http://127.0.0.1:${listening.address().port}`, empty };
    };
    const first = await start();
    const sent = await fetch(`${first.url}/api/wishes`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": "token-ok" }, body: JSON.stringify({ message: "kept", photos: [PNG] }) });
    assert.equal(sent.status, 201);
    first.listening.close();
    const second = await start();
    assert.deepEqual(await (await fetch(`${second.url}/api/wishes/count`)).json(), { count: 1 });
    const inbox = await (await fetch(`${second.url}/api/admin/wishes`, { headers: ADMIN })).json();
    assert.equal(inbox.wishes[0].message, "kept");
    const photo = await fetch(`${second.url}/api/admin/wish-photos/${inbox.wishes[0].photos[0]}`, { headers: ADMIN });
    assert.equal(photo.status, 200);
    assert.ok(Buffer.from(await photo.arrayBuffer()).equals(Buffer.from(PNG.split(",")[1], "base64")));
    assert.deepEqual(readdirSync(second.empty), [], "nothing is written to the disk");
    second.listening.close();
  }],
  ["the starter wishes are added to Redis once, not again after a restart", async () => {
    const kept = new Map(), list = [];
    const redis = {
      set: async (k, v, o) => { if (o?.NX && kept.has(k)) return null; kept.set(k, v); return "OK"; },
      rPush: async (_k, v) => { list.push(...v); }, del: async (k) => { kept.delete(k); },
    };
    assert.equal(await addStarterWishes(redis), true);
    assert.equal(await addStarterWishes(redis), false);
    assert.equal(list.length, STARTER_WISHES.length);
    for (const line of list) assert.ok(cleanWish(JSON.parse(line)));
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
