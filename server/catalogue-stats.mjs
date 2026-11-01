// Statistics over the site's catalogue titles (AniList popular anime). Pure functions, no I/O.
// The server caches the result, so the Stats page costs one cached response per visitor.

const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];
const STATUS_LABEL = {
  FINISHED: "Finished",
  RELEASING: "Airing",
  NOT_YET_RELEASED: "Upcoming",
  CANCELLED: "Cancelled",
  HIATUS: "On hiatus",
};
const FORMAT_LABEL = {
  TV: "TV",
  MOVIE: "Movie",
  OVA: "OVA",
  ONA: "ONA",
  SPECIAL: "Special",
  TV_SHORT: "TV short",
  MUSIC: "Music",
};
const SCORE_BANDS = [
  ["Under 60", 0, 59],
  ["60s", 60, 69],
  ["70s", 70, 79],
  ["80s", 80, 89],
  ["90+", 90, 100],
];
const EPISODE_BANDS = [
  ["1–12", 1, 12],
  ["13–26", 13, 26],
  ["27–52", 27, 52],
  ["53+", 53, Infinity],
];

const count = (items, keyOf) => {
  const map = new Map();
  for (const item of items) {
    const keys = [].concat(keyOf(item)).filter((k) => k !== null && k !== undefined && k !== "");
    for (const key of new Set(keys)) map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
};

const sorted = (map, labelOf = (k) => k) =>
  [...map.entries()]
    .map(([key, n]) => ({ label: labelOf(key), count: n }))
    .sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label)));

const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

const mean = (values) =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

export function buildCatalogueStats(rawMedia, { generatedAt = new Date().toISOString() } = {}) {
  // Drop duplicates by AniList id and anything without a usable record.
  const media = [...new Map((rawMedia || []).filter((m) => m && m.id).map((m) => [m.id, m])).values()];
  const scores = media.map((m) => m.averageScore).filter((s) => Number.isFinite(s) && s > 0);
  const episodes = media.map((m) => m.episodes).filter((e) => Number.isFinite(e) && e > 0);

  const genreCounts = count(media, (m) => m.genres || []);
  const studioCounts = count(media, (m) =>
    (m.studios?.nodes || []).filter((s) => s?.name).map((s) => s.name),
  );
  const decadeCounts = count(media, (m) =>
    Number.isFinite(m.seasonYear) && m.seasonYear > 1950 ? Math.floor(m.seasonYear / 10) * 10 : null,
  );
  const seasonCounts = count(media, (m) => (SEASONS.includes(m.season) ? m.season : null));
  const finished = media.filter((m) => m.status === "FINISHED").length;
  const airing = media.filter((m) => m.status === "RELEASING").length;

  return {
    generatedAt,
    sample: media.length,
    summary: {
      titles: media.length,
      medianScore: median(scores),
      meanScore: mean(scores),
      medianEpisodes: median(episodes),
      meanEpisodes: mean(episodes),
      finishedShare: media.length ? Math.round((finished / media.length) * 100) : 0,
      airingShare: media.length ? Math.round((airing / media.length) * 100) : 0,
    },
    formats: sorted(count(media, (m) => m.format), (k) => FORMAT_LABEL[k] || k),
    statuses: sorted(count(media, (m) => m.status), (k) => STATUS_LABEL[k] || k),
    genres: sorted(genreCounts).slice(0, 12),
    studios: sorted(studioCounts).slice(0, 10),
    decades: [...decadeCounts.keys()]
      .sort((a, b) => a - b)
      .map((d) => ({ label: `${d}s`, count: decadeCounts.get(d) })),
    seasons: SEASONS.map((s) => ({
      label: s[0] + s.slice(1).toLowerCase(),
      count: seasonCounts.get(s) || 0,
    })),
    scoreBands: SCORE_BANDS.map(([label, lo, hi]) => ({
      label,
      count: scores.filter((s) => s >= lo && s <= hi).length,
    })),
    episodeBands: EPISODE_BANDS.map(([label, lo, hi]) => ({
      label,
      count: episodes.filter((e) => e >= lo && e <= hi).length,
    })),
  };
}

export const CATALOGUE_STATS_QUERY = `
query ($page: Int) {
  Page(page: $page, perPage: 50) {
    media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) {
      id format status season seasonYear episodes averageScore genres
      studios(isMain: true) { nodes { name } }
    }
  }
}`;
