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
    return { ...entry, status: local.status, progress: local.progress, score: useProfileScore(local, entry) ? entry.score : local.score, repeat: provider === 'anilist' && useProfileRepeat(local, entry) ? entry.repeat : local.repeat,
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
  return (entries || []).find(({ media }) => {
    if (!media) return false;
    if (mal && Number(media.idMal) === mal) return true;
    return provider === 'anilist' && ani > 0 && Number(media.id) === ani;
  }) || null;
}

// Public profiles omit notes; MAL public rows don't expose the rewatch count either.
export function profileEntryFields(entry, provider) {
  if (!entry) return {};
  const fields = ['status', 'progress', 'score', ...(provider === 'anilist' ? ['repeat'] : [])];
  return Object.fromEntries(fields.filter((key) => entry[key] != null).map((key) => [key, entry[key]]));
}
