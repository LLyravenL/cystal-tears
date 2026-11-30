// History records the episode opened, not whether playback was completed.
export function historyForAnime(history, anime) {
  const mal = Number(anime?.idMal || (anime?.idAniList ? 0 : anime?.id)) || 0;
  const ani = Number(anime?.idAniList) || 0;
  const match = (history || []).find((row) =>
    (mal > 0 && Number(row.idMal || row.id) === mal) ||
    (ani > 0 && Number(row.idAniList) === ani));
  const episode = Number(match?.episode);
  return Number.isSafeInteger(episode) && episode > 0 ? match : null;
}

export function trackingWithHistory(entry, watchedEpisode, episodes = 0, historyUpdatedAt = 0) {
  const isNewHistory = historyUpdatedAt > (Number(entry?.historySeenAt) || 0);
  const recorded = Number.isSafeInteger(Number(watchedEpisode)) ? Math.max(0, Number(watchedEpisode)) : 0;
  const max = Number(episodes) > 0 ? Number(episodes) : 100000;
  const historyProgress = Math.min(recorded, max);
  const result = { ...(entry || {}) };
  if (isNewHistory && historyProgress) {
    result.progress = Math.max(Number(result.progress) || 0, historyProgress);
    if (!result.status || result.status === 'PLANNING') result.status = 'CURRENT';
  }
  return result;
}
