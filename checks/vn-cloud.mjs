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
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

// The runtime page's own byte-reading code, imported rather than reproduced.
import {
  createCloudSource,
  stageFromManifest,
} from "../public/vn/rlvm/cloud-fs.js";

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
      const [rawPath, rawQuery = ""] = req.url.split("?");
      const params = new URLSearchParams(rawQuery);
      const key = decodeURIComponent(rawPath.replace(/^\/bucket\/?/, ""));

      // ListObjectsV2, which the s3 driver needs for quota. Honours prefix, max-keys and
      // continuation-token so paging is exercised rather than assumed.
      if (params.get("list-type") === "2") {
        const prefix = params.get("prefix") || "";
        const maxKeys = Number(params.get("max-keys") || 1000);
        const after = params.get("continuation-token") || "";
        const matching = [...objects.entries()]
          .filter(([name]) => name.startsWith(prefix))
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        const from = after ? matching.findIndex(([name]) => name > after) : 0;
        const page = matching.slice(Math.max(0, from), Math.max(0, from) + maxKeys);
        const truncated = Math.max(0, from) + maxKeys < matching.length;
        const nextToken = truncated ? page[page.length - 1][0] : "";
        const xml = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>`
          + `<Name>bucket</Name><Prefix>${prefix}</Prefix><KeyCount>${page.length}</KeyCount>`
          + `<MaxKeys>${maxKeys}</MaxKeys><IsTruncated>${truncated}</IsTruncated>`
          + (truncated ? `<NextContinuationToken>${nextToken}</NextContinuationToken>` : "")
          + page.map(([name, value]) =>
            `<Contents><Key>${name}</Key><Size>${value.length}</Size></Contents>`).join("")
          + `</ListBucketResult>`;
        seen.push({ method: "LIST", key: prefix, named: [], range: undefined, query: rawQuery });
        res.writeHead(200, { "content-type": "application/xml" });
        return res.end(xml);
      }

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
async function routes({ quota = 512 * 1024 * 1024, store: given } = {}) {
  const app = express();
  app.use(express.json({ limit: "24kb" }));
  // A caller can inject a store, which is how the routes get exercised against S3 rather than
  // only against the local disk.
  const store = given || createDiskStore(join(dir, `routes-${Math.random().toString(36).slice(2)}`), { quota });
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

// --- the runtime's own byte path, run for real ------------------------------
//
// public/vn/rlvm/cloud-fs.js is the code the browser actually runs to turn an HTTP range response
// into the bytes the engine reads. These checks import that module and drive it over real HTTP
// against the real routes, instead of re-implementing its logic here — a copy of the logic passing
// tells you nothing about the shipped file.
//
// Node has no synchronous XMLHttpRequest, which is the one thing the browser path depends on. Two
// substitutes were tried and both fail for the same underlying reason:
//
//   - curl cannot reach a socket on 127.0.0.1 in this sandbox at all — it hangs until killed.
//   - A Node child doing the fetch deadlocks, because execFileSync blocks THIS process's event
//     loop, so a server running in this process can never answer it.
//
// So the server runs in its own process, and the request is made by a short-lived Node child that
// the parent blocks on. From the caller's side that is a synchronous HTTP GET over a real socket,
// which is exactly what the browser's XHR hands cloud-fs.js.
//
// Everything above the transport — the URL, the Range header, the status and length checks, the
// x-user-defined decode and the `& 0xff` mask, the windowing, the eviction — is the shipped code.
//
// The single browser behaviour emulated is turning response bytes into an "x-user-defined" string,
// where 0x00-0x7F map to U+0000-U+007F and 0x80-0xFF map to U+F780-U+F7FF. `charCodeAt(i) & 0xff`
// recovers the byte in both halves, which is why the mask in cloud-fs.js works.
const VN_CLOUD_PATH = fileURLToPath(new URL("../server/vn-cloud.mjs", import.meta.url));

const SERVER_RUNNER = `
import express from "express";
import { createServer } from "node:http";
import { createDiskStore, installVisualNovels } from ${JSON.stringify(VN_CLOUD_PATH)};
const [dir] = process.argv.slice(2);
const app = express();
app.use(express.json({ limit: "24kb" }));
installVisualNovels(app, {
  store: createDiskStore(dir, { quota: 512 * 1024 * 1024 }),
  csrf: (_req, _res, next) => next(),
});
const http = createServer(app);
http.listen(0, "127.0.0.1", () => process.stdout.write(String(http.address().port) + "\\n"));
`;

const SYNC_GET = `
const { writeFileSync } = require("node:fs");
const [url, range, out] = process.argv.slice(2);
fetch(url, { headers: range ? { range } : {} })
  .then(async (response) => {
    writeFileSync(out, Buffer.from(await response.arrayBuffer()));
    process.stdout.write(String(response.status));
  })
  .catch((error) => {
    process.stderr.write(String((error && error.message) || error));
    process.exit(2);
  });
`;

// Boots the real routes in a child process and returns a handle. The store is opened here too, so a
// test can seed files while the server serves them off the same directory.
async function remoteRoutes(scratch) {
  const runner = join(scratch, "server.mjs");
  writeFileSync(runner, SERVER_RUNNER);
  // Bare specifiers resolve by walking up from the importing file, and the runner lives in /tmp,
  // which has no node_modules. Link the repo's in rather than moving the runner into the tree.
  symlinkSync(join(process.cwd(), "node_modules"), join(scratch, "node_modules"), "dir");
  const dataDir = join(scratch, "store");
  const child = spawn(process.execPath, [runner, dataDir], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const port = await new Promise((resolve, reject) => {
      let buffer = "";
      const timer = setTimeout(() => reject(new Error("the server never reported a port")), 20000);
      child.stdout.on("data", (chunk) => {
        buffer += chunk;
        const at = buffer.indexOf("\n");
        if (at >= 0) { clearTimeout(timer); resolve(Number(buffer.slice(0, at))); }
      });
      child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited early: ${code}`)); });
    });
    return {
      base: `http://127.0.0.1:${port}`,
      store: createDiskStore(dataDir, { quota: 512 * 1024 * 1024 }),
      close: () => { child.kill("SIGKILL"); },
    };
  } catch (error) {
    child.kill("SIGKILL");
    throw error;
  }
}

function syncXhr(baseUrl, scratch) {
  const script = join(scratch, "sync-get.cjs");
  writeFileSync(script, SYNC_GET);
  let seq = 0;
  return class SyncXhr {
    constructor() {
      this.status = 0;
      this.responseText = "";
      this._headers = {};
    }
    open(method, url) {
      this._method = method;
      this._url = new URL(url, baseUrl).href;
    }
    setRequestHeader(name, value) { this._headers[name] = value; }
    // The real one would make the browser decode as x-user-defined; done in send() instead.
    overrideMimeType() {}
    send() {
      const out = join(scratch, `body-${++seq}.bin`);
      const range = this._headers.Range || this._headers.range || "";
      // A hard timeout, so a broken read fails loudly instead of hanging the suite.
      const status = execFileSync(process.execPath, [script, this._url, range, out], {
        encoding: "utf8",
        timeout: 30000,
      });
      this.status = Number(status.trim());
      const raw = readFileSync(out);
      this.responseText = [...raw].map((b) => String.fromCharCode(b < 0x80 ? b : 0xf700 + b)).join("");
    }
  };
}

// A stand-in for Emscripten's MEMFS, complete enough for the lazy filesystem: nodes carry contents
// and a size, and lookupPath resolves a path to one. That is the whole contract rlvm relies on.
function fakeMod() {
  const nodes = new Map([["/", { mode: 0o040777, contents: null }]]);
  const FS = {
    streams: [],
    nodes,
    mkdirTree(path) {
      let current = "";
      for (const part of path.split("/").filter(Boolean)) {
        current += `/${part}`;
        if (!nodes.has(current)) nodes.set(current, { mode: 0o040777, contents: null });
      }
    },
    writeFile(path, data) {
      nodes.set(path, { mode: 0o100666, contents: data, usedBytes: data.length });
    },
    lookupPath(path) {
      const node = nodes.get(path);
      if (!node) { const error = new Error(`ENOENT ${path}`); error.errno = 44; throw error; }
      return { node };
    },
  };
  return { FS };
}

// Shaped like a RealLive release: nested folders, an awkward name, and a file that starts with a
// BOM — the case the server's pad byte exists for.
const GAME_FIXTURE = {
  "Gameexe.ini": Buffer.from('VER=1.0\n#DLL.000="RealLive"\n'),
  "Seen.txt": Buffer.from(Uint8Array.from({ length: 900 }, (_u, i) => (i * 31 + 7) & 0xff)),
  "SEEEN/scene0001.ss": Buffer.from(Uint8Array.from({ length: 4096 }, (_u, i) => (i * 17) & 0xff)),
  "SEEEN/bom test (final).txt": Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("BOM at start")]),
  "VOICE/v0001.nwa": Buffer.from(Uint8Array.from({ length: 1024 }, (_u, i) => 0xff - (i & 0xff))),
};
const FIXTURE_BYTES = Object.values(GAME_FIXTURE).reduce((sum, b) => sum + b.length, 0);

async function stageFixture(api) {
  const files = Object.entries(GAME_FIXTURE).map(([path, body]) => ({ path, size: body.length }));
  await api.store.driver.put("games/demo/manifest.json", JSON.stringify({ id: "demo", files }));
  for (const [path, body] of Object.entries(GAME_FIXTURE)) {
    await api.store.driver.put(`games/demo/${path}`, body);
  }
  return files;
}

test("the runtime's own readWhole recovers every byte value over real HTTP", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "ct-vn-xhr-"));
  const api = await remoteRoutes(scratch);
  try {
    // All 256 values: the three BOM shapes, and both halves of the x-user-defined split.
    const original = Uint8Array.from({ length: 256 }, (_u, i) => i);
    await api.store.driver.put("games/demo/manifest.json", "{}");
    await api.store.driver.put("games/demo/all-bytes.bin", Buffer.from(original));

    const source = createCloudSource({ gameId: "demo", xhr: syncXhr(api.base, scratch) });
    const bytes = source.readWhole("all-bytes.bin", original.length);
    assert.deepEqual([...bytes], [...original], "all 256 byte values survive the real decode");
  } finally {
    api.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("the runtime's own readWhole reassembles a game across window seams", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "ct-vn-xhr-"));
  const api = await remoteRoutes(scratch);
  try {
    await stageFixture(api);
    // Small pieces stand in for the runtime's 8 MB: the seams are where a bug would hide.
    const source = createCloudSource({ gameId: "demo", xhr: syncXhr(api.base, scratch), piece: 512 });
    for (const [path, body] of Object.entries(GAME_FIXTURE)) {
      const bytes = source.readWhole(path, body.length);
      assert.deepEqual([...bytes], [...body], `${path} did not come back intact`);
    }
  } finally {
    api.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("the runtime's own lazyFS stages a game, downloads nothing, then feeds correct bytes", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "ct-vn-xhr-"));
  const api = await remoteRoutes(scratch);
  try {
    await stageFixture(api);
    const manifest = await (await fetch(`${api.base}/api/vn/manifest/demo`)).json();

    const source = createCloudSource({ gameId: "demo", xhr: syncXhr(api.base, scratch), piece: 512 });
    const Mod = fakeMod();
    const staged = stageFromManifest(Mod, manifest, source, 1024 * 1024 * 1024);
    assert.equal(staged, manifest.files.length);

    // Staging downloads nothing, which is the whole reason a 5 GB game can start on a phone.
    assert.equal(Mod.lazyFS.stats().fetched, 0, "nothing is fetched by staging alone");
    assert.equal(Mod.lazyFS.stats().bytes, 0, "nothing is resident after staging");

    // A placeholder still reports the file's real size, because rlvm stat()s before it opens.
    for (const entry of manifest.files) {
      const node = Mod.FS.lookupPath(`/game/${entry.path}`).node;
      assert.equal(node.usedBytes, entry.size, `${entry.path} reports its true size before download`);
      assert.equal(Mod.lazyFS.needs(`/game/${entry.path}`), true, `${entry.path} is not loaded yet`);
    }

    // Opening one pulls exactly that file in, byte for byte.
    for (const entry of manifest.files) {
      const path = `/game/${entry.path}`;
      Mod.lazyFS.loadSync(path);
      const node = Mod.FS.lookupPath(path).node;
      assert.deepEqual([...node.contents], [...GAME_FIXTURE[entry.path]], `${entry.path} came back intact`);
      assert.equal(Mod.lazyFS.needs(path), false, `${entry.path} is resident now`);
    }
    assert.equal(Mod.lazyFS.stats().fetched, FIXTURE_BYTES, "every downloaded byte is counted");
  } finally {
    api.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("the runtime's own lazyFS drops what is not open, and rereads it correctly", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "ct-vn-xhr-"));
  const api = await remoteRoutes(scratch);
  try {
    await stageFixture(api);
    const manifest = await (await fetch(`${api.base}/api/vn/manifest/demo`)).json();
    const source = createCloudSource({ gameId: "demo", xhr: syncXhr(api.base, scratch), piece: 512 });

    const Mod = fakeMod();
    stageFromManifest(Mod, manifest, source, 1024);  // a 1 KB budget, to force the eviction path
    const first = "/game/SEEEN/scene0001.ss";  // 4096 bytes
    const second = "/game/VOICE/v0001.nwa";    // 1024 bytes

    Mod.lazyFS.loadSync(first);
    assert.equal(Mod.lazyFS.needs(first), false, "the file just opened is resident");

    Mod.lazyFS.loadSync(second);
    assert.equal(Mod.lazyFS.needs(first), true, "the unopened file was released past the budget");
    assert.ok(Mod.lazyFS.stats().evictions >= 1, "the eviction is counted");
    // Downloaded and resident are different numbers, and the section shows both: eviction frees
    // memory, but the bytes still came down the wire.
    assert.equal(Mod.lazyFS.stats().fetched, 4096 + 1024, "evicted bytes still count as downloaded");
    assert.ok(Mod.lazyFS.stats().bytes <= 4096, "resident bytes fall back toward the budget");

    // The promise eviction makes is that the file comes back correctly on the next open.
    Mod.lazyFS.loadSync(first);
    assert.deepEqual(
      [...Mod.FS.lookupPath(first).node.contents], [...GAME_FIXTURE["SEEEN/scene0001.ss"]],
      "a reread file is identical to the first read",
    );
  } finally {
    api.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("a file the engine writes to is detached from the cloud copy", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "ct-vn-xhr-"));
  const api = await remoteRoutes(scratch);
  try {
    await stageFixture(api);
    const manifest = await (await fetch(`${api.base}/api/vn/manifest/demo`)).json();
    const source = createCloudSource({ gameId: "demo", xhr: syncXhr(api.base, scratch), piece: 512 });

    const Mod = fakeMod();
    stageFromManifest(Mod, manifest, source, 1024 * 1024 * 1024);
    const path = "/game/Seen.txt";
    Mod.lazyFS.loadSync(path);
    const node = Mod.FS.lookupPath(path).node;

    // O_RDWR is 2: flags & 3 is the write-access test the engine's open flags get.
    Mod.lazyFS.opened({ node }, 2);
    assert.equal(node.lazyPath, null, "a written file is no longer the cloud file");
    assert.equal(Mod.lazyFS.needs(path), false, "and will never be re-downloaded over the top");

    // Read-only opens are tracked as most-recently-used instead, not detached.
    const other = "/game/VOICE/v0001.nwa";
    Mod.lazyFS.loadSync(other);
    Mod.lazyFS.opened({ node: Mod.FS.lookupPath(other).node }, 0);
    assert.ok(Mod.FS.lookupPath(other).node.lazyPath, "a read-only file stays a cloud file");
  } finally {
    api.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});

// Streaming has only ever been exercised against the local disk driver above, but a $0 deployment
// means an S3-shaped bucket (R2), and the two drivers differ in exactly the place that matters
// here: ranges. A range that is signed wrong, or a padded range the bucket answers differently,
// shows up as a corrupt game and nothing else. So the whole streaming path runs again against a
// bucket, including the signature check the fake bucket performs on every request.
test("game files stream byte for byte out of an S3 bucket, padded and ranged", async () => {
  const { server, seen } = fakeS3();
  const port = await listen(server);
  let api = null;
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

    const store = { driver, kind: "s3", durable: true, note: "bucket" };
    api = await routes({ store });

    const files = Object.entries(GAME_FIXTURE).map(([path, body]) => ({ path, size: body.length }));
    await driver.put("games/demo/manifest.json", JSON.stringify({ id: "demo", files }));
    for (const [path, body] of Object.entries(GAME_FIXTURE)) {
      await driver.put(`games/demo/${path}`, body);
    }

    const manifest = await (await fetch(api.url("/api/vn/manifest/demo"))).json();
    assert.equal(manifest.files.length, files.length);

    for (const entry of manifest.files) {
      const encoded = entry.path.split("/").map(encodeURIComponent).join("/");
      // Read it in windows, exactly as the runtime does.
      const PIECE = 512;
      const assembled = new Uint8Array(entry.size);
      for (let offset = 0; offset < entry.size; offset += PIECE) {
        const end = Math.min(offset + PIECE, entry.size) - 1;
        const response = await fetch(api.url(`/api/vn/file/demo/${encoded}?pad=1`), {
          headers: { range: `bytes=${offset}-${end}` },
        });
        assert.equal(response.status, 200, `${entry.path} at ${offset}: HTTP ${response.status}`);
        const raw = new Uint8Array(await response.arrayBuffer());
        assert.equal(raw.length, end - offset + 2, `${entry.path} at ${offset}: pad plus the range`);
        assert.equal(raw[0], 0, `${entry.path} at ${offset}: the pad byte is there`);
        assembled.set(raw.subarray(1), offset);
      }
      assert.deepEqual([...assembled], [...GAME_FIXTURE[entry.path]], `${entry.path} streamed intact`);
    }

    // The bucket refuses anything whose range header is not in the signed header list, so a
    // surviving round trip is also proof the range is being signed.
    const ranged = seen.filter((request) => request.range);
    assert.ok(ranged.length > 0, "the stream made ranged requests");
    for (const request of ranged) {
      assert.ok(request.named.includes("range"), `range was not signed on ${request.key}`);
    }
  } finally {
    if (api) await api.close();
    await close(server);
  }
});

// Saving against a bucket used to fail outright: the save route asks the driver how full the vault
// is before every write, and the s3 driver did not implement that at all, so it threw and every
// save answered 500. Both halves belong in one check — the round trip and the cap — because the cap
// is what forced the listing into existence.
test("saves round-trip out of an S3 bucket, and the vault cap is enforced there too", async () => {
  const { server } = fakeS3();
  const port = await listen(server);
  let api = null;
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
    api = await routes({ store: { driver, quota: 1024 } });

    const put = (slot, text) => fetch(api.url(`/api/vn/saves/kanon/${slot}`), {
      method: "PUT",
      headers: { "x-vn-vault": VAULT, "content-type": "application/octet-stream" },
      body: Buffer.from(text),
    });

    // A write at all is the regression: this is the call that used to throw.
    const first = await put("slot1", "a".repeat(20));
    assert.equal(first.status, 200, `the first save should have stored, got ${first.status}`);

    const back = await fetch(api.url("/api/vn/saves/kanon/slot1"), { headers: { "x-vn-vault": VAULT } });
    assert.equal(back.status, 200);
    assert.equal((await back.text()), "a".repeat(20), "the save came back byte for byte");

    // The route also writes an index beside each save, so the exact headroom is not worth guessing
    // at: this save is simply far larger than what is left of a 1024-byte vault, and is well under
    // the 512 KB per-save limit so the cap is what refuses it.
    const overflow = await put("slot2", "b".repeat(2000));
    assert.equal(overflow.status, 507, "the vault cap should have stopped this");
    assert.equal((await overflow.json()).code, "VN_QUOTA");
  } finally {
    if (api) await api.close();
    await close(server);
  }
});

// A bucket answers at most 1000 keys per listing, so summing a prefix has to page. The keys go
// straight into the fake bucket rather than through the driver, so 2500 of them cost nothing to set
// up and the paging is what is actually being exercised.
test("the s3 driver sums a prefix across list pages", async () => {
  const { server, objects, seen } = fakeS3();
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

    const count = 2500;
    for (let i = 0; i < count; i++) objects.set(`vault/x/${String(i).padStart(5, "0")}`, Buffer.alloc(3));
    objects.set("other/y/0", Buffer.alloc(999));  // outside the prefix, must not be counted

    assert.equal(await driver.listBytes("vault/x/"), count * 3);
    const lists = seen.filter((request) => request.method === "LIST");
    assert.equal(lists.length, 3, "2500 keys at 1000 a page is three requests");
    for (const request of lists) {
      assert.match(request.query, /(^|&)prefix=vault%2Fx%2F/, "the prefix is sent encoded");
    }
  } finally {
    await close(server);
  }
});

// The list request signs a query, and S3 recomputes it from what arrived on the wire. Passing the
// value raw and passing it pre-encoded have to produce the same signature, or one of the two 403s
// and it will not be obvious which.
test("a query value signs the same whether it is raw or already encoded", () => {
  const sign = (url) => signS3Request({
    method: "GET", url, headers: {}, body: "",
    ...CREDS, region: "us-east-1", now: SUITE_NOW, withPayloadHeader: false,
  }).authorization;
  const base = "https://account.r2.cloudflarestorage.com/bucket";
  assert.equal(sign(`${base}?prefix=vault/`), sign(`${base}?prefix=vault%2F`));
  assert.equal(
    sign(`${base}?list-type=2&prefix=vault/&continuation-token=a+b/c=`),
    sign(`${base}?continuation-token=a%2Bb%2Fc%3D&list-type=2&prefix=vault%2F`),
    "order and encoding should not change the signature",
  );
});

// Every route, against a bucket. The two bugs found in the s3 driver were both places where it
// disagreed with the disk driver's shape, and neither was visible on disk. Rather than audit the
// drivers by eye again, this walks the public surface a reader actually touches and asserts it
// behaves the same over S3 as it does over disk.
test("the whole route surface works against an S3 bucket", async () => {
  const { server } = fakeS3();
  const port = await listen(server);
  let api = null;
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
    api = await routes({ store: { driver, quota: 512 * 1024 } });
    const vault = { "x-vn-vault": VAULT };

    // What the section shows to explain where saves live.
    const storage = await (await fetch(api.url("/api/vn/storage"))).json();
    assert.equal(storage.driver, "s3");
    assert.equal(storage.durable, true, "a bucket survives a restart, and the section says so");

    // The shelf.
    const shelf = { games: [{ id: "kanon", title: "Kanon", engine: "rlvm", language: "Japanese" }] };
    const putCatalog = await fetch(api.url("/api/vn/catalog"), {
      method: "PUT", headers: { ...vault, "content-type": "application/json" }, body: JSON.stringify(shelf),
    });
    assert.equal(putCatalog.status, 200, `PUT catalog: ${putCatalog.status}`);
    assert.deepEqual((await (await fetch(api.url("/api/vn/catalog"), { headers: vault })).json()).games, shelf.games);

    // A game's file list, and one of its files.
    await driver.put("games/kanon/manifest.json", JSON.stringify({ id: "kanon", files: [{ path: "Seen.txt", size: 5 }] }));
    await driver.put("games/kanon/Seen.txt", Buffer.from("hello"));
    const manifest = await (await fetch(api.url("/api/vn/manifest/kanon"), { headers: vault })).json();
    assert.equal(manifest.files.length, 1);
    const file = await fetch(api.url("/api/vn/file/kanon/Seen.txt"));
    assert.equal(file.status, 200);
    assert.equal(await file.text(), "hello");

    // Reading position.
    const putState = await fetch(api.url("/api/vn/state/progress"), {
      method: "PUT", headers: { ...vault, "content-type": "application/json" },
      body: JSON.stringify({ game: "kanon", scene: 12 }),
    });
    assert.equal(putState.status, 200, `PUT state: ${putState.status}`);
    assert.equal((await (await fetch(api.url("/api/vn/state/progress"), { headers: vault })).json()).scene, 12);

    // Saves: write, list, read, forget.
    const wrote = await fetch(api.url("/api/vn/saves/kanon/slot1"), {
      method: "PUT", headers: { ...vault, "content-type": "application/octet-stream" }, body: Buffer.from("bytes"),
    });
    assert.equal(wrote.status, 200, `PUT save: ${wrote.status}`);
    const listed = await (await fetch(api.url("/api/vn/saves/kanon"), { headers: vault })).json();
    assert.deepEqual(listed.slots.map((s) => s.slot), ["slot1"]);
    const read = await fetch(api.url("/api/vn/saves/kanon/slot1"), { headers: vault });
    assert.equal(await read.text(), "bytes");
    const forgotten = await fetch(api.url("/api/vn/saves/kanon/slot1"), { method: "DELETE", headers: vault });
    assert.equal(forgotten.status, 200, `DELETE save: ${forgotten.status}`);
    assert.equal((await fetch(api.url("/api/vn/saves/kanon/slot1"), { headers: vault })).status, 404);

    // A save from another vault must not be readable with this one.
    const other = await fetch(api.url("/api/vn/state/progress"), {
      headers: { "x-vn-vault": "a-different-phrase" },
    });
    assert.equal(other.status, 404, "a vault only sees its own state");
  } finally {
    if (api) await api.close();
    await close(server);
  }
});

// The engine calls into Module.lazyFS by name from inside its own compiled syscall. If those names
// ever drift — a newer noberu build, a rename here — boot fails with errno -29 and nothing says
// why. Pin the contract against the actual shipped binary.
test("the runtime provides every lazyFS method the compiled engine calls", async () => {
  const { readFile: read } = await import("node:fs/promises");
  const engine = (await read(join(process.cwd(), "public/vn/rlvm/rlvm.js"), "utf8"));
  const page = (await read(join(process.cwd(), "public/vn/rlvm/index.html"), "utf8"));
  const source = (await read(join(process.cwd(), "public/vn/rlvm/cloud-fs.js"), "utf8"));

  // The extraction into a module is only safe if the page still actually loads it. Without this,
  // a broken import path would leave a page that syntax-checks and then boots into nothing.
  assert.match(page, /import \{[^}]*stageFromManifest[^}]*\} from "\.\/cloud-fs\.js"/,
    "the runtime page must import the byte path from cloud-fs.js");

  // What the wasm glue actually calls: `lazy.needs(`, `lazy.loadSync(`, `lazy.opened(`.
  const called = new Set([...engine.matchAll(/\blazy\.([a-zA-Z_]+)\(/g)].map((m) => m[1]));
  assert.ok(called.size >= 3, `expected the engine to call into lazyFS, found ${[...called]}`);

  // What makeLazyFS returns. This is the object the engine receives as Module.lazyFS.
  const returned = source.match(/export function makeLazyFS[\s\S]*?return \{([\s\S]*?)\n {2}\};/);
  assert.ok(returned, "could not find the lazyFS object in cloud-fs.js");
  const provides = new Set([...returned[1].matchAll(/^ {4}(\w+)\(/gm)].map((m) => m[1]));

  const missing = [...called].filter((name) => !provides.has(name));
  assert.deepEqual(missing, [], `the engine calls lazyFS methods we do not provide: ${missing}`);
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
