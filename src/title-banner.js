import { apiJson } from "./network.js";

// Exact catalogue identity, never a title search (which can select another season).
export function createTitleBannerLoader({ request = apiJson, now = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();
  return function load({ idMal, idAniList } = {}) {
    const al = Number(idAniList) || null;
    const mal = Number(idMal) || null;
    if (!al && !mal) return Promise.resolve(null);
    const key = al ? `al:${al}` : `mal:${mal}`;
    const saved = cache.get(key);
    if (saved && now() - saved.at < 86400000) return Promise.resolve(saved.url);
    if (pending.has(key)) return pending.get(key);
    const field = al ? "id" : "idMal";
    const work = Promise.resolve().then(() => request("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($id:Int!){Media(${field}:$id,type:ANIME){id idMal bannerImage}}`,
        variables: { id: al || mal },
      }),
      timeout: 15000,
    })).then(body => {
      if (!body?.data?.Media || body.errors?.length) throw Error("Banner metadata unavailable");
      const url = body.data.Media.bannerImage || null;
      cache.set(key, { url, at: now() });
      if (cache.size > 100) cache.delete(cache.keys().next().value);
      return url;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}
export const loadTitleBanner = createTitleBannerLoader();
