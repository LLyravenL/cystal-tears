// Visual novels, kept in the cloud instead of the phone.
//
// The visual-novel engines (the ones noberu runs) are compiled to WebAssembly and read their game
// files through a filesystem that only exists inside the browser tab. That is the part that cannot
// move: a wasm engine cannot open a file that lives on a server. Everything *around* it can.
//
//   saves, settings, reading progress   -> small, and they belong on a server so a phone and a
//                                          tablet keep the same place in the story
//   the games themselves                -> big, and they belong on a server too, but as a stream:
//                                          the browser pulls the slice an engine asks for, holds
//                                          it in a bounded cache, and throws it away. A 3 GB game
//                                          then costs the phone a few tens of MB, not 3 GB.
//
// So this module is a small object store with a range-request front door. Three drivers, one
// interface:
//
//   disk     local files. Works on a laptop and on Render's scratch disk (which is wiped on
//            restart — fine for a cache, wrong for saves you care about).
//   s3       anything that speaks the S3 API: Cloudflare R2 (no egress fee, which matters when
//            the thing being served is gigabytes), Backblaze B2, MinIO, AWS S3.
//   memory   nothing on disk at all, for tests and for a demo that does not have to survive.
//
// Nothing here knows what a save contains. The browser encrypts before it sends (see
// src/visual-novels/cloud-store.js), so the store only ever holds opaque blobs under a prefix
// derived from a vault key the server never sees in clear.

import { createHash, createHmac } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, writeFile, rm, stat } from "node:fs/promises";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";

// --- keys ------------------------------------------------------------------

// A vault key is a passphrase the reader types on each device. Only its hash is ever used as a
// storage prefix, so two devices that know the same phrase share a vault without the server
// needing accounts — and the server still cannot read what is in it.
export function vaultPrefix(vault) {
  const phrase = String(vault || "").trim();
  if (phrase.length < 8) return null;
  return createHash("sha256").update(`cystal-tears-vn|${phrase}`).digest("hex").slice(0, 32);
}

// A slot name is caller-supplied, which makes it a path-injection attempt waiting to happen.
// Everything is flattened to [a-z0-9-_] and capped; anything that would have escaped is refused
// outright rather than quietly rewritten.
export function safeSegment(value, max = 80) {
  const text = String(value || "").trim();
  if (!text || text.length > max) return null;
  if (text !== normalize(text) || text.includes("..") || text.includes(sep) || text.includes("/")) return null;
  return /^[a-z0-9._-]+$/i.test(text) ? text : null;
}

// Game files live under `games/<id>/<anything the game shipped>`, and "anything" legitimately
// includes folders (`data/pictures/actor/1.png`) and awkward names. Segments are checked one at a
// time and the joined result is resolved again, so `a/../../etc/passwd` cannot survive either pass.
//
// This returns a *store key*, not a filesystem path: the drivers take keys and each maps them onto
// its own backend (a directory on disk, a prefix in a bucket). Returning an absolute path here
// would be meaningless to the s3 driver.
export function safeGamePath(root, relPath) {
  const parts = String(relPath || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || parts.length > 24) return null;
  if (parts.some((part) => part === "." || part === ".." || part.length > 200)) return null;
  const target = resolve(root, ...parts);
  return target.startsWith(resolve(root) + sep) ? parts.join("/") : null;
}

// --- the s3 signer ---------------------------------------------------------

// Hand-rolled SigV4 because the alternative is pulling in the AWS SDK (which is most of the
// dependency budget on its own) to make four kinds of request. Verified in checks/vn-cloud.mjs
// against AWS's own published test vector for the "get-vanilla" case.
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");

// SigV4 encodes with RFC 3986's unreserved set — only A-Z a-z 0-9 - . _ ~ survive. JavaScript's
// encodeURIComponent also lets ! ' ( ) * through, and S3 keys are full of them ("bg (final).png"),
// so those four are escaped by hand. Getting this wrong is invisible until a file with a
// parenthesis in its name 403s.
const rfc3986 = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
  `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// A path is signed encoded, with separators left alone. An escape that is already there is kept
// as-is: keys arrive pre-encoded from objectUrl(), and encoding that `%` a second time would turn
// `bg%20x.png` into `bg%2520x.png` and 403 every file with a space in its name. The `u` flag
// matters — a character outside the BMP is one code point, not two half-encoded ones.
const encodePath = (value) => String(value).replace(/%[0-9A-Fa-f]{2}|[^%]/gu, (piece) => {
  if (piece.startsWith("%")) return piece.toUpperCase();
  if (piece === "/" || /^[A-Za-z0-9\-._~]$/.test(piece)) return piece;
  return rfc3986(piece);
});

// A query value is signed encoded, and like encodePath an escape already present is left alone. S3
// decodes a received query value and re-encodes it before comparing signatures, so a value handed
// over pre-encoded must not have its `%` encoded a second time — `prefix=ab%2F` would become
// `prefix=ab%252F` and 403. Passing the same value raw also works, since a raw `/` encodes to the
// same `%2F`; both spellings sign identically, which checks/vn-cloud.mjs pins.
const encodeQueryValue = (value) => String(value).replace(/%[0-9A-Fa-f]{2}|[\s\S]/gu, (piece) => {
  // Length 3 means the first alternative matched, i.e. a real escape. A `%` NOT followed by two
  // hex digits falls through to the second alternative and gets encoded as %25 — matching it with
  // `[^%]` instead would leave it alone entirely, which is the bug AWS's
  // post-vanilla-query-nonunreserved vector (`?@#$%^&...`) catches.
  if (piece.length === 3 && piece.startsWith("%")) return piece.toUpperCase();
  if (/^[A-Za-z0-9\-._~]$/.test(piece)) return piece;
  return rfc3986(piece);
});

// `withPayloadHeader` is what S3 wants: it requires x-amz-content-sha256 on the request, and a
// header that is sent must be a header that is signed. It is switchable because AWS's own
// signature test suite signs requests that do not carry it — and that suite is how this function
// is checked (checks/vn-cloud.mjs runs the official vectors against it).
export function signS3Request({
  method,
  url,
  headers = {},
  body = "",
  region,
  service = "s3",
  accessKeyId,
  secretAccessKey,
  now = new Date(),
  withPayloadHeader = true,
}) {
  // Parsed by hand rather than with `new URL`: in a raw request line a `#` is an ordinary query
  // character, but URL parsing would read it as the start of a fragment and sign half the query.
  const at = String(url).indexOf("?");
  const base = at < 0 ? url : url.slice(0, at);
  const rawQuery = at < 0 ? "" : url.slice(at + 1);
  const hostPath = /^(?:https?:\/\/)?([^/]+)(\/.*)?$/.exec(base) || [];
  const host = hostPath[1] || base;
  const path = hostPath[2] || "/";

  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const signed = {
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])),
    host,
    "x-amz-date": amzDate,
  };
  if (withPayloadHeader) signed["x-amz-content-sha256"] = payloadHash;

  const names = Object.keys(signed).sort();
  const canonicalHeaders = names.map((name) => `${name}:${signed[name]}\n`).join("");
  // Sorted by encoded name, then encoded value: S3 reads the query in that order, and a request
  // signed in a different order is rejected no matter how correct each part is. A parameter with
  // no `=` keeps an empty value rather than becoming `undefined`.
  const query = rawQuery.split("&").filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf("=");
      return eq < 0
        ? [encodeQueryValue(pair), ""]
        : [encodeQueryValue(pair.slice(0, eq)), encodeQueryValue(pair.slice(eq + 1))];
    })
    .sort(([ka, va], [kb, vb]) => (ka === kb ? (va < vb ? -1 : va > vb ? 1 : 0) : ka < kb ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  const canonicalRequest = [
    method.toUpperCase(),
    encodePath(path),
    query,
    canonicalHeaders,
    names.join(";"),
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const signature = createHmac("sha256", hmac(hmac(hmac(kDate, region), service), "aws4_request"))
    .update(stringToSign).digest("hex");

  return {
    ...signed,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, `
      + `SignedHeaders=${names.join(";")}, Signature=${signature}`,
  };
}

// --- drivers ---------------------------------------------------------------

const buffer = (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value));

// Keys are always shaped like `vault/<hex>/saves/<game>/<slot>` or `games/<id>/path`. They are
// joined onto a root here, and every driver re-checks the result stays inside that root.
const localPath = (root, key) => {
  const parts = String(key).split("/").filter(Boolean);
  if (!parts.length || parts.some((p) => p === ".." || p === ".")) return null;
  const target = resolve(root, ...parts);
  return target.startsWith(resolve(root) + sep) ? target : null;
};

function diskDriver(root) {
  const driver = {
    kind: "disk",
    label: `local disk (${root})`,
    root: resolve(root),
    async put(key, value) {
      const file = localPath(root, key);
      if (!file) throw Object.assign(new Error("refused key"), { status: 400 });
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, buffer(value));
      return { size: buffer(value).length };
    },
    async get(key) {
      const file = localPath(root, key);
      if (!file) return null;
      try {
        return { body: await readFile(file) };
      } catch {
        return null;
      }
    },
    async head(key) {
      const file = localPath(root, key);
      if (!file) return null;
      try {
        const info = await stat(file);
        return { size: info.size };
      } catch {
        return null;
      }
    },
    async del(key) {
      const file = localPath(root, key);
      if (!file) return false;
      try {
        await rm(file, { force: true });
        return true;
      } catch {
        return false;
      }
    },
    // A slice of a file, without reading the rest of it. This is what makes streaming a multi-GB
    // game to a phone possible: the read never touches bytes outside the requested window.
    async slice(key, start, end) {
      const file = localPath(root, key);
      if (!file) return null;
      try {
        const info = await stat(file);
        const from = Math.max(0, start ?? 0);
        const to = Math.min(info.size - 1, end ?? info.size - 1);
        if (from > to || from >= info.size) return { status: 416, size: info.size };
        return { status: 206, size: info.size, stream: createReadStream(file, { start: from, end: to }) };
      } catch {
        return null;
      }
    },
    // What one prefix occupies. Only ever called on a write, to enforce the vault cap, so an
    // estimate from the directory tree is good enough.
    async listBytes(prefix) {
      let total = 0;
      const walk = async (dir) => {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
          if (entry.isDirectory()) await walk(join(dir, entry.name));
          else total += (await stat(join(dir, entry.name))).size;
        }
      };
      const base = localPath(root, prefix);
      if (!base) return 0;
      try {
        await walk(base);
      } catch { /* nothing stored under it yet */ }
      return total;
    },
  };
  return driver;
}

function memoryDriver() {
  const blobs = new Map();
  return {
    kind: "memory",
    label: "memory (lost on restart)",
    async put(key, value) {
      const bytes = buffer(value);
      blobs.set(key, bytes);
      return { size: bytes.length };
    },
    async get(key) {
      const bytes = blobs.get(key);
      return bytes ? { body: bytes } : null;
    },
    async head(key) {
      const bytes = blobs.get(key);
      return bytes ? { size: bytes.length } : null;
    },
    async del(key) {
      return blobs.delete(key);
    },
    async slice(key, start, end) {
      const bytes = blobs.get(key);
      if (!bytes) return null;
      const from = Math.max(0, start ?? 0);
      const to = Math.min(bytes.length - 1, end ?? bytes.length - 1);
      if (from > to || from >= bytes.length) return { status: 416, size: bytes.length };
      return { status: 206, size: bytes.length, stream: Readable.from([bytes.subarray(from, to + 1)]) };
    },
    async listBytes(prefix) {
      let total = 0;
      for (const [key, bytes] of blobs) if (key.startsWith(prefix)) total += bytes.length;
      return total;
    },
  };
}

function s3Driver({ endpoint, bucket, region, accessKeyId, secretAccessKey }) {
  const objectUrl = (key) => `${String(endpoint).replace(/\/$/, "")}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const request = (method, key, { body = "", headers = {} } = {}) => {
    const signed = signS3Request({
      method, url: objectUrl(key), headers, body,
      region, accessKeyId, secretAccessKey,
    });
    return fetch(objectUrl(key), {
      method,
      headers: { ...signed, ...headers },
      body: body === "" ? undefined : body,
      signal: AbortSignal.timeout(60000),
    });
  };
  const statusOf = (response) => {
    if (response.status === 404 || response.status === 403) return null;
    if (!response.ok) {
      const error = new Error(`s3 answered ${response.status}`);
      error.status = response.status >= 500 ? 502 : response.status;
      throw error;
    }
    return response;
  };
  return {
    kind: "s3",
    label: `s3 (${bucket})`,
    async put(key, value) {
      const bytes = buffer(value);
      statusOf(await request("PUT", key, { body: bytes }));
      return { size: bytes.length };
    },
    async get(key) {
      const response = statusOf(await request("GET", key));
      return response ? { body: Buffer.from(await response.arrayBuffer()) } : null;
    },
    async head(key) {
      const response = statusOf(await request("HEAD", key));
      return response ? { size: Number(response.headers.get("content-length") || 0) } : null;
    },
    async del(key) {
      return Boolean(statusOf(await request("DELETE", key)));
    },
    // Range goes in as a signed header: S3 rejects a request whose signature does not cover the
    // headers it sends, so `range` has to be part of the canonical request.
    async slice(key, start, end) {
      const head = await this.head(key);
      if (!head) return null;
      const from = Math.max(0, start ?? 0);
      const to = Math.min(head.size - 1, end ?? head.size - 1);
      if (from > to || from >= head.size) return { status: 416, size: head.size };
      const response = statusOf(await request("GET", key, { headers: { range: `bytes=${from}-${to}` } }));
      if (!response) return null;
      // fetch hands back a web ReadableStream, and the route pipes its answer straight to the
      // response. The disk and memory drivers both return a Node stream, so convert here rather
      // than at the call site: without this every ranged read of a game file 500s against a real
      // bucket with "slice.stream.pipe is not a function".
      return {
        status: 206,
        size: head.size,
        stream: Readable.fromWeb(response.body),
        contentType: response.headers.get("content-type") || undefined,
      };
    },
    // What one prefix occupies. The save route calls this on every write to enforce the vault cap,
    // so a driver without it does not merely skip quota checking — it throws, and no save can be
    // written at all. ListObjectsV2, paged: a bucket answers at most 1000 keys at a time.
    async listBytes(prefix) {
      let total = 0;
      let token = "";
      const root = `${String(endpoint).replace(/\/$/, "")}/${bucket}`;
      for (;;) {
        // Values go on the wire pre-encoded, and signS3Request leaves an escape that is already
        // there alone, so the signature matches what the bucket recomputes.
        const query = ["list-type=2", `prefix=${encodeURIComponent(prefix)}`, "max-keys=1000"];
        if (token) query.push(`continuation-token=${encodeURIComponent(token)}`);
        const url = `${root}?${query.join("&")}`;
        const signed = signS3Request({ method: "GET", url, region, accessKeyId, secretAccessKey });
        const response = await fetch(url, { headers: signed, signal: AbortSignal.timeout(60000) });
        if (!response.ok) {
          const error = new Error(`s3 list answered ${response.status}`);
          error.status = response.status >= 500 ? 502 : response.status;
          throw error;
        }
        const xml = await response.text();
        for (const size of xml.matchAll(/<Size>(\d+)<\/Size>/g)) total += Number(size[1]);
        if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) break;
        const next = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml);
        if (!next) break;
        // The token is XML text, so entities have to come back before it is used again.
        token = next[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
      }
      return total;
    },
  };
}

// Which store a deploy gets, from its environment. Set VN_DRIVER=s3 and the four R2/S3 values and
// nothing else changes; leave them out and it falls back to disk, which is what a laptop wants.
export function createStoreFromEnv(env = process.env, { log = () => {} } = {}) {
  const root = env.VN_CLOUD_DIR || join(process.cwd(), ".vn-cloud");
  const quota = Number(env.VN_CLOUD_QUOTA_MB || 512) * 1024 * 1024;
  if (env.VN_DRIVER === "s3" || env.VN_S3_ENDPOINT) {
    const missing = ["VN_S3_ENDPOINT", "VN_S3_BUCKET", "VN_S3_REGION", "VN_S3_KEY_ID", "VN_S3_SECRET"]
      .filter((name) => !env[name]);
    if (missing.length) {
      log(`visual novels: s3 asked for but ${missing.join(", ")} missing — falling back to disk`);
    } else {
      return {
        driver: s3Driver({
          endpoint: env.VN_S3_ENDPOINT,
          bucket: env.VN_S3_BUCKET,
          region: env.VN_S3_REGION,
          accessKeyId: env.VN_S3_KEY_ID,
          secretAccessKey: env.VN_S3_SECRET,
        }),
        quota,
      };
    }
  }
  if (env.VN_DRIVER === "memory") return { driver: memoryDriver(), quota };
  return { driver: diskDriver(root), quota };
}

// --- routes ----------------------------------------------------------------

// A save blob is small by nature (a Ren'Py save is tens of KB). The cap exists so one bad client
// cannot turn the saves bucket into a file host.
const MAX_BLOB = 512 * 1024;
const MAX_JSON = 64 * 1024;
const SLOTS_PER_GAME = 64;

// One zero byte, written ahead of a padded slice. See the `?pad=1` note on the file route.
const PAD_BYTE = Buffer.from([0]);

export function installVisualNovels(app, { store, csrf, asyncRoute, log = () => {} } = {}) {
  const { driver, quota } = store;
  // index.mjs has its own asyncRoute; defaulting to the same thing keeps this usable on its own
  // (the checks, a script, a different mount) without inventing a second convention.
  const wrap = asyncRoute || ((fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next));
  const guarded = csrf || ((_req, _res, next) => next());

  // The vault comes in as a header rather than in the path, so it never lands in a server log or a
  // proxy's access line.
  const vaultOf = (req, res) => {
    const prefix = vaultPrefix(req.get("x-vn-vault") || req.query.vault);
    if (!prefix) {
      res.status(400).json({ error: "A vault key of at least 8 characters is needed.", code: "VN_NO_VAULT" });
      return null;
    }
    return prefix;
  };

  // index.mjs mounts `express.json({ limit: "24kb" })` for every route, so by the time a request
  // gets here the stream may already be drained. Two cases, handled explicitly:
  //
  //   content-type: application/json        express.json parsed it — read req.body back out. Its
  //                                         24kb cap is fine for settings and the catalog, which
  //                                         are small documents.
  //   content-type: application/octet-stream express.json ignores it, the stream is still intact,
  //                                         and it is read here under the (much larger) save cap.
  //                                         Saves are opaque encrypted blobs, so octet-stream is
  //                                         what they are anyway.
  const readBody = async (req, limit) => {
    // Express 5's body-parser leaves `req.readable` false and `req.readableEnded` true once it has
    // drained the stream; the older `req._body` flag it used to set is gone, so checking for that
    // alone silently reads an empty body.
    if (req.readableEnded || req._body) {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? ""));
      if (body.length > limit) throw Object.assign(new Error("too large"), { status: 413 });
      return body;
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > limit) {
        const error = new Error("too large");
        error.status = 413;
        throw error;
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  };

  // How much room this deploy has, and which backend is behind it. The section shows this so
  // "cloud" is not a mystery: a disk-backed store is wiped when Render restarts, and the reader
  // should be able to see that.
  app.get("/api/vn/storage", (_req, res) =>
    res.json({
      driver: driver.kind,
      label: driver.label,
      quotaBytes: quota,
      durable: driver.kind !== "memory",
      // R2 is the one worth naming: no egress fee, which is the whole cost question when the
      // payload is gigabytes of game data.
      note: driver.kind === "s3" ? "Object store; safe across restarts." :
        driver.kind === "disk" ? "Server scratch disk. Wiped on restart — treat as a cache." :
          "In-memory. For testing only.",
    }));

  // The shelf: what games exist and where their files live. Kept as one small document so adding
  // a title is a data edit, not a deploy.
  app.get("/api/vn/catalog", wrap(async (_req, res) => {
    const stored = await driver.get("catalog.json");
    res.json(stored ? JSON.parse(stored.body.toString("utf8")) : { games: [] });
  }));
  app.put("/api/vn/catalog", guarded, wrap(async (req, res) => {
    const body = await readBody(req, MAX_JSON);
    const parsed = JSON.parse(body.toString("utf8"));
    if (!parsed || !Array.isArray(parsed.games)) return res.status(400).json({ error: "Expected { games: [] }." });
    await driver.put("catalog.json", JSON.stringify(parsed));
    res.json({ ok: true, games: parsed.games.length });
  }));

  // Settings and reading progress: text position, theme, which line the reader stopped on.
  app.get("/api/vn/state/:slot", wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const slot = safeSegment(req.params.slot);
    if (!slot) return res.status(400).json({ error: "Bad slot name.", code: "VN_BAD_SLOT" });
    const stored = await driver.get(`${vault}/state/${slot}`);
    if (!stored) return res.status(404).json({ error: "Nothing saved here yet.", code: "VN_EMPTY" });
    res.json(JSON.parse(stored.body.toString("utf8")));
  }));
  app.put("/api/vn/state/:slot", guarded, wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const slot = safeSegment(req.params.slot);
    if (!slot) return res.status(400).json({ error: "Bad slot name.", code: "VN_BAD_SLOT" });
    const body = await readBody(req, MAX_JSON);
    JSON.parse(body.toString("utf8")); // refuses garbage before it is stored
    await driver.put(`${vault}/state/${slot}`, body);
    res.json({ ok: true, bytes: body.length });
  }));

  // Save slots. The blob is opaque: encrypted in the browser with a key derived from the vault
  // phrase, so a leaked bucket is a bucket of noise.
  app.get("/api/vn/saves/:game", wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const game = safeSegment(req.params.game);
    if (!game) return res.status(400).json({ error: "Bad game name.", code: "VN_BAD_GAME" });
    const index = await driver.get(`${vault}/saves/${game}/index.json`);
    res.json(index ? JSON.parse(index.body.toString("utf8")) : { game, slots: [] });
  }));
  // One save, as stored. It comes back exactly as it went up — an opaque blob the server never
  // looks inside. Decrypting it is the browser's job (src/visual-novels/cloud-store.js), which is
  // why this is octet-stream and not JSON.
  app.get("/api/vn/saves/:game/:slot", wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const game = safeSegment(req.params.game);
    const slot = safeSegment(req.params.slot);
    if (!game || !slot) return res.status(400).json({ error: "Bad game or slot name.", code: "VN_BAD_GAME" });
    const stored = await driver.get(`${vault}/saves/${game}/${slot}`);
    if (!stored) return res.status(404).json({ error: "No such save.", code: "VN_NO_SAVE" });
    res.set("Cache-Control", "no-store");
    res.type("application/octet-stream").send(stored.body);
  }));
  app.put("/api/vn/saves/:game/:slot", guarded, wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const game = safeSegment(req.params.game);
    const slot = safeSegment(req.params.slot);
    if (!game || !slot) return res.status(400).json({ error: "Bad game or slot name.", code: "VN_BAD_GAME" });

    const indexKey = `${vault}/saves/${game}/index.json`;
    const current = await driver.get(indexKey);
    const index = current ? JSON.parse(current.body.toString("utf8")) : { game, slots: [] };
    if (!index.slots.some((s) => s.slot === slot) && index.slots.length >= SLOTS_PER_GAME) {
      return res.status(413).json({ error: `That is ${SLOTS_PER_GAME} saves for one game.`, code: "VN_TOO_MANY_SLOTS" });
    }

    const body = await readBody(req, MAX_BLOB);
    if (body.length > MAX_BLOB) return res.status(413).json({ error: "That save is too large.", code: "VN_TOO_BIG" });

    // A vault is capped overall, so a runaway client cannot fill the bucket.
    if (quota) {
      const listed = await driver.listBytes(`${vault}/`);
      if (listed + body.length > quota) {
        return res.status(507).json({ error: "The visual-novel store is full.", code: "VN_QUOTA" });
      }
    }

    await driver.put(`${vault}/saves/${game}/${slot}`, body);
    const entry = { slot, bytes: body.length, updated: Date.now() };
    index.slots = [...index.slots.filter((s) => s.slot !== slot), entry].sort((a, b) => a.slot.localeCompare(b.slot));
    await driver.put(indexKey, JSON.stringify(index));
    res.json({ ok: true, ...entry });
  }));
  app.delete("/api/vn/saves/:game/:slot", guarded, wrap(async (req, res) => {
    const vault = vaultOf(req, res);
    if (!vault) return;
    const game = safeSegment(req.params.game);
    const slot = safeSegment(req.params.slot);
    if (!game || !slot) return res.status(400).json({ error: "Bad game or slot name.", code: "VN_BAD_GAME" });
    await driver.del(`${vault}/saves/${game}/${slot}`);
    const indexKey = `${vault}/saves/${game}/index.json`;
    const current = await driver.get(indexKey);
    const index = current ? JSON.parse(current.body.toString("utf8")) : { game, slots: [] };
    index.slots = index.slots.filter((s) => s.slot !== slot);
    await driver.put(indexKey, JSON.stringify(index));
    res.json({ ok: true });
  }));

  // The file list for one game, so the browser knows what it may ask for without holding any of
  // it. Generated when a game is uploaded; see VISUAL-NOVELS.md.
  app.get("/api/vn/manifest/:game", wrap(async (req, res) => {
    const game = safeSegment(req.params.game);
    if (!game) return res.status(400).json({ error: "Bad game name.", code: "VN_BAD_GAME" });
    const manifest = await driver.get(`games/${game}/manifest.json`);
    if (!manifest) return res.status(404).json({ error: "No such game on the server.", code: "VN_NO_GAME" });
    res.set("Cache-Control", "public, max-age=3600");
    res.type("application/json").send(manifest.body);
  }));

  // One file of one game, as a range. Mounted with `use` rather than a wildcard route: Express 5
  // changed wildcard syntax and this path is legitimately arbitrary (`data/pictures/actor/1.png`).
  //
  // Cross-Origin-Resource-Policy: cross-origin is not optional. The engine tabs run cross-origin
  // isolated (COEP: require-corp) so they can use threads, and under that policy a response
  // without this header is blocked outright.
  app.use("/api/vn/file", wrap(async (req, res) => {
    const rel = decodeURIComponent(req.path.replace(/^\/+/, ""));
    const [game, ...rest] = rel.split("/");
    if (!rest.length) return res.status(400).json({ error: "Expected /api/vn/file/<game>/<path>.", code: "VN_BAD_PATH" });
    if (!safeSegment(game)) return res.status(400).json({ error: "Bad game name.", code: "VN_BAD_GAME" });
    // safeGamePath checks the path against the game's own folder and hands back the relative part;
    // the store key is that, under `games/<id>/`.
    const within = safeGamePath(`games/${game}`, rest.join("/"));
    if (!within) return res.status(400).json({ error: "Bad file path.", code: "VN_BAD_PATH" });
    const key = `games/${game}/${within}`;

    const info = await driver.head(key);
    if (!info) return res.status(404).json({ error: "No such file.", code: "VN_NO_FILE" });

    res.set("Accept-Ranges", "bytes");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.set("ETag", `"${createHash("sha1").update(key).digest("hex")}"`);

    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.get("range") || ""));
    if (req.method === "HEAD") {
      res.set("Content-Length", String(info.size));
      return res.status(200).end();
    }

    // `?pad=1` prefixes the body with one zero byte. It exists for one reader: rlvm's engine calls
    // its lazy loader from *inside* the openat syscall, so the bytes have to arrive synchronously,
    // and the only synchronous read a page has is an XHR that cannot ask for binary. Such a read
    // comes back as "x-user-defined" text, and text decoding sniffs for a byte order mark *before*
    // honouring the charset asked for — so a slice starting EF BB BF loses those three bytes, and
    // one starting FF FE or FE FF is decoded as UTF-16 and loses half of itself. A leading zero
    // byte is never a BOM, so it survives and the caller drops it. noberu uses the identical trick
    // (`SYNC_PAD` in rlvm.html) when it reads from a local File.
    const pad = req.query.pad === "1" || req.query.pad === "true";

    if (!range) {
      const whole = await driver.slice(key, 0, info.size - 1);
      if (!whole) return res.status(404).json({ error: "No such file.", code: "VN_NO_FILE" });
      res.set("Content-Length", String(info.size + (pad ? 1 : 0)));
      if (pad) res.write(PAD_BYTE);
      return whole.stream.pipe(res);
    }
    const start = range[1] === "" ? Math.max(0, info.size - Number(range[2])) : Number(range[1]);
    const end = range[1] === "" || range[2] === "" ? info.size - 1 : Number(range[2]);
    const slice = await driver.slice(key, start, end);
    if (!slice) return res.status(404).json({ error: "No such file.", code: "VN_NO_FILE" });
    if (slice.status === 416) {
      res.set("Content-Range", `bytes */${slice.size}`);
      return res.status(416).end();
    }
    const length = end - start + 1;
    // A padded answer is 200, not 206: the body no longer matches the range byte for byte, and a
    // synchronous XHR only ever looks at 200 anyway. The true window is named in X-VN-Range so
    // nothing about the underlying file is hidden.
    res.status(pad ? 200 : 206);
    res.set("Content-Range", `bytes ${start}-${end}/${slice.size}`);
    res.set("Content-Length", String(length + (pad ? 1 : 0)));
    if (pad) {
      res.set("X-VN-Range", `bytes ${start}-${end}/${slice.size}`);
      res.write(PAD_BYTE);
    }
    if (slice.contentType) res.type(slice.contentType);
    return slice.stream.pipe(res);
  }));

  log(`visual novels: cloud store ready (${driver.label})`);
  return { driver, quota, vaultPrefix };
}

// Convenience constructors for the dev script and the checks: a disk store rooted somewhere
// temporary, or one with nothing behind it at all.
export function createDiskStore(root, { quota = 512 * 1024 * 1024 } = {}) {
  return { driver: diskDriver(root), quota };
}

export function createMemoryStore({ quota = 512 * 1024 * 1024 } = {}) {
  return { driver: memoryDriver(), quota };
}
