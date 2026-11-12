# Visual novels — cloud storage instead of the phone's

A **Visual Novels** section for the site, built so that a phone or tablet with no room to spare can
still play: games live on a server and stream down a slice at a time, and saves live there too.

The design comes from studying [noberu](https://github.com/kitakitaaura/noberu) — "a visual novel
porter for the web" — which runs real VN engines compiled to WebAssembly in the browser. noberu is
excellent and is the right thing to copy the *engine* half from. This document is about the storage
half, which is where the two projects differ.

- `server/vn-cloud.mjs` — the store and its routes
- `src/visual-novels/cloud-store.js` — the browser half: encryption, and the slice cache
- `src/VisualNovels.jsx` — the section itself
- `checks/vn-cloud.mjs` — the checks (`npm run test:novels`)

---

## What noberu stores locally, and what moves

noberu is a static site with no accounts. Everything is in the browser:

| What | noberu keeps it in |
|---|---|
| Linked game folders | a `FileSystemDirectoryHandle` in IndexedDB |
| Downloaded games | OPFS (the browser's private file storage) |
| Saves | per engine: IDBFS, OPFS, `localStorage`, localforage |
| Settings, theme, play time | `localStorage` |
| Covers, screenshots | IndexedDB |

noberu *does* already have cloud save sync (`assets/sync.js` + a Cloudflare Worker holding
encrypted blobs in a Durable Object). This section takes the same idea further and makes the
**games** cloud-hosted too, which is the part that actually answers "my tablet is full".

### The honest limit

A WebAssembly engine reads its files through a filesystem that only exists inside the browser tab.
So the bytes always have to arrive on the device — the question is how many are *kept*.

- **An engine that reads lazily** (ONScripter's placeholder files, KiriKiri's virtual filesystem,
  Umineko's WasmFS) touches a few files at a time. Streaming suits it perfectly: a 3 GB game costs
  the phone tens of MB of cache.
- **An engine that loads its whole game into memory** (rlvm, Ren'Py) needs that memory *on the
  device*. Cloud storage moves the bytes off the disk, not out of RAM. On a 4 GB phone, a 1.5 GB
  game is still a 1.5 GB problem.

The section says this out loud in the UI rather than letting a reader discover it mid-game.

---

## The store

Three drivers behind one interface, chosen by environment:

```sh
VN_DRIVER=s3                     # or "disk" (default) or "memory"
VN_S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
VN_S3_BUCKET=crystal-tears-vn
VN_S3_REGION=auto
VN_S3_KEY_ID=...
VN_S3_SECRET=...
VN_CLOUD_DIR=.vn-cloud           # disk driver only
VN_CLOUD_QUOTA_MB=512            # per-vault cap on saves
```

**Cloudflare R2** is the one to use for real. It speaks the S3 API and charges **no egress fee**,
which is the entire cost question when the payload is gigabytes of game data. Set the four
variables and nothing else changes; set only some of them and the store logs a warning and falls
back to disk rather than taking the site down.

Note for this repo's deploy: the frontend is on Vercel/Netlify and the API on **Render's free
plan**, whose disk is scratch space that is wiped on restart. Disk mode is therefore a cache, not
storage. `/api/vn/storage` reports which backend is live and whether it survives a restart, and the
section shows that to the reader — "cloud" that evaporates on every deploy is not the same promise.

### Layout

```
catalog.json                              the shelf: what games exist
games/<id>/manifest.json                  file list + sizes
games/<id>/<anything the game shipped>    streamed by range
<sha256(vault key)>/state/<slot>          settings, reading position
<sha256(vault key)>/saves/<game>/<slot>   opaque encrypted save blobs
```

The vault key is a passphrase the reader types on each device. Only its SHA-256 is used as a
prefix, so two devices sharing a phrase share a vault with no accounts — and the server still
cannot read anything, because the browser encrypts with a key derived from the phrase (HKDF →
AES-GCM) before sending.

### Routes

| | |
|---|---|
| `GET /api/vn/storage` | which backend, its quota, and whether it is permanent |
| `GET/PUT /api/vn/catalog` | the shelf |
| `GET/PUT /api/vn/state/:slot` | settings and reading position (JSON) |
| `GET /api/vn/saves/:game` | the slot index for one game |
| `GET/PUT/DELETE /api/vn/saves/:game/:slot` | one opaque save blob |
| `GET /api/vn/manifest/:game` | the file list, so the browser knows what it may ask for |
| `GET /api/vn/file/:game/<path>` | one file, with `Accept-Ranges` and `206` slices |

All of them sit behind the site-password gate, because they are mounted after `installAccess`.

Two headers on the file route are not optional:

- `Cross-Origin-Resource-Policy: cross-origin` — the engine tabs run cross-origin isolated
  (`COEP: require-corp`) so they can use threads, and under that policy a response without this
  header is blocked outright.
- `Accept-Ranges: bytes` — without it the browser will not send a range at all.

Saves go up as `application/octet-stream`, not JSON, because the server's global
`express.json({ limit: "24kb" })` would both consume the stream and cap a save at 24 KB. They are
opaque bytes anyway.

---

## Adding a game

1. Put the files under `games/<id>/`, keeping the folder layout the game shipped.
2. Write `games/<id>/manifest.json`: `{ "id": "...", "files": [{ "path": "data/script.txt", "size": 16 }] }`.
3. Add the title to `catalog.json`: `{ "games": [{ "id", "title", "engine", "language" }] }`.

The manifest exists so the browser can know what it may ask for without holding any of it — that
list is the whole basis of lazy loading.

For R2, `aws s3 sync ./games/<id> s3://<bucket>/games/<id>` works; the keys are plain paths.
Filenames with spaces, parentheses, apostrophes and non-ASCII are all handled — the signer's
path encoding is checked against AWS's own test vectors, see below.

---

## The S3 signer

`signS3Request` is hand-rolled SigV4, because the alternative is the AWS SDK — most of the
dependency budget on its own — to make four kinds of request. It is checked two ways in
`checks/vn-cloud.mjs`:

1. **AWS's official signature test suite**, as vendored in
   [`aws/aws-sdk-ruby`](https://github.com/aws/aws-sdk-ruby) at
   `gems/aws-sigv4/spec/suite`. Seven `.req`/`.authz` pairs are quoted in the check and reproduce
   byte for byte.
2. **botocore 1.44.1**, AWS's own reference implementation, on six S3-shaped requests (a plain GET,
   a ranged GET, a PUT with a body, and keys containing spaces, parentheses, apostrophes, `~ + = &`
   and Japanese). To re-derive them:

```sh
python3 -m venv /tmp/v && /tmp/v/bin/pip install botocore
# then for each case: build an AWSRequest, add x-amz-content-sha256, sign with SigV4Auth
```

Two bugs were found this way and are worth knowing about, because both are invisible until a real
bucket says 403:

- `encodeURIComponent` leaves `!'()*` unencoded; RFC 3986 does not. Any file named
  `bg (final).png` — which is most of them — would fail.
- A `#` in a raw query string is an ordinary character, but `new URL` reads it as a fragment and
  signs half the query. The URL is parsed by hand instead.

---

## Licensing — read this before shipping

**noberu is GPL-3.0**, and so are several of the engines it ships (rlvm, OnscripterYuri,
onscripter-ru, BoxedWine). Everything in *this* section — the store, the routes, the browser
client, the page — was written for this repo and does not carry that licence.

But if you copy noberu's engine runtimes in, which is the sensible way to get playing quickly:

- The combined work becomes GPL-3.0. You must ship the licence and offer the corresponding source.
- noberu's compiled engines are large: its working tree is 336 MB (549 MB with `.git`), of which
  BoxedWine alone is 158 MB, Ren'Py 61 MB and KiriKiri 60 MB. Cloudflare Pages rejects any single file over 25 MiB
  (noberu splits BoxedWine's root filesystem into eight parts to fit); Vercel and Netlify have
  their own limits. Serve the runtimes from the object store or a separate static host, not from
  the app bundle.
- noberu hosts no commercial game data and neither does this. It is for copies people own.

---

## What is not built yet

The storage layer is complete and checked. The **engine adapters are not** — the shelf has nothing
to play yet, and the Play button says so rather than pretending. Each engine needs an iframe
adapter following noberu's contract (expose one `*InstallAndBoot` function, report back with
`postMessage`), plus the cross-origin-isolation headers on the page that hosts it.
