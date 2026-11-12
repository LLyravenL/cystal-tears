// The wire format for engine saves, shared by the runtime page (which produces it) and the host
// page (which encrypts and uploads it).
//
// An engine keeps its saves in its own filesystem — for rlvm that is `/home`, mounted over IDBFS.
// Those files are opaque to us: a RealLive save is whatever RealLive writes. So the format here is
// deliberately dumb — a list of paths and base64 bodies, nothing interpreted. What matters is that
// the same list can be written back on another device and the engine reads its own saves again.

// Binary to base64 without blowing the call stack. `String.fromCharCode(...bytes)` throws on a
// large save file (too many arguments), so it goes in chunks.
const CHUNK = 0x8000;

export function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    text += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(text);
}

export function fromBase64(text) {
  const decoded = atob(String(text || ""));
  const out = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
  return out;
}

// A path from an engine's filesystem is trusted about as far as it can be thrown. It is going to
// be written into a real filesystem on another device, so `../` is refused outright rather than
// resolved — a save file has no business landing outside the save directory.
export function isSafePath(path) {
  const text = String(path || "");
  if (!text || text.length > 400) return false;
  if (text.startsWith("/") || /^[a-z]:/i.test(text)) return false;
  // Split without dropping empties: a path is written to disk exactly as it is spelled, so a
  // doubled separator must be refused rather than silently normalised. Otherwise `a/b` and `a//b`
  // are "the same" here but two different files on the device, and one save becomes two.
  const parts = text.replace(/\\/g, "/").split("/");
  if (!parts.length || parts.length > 12) return false;
  return parts.every((part) => part && part !== "." && part !== ".." && part.length <= 200);
}

// Normalise whatever a runtime collected into the shape the host uploads. Anything that fails the
// path check is dropped and reported, not silently rewritten — a save that lands in the wrong
// place is worse than one that is missing.
export function serializeTree(entries) {
  const files = [];
  const rejected = [];
  for (const entry of entries || []) {
    const path = String(entry.path || "").replace(/^\/+/, "");
    if (!isSafePath(path)) {
      rejected.push(entry.path);
      continue;
    }
    const data = typeof entry.data === "string" ? entry.data : toBase64(entry.data || new Uint8Array());
    files.push({ path, data });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { version: 1, files, rejected };
}

// The inverse: validate what came back from the cloud before anything touches a filesystem. A
// corrupt or tampered blob must fail here, not halfway through a restore.
export function parseTree(payload) {
  if (!payload || !Array.isArray(payload.files)) return { files: [], rejected: [] };
  const files = [];
  const rejected = [];
  for (const entry of payload.files) {
    const path = String(entry?.path || "");
    if (!isSafePath(path)) {
      rejected.push(path);
      continue;
    }
    let bytes;
    try {
      bytes = fromBase64(entry.data);
    } catch {
      rejected.push(path);
      continue;
    }
    files.push({ path, bytes });
  }
  return { files, rejected };
}

export function treeBytes(files) {
  return (files || []).reduce((sum, f) => sum + (f.bytes?.length ?? f.data?.length ?? 0), 0);
}
