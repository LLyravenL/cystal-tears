// The shelf's memory: which novels are beloved, and which ones you have opened.
//
// Both live in localStorage and nothing else depends on them — if storage is unavailable the
// sheet simply has no favourites, and every section still works.

const BELOVED = "ct-vn-beloved";
const SNAPSHOTS = "ct-vn-beloved-details";
const SEEN = "ct-vn-seen";
const SEEN_MAX = 24;

export const keyOf = (novel) =>
  !novel ? "" : novel._savedKey || String(novel.source === "vndb" && novel.id ? novel.id : novel.title || novel.id || "");

function read(key) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? [...new Set(parsed.filter((v) => typeof v === "string" && v.trim()))] : [];
  } catch {
    return [];
  }
}

function write(key, list) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* private mode: nothing is remembered, nothing breaks */
  }
}

export const readBeloved = () => read(BELOVED);
export const readSeen = () => read(SEEN);

export function isBeloved(key) {
  return readBeloved().includes(key);
}

export function readBelovedNovel(key) {
  try {
    const novel = JSON.parse(window.localStorage.getItem(SNAPSHOTS) || "{}")[key];
    return novel && keyOf(novel) === key ? novel : null;
  } catch { return null; }
}

export function rememberBelovedNovel(novel) {
  const key = keyOf(novel);
  if (!novel || novel._unavailable || !readBeloved().includes(key)) return;
  try {
    const current = JSON.parse(window.localStorage.getItem(SNAPSHOTS) || "{}");
    const snapshot = {};
    for (const field of ["_savedKey", "id", "vndbId", "source", "title", "alttitle", "aliases", "titles", "archiveTitle", "cover", "year", "released", "developer", "developerId",
      "rating", "votecount", "length", "description", "tags", "tagIds", "tagSignals", "content", "playlistId", "firstVideoId"])
      if (novel[field] !== undefined) snapshot[field] = novel[field];
    write(SNAPSHOTS, { ...current, [key]: snapshot });
  } catch { /* Storage may be unavailable; the saved keys still work. */ }
}

export function unavailableBeloved(key) {
  const saved = readBelovedNovel(key);
  return saved ? { ...saved, _stale: true } : { id: key, source: /^v\d+$/.test(key) ? "vndb" : "saved",
    title: /^v\d+$/.test(key) ? `Saved novel · ${key}` : key,
    cover: null, _savedKey: key, _unavailable: true };
}

export function toggleBeloved(key, novel) {
  if (!key) return readBeloved();
  const list = readBeloved();
  const next = list.includes(key) ? list.filter((value) => value !== key) : [key, ...list];
  write(BELOVED, next);
  if (novel && next.includes(key)) rememberBelovedNovel(novel);
  return next;
}

export function noteSeen(key) {
  if (!key) return;
  const next = [key, ...readSeen().filter((value) => value !== key)].slice(0, SEEN_MAX);
  write(SEEN, next);
}

/** The four lenses over the table. Home is the order things were laid down in. */
export function orderForLens(items, lens, { beloved = [], seen = [] } = {}) {
  if (!Array.isArray(items)) return [];
  if (lens === "beloved") return items.filter((novel) => beloved.includes(keyOf(novel)));
  if (lens === "foryou") {
    // favourites first, then what you opened most recently, then everything else in place
    const weight = (novel) => {
      const key = keyOf(novel);
      if (beloved.includes(key)) return -1000 + beloved.indexOf(key);
      const at = seen.indexOf(key);
      return at === -1 ? 100 : at;
    };
    return [...items].sort((a, b) => weight(a) - weight(b));
  }
  if (lens === "popular") {
    return [...items].sort((a, b) => (b.rating ?? b._rating ?? -1) - (a.rating ?? a._rating ?? -1));
  }
  return items;
}
