// The cloud file source for the rlvm runtime: how a game file that lives on the server gets read
// by an engine that expects to read it from disk, synchronously, from inside a syscall.
//
// This lives in its own module rather than inline in the page so the exact same code can be run by
// checks/vn-cloud.mjs against the real server. Inline page script can only ever be syntax-checked;
// the byte path is the part most worth actually executing.
//
// THE CONSTRAINT
// rlvm calls into this from inside its own openat, so a read cannot await. The only synchronous
// read a web page has is a synchronous XMLHttpRequest — and a synchronous XHR cannot ask for
// binary, so bytes arrive as text in the "x-user-defined" encoding, where character n is byte n.
//
// THE BOM HAZARD
// Text decoding sniffs for a byte order mark *before* it honours the charset asked for. So a window
// beginning EF BB BF silently loses those three bytes, and one beginning FF FE or FE FF is decoded
// as UTF-16 and loses half. Every byte value must survive or a game corrupts unpredictably,
// depending on where a window boundary happened to fall.
//
// THE FIX
// `?pad=1` asks the server to prefix a single zero byte. A zero byte is never a BOM, so the
// response decodes cleanly, and the pad is dropped again here. noberu uses the identical SYNC_PAD
// trick for local File reads; this is the same idea pointed at a network.

// Read in 8 MB pieces, as noberu does, so the temporary "x-user-defined" string stays small.
export const SYNC_PIECE = 8 * 1024 * 1024;

export function fileUrl(gameId, path) {
  return `/api/vn/file/${encodeURIComponent(gameId)}/${String(path).split("/").map(encodeURIComponent).join("/")}`;
}

// Wraps the filesystem errors Emscripten throws. They carry only an errno, which says nothing
// about which of several multi-gigabyte files failed, or how far into it.
export function fsStep(description, fn) {
  try {
    return fn();
  } catch (error) {
    const detail = error && error.errno !== undefined
      ? `errno ${error.errno}`
      : String((error && error.message) || error);
    throw new Error(`${description}: ${detail}`);
  }
}

// The cloud source for one game. `xhr` is injectable so the checks can drive this against the real
// server with a synchronous transport; in the browser it defaults to the real XMLHttpRequest.
export function createCloudSource({ gameId, xhr, piece = SYNC_PIECE } = {}) {
  if (!gameId) throw new Error("createCloudSource needs a gameId");
  // `xhr` is a constructor, not a factory: the checks pass a synchronous stand-in and the browser
  // gets the real XMLHttpRequest.
  const Xhr = xhr || globalThis.XMLHttpRequest;
  if (!Xhr) throw new Error("createCloudSource needs an xhr constructor");

  // One synchronous read of one window of one file.
  function readWindow(path, start, end) {
    const request = new Xhr();
    request.open("GET", `${fileUrl(gameId, path)}?pad=1`, false);
    request.setRequestHeader("Range", `bytes=${start}-${end}`);
    request.overrideMimeType("text/plain; charset=x-user-defined");
    request.send();
    const text = request.responseText;
    const want = end - start + 1;
    // The server answers a padded range with 200 (not 206) and one extra byte, so both the status
    // and the length are checked: a silent short read is worse than a loud failure.
    if (request.status !== 200 || text.length !== want + 1) {
      throw new Error(`HTTP ${request.status}, read ${text.length - 1} of ${want} bytes at ${start}`);
    }
    const bytes = new Uint8Array(want);
    // Skip index 0: that is the server's pad byte, not file data.
    for (let i = 1; i < text.length; i++) bytes[i - 1] = text.charCodeAt(i) & 0xff;
    return bytes;
  }

  // A whole file, read in pieces and stitched. This is what the engine actually calls: opening a
  // file pulls all of it, which is why the residual constraint on a phone is per file rather than
  // per game.
  function readWhole(path, size) {
    const bytes = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += piece) {
      const end = Math.min(offset + piece, size) - 1;
      bytes.set(readWindow(path, offset, end), offset);
    }
    return bytes;
  }

  return { gameId, piece, fileUrl: (path) => fileUrl(gameId, path), readWindow, readWhole };
}

// The lazy filesystem, pointed at the cloud source. noberu's design: each entry is a MEMFS
// placeholder that reports the file's real size (rlvm stat()s files before opening them) but holds
// no data; opening one reads that file in; loaded files are kept most-recently-opened first up to
// the budget and dropped past it, then reread on next open.
//
// This is what makes a 5 GB game playable on a phone. noberu measured Clannad's Steam release at
// roughly 10 MB for the title screen and 40 MB for the prologue.
export function makeLazyFS(Mod, source, budget) {
  const FS = Mod.FS;
  const loaded = new Map(); // node -> bytes, in order of last use
  let lazyBudget = budget;
  let loadedBytes = 0;
  let evictions = 0;
  let requests = 0;
  // Every byte this session has actually pulled off the network, evicted or not. Not the same as
  // what is resident: eviction drops bytes from memory, but they were still downloaded.
  let fetchedBytes = 0;

  const nodeAt = (path) => {
    try {
      return FS.lookupPath(path, { follow: true }).node;
    } catch (error) {
      return null;
    }
  };

  function touchNode(node) {
    if (!loaded.has(node)) return;
    const bytes = loaded.get(node);
    loaded.delete(node);
    loaded.set(node, bytes);
  }

  function isOpen(node) {
    return FS.streams.some((stream) => stream && stream.node === node);
  }

  // `keep` is the file being opened right now: loaded but not open yet, so it would otherwise be
  // the first thing dropped.
  function evict(keep = null) {
    for (const [node, bytes] of loaded) {
      if (loadedBytes <= lazyBudget) break;
      if (node === keep || isOpen(node)) continue;
      node.contents = null;
      node.lazyLoaded = false;
      loaded.delete(node);
      loadedBytes -= bytes;
      evictions++;
    }
  }

  return {
    needs(path) {
      const node = nodeAt(path);
      return !!(node && node.lazyPath && !node.lazyLoaded);
    },
    loadSync(path) {
      const node = nodeAt(path);
      if (!node || !node.lazyPath || node.lazyLoaded) return;
      requests++;
      const bytes = source.readWhole(node.lazyPath, node.usedBytes);
      fetchedBytes += bytes.length;
      node.contents = bytes;
      node.usedBytes = bytes.length;
      node.lazyLoaded = true;
      loaded.set(node, bytes.length);
      loadedBytes += bytes.length;
      evict(node);
    },
    stats() {
      return { files: loaded.size, bytes: loadedBytes, fetched: fetchedBytes, budget: lazyBudget, evictions, requests };
    },
    setBudget(bytes) {
      lazyBudget = bytes;
      evict();
    },
    opened(stream, flags) {
      const node = stream.node;
      if (!node.lazyPath) return;
      // Written to: it is no longer the cloud file, so never drop it.
      if (flags & 3) {
        node.lazyPath = null;
        if (loaded.has(node)) {
          loadedBytes -= loaded.get(node);
          loaded.delete(node);
        }
        return;
      }
      touchNode(node);
    },
  };
}

// Creates /game's placeholders from the manifest, preserving the folder structure the game shipped
// with. Nothing is downloaded here — this is a list of names and sizes, which is the whole reason a
// 5 GB game can start on a phone. Returns the number of files staged.
export function stageFromManifest(Mod, manifest, source, budget) {
  const FS = Mod.FS;
  const files = manifest.files || [];
  if (!files.length) throw new Error("That game has no files in its manifest.");
  let staged = 0;
  for (const entry of files) {
    const relative = String(entry.path || "").replace(/^\/+/, "");
    if (!relative) continue;
    const path = "/game/" + relative;
    const directory = path.slice(0, path.lastIndexOf("/"));
    if (directory) fsStep(`mkdir "${directory}"`, () => FS.mkdirTree(directory));
    fsStep(`create "${relative}"`, () => FS.writeFile(path, new Uint8Array(0)));
    const node = FS.lookupPath(path).node;
    node.contents = null;
    node.usedBytes = Number(entry.size) || 0;
    node.lazyPath = relative;
    node.lazyLoaded = false;
    staged++;
  }
  Mod.lazyFS = makeLazyFS(Mod, source, budget);
  return staged;
}
