import { KITSU_DEFAULT_BANNER } from "../src/kitsu-banner-default.js";

// Resolve only exact catalogue mappings: searching by name can pick a different season or remake.
const KITSU_MAPPINGS = "https://kitsu.app/api/edge/mappings";
const CDN_HOSTS = new Set(["media.kitsu.app", "media.kitsu.io"]);
const validId = (id) => /^\d{1,8}$/.test(String(id || "")) && Number(id) > 0 && Number(id) <= 10_000_000;

function coverUrl(value, id) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !CDN_HOSTS.has(url.hostname)) return "";
    // Kitsu uses both legacy and newer cover paths. Never accept a poster or another anime's art.
    if (!new RegExp(`^/anime/(?:cover_images/${id}/|${id}/cover_image/)[^/]+$`).test(url.pathname)) return "";
    return url.href;
  } catch { return ""; }
}

export function extractKitsuBanner(payload, site, id) {
  if (!payload || !Array.isArray(payload.data)) throw new Error("Invalid Kitsu response");
  const mapping = payload.data.find(row => row?.attributes?.externalSite === site && String(row.attributes.externalId) === String(id));
  if (!mapping) return null;
  const item = mapping.relationships?.item?.data;
  if (item?.type !== "anime" || !validId(item.id)) return null;
  const anime = Array.isArray(payload.included) && payload.included.find(row => row?.type === "anime" && String(row.id) === String(item.id));
  if (!anime || !anime.attributes) throw new Error("Incomplete Kitsu response");
  if (anime.attributes.nsfw === true || anime.attributes.ageRating === "R18") return null;
  // Only a positively matched anime with a confirmed missing cover gets Kitsu's default.
  // Missing mappings and malformed/upstream failures still allow title-specific fallbacks.
  const cover = anime.attributes.coverImage;
  if (cover === null) return KITSU_DEFAULT_BANNER;
  if (!cover || typeof cover !== "object" || Array.isArray(cover)) throw new Error("Incomplete Kitsu cover response");
  // Kitsu's sized variants are fixed 4.2:1 crops that cut the artwork into a torso band;
  // the original is the full banner Kitsu shows on its own pages. Prefer it and keep the
  // cropped sizes only as fallbacks.
  return coverUrl(cover.original, item.id) || coverUrl(cover.small, item.id) || coverUrl(cover.large, item.id) || null;
}

export function installKitsuBanner(app, { cached, asyncRoute, fetchImpl = fetch }) {
  app.get("/api/kitsu/banner", asyncRoute(async (req, res) => {
    const mal = typeof req.query.malId === "string" ? req.query.malId : "";
    const ani = typeof req.query.aniListId === "string" ? req.query.aniListId : "";
    if ((!!mal === !!ani) || !validId(mal || ani)) return res.status(400).json({ error: "Supply one valid anime ID." });
    const id = String(Number(mal || ani));
    const site = mal ? "myanimelist/anime" : "anilist/anime";
    // v2 invalidated cached nulls before the default-cover behavior; v3 invalidated cropped
    // URLs. v4 expires empty/unmapped responses so a transient first lookup cannot pin fallback.
    const banner = await cached(`kitsu-banner-v4-${site}-${id}`, 24 * 3600_000, async () => {
      const url = new URL(KITSU_MAPPINGS);
      url.searchParams.set("filter[externalSite]", site);
      url.searchParams.set("filter[externalId]", id);
      url.searchParams.set("include", "item");
      url.searchParams.set("fields[anime]", "coverImage,nsfw,ageRating");
      url.searchParams.set("page[limit]", "20");
      const response = await fetchImpl(url, { headers: { Accept: "application/vnd.api+json" }, signal: AbortSignal.timeout(12000), redirect: "error" });
      if (!response.ok) throw new Error(`Kitsu HTTP ${response.status}`);
      const resolved = extractKitsuBanner(await response.json(), site, id);
      if (!resolved) {
        const missing = new Error("No exact Kitsu mapping was returned.");
        missing.noKitsuMapping = true;
        throw missing;
      }
      return resolved;
    }).catch((error) => {
      // Do not persist a negative mapping: a partial first response must be retried next time.
      if (error.noKitsuMapping) return null;
      throw error;
    });
    res.json({ banner });
  }));
}
