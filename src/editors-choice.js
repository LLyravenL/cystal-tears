import { apiJson } from "./network.js";

// Titles that AniList user "Leloill1" rated 8 to 10 get the Editor's choice badge on their title page.
export const EDITORS_CHOICE_USER = "Leloill1";
export const EDITORS_CHOICE_MIN_SCORE = 8;

const QUERY = `query ($name: String) {
  MediaListCollection(userName: $name, type: ANIME) {
    lists { entries { score(format: POINT_10_DECIMAL) media { idMal } } }
  }
}`;

// One request per page load. A failure clears the memo so the next title page tries again.
let pending = null;

export function loadEditorsChoice() {
  if (!pending) {
    pending = apiJson("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { name: EDITORS_CHOICE_USER } }),
      timeout: 30000,
    })
      .then((d) => {
        const ids = new Set();
        for (const list of d.data?.MediaListCollection?.lists || [])
          for (const entry of list.entries || [])
            if (entry.score >= EDITORS_CHOICE_MIN_SCORE && entry.media?.idMal) ids.add(entry.media.idMal);
        return ids;
      })
      .catch(() => {
        pending = null;
        return new Set();
      });
  }
  return pending;
}
