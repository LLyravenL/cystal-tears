// The shelf's memory: which novels are beloved, and which ones you have opened.
//
// Both live in localStorage and nothing else depends on them — if storage is unavailable the
// sheet simply has no favourites, and every section still works.

const BELOVED = "ct-vn-beloved";
const SEEN = "ct-vn-seen";
const SEEN_MAX = 24;

export const keyOf = (novel) =>
  !novel ? "" : String(novel.source === "vndb" && novel.id ? novel.id : novel.title || novel.id || "");

function read(key) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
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

export function toggleBeloved(key) {
  if (!key) return readBeloved();
  const list = readBeloved();
  const next = list.includes(key) ? list.filter((value) => value !== key) : [key, ...list];
  write(BELOVED, next);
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
