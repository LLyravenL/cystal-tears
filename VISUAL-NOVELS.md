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

- **An engine that reads lazily** touches a few files at a time, so streaming suits it perfectly: a
  multi-GB game costs the phone tens of MB. This covers more engines than the top-level noberu
  README implies — see the correction below.
- **An engine that loads its whole game into memory** (Ren'Py: "the whole game still has to fit in
  memory") needs that memory *on the device*. Cloud storage moves the bytes off the disk, not out
  of RAM. On a 4 GB phone, a 1.5 GB game is still a 1.5 GB problem.

### Correction: rlvm is lazy, and is the *best* fit here

An earlier version of this document listed rlvm alongside Ren'Py as memory-hungry. That is wrong,
and it came from noberu's top-level README, which is out of date on this point.
`rlvm-runtime/README.md` and `rlvm.html` say otherwise:

> rlvm reads files synchronously and **used to** get the whole game copied into memory first. A
> phone's tab is killed long before Clannad's 5 GB fits, so now the engine's `openat` syscall is
> replaced: opening a placeholder first reads that one file in, then the open proceeds.

Concretely, in `rlvm.html`:

- every picked file becomes a MEMFS placeholder that reports its real size but holds no data
  (`node.contents = null; node.usedBytes = file.size; node.lazyFile = file`)
- `lazyFS.loadSync(path)` reads that one file on first open
- loaded files are kept most-recently-opened first up to a budget — **256 MB on touch devices**,
  1 GB elsewhere — and evicted past it, then reread on next open
- measured on Clannad (Steam, 3,922 files, 5.1 GB): the title screen needs about **10 MB**, the
  prologue about **40 MB**; forced down to a 20 MB budget it kept playing through 77
  drop-and-reload cycles

So a 5 GB Key game already runs in tens of MB of RAM. That makes rlvm the *strongest* candidate
for cloud streaming, not the weakest: its architecture is placeholders-plus-load-on-open, which is
exactly what a range-request file source provides. The remaining constraint is **per file** —
`readSync` pulls a whole file in 8 MB pieces when it is opened, so one enormous file is still one
enormous download, though it can then be evicted like any other.

The section says the memory picture out loud in the UI rather than letting a reader discover it
mid-game.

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

Both drivers were written against the disk driver's shape, and two places where they disagreed only
showed up against a real bucket. On the default disk driver nothing looked wrong in either case.

**Ranged reads answered 500.** `fetch` returns a *web* `ReadableStream`, while the disk and memory
drivers return a Node stream, and the file route pipes its answer straight to the response — so
every ranged read of a game file failed with `slice.stream.pipe is not a function`. Converted in the
driver with `Readable.fromWeb`, so all three hand back the same kind of object.

**No save could be written at all.** The save route asks the driver how full the vault is before
every write, to enforce the per-vault cap. `s3Driver` did not implement `listBytes`, and the call is
unguarded, so it threw and every save answered 500. It now lists with `ListObjectsV2`, paged at 1000
keys, unescaping the continuation token's XML entities before reusing it.

`checks/vn-cloud.mjs` covers both: the whole streaming path runs again against a bucket, padded and
windowed, asserting every ranged request had `range` in its signed header list (the fake bucket 403s
one that did not); a save round-trips out of a bucket and the cap refuses one that overflows it; and
summing a 2500-key prefix takes exactly three list pages.

Signing a list request meant signing a query, which surfaced a subtlety: S3 recomputes the canonical
query by decoding what arrived and re-encoding it, so a value handed over already encoded must not
have its `%` encoded a second time. Query values now go through an encoder that leaves a real escape
alone — the same rule `encodePath` already used for keys. Getting it wrong first broke AWS's own
`post-vanilla-query-nonunreserved` vector, whose query contains a bare `%`, which is precisely why
that vector is in the suite.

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

```sh
node scripts/vn-add-game.mjs /path/to/KINETICDATA \
  --id kanon --title "Kanon" --engine rlvm --language Japanese
```

That walks the folder, writes every file under `games/<id>/`, generates the manifest the runtime
stages from, and adds the title to the shelf. It writes to whichever store the environment names,
so the same command fills an R2 bucket. It only ever copies files you already have.

Point it at the folder holding `Gameexe.ini` and `Seen.txt`. Some releases put those in a
`KINETICDATA` or `REALLIVEDATA` subfolder — point at that one, because rlvm expects them directly
under the game root. The script checks for the engine's marker files and refuses rather than
uploading gigabytes of the wrong folder.

The manifest exists so the browser can know what it may ask for without holding any of it — that
list is the whole basis of lazy loading.

For R2, `aws s3 sync ./games/<id> s3://<bucket>/games/<id>` works too; the keys are plain paths.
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

## The rlvm runtime

`public/vn/rlvm/` holds a vendored copy of noberu's rlvm runtime (`rlvm.js`, `rlvm.wasm`, the
Kosugi fallback font, its NOTICE, the upstream README and the GPL licence) — 7.3 MB, which is what
makes Key's RealLive-era games playable here. `index.html` in that folder is ours.

It is derived from noberu's `rlvm-runtime/rlvm.html` with one substantive change: where noberu
reads a file the player picked off their own disk, this reads the same file over HTTP from
`/api/vn/file`. Everything about *how the engine is fed* is noberu's design and is kept intact —
placeholders that report a real size but hold no data, one file read on first open, and an LRU
budget that releases what is not open and rereads it later.

### Why the reads look strange

rlvm's engine calls `lazyFS.loadSync(path)` from **inside its `openat` syscall**, so a read cannot
`await`. The only synchronous read a page has is an XHR, and a synchronous XHR cannot ask for
binary. So bytes come back as `x-user-defined` text, where `charCodeAt(i) & 0xff` recovers the
byte.

That has one trap, and it is the reason `?pad=1` exists: text decoding sniffs for a byte order
mark *before* it honours the charset asked for. A window starting `EF BB BF` silently loses those
three bytes, and one starting `FF FE` is decoded as UTF-16 and loses half of itself. A leading
zero byte is never a BOM, so the server prefixes one and the caller drops it. noberu uses the
identical trick (`SYNC_PAD`) when reading from a local `File`.

Both halves are pinned in `checks/vn-cloud.mjs`: all 256 byte values round-trip, windows starting
with each of the three BOM shapes come back intact, and a staged game replays its full boot
sequence — manifest, then every file reassembled from windows — byte for byte.

### Why the byte path is its own file

`cloud-fs.js` in that folder holds the reads, the lazy filesystem and the staging, and `index.html`
imports it. That split exists so the checks can run *the shipped code* rather than a copy of it:
`checks/vn-cloud.mjs` imports the module and drives it over real HTTP against the real routes. A
re-implementation of the decode passing tells you nothing about the file the browser loads, and
this is the code where a bug corrupts a game silently instead of failing.

Getting a synchronous HTTP read in Node took three attempts, and the failures are worth recording:

- `curl` cannot reach a socket on `127.0.0.1` in this sandbox at all — it hangs until killed.
- A Node child doing the fetch deadlocks, because `execFileSync` blocks the parent's event loop, so
  a server running in the *same* process can never answer it.
- So the server runs in its own process, and a short-lived Node child makes the request while the
  parent blocks. From the caller's side that is a synchronous GET over a real socket, which is what
  the browser's XHR gives the runtime.

The one browser behaviour emulated is turning response bytes into an `x-user-defined` string
(`0x00-0x7F` → `U+0000-U+007F`, `0x80-0xFF` → `U+F780-U+F7FF`), which is exactly what the `& 0xff`
mask in `cloud-fs.js` undoes. The checks then cover staging downloading nothing, placeholders
reporting true sizes, eviction past the budget, a reread matching the first read, and a file the
engine writes to being detached so a cloud copy never lands on top of a save.

A separate check reads the method names the compiled `rlvm.js` actually calls on `Module.lazyFS`
and asserts the module provides all of them, because a rename there fails boot with `errno -29` and
nothing else.

rlvm has no threads (zero pthread/SharedArrayBuffer references in the build), so it needs no
COOP/COEP headers and embeds in any page. The runtime posts
`{ source: "ct-rlvm-runtime", type }` to its parent, and reports `fetched` (downloaded this
session) and `bytes` (resident now), which the section shows — eviction counts are normal and mean
the budget is working.

### Touch controls

noberu keeps its on-screen pad in the *parent* page (`assets/touch.js`) and sends keys into the
runtime from there. This runtime is self-contained, so the pad lives in the page itself and
dispatches into its own document. The events are identical either way: real DOM `KeyboardEvent`s
on the canvas with `key`, `code`, `keyCode` and `which` all set, because rlvm is Emscripten and its
handler reads all four (`keyCode` and `which` are defined on afterwards — the constructor will not
take them in every browser). A key from the pad and a key from a keyboard look the same to the
engine.

The pad is built only where `matchMedia("(hover: none) and (pointer: coarse)")` matches, so a
desktop never sees it. It has a d-pad, enter, esc, a latching ctrl (skip) and a right click — the
right click matters most, since on a touch screen there is no other way to reach an engine's menu.

Tapping the canvas to advance text is deliberately **not** synthesised: rlvm is SDL2, and SDL2
already translates touch into mouse events, so a second synthesised click would advance two lines
per tap.

---

### In-game saves, on every device

The engine keeps its own saves in its own filesystem — for rlvm that is `/home`, mounted over
IDBFS, which persists in *this browser's* IndexedDB. That alone would leave a reader's progress
stranded on one device, which is the exact thing this section exists to avoid.

So the save files are carried to the cloud vault as well. Three constraints shaped it:

- **The engine's saves are opaque.** A RealLive save is whatever RealLive writes. Nothing here
  interprets them; the wire format is just a list of paths and base64 bodies.
- **Restore has to happen before `rlvm_start()`.** The engine reads its save list at startup, so a
  file written afterwards is invisible until the next launch. The host therefore sends the cloud
  saves *with* the boot message rather than the runtime fetching them — which also keeps the vault
  passphrase entirely in the host page, never crossing into the iframe.
- **There is no save event to hook.** Rather than patch every C++ save site, the host asks for a
  backup every five seconds and on the way out, and the runtime uploads only when the file list
  actually changed. Re-uploading an identical tree would burn the reader's bandwidth for nothing.

Saves go into an ordinary encrypted slot named `engine`, so they get the same AES-GCM sealing,
per-vault isolation and quota as a manual slot — no new server surface.

The paths are the security story, because they are written into a real filesystem on another
device. `isSafePath` refuses traversal, absolute paths, Windows drive prefixes, `.` segments,
doubled separators and absurd depth — and it refuses rather than normalises, because
`serializeTree` writes a path exactly as spelled, so treating `a/b` and `a//b` as the same file
would quietly turn one save into two. The host re-validates the iframe's payload before sealing
it, so a broken or hostile runtime cannot smuggle a `../../` into someone's save directory. A
save set past the server's 512 KB blob limit is reported by name instead of failing silently every
tick.

With the vault locked the game still plays; its saves just stay on the device, and the bar says so.

## Storage on no budget

The ask was "no low storage, and zero dollars". Those pull against each other, so here is the
honest picture:

- **Cloudflare R2 free tier** is the only option that is genuinely $0 *and* durable: a fixed
  amount of storage, no egress fee at any tier, and the S3 API this code already speaks. Egress is
  the whole cost question when the payload is gigabytes, and R2 does not charge it. **I could not
  verify the current free-tier numbers from this sandbox** (only github.com, npm and PyPI are
  reachable), so check the live limits before committing — treat any figure you remember as
  unconfirmed.
- The catch is capacity, not cost. Key's games are big: noberu measured Clannad's Steam release at
  **5.1 GB, 3,922 files**. A 10 GB bucket is two such games. Streaming keeps the *phone* small; it
  does nothing for the bucket.
- **Render's free disk** is $0 and already wired up, but it is scratch space wiped on restart.
  Fine as a cache, wrong for saves you care about.

A workable $0 shape: R2 for a small shelf of the games you actually play, disk mode for
experimenting. Saves are tens of KB and fit anywhere.

---

## What is not built yet

- **Other engines.** Only rlvm is wired up. SiglusEngine is the natural next one for Key's later
  run (Little Busters!, Rewrite+, Summer Pockets, planetarian HD, the Steam Clannad/Kanon
  re-releases) and is an easier fit: it reads each file with `.slice()` only when the engine opens
  it, needs no threads, and so needs no COOP/COEP headers.
- **Not verified against a real game.** The byte-feeding path is checked end to end, and the wasm
  is noberu's shipped build, but no actual Key title has been booted here: this sandbox has no
  browser (Playwright's download host is unreachable) and no game files. Expect the first real
  boot to surface things the checks cannot see.
