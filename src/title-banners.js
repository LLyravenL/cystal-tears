// Title-page artwork is intentionally sourced from AniList's landscape `bannerImage` field.
// It is separate from the TMDB backdrop and never falls back to a poster/cover.
const MEDIA_FIELDS = `
  id
  idMal
  isAdult
  title { english romaji }
  bannerImage
  recommendations(sort: RATING_DESC, perPage: 5) {
    nodes {
      mediaRecommendation {
        id
        idMal
        isAdult
        title { english romaji }
        bannerImage
      }
    }
  }
`;

const validId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 10_000_000 ? id : 0;
};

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

/**
 * Keep only actual AniList `bannerImage` URLs. A missing banner stays missing rather than borrowing
 * a TMDB backdrop or cover, which is the point of this small title-art shelf.
 */
export function mapTitleBannerMedia(media, limit = 4) {
  if (!media || media.isAdult === true) return { mediaId: 0, current: null, items: [] };

  const toItem = (item, isCurrent = false) => {
    if (!item || item.isAdult === true) return null;
    const bannerImage = safeBanner(item.bannerImage);
    if (!bannerImage) return null;
    const idAniList = validId(item.id);
    const idMal = validId(item.idMal);
    return {
      id: idMal || idAniList,
      idAniList,
      idMal,
      title: item.title?.english || item.title?.romaji || "Untitled anime",
      bannerImage,
      isCurrent,
    };
  };

  const current = toItem(media, true);
  const seen = new Set();
  const items = [];
  for (const candidate of [
    current,
    ...(media.recommendations?.nodes || []).map((node) => toItem(node?.mediaRecommendation)),
  ]) {
    if (!candidate) continue;
    const key = candidate.idAniList || candidate.idMal || candidate.bannerImage;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(candidate);
    if (items.length >= Math.max(1, Number(limit) || 4)) break;
  }

  return {
    mediaId: validId(media.id),
    current,
    items,
  };
}
