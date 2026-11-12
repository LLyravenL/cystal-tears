// Checks the cloud store behind the visual-novel section: the S3 signer, the store drivers, and
// the routes the section talks to.
//
// The signer is checked against two sources that are not this file's own opinion:
//   1. AWS's official signature test suite, as vendored in aws/aws-sdk-ruby
//      (gems/aws-sigv4/spec/suite). Those .req/.authz pairs are quoted below verbatim.
//   2. botocore 1.44.1 — AWS's own reference implementation. It signed the same S3-shaped requests
//      and the signatures are recorded below. To re-derive them, see VISUAL-NOVELS.md.
//
// A signature bug is the kind that only shows up as a 403 against a real bucket, so it is worth
// pinning here.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";

import {
  createDiskStore,
  createMemoryStore,
  installVisualNovels,
  safeGamePath,
  safeSegment,
  signS3Request,
  vaultPrefix,
} from "../server/vn-cloud.mjs";

const cases = [];
const test = (name, fn) => cases.push([name, fn]);
const dir = mkdtempSync(join(tmpdir(), "ct-vn-"));

const CREDS = {
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
  region: "us-east-1",
};
// The whole official suite is signed at this one instant.
const SUITE_NOW = new Date("2015-08-30T12:36:00Z");
const signatureOf = (authorization) => authorization.split("Signature=")[1];
const signedHeadersOf = (authorization) => authorization.split("SignedHeaders=")[1].split(",")[0];

// --- 1. the official AWS test suite ----------------------------------------

// Each entry is a `.req` from the suite plus the signature from its `.authz`. The suite signs
// `host;x-amz-date` only — no x-amz-content-sha256 — which is why withPayloadHeader is off here.
const AWS_VECTORS = [
  ["get-vanilla", "GET", "http://example.amazonaws.com/",
    "5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31"],
  ["get-vanilla-query", "GET", "http://example.amazonaws.com/",
    "5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31"],
  // The request line is `GET /?Param2=value2&Param1=value1`; the canonical query is sorted.
  ["get-vanilla-query-order-key-case", "GET", "http://example.amazonaws.com/?Param2=value2&Param1=value1",
    "b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500"],
  ["post-vanilla", "POST", "http://example.amazonaws.com/",
    "5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b"],
  ["post-vanilla-query", "POST", "http://example.amazonaws.com/?Param1=value1",
    "28038455d6de14eafc1f9222cf5aa6f1a96197d7deb8263271d420d138af7f11"],
  // `POST /?@#$%^&+=/,?><`";:\|][{}` — a `#` here is an ordinary query character, not a fragment.
  ["post-vanilla-query-nonunreserved", "POST", "http://example.amazonaws.com/?@#$%^&+=/,?><`\";:\\|][{}",
    "66c82657c86e26fb25238d0e69f011edc4c6df5ae71119d7cb98ed9b87393c1e"],
  // `GET /ሴ`; the canonical path is /%E1%88%B4.
  ["get-utf8", "GET", "http://example.amazonaws.com/\u1234",
    "8318018e0b0f223aa2bbf98705b62bb787dc9c0e678f255a891fd03141be5d85"],
];

test("AWS's own signature test suite reproduces exactly", () => {
  for (const [name, method, url, expected] of AWS_VECTORS) {
    const out = signS3Request({
      method, url, headers: {}, body: "",
      ...CREDS, region: "us-east-1", service: "service", now: SUITE_NOW, withPayloadHeader: false,
    });
    assert.equal(signedHeadersOf(out.authorization), "host;x-amz-date", `${name}: signed headers`);
    assert.equal(signatureOf(out.authorization), expected, `${name}: signature`);
  }
});

// --- 2. cross-checked against botocore -------------------------------------

// botocore 1.44.1 signed these at 20150830T123600Z for service `s3`. The URLs are built the way
// s3Driver builds them — each path segment encodeURIComponent'd — because that is what the driver
// actually signs.
const S3_BASE = "https://account.r2.cloudflarestorage.com/bucket/";
const encodeKey = (key) => key.split("/").map(encodeURIComponent).join("/");
// `headers` is exactly what botocore was handed, because a header that is sent is a header that
// gets signed — the image cases below were signed carrying a Range, and leaving it out produces a
// different (also perfectly valid, but different) signature.
const BOTOCORE_CASES = [
  { name: "plain", method: "GET", key: "games/demo/nscript.dat", body: "", headers: {},
    signature: "214d92e3282e7724d1f2a7755869c547fe2541e4d701c7fb15769b5078e464f2" },
  { name: "space-parens", method: "GET", key: "games/demo/data/bg (final)'s!.png", body: "",
    headers: { range: "bytes=0-99" },
    signature: "1bda93b1715421a534847d9b6a6d1fdde87e1666f22942e51f21f324eddf6d41" },
  { name: "utf8", method: "GET", key: "games/demo/月のテラス.png", body: "",
    headers: { range: "bytes=0-99" },
    signature: "6c663e6d7e7c37329ce73393de7d4db6f002f726d558c6a9d33d3d70ee750463" },
  { name: "tilde-plus", method: "GET", key: "games/demo/a~b+c=d&e.png", body: "",
    headers: { range: "bytes=0-99" },
    signature: "985e9b96c2efdde5ac5d6886bab51ad462a618a4889a313cc5059a460f754dc0" },
  { name: "put-save", method: "PUT", key: "vault/abc123/saves/demo/slot-01",
    body: '{"line":4213,"bg":"school"}', headers: {},
    signature: "933e2cc6a0c748aaa0081d41e2aaa62af8e66716583d9ff7e72da546e8eef086" },
  { name: "deep-nested", method: "GET", key: "games/demo/data/pictures/actor/1 (2).png", body: "",
    headers: { range: "bytes=0-99" },
    signature: "9b16e63fa7613d098a166c360786113c2020acca5f7ddd8affd6f91d2adb6a8c" },
];

test("signatures match botocore for S3-shaped requests", () => {
  for (const entry of BOTOCORE_CASES) {
    const out = signS3Request({
      method: entry.method, url: S3_BASE + encodeKey(entry.key), body: entry.body,
      headers: entry.headers, ...CREDS, service: "s3", now: SUITE_NOW,
    });
    assert.equal(signatureOf(out.authorization), entry.signature, `${entry.name}: signature`);
  }
});

test("a request that sends range signs range too", () => {
  const out = signS3Request({
    method: "GET", url: S3_BASE + "bucket/games/demo/nscript.dat",
    headers: { range: "bytes=1024-2047" }, body: "", ...CREDS, service: "s3", now: SUITE_NOW,
  });
  assert.equal(signedHeadersOf(out.authorization), "host;range;x-amz-content-sha256;x-amz-date");
});

// --- 3. the input guards ----------------------------------------------------

test("a vault key needs real length, and only its hash is ever stored", () => {
  assert.equal(vaultPrefix("short"), null);
  assert.equal(vaultPrefix(""), null);
  const prefix = vaultPrefix("my-secret-phrase");
  assert.match(prefix, /^[0-9a-f]{32}$/);
  assert.ok(!prefix.includes("my-secret"), "the phrase itself must not appear in the prefix");
  assert.equal(vaultPrefix("my-secret-phrase"), prefix, "same phrase, same vault");
  assert.notEqual(vaultPrefix("another-phrase"), prefix);
});

test("slot and game names refuse anything that could escape", () => {
  assert.equal(safeSegment("slot-01"), "slot-01");
  assert.equal(safeSegment("../etc/passwd"), null);
  assert.equal(safeSegment("a/b"), null);
  assert.equal(safeSegment("a".repeat(81)), null);
  assert.equal(safeSegment(""), null);
});

test("game file paths are checked twice, and still refuse escapes", () => {
  // The answer is a store key, not a path on disk — the s3 driver has no disk to point at.
  assert.equal(safeGamePath("games/demo", "data/pictures/actor/1.png"), "data/pictures/actor/1.png");
  assert.equal(safeGamePath("games/demo", "a/../../etc/passwd"), null);
  assert.equal(safeGamePath("games/demo", "../secret"), null);
  assert.equal(safeGamePath("games/demo", ""), null);
  assert.equal(safeGamePath("games/demo", "data/./script.txt"), null, "a . segment is refused, not tidied");
});

// --- 4. the disk driver -----------------------------------------------------

test("a game file put on disk comes back byte for byte, in slices", async () => {
  const { driver } = createDiskStore(join(dir, "disk"));
  const bytes = Buffer.from("0123456789abcdef");
  await driver.put("games/demo/nscript.dat", bytes);

  assert.equal((await driver.get("games/demo/nscript.dat")).body.toString(), "0123456789abcdef");
  assert.equal((await driver.head("games/demo/nscript.dat")).size, 16);

  // A slice must be exactly the window asked for — this is what the phone streams.
  const mid = await driver.slice("games/demo/nscript.dat", 4, 7);
  assert.equal(mid.status, 206);
  const chunks = [];
  for await (const c of mid.stream) chunks.push(c);
  assert.equal(Buffer.concat(chunks).toString(), "4567");

  const past = await driver.slice("games/demo/nscript.dat", 16, 20);
  assert.equal(past.status, 416, "past the end is a 416, not an empty read");

  assert.equal(await driver.listBytes("games/"), 16);
  assert.equal(await driver.del("games/demo/nscript.dat"), true);
  assert.equal(await driver.get("games/demo/nscript.dat"), null);
});

test("a key that would escape the store root is refused, not written", async () => {
  const { driver } = createDiskStore(join(dir, "disk2"));
  await assert.rejects(() => driver.put("../outside.txt", "no"), /refused/);
  assert.equal(await driver.get("../../etc/hostname"), null);
});

// --- 5. the s3 driver, against a stand-in bucket ----------------------------

// A bucket in this process. It answers the four verbs the driver uses and honours Range, and it
// refuses a request whose SignedHeaders do not cover the headers actually sent — the mistake that
// costs a real deploy an afternoon of 403s.
function fakeS3() {
  const objects = new Map();
  const seen = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const key = decodeURIComponent(req.url.replace(/^\/bucket\//, ""));
      const auth = req.headers.authorization || "";
      const named = (auth.split("SignedHeaders=")[1] || "").split(",")[0].split(";");
      seen.push({ method: req.method, key, named, range: req.headers.range });

      const mustBeSigned = ["host", "x-amz-date", "x-amz-content-sha256"];
      if (req.headers.range) mustBeSigned.push("range");
      for (const name of mustBeSigned) {
        if (!named.includes(name)) {
          res.writeHead(403, { "content-type": "application/xml" });
          return res.end(`<Error><Code>SignatureDoesNotMatch</Code><Message>${name} not signed</Message></Error>`);
        }
      }

      if (req.method === "PUT") {
        objects.set(key, body);
        res.writeHead(200);
        return res.end();
      }
      if (!objects.has(key)) {
        res.writeHead(404, { "content-type": "application/xml" });
        return res.end("<Error><Code>NoSuchKey</Code></Error>");
      }
      const stored = objects.get(key);
      if (req.method === "HEAD") {
        res.writeHead(200, { "content-length": String(stored.length) });
        return res.end();
      }
      if (req.method === "DELETE") {
        objects.delete(key);
        res.writeHead(204);
        return res.end();
      }
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
      if (range) {
        const from = Number(range[1]);
        const to = range[2] === "" ? stored.length - 1 : Number(range[2]);
        res.writeHead(206, {
          "content-range": `bytes ${from}-${to}/${stored.length}`,
          "content-length": String(to - from + 1),
        });
        return res.end(stored.subarray(from, to + 1));
      }
      res.writeHead(200, { "content-length": String(stored.length) });
      res.end(stored);
    });
  });
  return { server, objects, seen };
}

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => server.close(resolve));

test("the s3 driver round-trips through a bucket, signed and ranged", async () => {
  const { server, seen } = fakeS3();
  const port = await listen(server);
  try {
    const { createStoreFromEnv } = await import("../server/vn-cloud.mjs");
    const { driver } = createStoreFromEnv({
      VN_DRIVER: "s3",
      VN_S3_ENDPOINT: `http://127.0.0.1:${port}`,
      VN_S3_BUCKET: "bucket",
      VN_S3_REGION: "us-east-1",
      VN_S3_KEY_ID: "AKIDEXAMPLE",
      VN_S3_SECRET: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    });
    assert.equal(driver.kind, "s3");

    await driver.put("games/demo/nscript.dat", Buffer.from("0123456789abcdef"));
    assert.equal((await driver.get("games/demo/nscript.dat")).body.toString(), "0123456789abcdef");
    assert.equal((await driver.head("games/demo/nscript.dat")).size, 16);

    const slice = await driver.slice("games/demo/nscript.dat", 4, 7);
    assert.equal(slice.status, 206);
    const chunks = [];
    for await (const c of slice.stream) chunks.push(Buffer.from(c));
    assert.equal(Buffer.concat(chunks).toString(), "4567", "the range came back as the right bytes");

    assert.equal(await driver.get("games/demo/missing.dat"), null, "a missing key is null, not a throw");
    assert.equal(await driver.del("games/demo/nscript.dat"), true);

    // Every request that carried a range header must have signed it.
    const ranged = seen.filter((s) => s.range);
    assert.ok(ranged.length >= 1, "a ranged request was made");
    for (const request of ranged) assert.ok(request.named.includes("range"), `${request.method} sent range unsigned`);
  } finally {
    await close(server);
  }
});

test("s3 falls back to disk when its settings are half-entered", async () => {
  const warnings = [];
  const { createStoreFromEnv } = await import("../server/vn-cloud.mjs");
  const { driver } = createStoreFromEnv({ VN_DRIVER: "s3", VN_S3_BUCKET: "bucket" }, { log: (m) => warnings.push(m) });
  assert.equal(driver.kind, "disk", "a half-configured bucket must not take the site down");
  assert.match(warnings.join("\n"), /VN_S3_ENDPOINT/);
});

// --- 6. the routes ----------------------------------------------------------

// A real Express app, the way index.mjs mounts it — including the global express.json that eats
// request streams before the routes see them.
async function routes({ quota = 512 * 1024 * 1024 } = {}) {
  const app = express();
  app.use(express.json({ limit: "24kb" }));
  const store = createDiskStore(join(dir, `routes-${Math.random().toString(36).slice(2)}`), { quota });
  installVisualNovels(app, { store, csrf: (_req, _res, next) => next() });
  const http = createServer(app);
  const port = await listen(http);
  return {
    url: (path) => `http://127.0.0.1:${port}${path}`,
    store,
    close: () => close(http),
  };
}

const VAULT = "correct-horse-battery";

test("storage reports which backend is behind it", async () => {
  const api = await routes();
  try {
    const body = await (await fetch(api.url("/api/vn/storage"))).json();
    assert.equal(body.driver, "disk");
    assert.equal(body.durable, true);
    assert.match(body.note, /Wiped on restart/, "the reader is told a disk store is not permanent");
  } finally {
    await api.close();
  }
});

test("settings and saves survive in the cloud and come back byte for byte", async () => {
  const api = await routes();
  try {
    const headers = { "x-vn-vault": VAULT };

    // Settings go up as JSON, so they pass through the global express.json.
    let response = await fetch(api.url("/api/vn/state/theme"), {
      method: "PUT", headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ box: "wide", speed: 42 }),
    });
    assert.equal(response.status, 200);

    response = await fetch(api.url("/api/vn/state/theme"), { headers });
    assert.deepEqual(await response.json(), { box: "wide", speed: 42 });

    // A save goes up as an opaque blob — exactly how the browser sends it.
    const blob = JSON.stringify({ line: 4213, choices: [1, 0, 1] });
    response = await fetch(api.url("/api/vn/saves/demo/slot-01"), {
      method: "PUT", headers: { ...headers, "content-type": "application/octet-stream" }, body: blob,
    });
    assert.equal(response.status, 200);

    const index = await (await fetch(api.url("/api/vn/saves/demo"), { headers })).json();
    assert.equal(index.slots.length, 1);
    assert.equal(index.slots[0].slot, "slot-01");
    assert.equal(index.slots[0].bytes, blob.length);

    // Read it back over HTTP, the way the browser does. Checking the index alone once let a
    // missing GET route pass, so this asserts the bytes on the wire.
    const readBack = await fetch(api.url("/api/vn/saves/demo/slot-01"), { headers });
    assert.equal(readBack.status, 200);
    // Express appends a charset to text types but not to octet-stream, which is the point: the
    // body is opaque bytes, not text.
    assert.equal(readBack.headers.get("content-type"), "application/octet-stream");
    assert.equal(await readBack.text(), blob);

    const missing = await fetch(api.url("/api/vn/saves/demo/nope"), { headers });
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, "VN_NO_SAVE");

    // And it is on the server under the vault's hash, not under the phrase.
    const prefix = vaultPrefix(VAULT);
    const stored = await api.store.driver.get(`${prefix}/saves/demo/slot-01`);
    assert.equal(stored.body.toString(), blob);
  } finally {
    await api.close();
  }
});

test("a different vault key sees nothing, and a short one is refused", async () => {
  const api = await routes();
  try {
    await fetch(api.url("/api/vn/state/theme"), {
      method: "PUT",
      headers: { "x-vn-vault": VAULT, "content-type": "application/json" },
      body: JSON.stringify({ box: "wide" }),
    });
    const other = await fetch(api.url("/api/vn/state/theme"), { headers: { "x-vn-vault": "a-different-key" } });
    assert.equal(other.status, 404, "another key must not read this vault");

    const short = await fetch(api.url("/api/vn/state/theme"), { headers: { "x-vn-vault": "abc" } });
    assert.equal(short.status, 400);
    assert.equal((await short.json()).code, "VN_NO_VAULT");
  } finally {
    await api.close();
  }
});

test("deleting a save drops it from the index too", async () => {
  const api = await routes();
  try {
    const headers = { "x-vn-vault": VAULT, "content-type": "application/octet-stream" };
    await fetch(api.url("/api/vn/saves/demo/slot-01"), { method: "PUT", headers, body: "{}" });
    await fetch(api.url("/api/vn/saves/demo/slot-02"), { method: "PUT", headers, body: "{}" });
    await fetch(api.url("/api/vn/saves/demo/slot-01"), { method: "DELETE", headers: { "x-vn-vault": VAULT } });
    const index = await (await fetch(api.url("/api/vn/saves/demo"), { headers: { "x-vn-vault": VAULT } })).json();
    assert.deepEqual(index.slots.map((s) => s.slot), ["slot-02"]);
  } finally {
    await api.close();
  }
});

test("a vault that runs out of room is refused with 507, not a crash", async () => {
  const api = await routes({ quota: 128 });
  try {
    const headers = { "x-vn-vault": VAULT, "content-type": "application/octet-stream" };
    const first = await fetch(api.url("/api/vn/saves/demo/slot-01"), { method: "PUT", headers, body: "x".repeat(100) });
    assert.equal(first.status, 200);
    const second = await fetch(api.url("/api/vn/saves/demo/slot-02"), { method: "PUT", headers, body: "x".repeat(100) });
    assert.equal(second.status, 507);
    assert.equal((await second.json()).code, "VN_QUOTA");
  } finally {
    await api.close();
  }
});

test("game files stream as ranges, with the header COEP needs", async () => {
  const api = await routes();
  try {
    // A game is uploaded once; the manifest is what the browser reads first.
    await api.store.driver.put("games/demo/manifest.json", JSON.stringify({
      id: "demo", files: [{ path: "data/script.txt", size: 16 }],
    }));
    await api.store.driver.put("games/demo/data/script.txt", Buffer.from("0123456789abcdef"));

    const manifest = await fetch(api.url("/api/vn/manifest/demo"));
    assert.equal(manifest.status, 200);
    assert.equal((await manifest.json()).files[0].path, "data/script.txt");

    const whole = await fetch(api.url("/api/vn/file/demo/data/script.txt"));
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("accept-ranges"), "bytes");
    assert.equal(
      whole.headers.get("cross-origin-resource-policy"), "cross-origin",
      "without this the engine tab, which runs cross-origin isolated, cannot read the file at all",
    );
    assert.equal(await whole.text(), "0123456789abcdef");

    const part = await fetch(api.url("/api/vn/file/demo/data/script.txt"), { headers: { range: "bytes=4-7" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 4-7/16");
    assert.equal(await part.text(), "4567");

    const suffix = await fetch(api.url("/api/vn/file/demo/data/script.txt"), { headers: { range: "bytes=-4" } });
    assert.equal(suffix.status, 206);
    assert.equal(await suffix.text(), "cdef", "a suffix range reads the tail");

    const past = await fetch(api.url("/api/vn/file/demo/data/script.txt"), { headers: { range: "bytes=99-120" } });
    assert.equal(past.status, 416);
    assert.equal(past.headers.get("content-range"), "bytes */16");

    const head = await fetch(api.url("/api/vn/file/demo/data/script.txt"), { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), "16");
  } finally {
    await api.close();
  }
});

test("a file path cannot be walked out of its game folder", async () => {
  const api = await routes();
  try {
    await api.store.driver.put("games/demo/manifest.json", "{}");
    for (const path of [
      "/api/vn/file/demo/../../etc/passwd",
      "/api/vn/file/demo/..%2f..%2fetc%2fpasswd",
      "/api/vn/file/demo/data/../../../secret",
    ]) {
      const response = await fetch(api.url(path));
      assert.ok(
        response.status === 400 || response.status === 404,
        `${path} returned ${response.status}`,
      );
      const text = await response.text();
      assert.ok(!text.includes("root:"), `${path} leaked a file`);
    }
    const missing = await fetch(api.url("/api/vn/file/demo/nope.txt"));
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, "VN_NO_FILE");
  } finally {
    await api.close();
  }
});

test("the catalog is a small document that round-trips", async () => {
  const api = await routes();
  try {
    const empty = await (await fetch(api.url("/api/vn/catalog"))).json();
    assert.deepEqual(empty, { games: [] });

    const games = { games: [{ id: "narcissu", engine: "onscripter", title: "Narcissu" }] };
    const put = await fetch(api.url("/api/vn/catalog"), {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(games),
    });
    assert.equal(put.status, 200);
    assert.deepEqual(await (await fetch(api.url("/api/vn/catalog"))).json(), games);
  } finally {
    await api.close();
  }
});

test("the in-memory store works too, so a demo needs no disk", async () => {
  const store = createMemoryStore();
  await store.driver.put("a/b", "hello");
  assert.equal((await store.driver.get("a/b")).body.toString(), "hello");
  assert.equal(await store.driver.listBytes("a/"), 5);
  const slice = await store.driver.slice("a/b", 1, 2);
  const chunks = [];
  for await (const c of slice.stream) chunks.push(c);
  assert.equal(Buffer.concat(chunks).toString(), "el");
});

test("a padded slice arrives with a leading zero byte, for the engine's synchronous read", async () => {
  const api = await routes();
  try {
    await api.store.driver.put("games/demo/manifest.json", "{}");
    await api.store.driver.put("games/demo/data/script.txt", Buffer.from("0123456789abcdef"));

    const padded = await fetch(api.url("/api/vn/file/demo/data/script.txt?pad=1"), {
      headers: { range: "bytes=4-7" },
    });
    // 200, not 206: the body no longer matches the range byte for byte, and a synchronous XHR
    // only looks at 200 anyway. The real window is named in X-VN-Range.
    assert.equal(padded.status, 200);
    assert.equal(padded.headers.get("x-vn-range"), "bytes 4-7/16");
    const bytes = new Uint8Array(await padded.arrayBuffer());
    assert.deepEqual([...bytes], [0, 0x34, 0x35, 0x36, 0x37], "one pad byte, then the window");
    assert.equal(padded.headers.get("content-length"), "5", "the pad counts toward the length");

    // Without pad, the same request is still a plain 206 — the default is unchanged.
    const plain = await fetch(api.url("/api/vn/file/demo/data/script.txt"), {
      headers: { range: "bytes=4-7" },
    });
    assert.equal(plain.status, 206);
    assert.deepEqual([...new Uint8Array(await plain.arrayBuffer())], [0x34, 0x35, 0x36, 0x37]);
  } finally {
    await api.close();
  }
});

// The reason the pad exists. Text decoding sniffs for a byte order mark before it honours the
// charset asked for, so a window that *starts* with a BOM loses bytes. These are the exact shapes
// that break an "x-user-defined" read, and they are plausible in real game data: a UTF-8 script,
// and UTF-16 text, which Shift-JIS-era engines do ship.
test("a window starting with a byte order mark still reads back intact", async () => {
  const api = await routes();
  try {
    const cases = [
      ["utf8-bom", Buffer.from([0xef, 0xbb, 0xbf, 0x41, 0x42, 0x43])],
      ["utf16-le", Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00])],
      ["utf16-be", Buffer.from([0xfe, 0xff, 0x00, 0x41, 0x00, 0x42])],
    ];
    await api.store.driver.put("games/demo/manifest.json", "{}");
    for (const [name, bytes] of cases) {
      await api.store.driver.put(`games/demo/${name}.bin`, bytes);

      const response = await fetch(api.url(`/api/vn/file/demo/${name}.bin?pad=1`), {
        headers: { range: `bytes=0-${bytes.length - 1}` },
      });
      assert.equal(response.status, 200, name);
      const got = new Uint8Array(await response.arrayBuffer());
      assert.equal(got[0], 0, `${name}: starts with the pad byte`);
      assert.deepEqual(
        [...got.subarray(1)], [...bytes],
        `${name}: a BOM at the start of the window must not be eaten`,
      );
    }
  } finally {
    await api.close();
  }
});

test("a padded read of a whole file is the file, plus one byte", async () => {
  const api = await routes();
  try {
    await api.store.driver.put("games/demo/manifest.json", "{}");
    const bytes = Buffer.from("0123456789abcdef");
    await api.store.driver.put("games/demo/whole.bin", bytes);
    const response = await fetch(api.url("/api/vn/file/demo/whole.bin?pad=1"));
    assert.equal(response.status, 200);
    const got = new Uint8Array(await response.arrayBuffer());
    assert.equal(got.length, bytes.length + 1);
    assert.equal(got[0], 0);
    assert.deepEqual([...got.subarray(1)], [...bytes]);
  } finally {
    await api.close();
  }
});

// The decode the runtime page performs, reproduced exactly. A synchronous XHR cannot ask for
// binary, so bytes arrive as "x-user-defined" text: 0x00-0x7F map to U+0000-U+007F and
// 0x80-0xFF map to U+F780-U+F7FF. `charCodeAt(i) & 0xff` recovers the byte in both halves, which
// is why the mask works — and why it is worth pinning, since getting it wrong corrupts every
// archive silently rather than failing.
const decodeUserDefined = (text) => {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
};
const encodeUserDefined = (bytes) =>
  [...bytes].map((b) => String.fromCharCode(b < 0x80 ? b : 0xf700 + b)).join("");

test("every byte value survives the engine's synchronous text read", async () => {
  const api = await routes();
  try {
    // All 256 values, including the three BOM shapes and both halves of the x-user-defined split.
    const original = Uint8Array.from({ length: 256 }, (_unused, i) => i);
    await api.store.driver.put("games/demo/manifest.json", "{}");
    await api.store.driver.put("games/demo/all-bytes.bin", Buffer.from(original));

    const response = await fetch(api.url("/api/vn/file/demo/all-bytes.bin?pad=1"), {
      headers: { range: "bytes=0-255" },
    });
    assert.equal(response.status, 200);

    // Simulate what the browser hands back: the pad byte plus the body, as x-user-defined text.
    const raw = new Uint8Array(await response.arrayBuffer());
    const asText = encodeUserDefined(raw);
    assert.equal(asText.charCodeAt(0), 0, "the pad byte arrives as NUL");

    const decoded = decodeUserDefined(asText).subarray(1);
    assert.deepEqual([...decoded], [...original], "all 256 byte values round-trip");
  } finally {
    await api.close();
  }
});

test("a file read in 8 MB-style windows reassembles byte for byte", async () => {
  const api = await routes();
  try {
    // Not 8 MB — the point is the windowing, and the seams are where a bug would hide. A pattern
    // that changes every byte makes a dropped or duplicated byte obvious.
    const size = 1000;
    const original = Uint8Array.from({ length: size }, (_unused, i) => (i * 7 + 13) & 0xff);
    await api.store.driver.put("games/demo/manifest.json", "{}");
    await api.store.driver.put("games/demo/windowed.bin", Buffer.from(original));

    const PIECE = 128;
    const assembled = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += PIECE) {
      const end = Math.min(offset + PIECE, size) - 1;
      const response = await fetch(api.url("/api/vn/file/demo/windowed.bin?pad=1"), {
        headers: { range: `bytes=${offset}-${end}` },
      });
      assert.equal(response.status, 200);
      const raw = new Uint8Array(await response.arrayBuffer());
      assert.equal(raw.length, end - offset + 2, `window at ${offset} is the pad plus the range`);
      assembled.set(decodeUserDefined(encodeUserDefined(raw)).subarray(1), offset);
    }
    assert.deepEqual([...assembled], [...original], "every window landed at the right offset");
  } finally {
    await api.close();
  }
});

// Replays, request for request, what public/vn/rlvm/index.html does when a game boots: read the
// manifest, then for each file read it in windows with ?pad=1 and reassemble. This is the whole
// cloud-streaming path end to end, minus the wasm — and the wasm is the part noberu has already
// shipped. If this passes, the engine is being fed correct bytes.
test("a staged game boots: manifest, then every file reassembles from windows", async () => {
  const api = await routes();
  try {
    // A fixture shaped like a RealLive release: nested folders, an awkward name, and a file that
    // starts with a BOM (the case the pad byte exists for).
    const original = {
      "Gameexe.ini": Buffer.from('VER=1.0\n#DLL.000="RealLive"\n'),
      "Seen.txt": Buffer.from(Uint8Array.from({ length: 900 }, (_u, i) => (i * 31 + 7) & 0xff)),
      "SEEEN/scene0001.ss": Buffer.from(Uint8Array.from({ length: 4096 }, (_u, i) => (i * 17) & 0xff)),
      "SEEEN/bom test (final).txt": Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("BOM at start")]),
      "VOICE/v0001.nwa": Buffer.from(Uint8Array.from({ length: 1024 }, (_u, i) => 0xff - (i & 0xff))),
    };
    const files = Object.entries(original).map(([path, body]) => ({ path, size: body.length }));
    await api.store.driver.put("games/demo/manifest.json", JSON.stringify({ id: "demo", files }));
    for (const [path, body] of Object.entries(original)) {
      await api.store.driver.put(`games/demo/${path}`, body);
    }

    // Step 1: the runtime reads the manifest.
    const manifest = await (await fetch(api.url("/api/vn/manifest/demo"))).json();
    assert.equal(manifest.files.length, 5);

    // Step 2: for each listed file, read it in windows and reassemble.
    const PIECE = 512; // stands in for the runtime's 8 MB; the seams are what matter
    for (const entry of manifest.files) {
      const assembled = new Uint8Array(entry.size);
      for (let offset = 0; offset < entry.size; offset += PIECE) {
        const end = Math.min(offset + PIECE, entry.size) - 1;
        const url = api.url(`/api/vn/file/demo/${entry.path.split("/").map(encodeURIComponent).join("/")}?pad=1`);
        const response = await fetch(url, { headers: { range: `bytes=${offset}-${end}` } });
        assert.equal(response.status, 200, `${entry.path} at ${offset}: HTTP ${response.status}`);
        const raw = new Uint8Array(await response.arrayBuffer());
        assert.equal(raw[0], 0, `${entry.path}: pad byte`);
        const bytes = decodeUserDefined(encodeUserDefined(raw)).subarray(1);
        assert.equal(bytes.length, end - offset + 1, `${entry.path}: window length`);
        assembled.set(bytes, offset);
      }
      assert.deepEqual(
        [...assembled], [...original[entry.path]],
        `${entry.path} did not come back intact`,
      );
    }
  } finally {
    await api.close();
  }
});

// The engine calls into Module.lazyFS by name from inside its own compiled syscall. If those names
// ever drift — a newer noberu build, a rename here — boot fails with errno -29 and nothing says
// why. Pin the contract against the actual shipped binary.
test("the runtime provides every lazyFS method the compiled engine calls", async () => {
  const { readFile: read } = await import("node:fs/promises");
  const engine = (await read(join(process.cwd(), "public/vn/rlvm/rlvm.js"), "utf8"));
  const page = (await read(join(process.cwd(), "public/vn/rlvm/index.html"), "utf8"));

  // What the wasm glue actually calls: `lazy.needs(`, `lazy.loadSync(`, `lazy.opened(`.
  const called = new Set([...engine.matchAll(/\blazy\.([a-zA-Z_]+)\(/g)].map((m) => m[1]));
  assert.ok(called.size >= 3, `expected the engine to call into lazyFS, found ${[...called]}`);

  // What the host page's makeLazyFS returns.
  const returned = page.match(/return \{([\s\S]*?)\n {6}\};/);
  assert.ok(returned, "could not find the lazyFS object in the runtime page");
  const provides = new Set([...returned[1].matchAll(/^ {8}(\w+)\(/gm)].map((m) => m[1]));

  const missing = [...called].filter((name) => !provides.has(name));
  assert.deepEqual(missing, [], `the engine calls lazyFS methods the page does not provide: ${missing}`);
});

// --- the engine-save wire format -------------------------------------------
// These files are written into a real filesystem on another device, so the path rules are the
// whole security story: a save that lands outside the save directory is not a save.

const saveSync = await import("../src/visual-novels/save-sync.js");

test("save bytes survive a round trip through base64, including every byte value", async () => {
  const all = new Uint8Array(256);
  for (let i = 0; i < 256; i++) all[i] = i;
  const back = saveSync.fromBase64(saveSync.toBase64(all));
  assert.deepEqual([...back], [...all], "a byte value did not survive base64");
});

test("a large save does not blow the call stack", async () => {
  // String.fromCharCode(...bytes) throws "Maximum call stack size exceeded" past a few tens of
  // thousands of arguments. This is the bug the chunking exists to prevent.
  const big = new Uint8Array(4 * 1024 * 1024);
  for (let i = 0; i < big.length; i++) big[i] = i & 0xff;
  const back = saveSync.fromBase64(saveSync.toBase64(big));
  assert.equal(back.length, big.length);
  assert.equal(back[big.length - 1], big[big.length - 1]);
});

test("paths that could escape the save directory are refused", async () => {
  const bad = [
    "../etc/passwd", "../../escape", "/etc/passwd", "C:\\Windows\\x", "./here",
    "a/../b", "..", "", "a//b", `x/${"y".repeat(300)}`, "trailing/",
    [...Array.from({ length: 13 }, (_, i) => `d${i}`), "file"].join("/"),  // 14 segments deep
  ];
  for (const path of bad) {
    assert.equal(saveSync.isSafePath(path), false, `"${path}" should have been refused`);
  }
  for (const path of ["saves/0001.sav", "seen.txt", "save/game.dat", "a"]) {
    assert.equal(saveSync.isSafePath(path), true, `"${path}" should have been allowed`);
  }
});

test("serializeTree drops unsafe paths, reports them, and sorts the rest", async () => {
  const tree = saveSync.serializeTree([
    { path: "saves/b.sav", data: saveSync.toBase64(new Uint8Array([2, 2])) },
    { path: "../../evil", data: "AA==" },
    { path: "/saves/a.sav", data: saveSync.toBase64(new Uint8Array([1])) },
    { path: "saves/c.sav", data: new Uint8Array([3]) },
  ]);
  assert.deepEqual(tree.rejected, ["../../evil"], "the traversal path should be reported, not dropped silently");
  assert.deepEqual(tree.files.map((f) => f.path), ["saves/a.sav", "saves/b.sav", "saves/c.sav"],
    "paths should be sorted so the same saves always produce the same blob");
  assert.equal(tree.version, 1);
  // A Uint8Array body is accepted as well as an already-encoded string.
  assert.deepEqual([...saveSync.fromBase64(tree.files[2].data)], [3]);
});

test("parseTree rejects what serializeTree would refuse", async () => {
  const parsed = saveSync.parseTree({
    files: [
      { path: "ok.sav", data: saveSync.toBase64(new Uint8Array([9, 9])) },
      { path: "../evil", data: "AA==" },
      { path: "corrupt.sav", data: "!!!not base64!!!" },
      null,
    ],
  });
  assert.deepEqual(parsed.files.map((f) => f.path), ["ok.sav"]);
  assert.deepEqual([...parsed.files[0].bytes], [9, 9]);
  assert.equal(parsed.rejected.length, 3, "traversal, bad base64 and the null entry should all be rejected");
});

test("a tampered blob round trips to nothing rather than to a traversal", async () => {
  const hostile = { version: 1, files: [{ path: "../../../../home/user/.ssh/authorized_keys", data: "AA==" }] };
  const parsed = saveSync.parseTree(hostile);
  assert.deepEqual(parsed.files, [], "nothing should survive");
  assert.equal(parsed.rejected.length, 1);
});

test("the wire format is byte-identical for the same saves in a different order", async () => {
  const a = [{ path: "z.sav", data: "AQ==" }, { path: "a.sav", data: "Ag==" }];
  const b = [{ path: "a.sav", data: "Ag==" }, { path: "z.sav", data: "AQ==" }];
  const one = JSON.stringify(saveSync.serializeTree(a));
  const two = JSON.stringify(saveSync.serializeTree(b));
  assert.equal(one, two, "upload order should not change the stored blob");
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
