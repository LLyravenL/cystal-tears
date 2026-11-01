import { apiJson } from "./network.js";

// Titles that AniList user "Leloill1" rated 8 to 10 get the Editor's choice badge on their title page.
export const EDITORS_CHOICE_USER = "Leloill1";
export const EDITORS_CHOICE_MIN_SCORE = 8;
// The server caches this profile list for 2 minutes, so the browser asks again after the same gap.
export const EDITORS_CHOICE_TTL_MS = 120000;

const QUERY = `query ($name: String) {
  MediaListCollection(userName: $name, type: ANIME) {
    lists { entries { score(format: POINT_10_DECIMAL) media { idMal } } }
  }
}`;

// Returns the MAL ids rated 8 to 10. `fetcher` is injectable for checks. A failure is not kept,
// so the next title page tries again.
export function createEditorsChoiceLoader({
  fetcher = (body) =>
    apiJson("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      timeout: 30000,
    }),
  ttlMs = EDITORS_CHOICE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  let memo = null; // { at, promise }

  return function loadEditorsChoice() {
    if (memo && now() - memo.at < ttlMs) return memo.promise;
    const at = now();
    const promise = fetcher({ query: QUERY, variables: { name: EDITORS_CHOICE_USER } })
      .then((d) => {
        const ids = new Set();
        for (const list of d.data?.MediaListCollection?.lists || [])
          for (const entry of list.entries || [])
            if (entry.score >= EDITORS_CHOICE_MIN_SCORE && entry.media?.idMal) ids.add(entry.media.idMal);
        return ids;
      })
      .catch(() => {
        if (memo?.promise === promise) memo = null;
        return new Set();
      });
    memo = { at, promise };
    return promise;
  };
}

export const loadEditorsChoice = createEditorsChoiceLoader();
