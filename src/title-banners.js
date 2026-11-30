// AniList contributes only a title-specific landscape fallback behind the primary TMDB banner.
// It is deliberately not used to build a recommendation/artwork shelf.
const MEDIA_FIELDS = `
  id
  idMal
  isAdult
  title { english romaji }
  bannerImage
`;

const validId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 10_000_000 ? id : 0;
};

// The first address serves the exact user-selected Catbox image through this site; the
// original remains an alternative if the site's image route is temporarily unavailable.
export const HOURGLASS_BANNER_ORIGINAL = "https://files.catbox.moe/uhsqvs.png";
const HOURGLASS_BANNER_PROXY = "/api/hourglass-banner";

// User-selected artwork for Natsuiro no Sunadokei (MAL 622 / AniList 622).
// Prefer a known MAL ID and only use the AniList ID when the MAL ID is unavailable.
export function userTitleBackdrop(malId, aniListId) {
  const mal = validId(malId);
  const isNatsuiro = mal ? mal === 622 : validId(aniListId) === 622;
  return isNatsuiro ? HOURGLASS_BANNER_PROXY : "";
}

export function userTitleBackdropCandidates(malId, aniListId) {
  const selected = userTitleBackdrop(malId, aniListId);
  return selected ? [selected, HOURGLASS_BANNER_ORIGINAL] : [];
}

// A curated alternative from TMDB's Perfect Blue (1997) backdrops. Key by MAL ID, not title text,
// so similarly named titles and unrelated remakes keep their normal artwork.
export function preferredTitleBackdrop(malId) {
  return validId(malId) === 437 ? "/tmdb-img/t/p/w1280/xB25nutjNGH0J4y06HD9V6uoCYt.jpg" : "";
}

/** Build one compact AniList lookup, preferring a known catalogue ID over title search. */
export function buildTitleBannerQuery({ aniListId, malId, search } = {}) {
  const al = validId(aniListId);
  if (al) {
    return {
      query: `query ($id: Int!) { Media(id: $id, type: ANIME) { ${MEDIA_FIELDS} } }`,
      variables: { id: al },
    };
  }

  const mal = validId(malId);
  if (mal) {
    return {
      query: `query ($idMal: Int!) { Media(idMal: $idMal, type: ANIME) { ${MEDIA_FIELDS} } }`,
      variables: { idMal: mal },
    };
  }

  const term = String(search || "").trim().slice(0, 120);
  if (!term) return null;
  return {
    query: `query ($search: String!) { Media(search: $search, type: ANIME) { ${MEDIA_FIELDS} } }`,
    variables: { search: term },
  };
}

const safeBanner = (value) => {
  const url = String(value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
};

/** Map only this title's actual AniList banner; never borrow a poster or a recommendation image. */
export function mapTitleBannerMedia(media) {
  if (!media || media.isAdult === true) return { mediaId: 0, current: null };
  const mediaId = validId(media.id);
  const bannerImage = safeBanner(media.bannerImage);
  const current = bannerImage ? {
    id: validId(media.idMal) || mediaId,
    idAniList: mediaId,
    idMal: validId(media.idMal),
    title: media.title?.english || media.title?.romaji || "Untitled anime",
    bannerImage,
  } : null;
  return { mediaId, current };
}
