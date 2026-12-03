import { apiJson } from "./network.js";

// Editorial choices are the public AniList ratings of the site's curator, not
// the current visitor's scores. Guests and signed-in visitors see the same list.
export const EDITORS_CHOICE_USER = "Leloill1";
export const EDITORS_CHOICE_MIN_SCORE = 8;
// Profile data also has a short shared server cache. Do not keep a week-old list
// in each browser: newly rated titles and removed ratings should propagate soon.
export const EDITORS_CHOICE_TTL_MS = 3 * 60 * 1000;
export const EDITORS_CHOICE_STORE = "ct-editors-choice-v2";

const QUERY = `query ($name: String, $chunk: Int) {
  MediaListCollection(userName: $name, type: ANIME, chunk: $chunk, perChunk: 500) {
    hasNextChunk
    lists { entries { score(format: POINT_10_DECIMAL) media { id idMal } } }
  }
}`;

// IDs from the two catalogues occupy separate namespaces, so an AniList-only
// title can never accidentally match an unrelated title with the same MAL id.
const positiveId = value => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
export function isEditorsChoice(ids, anime) {
  if (!ids || !anime) return false;
  const ani = positiveId(anime.idAniList);
  const mal = positiveId(anime.idMal) || (!ani ? positiveId(anime.id) : null);
  return Boolean((mal && ids.has(mal)) || (ani && ids.has(`anilist:${ani}`)));
}

// Complete paginated list, short-lived browser cache and shared in-flight work.
// A failed or incomplete refresh never replaces the last good list. An empty
// cache is not stored on failure, so the next title page can retry.
export function createEditorsChoiceLoader({
  fetcher = (body) => apiJson("/api/anilist", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), timeout: 30000,
  }),
  storage = null,
  ttlMs = EDITORS_CHOICE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  let inFlight = null;
  let memory = null;
  const readStored = () => {
    try {
      const saved = JSON.parse(storage?.getItem(EDITORS_CHOICE_STORE) || "null");
      if (saved && Array.isArray(saved.ids) && Number.isFinite(saved.at)) {
        if (!memory || saved.at > memory.at) memory = saved;
      }
    } catch { /* Private browsing or corrupt storage: use memory only. */ }
    return memory;
  };
  const writeStored = value => {
    memory = value;
    try { storage?.setItem(EDITORS_CHOICE_STORE, JSON.stringify(value)); } catch { /* Memory still works. */ }
  };
  async function fetchIds() {
    const ids = new Set();
    for (let chunk = 1; chunk <= 40; chunk++) {
      const d = await fetcher({ query: QUERY, variables: { name: EDITORS_CHOICE_USER, chunk } });
      const collection = d?.data?.MediaListCollection;
      if (d?.errors?.length || !Array.isArray(collection?.lists) || typeof collection.hasNextChunk !== "boolean")
        throw Error("Incomplete editorial list");
      for (const list of collection.lists) {
        if (!Array.isArray(list?.entries)) throw Error("Incomplete editorial list");
        for (const entry of list.entries) {
          if (!(entry?.score >= EDITORS_CHOICE_MIN_SCORE && entry.score <= 10)) continue;
          const mal = positiveId(entry.media?.idMal), ani = positiveId(entry.media?.id);
          if (mal) ids.add(mal);
          if (ani) ids.add(`anilist:${ani}`);
        }
      }
      if (!collection.hasNextChunk) return ids;
    }
    throw Error("Editorial list exceeded the pagination limit");
  }
  return function loadEditorsChoice() {
    const stored = readStored();
    if (stored && now() >= stored.at && now() - stored.at < ttlMs) return Promise.resolve(new Set(stored.ids));
    if (inFlight) return inFlight;
    inFlight = fetchIds().then(ids => {
      writeStored({ at: now(), ids: [...ids] });
      return ids;
    }).catch(() => new Set(stored?.ids || [])).finally(() => { inFlight = null; });
    return inFlight;
  };
}

function browserStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
export const loadEditorsChoice = createEditorsChoiceLoader({ storage: browserStorage() });
