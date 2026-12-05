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

// Tracking and favourites may share a stored record, but are distinct user actions.
// Legacy tracking entries have no marker; they were previously added by the editor, so
// treat them as profile-only unless their score qualifies. Older plain hearts stay saved.
export function inMyList(entry) {
  if (!entry) return false;
  if (typeof entry !== 'object') return true;
  if (entry.myListExcluded) return false;
  if (entry.manualAdded || entry.isImported) return true;
  if (entry.status) return Number(entry.score) >= 7 && Number(entry.score) <= 10;
  return true;
}

export function removeLocalTracking(entry) {
  if (!entry || !entry.status) return entry;
  const { status, progress, score, repeat, notes, historySeenAt, unknownFields, statusSource, progressSource, scoreSource, repeatSource, ...rest } = entry;
  return rest.manualAdded || rest.isImported ? rest : null;
}

// Adding/removing a heart never deletes the separate tracking form.
export function toggleMyListEntry(existing, metadata) {
  if (inMyList(existing)) {
    return existing?.status
      ? { ...existing, manualAdded: false, isImported: false, myListExcluded: true }
      : null;
  }
  return { ...existing, ...metadata, isImported: false, manualAdded: true, myListExcluded: false };
}

export function saveProfileTracking(existing, metadata, form, historyUpdatedAt) {
  return {
    ...existing,
    ...metadata,
    // Legacy untracked records were hearts. A newly tracked title is not a heart.
    manualAdded: existing?.manualAdded ?? (Boolean(existing) && !existing.status && !existing.isImported),
    ...form,
    historySeenAt: historyUpdatedAt,
  };
}

// Prefer typed catalogue IDs; the same number can mean different titles across services.
export function matchesTrackingIdentity(key, item, idMal, idAniList) {
  const storedMal = Number(item?.idMal) || 0;
  const storedAni = Number(item?.idAniList) || 0;
  if ((idMal > 0 && storedMal === idMal) || (idAniList > 0 && storedAni === idAniList)) return true;
  if (storedMal || storedAni) return false;
  return (idMal > 0 && String(key) === String(idMal)) ||
    (idAniList > 0 && String(key) === String(idAniList));
}
