// Import-derived entries are intentionally not persisted to the manual local list.
export function importedFavourites(entries, enabled, excluded = {}) {
  if (!enabled) return {};
  const result = {};
  for (const e of entries || []) {
    const score = Number(e.score),
      a = e.media;
    if (
      !a?.id ||
      a.isAdult ||
      !Number.isFinite(score) ||
      score < 7 ||
      score > 10 ||
      excluded[a.id]
    )
      continue;
    result[a.id] = { ...a, importedScore: score, importManaged: true };
  }
  return result;
}
export function recommendationSeeds(list) {
  return Object.entries(list)
    .filter(([id]) => Number.isInteger(Number(id)) && Number(id) > 0)
    .sort((a, b) => (b[1]?.importedScore || 0) - (a[1]?.importedScore || 0))
    .slice(0, 5)
    .map(([id]) => Number(id));
}
