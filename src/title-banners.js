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

export const FUTARI_BANNER_ORIGINAL = "https://files.catbox.moe/592rlb.jpg";
const selectedBanners = {
  622: [HOURGLASS_BANNER_PROXY, HOURGLASS_BANNER_ORIGINAL],
  8765: ["/api/futari-banner", FUTARI_BANNER_ORIGINAL],
};
// Prefer a known MAL identity; use AniList only when MAL is unavailable.
export function userTitleBackdropCandidates(malId, aniListId) {
  return selectedBanners[validId(malId) || validId(aniListId)]?.slice() || [];
}
export function userTitleBackdrop(malId, aniListId) {
  return userTitleBackdropCandidates(malId, aniListId)[0] || "";
}

// Exact catalogue identities; each still is from the corresponding TMDB season,
// while Third Stage is a separate film, not TV season 3.
const curatedBackdrops = {
  437: "xB25nutjNGH0J4y06HD9V6uoCYt.jpg",
  880: "25f4O29zAPMQrhEdu1pz8VlDaBZ.jpg",
  185: "ming8suHAIsAnGkPSEw20c22NOl.jpg",
  186: "i0OzmpbMoiz2AuYtVQDgc8yHvmv.jpg",
  187: "vi1FKA8ntkEikvaxFZlzJvJ2wXP.jpg",
  18: "81Y2KdVjFP7RyadlmESFkhgcxOv.jpg",
  15059: "gRrz5g1E7tPMBJaD2sl5nj1MDFP.jpg",
  22507: "ihOUhyJ6dHtlp5a7ZghoDCw84fT.jpg",
  822: "fCzv2l9yuf8pTRLW2v4mGjuJdfq.jpg",
  5228: "dkj9APdNVtvPo0YJsSoUoH6YiLU.jpg",
  821: "pvBQDEiklCJU0IpajpqxV5OLNDO.jpg",
  3931: "dYmAHPbh4nWHPIXLMc8Xbq0gcto.jpg",
  47410: "80RuydLbBp5yX1c7mzxy7TW74yT.jpg",
};
export function preferredTitleBackdrop(malId) {
  const path = curatedBackdrops[validId(malId)];
  return path ? `/tmdb-img/t/p/w1280/${path}` : "";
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
