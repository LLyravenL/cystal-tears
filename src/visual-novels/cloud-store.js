// The browser half of the cloud store.
//
// Two jobs, and they have very different physics:
//
//   saves + settings   small (tens of KB). Encrypted here, stored on the server, and the same on
//                      every device. This is the part that makes a phone and a tablet share one
//                      place in the story.
//
//   game files         gigabytes. These can never live in the tab — a wasm engine reads through a
//                      filesystem, so the bytes have to arrive somewhere real. What *can* change is
//                      how much is kept: this reads a file in slices over HTTP ranges and keeps a
//                      bounded slice cache, evicting oldest-first. A 3 GB game then costs a phone
//                      tens of MB instead of 3 GB.
//
// The limit worth saying out loud: an engine that loads its whole game into memory (rlvm, Ren'Py)
// still needs that memory on the device. Cloud storage moves the bytes off the disk, not out of
// RAM. The engines that genuinely benefit are the ones that read lazily.
//
//   VnCloud.setVaultKey(phrase)          remember the phrase on this device
//   VnCloud.storage()                    which backend, and is it permanent
//   VnCloud.listSaves(gameId) / save / load / forget
//   VnCloud.fileSource(gameId)           slices, with a bounded cache

const VAULT_KEY = "ct.vn.vault";
const STATE_KEY = "ct.vn.state";

// The slice cache. 64 MB is enough to hold the working set of a scene (scripts, the current
// background, the voice line playing) without competing with the game's own memory.
const CACHE_BYTES = 64 * 1024 * 1024;
const SLICE_BYTES = 1 * 1024 * 1024;

function readVault() {
  try {
    return localStorage.getItem(VAULT_KEY) || "";
  } catch {
    return ""; // private mode: the vault simply is not remembered
  }
}

function writeVault(phrase) {
  try {
    if (phrase) localStorage.setItem(VAULT_KEY, phrase);
    else localStorage.removeItem(VAULT_KEY);
  } catch { /* not remembered; still usable for this visit */ }
}

// --- encryption ------------------------------------------------------------
//
// The server stores blobs it cannot read. The key is derived from the vault phrase with HKDF, so a
// leaked bucket is a bucket of noise, and a phrase typed on a second device opens the same saves.

const text = new TextEncoder();

async function secrets(phrase) {
  if (!phrase || phrase.length < 8) throw new Error("A vault key of at least 8 characters is needed.");
  const material = await crypto.subtle.importKey("raw", text.encode(phrase), "HKDF", false, ["deriveKey"]);
  const aes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: text.encode("crystal-tears-vn"), info: text.encode("saves") },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
  return aes;
}

async function seal(phrase, value) {
  const aes = await secrets(phrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = text.encode(typeof value === "string" ? value : JSON.stringify(value));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return out;
}

async function open(phrase, bytes) {
  const aes = await secrets(phrase);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, aes, bytes.subarray(12));
  return new TextDecoder().decode(plain);
}

// --- requests --------------------------------------------------------------

async function api(path, { method = "GET", body, json, vault } = {}) {
  const headers = {};
  const key = vault === undefined ? readVault() : vault;
  if (key) headers["x-vn-vault"] = key;
  if (json !== undefined) headers["content-type"] = "application/json";
  // A save is sent as an opaque blob on purpose: the server's global JSON parser has a 24kb cap,
  // and an opaque body is what it is anyway.
  if (body !== undefined) headers["content-type"] = "application/octet-stream";

  const response = await fetch(`/api/vn${path}`, {
    method,
    headers,
    credentials: "same-origin",
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  if (!response.ok) {
    let detail = {};
    try { detail = await response.json(); } catch { /* not json */ }
    const error = new Error(detail.error || `The server answered ${response.status}.`);
    error.status = response.status;
    error.code = detail.code;
    throw error;
  }
  return response;
}

// --- the slice cache -------------------------------------------------------

// Kept in memory rather than OPFS: a slice is read once by an engine and then rarely again, and an
// in-memory cache needs no quota, no permission and no cleanup on uninstall. The bound is what
// matters, not the medium.
function createSliceCache(limit = CACHE_BYTES) {
  const entries = new Map(); // key -> { bytes, at } — Map keeps insertion order, so the first key is the oldest
  let bytes = 0;

  return {
    get size() { return bytes; },
    get limit() { return limit; },
    hit(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      // Touch it: re-inserting moves it to the newest end.
      entries.delete(key);
      entries.set(key, entry);
      return entry.bytes;
    },
    put(key, value) {
      if (value.byteLength > limit) return; // never cache a single slice bigger than the whole cache
      if (entries.has(key)) bytes -= entries.get(key).bytes.byteLength;
      entries.set(key, { bytes: value });
      bytes += value.byteLength;
      while (bytes > limit && entries.size > 1) {
        const oldest = entries.keys().next().value;
        bytes -= entries.get(oldest).bytes.byteLength;
        entries.delete(oldest);
      }
    },
    clear() {
      entries.clear();
      bytes = 0;
    },
  };
}

// --- the file source -------------------------------------------------------

// What an engine adapter gets. `read` is the primitive that makes a cloud-hosted game playable on
// a small device: nothing here ever holds more than one slice at a time.
function createFileSource(gameId, { cache = createSliceCache(), sliceBytes = SLICE_BYTES, onProgress } = {}) {
  let manifest = null;
  let fetchedBytes = 0;

  const report = (path, got, total) => {
    fetchedBytes += got;
    if (onProgress) onProgress({ path, fetchedBytes, total });
  };

  return {
    gameId,
    get cache() { return cache; },

    async manifest_() {
      if (!manifest) manifest = await (await api(`/manifest/${encodeURIComponent(gameId)}`)).json();
      return manifest;
    },

    async list() {
      const data = await this.manifest_();
      return data.files || [];
    },

    // One slice of one file. start/end follow HTTP range semantics; omit them for the whole file.
    async read(path, { start = 0, end } = {}) {
      const stop = end === undefined ? "" : end;
      const key = `${path}#${start}-${stop}`;
      const cached = cache.hit(key);
      if (cached) return cached;

      const response = await fetch(`/api/vn/file/${encodeURIComponent(gameId)}/${path.split("/").map(encodeURIComponent).join("/")}`, {
        headers: { range: `bytes=${start}-${stop}` },
        credentials: "same-origin",
      });
      if (!response.ok && response.status !== 206) {
        const error = new Error(`${path}: the server answered ${response.status}.`);
        error.status = response.status;
        throw error;
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      report(path, bytes.byteLength, bytes.byteLength);
      cache.put(key, bytes);
      return bytes;
    },

    // A whole file as one Blob, for engines that want a File and will not take a reader. Costs the
    // file's full size in memory — use `read` where the engine can take slices instead.
    async blob(path) {
      const files = await this.list();
      const entry = files.find((f) => f.path === path);
      const size = entry?.size;
      const parts = [];
      for (let at = 0; size === undefined || at < size; at += sliceBytes) {
        const chunk = await this.read(path, { start: at, end: size === undefined ? "" : Math.min(at + sliceBytes - 1, size - 1) });
        parts.push(chunk);
        if (size !== undefined && at + sliceBytes >= size) break;
        if (chunk.byteLength === 0) break;
      }
      return new Blob(parts);
    },

    // How much of the game has actually been pulled down. This is the number that answers "how
    // much of my phone is this using".
    get downloaded() { return fetchedBytes; },
  };
}

// --- the public surface ----------------------------------------------------

export const VnCloud = {
  get vaultKey() { return readVault(); },
  setVaultKey(phrase) { writeVault(String(phrase || "").trim()); },
  validVault(phrase) { return String(phrase || "").trim().length >= 8; },

  // Which backend is behind /api/vn, and whether it survives a restart. The section shows this:
  // "cloud" that is wiped on every deploy is not the same promise.
  async storage() {
    return (await api("/storage")).json();
  },

  async catalog() {
    const data = await (await api("/catalog")).json();
    return data.games || [];
  },

  // The file list for one game: what exists and how big each file is. Small, and the same
  // document the runtime stages its placeholders from, so the shelf and the engine always agree
  // on what the game weighs.
  async manifest(gameId) {
    return (await api(`/manifest/${encodeURIComponent(gameId)}`)).json();
  },

  // Reading position, theme, text speed — the small state that should follow the reader around.
  async loadState(slot) {
    try {
      return await (await api(`/state/${encodeURIComponent(slot)}`)).json();
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  },
  async saveState(slot, value) {
    return (await api(`/state/${encodeURIComponent(slot)}`, { method: "PUT", json: value })).json();
  },

  async listSaves(gameId) {
    const data = await (await api(`/saves/${encodeURIComponent(gameId)}`)).json();
    return data.slots || [];
  },

  async putSave(gameId, slot, value) {
    const phrase = readVault();
    const blob = await seal(phrase, value);
    return (await api(`/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slot)}`, { method: "PUT", body: blob })).json();
  },

  // A save that will not open is a save from another vault key (or a damaged one), not a crash.
  async getSave(gameId, slot) {
    const response = await api(`/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slot)}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    try {
      return JSON.parse(await open(readVault(), bytes));
    } catch {
      return null;
    }
  },

  async forgetSave(gameId, slot) {
    return (await api(`/saves/${encodeURIComponent(gameId)}/${encodeURIComponent(slot)}`, { method: "DELETE" })).json();
  },

  fileSource(gameId, options) {
    return createFileSource(gameId, options);
  },

  // The browser's own view of how much room this origin has, which is the number a reader actually
  // cares about when the worry is "my tablet is full".
  async estimateDeviceUsage() {
    if (!navigator.storage?.estimate) return null;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  },
};

export { createSliceCache };
export default VnCloud;
