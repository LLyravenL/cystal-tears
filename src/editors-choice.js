import { apiJson } from "./network.js";

// Titles that AniList user "Leloill1" rated 8 to 10 get the Editor's choice badge on their title page.
export const EDITORS_CHOICE_USER = "Leloill1";
export const EDITORS_CHOICE_MIN_SCORE = 8;
// The list is fetched at most once a week. The answer is kept in this browser, so reloads don't ask again.
export const EDITORS_CHOICE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EDITORS_CHOICE_STORE = "ct-editors-choice";

const QUERY = `query ($name: String) {
  MediaListCollection(userName: $name, type: ANIME) {
    lists { entries { score(format: POINT_10_DECIMAL) media { idMal } } }
  }
}`;

// Returns a Set of MAL ids rated 8 to 10.
// - Within a week of the last fetch: the stored answer, no request.
// - After a week: a new fetch. If it fails, the stored answer is kept and the next visit tries again.
// - Nothing stored and the fetch fails: an empty set, and the next title page tries again.
// fetcher, storage, ttlMs and now are injectable for checks.
export function createEditorsChoiceLoader({
  fetcher = (body) =>
    apiJson("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeout: 30000,
    }),
  storage = null,
  ttlMs = EDITORS_CHOICE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  let inFlight = null;

  const readStored = () => {
    try {
      const saved = JSON.parse(storage?.getItem(EDITORS_CHOICE_STORE) || "null");
      return saved && Array.isArray(saved.ids) && Number.isFinite(saved.at) ? saved : null;
    } catch {
      return null;
    }
  };
  const writeStored = (value) => {
    try {
      storage?.setItem(EDITORS_CHOICE_STORE, JSON.stringify(value));
    } catch {
      // Storage unavailable: the list is still used for this visit.
    }
  };

  async function fetchIds() {
    const d = await fetcher({ query: QUERY, variables: { name: EDITORS_CHOICE_USER } });
    const ids = new Set();
    for (const list of d.data?.MediaListCollection?.lists || [])
      for (const entry of list.entries || [])
        if (entry.score >= EDITORS_CHOICE_MIN_SCORE && entry.media?.idMal) ids.add(entry.media.idMal);
    return ids;
  }

  return function loadEditorsChoice() {
    const stored = readStored();
    if (stored && now() - stored.at < ttlMs) return Promise.resolve(new Set(stored.ids));
    if (inFlight) return inFlight;

    inFlight = fetchIds()
      .then((ids) => {
        writeStored({ at: now(), ids: [...ids] });
        return ids;
      })
      .catch(() => new Set(stored ? stored.ids : []))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}

function browserStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export const loadEditorsChoice = createEditorsChoiceLoader({ storage: browserStorage() });
