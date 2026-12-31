import { getAniListId, getMalId } from './id-mapper.js';

const PROFILE_STATUSES = new Set(['CURRENT', 'PAUSED', 'COMPLETED', 'PLANNING', 'DROPPED', 'REPEATING']);

// Earlier editor saves often captured the default Planning without recording whether it was
// chosen. Prefer the connected profile for those legacy records; explicit new local edits win.
export function useProfileStatus(local, entry) {
  return PROFILE_STATUSES.has(entry?.status) && local?.statusSource !== 'local';
}

// An untouched zero should not mask watched episodes or be sent over existing progress.
export function useProfileProgress(local, entry) {
  if (!entry || entry.progress == null) return false;
  const progress = Number(entry.progress);
  if (!Number.isInteger(progress) || progress < 0 || progress > 100_000) return false;
  if (!local) return true;
  if (local.progressSource === 'local') return false;
  if (local.progressSource === 'profile') return true;
  return !(Number(local.progress) > 0);
}

// An old editor save often recorded an untouched zero, masking a real profile rating.
// A deliberate local rating wins; a profile-sourced rating keeps following that profile.
export function useProfileScore(local, entry) {
  if (!entry || entry.score == null) return false;
  const score = Number(entry.score);
  if (!Number.isFinite(score) || score < 0 || score > 10) return false;
  if (!local) return true;
  if (local.scoreSource === 'local') return false;
  if (local.scoreSource === 'profile') return true;
  return !(Number(local.score) > 0);
}

// AniList exposes rewatch counts publicly; MAL's public list does not. Call only
// with a trusted count (AniList profile or the matching authenticated account).
export function useProfileRepeat(local, entry) {
  if (!entry || entry.repeat == null) return false;
  const repeat = Number(entry.repeat);
  if (!Number.isInteger(repeat) || repeat < 0 || repeat > 10_000) return false;
  if (!local) return true;
  if (local.repeatSource === 'local') return false;
  if (local.repeatSource === 'profile') return true;
  return !(Number(local.repeat) > 0);
}

// A profile can be viewed by username without OAuth; do not mix accounts if both exist.
export function sameProfileAccount(provider, profileUser, sessionUser) {
  if (!profileUser || !sessionUser) return false;
  if (provider === 'anilist') return profileUser.id != null && sessionUser.id != null && String(profileUser.id) === String(sessionUser.id);
  if (provider === 'mal') return Boolean(profileUser.siteUrl && sessionUser.siteUrl) &&
    String(profileUser.siteUrl).toLowerCase() === String(sessionUser.siteUrl).toLowerCase();
  return false;
}

// Overlay device-local tracking for display only. Provider entries are never mutated or written.
export function mergeProfileEntries(entries = [], localEntries = [], provider = 'anilist') {
  const localByMal = new Map();
  const localByAni = new Map();
  for (const item of localEntries) {
    if (!item?.status) continue;
    if (Number(item.idMal)) localByMal.set(Number(item.idMal), item);
    if (Number(item.idAniList)) localByAni.set(Number(item.idAniList), item);
  }
  const used = new Set();
  const combined = entries.map((entry) => {
    const media = entry.media || {};
    const local = (Number(media.idMal) && localByMal.get(Number(media.idMal))) ||
      (provider === 'anilist' && Number(media.id) && localByAni.get(Number(media.id)));
    if (!local) return entry;
    used.add(local);
    return { ...entry, status: useProfileStatus(local, entry) ? entry.status : local.status, progress: useProfileProgress(local, entry) ? entry.progress : local.progress, score: useProfileScore(local, entry) ? entry.score : local.score, repeat: provider === 'anilist' && useProfileRepeat(local, entry) ? entry.repeat : local.repeat,
      notes: local.notes, localOverlay: true,
      media: { ...media, idAniList: Number(local.idAniList) || (provider === 'anilist' ? media.id : undefined), idMal: Number(local.idMal) || media.idMal } };
  });
  for (const local of localEntries) {
    if (!local?.status || used.has(local)) continue;
    combined.push({ id: `local-${local.idMal || local.idAniList || local.id}`, status: local.status,
      progress: local.progress, score: local.score, repeat: local.repeat, notes: local.notes,
      localOverlay: true, media: local });
  }
  return combined;
}

// Profile rows are provider-shaped: never compare a MAL number to an AniList number.
export function findProfileEntry(entries, provider, malId, aniListId) {
  const mal = Number(malId) || 0;
  const ani = Number(aniListId) || 0;
  if (provider !== 'mal' && provider !== 'anilist') return null;
  const rows = entries || [];
  if (mal) {
    const byMal = rows.find((entry) => Number(entry?.media?.idMal) === mal);
    if (byMal) return byMal;
  }
  if (provider !== 'anilist' || !ani) return null;
  return rows.find((entry) => {
    const media = entry?.media;
    return media && Number(media.id) === ani && (!mal || !Number(media.idMal) || Number(media.idMal) === mal);
  }) || null;
}

// Public profiles omit notes; MAL public rows don't expose the rewatch count either.
export function profileEntryFields(entry, provider) {
  if (!entry) return {};
  const fields = ['status', 'progress', 'score', ...(provider === 'anilist' ? ['repeat'] : [])];
  return Object.fromEntries(fields.filter((key) => entry[key] != null).map((key) => [key, entry[key]]));
}

// Continue Watching is only for titles still in progress. When the synced profile (or an
// explicit local edit) says a title is Completed, Dropped, Paused or Planning, its card
// leaves the shelf; Watching/Rewatching — and titles with no synced entry at all — stay.
// The history record itself is kept, so setting the title back to Watching brings it back.
const CONTINUE_WATCHING_VISIBLE_STATUSES = new Set(['CURRENT', 'REPEATING']);

function syncedEntryIds(entry, provider) {
  const media = entry?.media || {};
  let mal = Number(media.idMal) || 0;
  let ani = Number(media.idAniList) || 0;
  if (!ani && provider === 'anilist') ani = Number(media.id) || 0;
  if (!mal && provider === 'mal') mal = Number(media.id) || 0;
  if (!mal && ani) mal = getMalId(ani) || 0;
  if (!ani && mal) ani = getAniListId(mal) || 0;
  return { mal, ani };
}

function historyItemIds(item) {
  const aniKnown = Number(item?.idAniList) || 0;
  let mal = Number(item?.idMal) || 0;
  if (!mal && !aniKnown) mal = Number(item?.id) || 0;
  let ani = aniKnown;
  if (!ani && mal) ani = getAniListId(mal) || 0;
  if (!mal && ani) mal = getMalId(ani) || 0;
  return { mal, ani };
}

export function continueWatchingItems(history, syncedEntries, provider = 'anilist') {
  const statusByKey = new Map();
  for (const entry of syncedEntries || []) {
    if (!PROFILE_STATUSES.has(entry?.status)) continue;
    const { mal, ani } = syncedEntryIds(entry, provider);
    if (mal && !statusByKey.has(`mal:${mal}`)) statusByKey.set(`mal:${mal}`, entry.status);
    if (ani && !statusByKey.has(`ani:${ani}`)) statusByKey.set(`ani:${ani}`, entry.status);
  }
  return (history || []).filter((item) => {
    const { mal, ani } = historyItemIds(item);
    const status = (mal ? statusByKey.get(`mal:${mal}`) : null) || (ani ? statusByKey.get(`ani:${ani}`) : null) || null;
    return !status || CONTINUE_WATCHING_VISIBLE_STATUSES.has(status);
  });
}
