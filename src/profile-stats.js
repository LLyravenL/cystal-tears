// Statistics over the titles on the Profile page: the signed-in user's entries.
// Every title counts once, whatever its status. Pure functions, no I/O.

export const STATUS_ORDER = [
  ["CURRENT", "Watching"],
  ["COMPLETED", "Completed"],
  ["PLANNING", "Planning"],
  ["PAUSED", "Paused"],
  ["DROPPED", "Dropped"],
  ["REPEATING", "Rewatching"],
];
const FORMAT_LABEL = { TV: "TV", MOVIE: "Movie", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", TV_SHORT: "TV short", MUSIC: "Music" };
const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];

const titleOf = (m) => m?.title?.english || m?.title?.romaji || "Untitled";
const round1 = (n) => Math.round(n * 10) / 10;

// "Watched" means there is actual viewing activity, not merely a list entry.
// Completed and rewatching titles count even when their current progress is zero;
// other statuses need progress. Planning never counts as watched.
export function hasWatchActivity(entry) {
  if (!entry || entry.status === "PLANNING") return false;
  return entry.status === "COMPLETED" || entry.status === "REPEATING" || Number(entry.progress) > 0;
}

export function selectProfileStatsEntries(entries, scope = "watched") {
  const list = Array.isArray(entries) ? entries : [];
  return scope === "all" ? list : list.filter(hasWatchActivity);
}

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? round1(s[mid]) : round1((s[mid - 1] + s[mid]) / 2);
}

export function buildProfileStats(entries, { provider = "anilist" } = {}) {
  // One record per title: the first listing wins. A title listed under two lists is counted once.
  const firstByTitle = new Map();
  for (const e of entries || []) if (e?.media?.id && !firstByTitle.has(e.media.id)) firstByTitle.set(e.media.id, e);
  const titles = [...firstByTitle.values()];
  const total = titles.length;
  const share = (n, d) => (d ? Math.round((n / d) * 100) : 0);

  const statusCounts = new Map();
  for (const e of titles) statusCounts.set(e.status, (statusCounts.get(e.status) || 0) + 1);
  const statuses = STATUS_ORDER.map(([key, label]) => ({ label, count: statusCounts.get(key) || 0 })).filter((r) => r.count > 0);
  // Entries can carry no status (or a provider-specific one) when they only sit on a custom
  // list. Bucket them as Other so the donut still adds up to the title total.
  const knownStatusCount = STATUS_ORDER.reduce((sum, [key]) => sum + (statusCounts.get(key) || 0), 0);
  if (knownStatusCount < total) statuses.push({ label: "Other", count: total - knownStatusCount });

  const rated = titles.filter((e) => e.score > 0);
  const scores = rated.map((e) => e.score);
  const histogram = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), count: 0 }));
  for (const s of scores) histogram[Math.min(9, Math.max(0, Math.floor(s) - 1))].count++;

  // Per-genre counts with the mean score given to that genre (rated titles only).
  const genreMap = new Map();
  for (const e of titles) {
    for (const g of new Set(e.media.genres || [])) {
      const row = genreMap.get(g) || { count: 0, sum: 0, rated: 0 };
      row.count++;
      if (e.score > 0) { row.sum += e.score; row.rated++; }
      genreMap.set(g, row);
    }
  }
  const genres = [...genreMap.entries()]
    .map(([label, r]) => ({ label, count: r.count, mean: r.rated ? round1(r.sum / r.rated) : null }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 10);

  const studioMap = new Map();
  for (const e of titles)
    for (const s of new Set((e.media.studios?.nodes || []).map((n) => n?.name).filter(Boolean)))
      studioMap.set(s, (studioMap.get(s) || 0) + 1);
  const studios = [...studioMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 8);

  const formatMap = new Map();
  for (const e of titles) {
    const key = FORMAT_LABEL[e.media.format] || e.media.format || "Other";
    formatMap.set(key, (formatMap.get(key) || 0) + 1);
  }
  const formats = [...formatMap.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

  const decadeMap = new Map();
  for (const e of titles) {
    const y = e.media.seasonYear;
    if (Number.isFinite(y) && y >= 1900) decadeMap.set(Math.floor(y / 10) * 10, (decadeMap.get(Math.floor(y / 10) * 10) || 0) + 1);
  }
  const decades = [...decadeMap.keys()].sort((a, b) => a - b).map((d) => ({ label: `${d}s`, count: decadeMap.get(d) }));

  const seasonMap = new Map();
  for (const e of titles) if (SEASONS.includes(e.media.season)) seasonMap.set(e.media.season, (seasonMap.get(e.media.season) || 0) + 1);
  const seasons = SEASONS.map((s) => ({ label: s[0] + s.slice(1).toLowerCase(), count: seasonMap.get(s) || 0 }));

  // Titles finished per year, from the provider's completion dates. A title being rewatched
  // was finished once already, so its last completion year counts too.
  const yearMap = new Map();
  for (const e of titles) {
    const y = e.completedAt?.year;
    if ((e.status === "COMPLETED" || e.status === "REPEATING") && Number.isFinite(y)) yearMap.set(y, (yearMap.get(y) || 0) + 1);
  }
  const finishedByYear = [...yearMap.keys()].sort((a, b) => a - b).map((y) => ({ label: String(y), count: yearMap.get(y) }));

  const episodesWatched = titles.reduce((sum, e) => sum + (Number(e.progress) || 0), 0);
  const minutesWatched = titles.reduce((sum, e) => sum + (Number(e.progress) || 0) * (Number(e.media.duration) || 0), 0);
  // Only titles with progress contribute minutes, so only their runtimes can make the
  // total unknown; a planning title with no runtime must not blank the hours KPI.
  const runtimesKnown = titles.filter((e) => Number(e.progress) > 0).every((e) => Number(e.media.duration) > 0);
  const episodesWithUnknownRuntime = titles.reduce((sum, e) => sum + (Number(e.media.duration) > 0 ? 0 : Number(e.progress) || 0), 0);
  // MAL list rows do not include runtimes. When requested for MAL, estimate only
  // the unknown portion at 24 minutes per episode and mark the total approximate.
  const hoursWatchedApproximate = provider === "mal" && episodesWithUnknownRuntime > 0;
  const estimatedMinutesWatched = minutesWatched + episodesWithUnknownRuntime * 24;
  const hoursWatched = runtimesKnown
    ? Math.round(minutesWatched / 60)
    : hoursWatchedApproximate ? Math.round(estimatedMinutesWatched / 60) : null;
  const completed = statusCounts.get("COMPLETED") || 0;

  // Against the crowd: your score compared with the provider average for the same title.
  // Differences are on the 10-point scale (averages are 0-100 and are divided by 10).
  const compared = rated
    .filter((e) => Number.isFinite(e.media.averageScore) && e.media.averageScore > 0)
    .map((e) => ({ entry: e, diff: e.score - e.media.averageScore / 10 }));
  const crowdMean = compared.length ? round1(compared.reduce((a, c) => a + c.diff, 0) / compared.length) : null;
  const crowd = {
    compared: compared.length,
    meanDiff: crowdMean,
    above: compared.filter((c) => c.diff > 0).length,
    below: compared.filter((c) => c.diff < 0).length,
    top: [...compared]
      .sort((a, b) => b.diff - a.diff || titleOf(a.entry.media).localeCompare(titleOf(b.entry.media)))
      .slice(0, 5)
      .map((c) => ({
        title: titleOf(c.entry.media),
        id: c.entry.media.id,
        cover: c.entry.media.coverImage?.medium || c.entry.media.coverImage?.large || "",
        score: c.entry.score,
        average: round1(c.entry.media.averageScore / 10),
        diff: round1(c.diff),
      })),
  };

  return {
    total,
    hasData: total > 0,
    summary: {
      titles: total,
      completed,
      completedShare: share(completed, total),
      meanScore: rated.length ? round1(scores.reduce((a, b) => a + b, 0) / rated.length) : null,
      medianScore: median(scores),
      ratedCount: rated.length,
      episodesWatched,
      hoursWatched,
      hoursWatchedApproximate,
    },
    statuses,
    histogram,
    genres,
    studios,
    formats,
    decades,
    seasons,
    finishedByYear,
    crowd,
  };
}
