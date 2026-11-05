// Filler flags come from the MAL-backed Jikan/Tenrai episode catalogue that this
// app already proxies at /tenrai-api. The official MAL v2 API does not expose a
// filler field, but `GET /anime/{malId}/episodes` returns `filler` booleans for
// each episode (along with `recap`), sourced from MyAnimeList episode data.
//
// Episode pages are fairly large (synopses, images), so we ask fetchJikan not to
// persist those raw responses. Only the compact set of filler episode numbers is
// cached in memory/localStorage.

import { fetchJikan } from "./catalogue.js";

const memory = new Map();
const STORE = "ct-filler-episodes-v1";
const TTL = 7 * 86400000;
// 100 episodes per page; 20 pages covers even very long series without an
// unbounded number of upstream requests.
export const MAX_PAGES = 20;

function stored() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    return JSON.parse(window.localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}

function persist(id, numbers) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const all = stored();
    all[id] = { at: Date.now(), numbers };
    const limited = Object.fromEntries(
      Object.entries(all).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, 20),
    );
    window.localStorage.setItem(STORE, JSON.stringify(limited));
  } catch {
    // Private browsing or a full storage quota must not break episode browsing.
  }
}

/** Extract unique `filler: true` episode numbers from one or more API pages. */
export function fillerNumbersFromEpisodePages(pages) {
  const fillers = new Set();
  for (const page of Array.isArray(pages) ? pages : []) {
    const episodes = Array.isArray(page?.data) ? page.data : [];
    for (const episode of episodes) {
      const number = Number(episode?.mal_id);
      if (!Number.isSafeInteger(number) || number < 1) continue;
      if (episode?.filler === true || episode?.filler === "true") fillers.add(number);
    }
  }
  return fillers;
}

/**
 * Load the filler episode numbers for a MAL anime id.
 * `options.fetchPage` is injectable for tests; it receives an endpoint string.
 */
export async function fetchFillerEpisodes(malId, options = {}) {
  const id = Number(malId);
  if (!Number.isSafeInteger(id) || id < 1) return new Set();

  const cached = memory.get(id) || stored()[id];
  if (cached && Date.now() - (cached.at || 0) < TTL) {
    return new Set(Array.isArray(cached.numbers) ? cached.numbers : []);
  }

  const fetchPage = options.fetchPage || ((endpoint) => fetchJikan(endpoint, { persist: false }));
  const maxPages = Math.max(1, Math.min(MAX_PAGES, Number(options.maxPages) || MAX_PAGES));
  const pages = [];
  let lastPage = 1;

  for (let page = 1; page <= lastPage && page <= maxPages; page += 1) {
    const endpoint = `anime/${id}/episodes${page > 1 ? `?page=${page}` : ""}`;
    let data;
    try {
      data = await fetchPage(endpoint);
    } catch {
      // Filler highlighting is optional. If the first page fails we show plain
      // cards; if a later page fails we keep the pages already loaded.
      if (page === 1) return new Set();
      break;
    }
    if (!data || !Array.isArray(data.data)) break;
    pages.push(data);

    const pagination = data.pagination || {};
    const reportedLast = Number(pagination.last_visible_page);
    if (Number.isSafeInteger(reportedLast) && reportedLast > 0) lastPage = reportedLast;
    else if (pagination.has_next_page) lastPage = page + 1;
    else lastPage = page;
    if (!pagination.has_next_page) break;
  }

  if (!pages.length) return new Set();
  const numbers = fillerNumbersFromEpisodePages(pages);
  const list = [...numbers];
  memory.set(id, { at: Date.now(), numbers: list });
  persist(id, list);
  return numbers;
}
