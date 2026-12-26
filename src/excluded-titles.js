// Titles the site does not list: donghua (Chinese animation — AniList countryOfOrigin "CN") and
// adult/hentai titles (AniList isAdult, MAL rating "Rx …", or a Hentai/Erotica genre). Ecchi is
// welcome: it is neither adult-flagged nor one of the genres below.
//
// These helpers run on the browse surfaces (home shelves, Discover, search, schedule, news,
// recommendations, title-page relations). A visitor's own library — My List, imports, continue
// watching — is never filtered through here: those entries are the visitor's own data.

export const DONGHUA_COUNTRY = "CN";

// The facts about one title, from whichever catalogue described it.
export function isExcludedAnime(anime) {
  if (!anime || typeof anime !== "object") return false;
  if (anime.isAdult === true) return true;
  if (anime.countryOfOrigin === DONGHUA_COUNTRY) return true;
  if (typeof anime.rating === "string" && /^Rx\b/.test(anime.rating)) return true;
  const genres = Array.isArray(anime.genres) ? anime.genres : [];
  return genres.some((genre) => /^(hentai|erotica)$/i.test(String(genre?.name ?? genre)));
}

function positiveId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function malIdOf(anime) {
  return positiveId(anime?.idMal);
}

// Which of these AniList rows (idMal + countryOfOrigin + isAdult) the site does not list.
export function excludedMalIdSet(rows) {
  const excluded = new Set();
  for (const row of rows || []) {
    const id = positiveId(row?.idMal);
    if (id && isExcludedAnime(row)) excluded.add(id);
  }
  return excluded;
}

// Drop excluded titles from a list. Titles already carrying country/adult facts are settled
// locally; the rest are looked up in one AniList batch through `fetchBatch(ids) -> rows`.
// That lookup failing must never blank a shelf, so any failure keeps the locally-clean list.
export async function filterExcludedTitles(items, fetchBatch, getMalId = malIdOf, beyondRating = null) {
  const list = (items || []).filter(Boolean).filter((item) => !isExcludedAnime(item) && !(beyondRating && beyondRating(item)));
  if (typeof fetchBatch !== "function" || !list.length) return list;
  const ids = [...new Set(list.map((item) => positiveId(getMalId(item))).filter(Boolean))];
  if (!ids.length) return list;
  let excluded;
  try {
    excluded = excludedMalIdSet(await fetchBatch(ids));
  } catch {
    return list;
  }
  if (!excluded.size) return list;
  return list.filter((item) => {
    const id = positiveId(getMalId(item));
    return !id || !excluded.has(id);
  });
}

// News articles are about titles, not catalogue rows, so they are matched on their text:
// the word donghua, the best-known donghua under their English or pinyin names, and plain
// adult terms. An article merely about an ecchi title stays — ecchi is welcome here too.
const EXCLUDED_NEWS_PATTERN = /\bdonghua\b|\bhentai\b|\berotica\b|pornograph/;
const EXCLUDED_NEWS_PHRASES = [
  "link click",
  "shiguang dailiren",
  "heaven official's blessing",
  "tian guan ci fu",
  "mo dao zu shi",
  "grandmaster of demonic cultivation",
  "scissor seven",
  "fog hill of five elements",
  "battle through the heavens",
  "soul land",
  "swallowed star",
  "lord of mysteries",
  "renegade immortal",
  "a will eternal",
  "tales of demons and gods",
  "the king's avatar",
  "quanzhi gaoshou",
];

export function isExcludedNewsArticle(article) {
  const text = `${article?.title || ""} ${article?.summary || ""}`
    .replace(/[’‘]/g, "'")
    .toLowerCase();
  if (!text.trim()) return false;
  return EXCLUDED_NEWS_PATTERN.test(text) || EXCLUDED_NEWS_PHRASES.some((phrase) => text.includes(phrase));
}
