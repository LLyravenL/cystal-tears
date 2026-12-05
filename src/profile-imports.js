import { getAniListId, getMalId } from './id-mapper.js';

const idOf = value => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
};
const eligible = entry => Number.isFinite(Number(entry?.score)) && Number(entry.score) >= 7 && Number(entry.score) <= 10;

// Remove only the provider's import membership; device-local tracking, manual
// hearts, notes and exclusions are independent of the profile import switch.
export function removeProfileImports(list, provider) {
  let next = list, count = 0;
  for (const [key, item] of Object.entries(list)) {
    if (!item?.isImported || (provider && (item.importProvider || 'anilist') !== provider)) continue;
    if (next === list) next = { ...list };
    if (item.status || item.manualAdded) next[key] = { ...item, isImported: false };
    else delete next[key];
    count++;
  }
  return { list: next, count };
}

// Profile rows are provider-shaped: MAL media.id is NOT an AniList ID.
// Merge by typed catalogue identity, retaining the user's local tracking fields.
export function reconcileProfileImports(list, entries, provider, { restoreExcluded = false } = {}) {
  let next = list, count = 0, skippedNoMal = 0, skippedConflict = 0;
  const byMal = new Map(), byAni = new Map(), untyped = new Map();
  for (const [key, item] of Object.entries(list)) {
    const mal = idOf(item?.idMal), ani = idOf(item?.idAniList);
    if (mal) byMal.set(mal, key);
    if (ani) byAni.set(ani, key);
    if (!mal && !ani && idOf(key)) untyped.set(idOf(key), key);
  }
  const present = new Map();
  for (const entry of entries || []) {
    const mal = idOf(entry?.media?.idMal) || (provider === 'anilist' ? idOf(getMalId(entry?.media?.id)) : 0);
    if (mal) present.set(mal, entry);
  }
  // Reconcile previously imported entries only when a complete profile was loaded.
  // The caller must not call this with a failed/private/in-flight profile response.
  for (const [key, item] of Object.entries(list)) {
    if (!item?.isImported || (item.importProvider || 'anilist') !== provider) continue;
    const entry = present.get(idOf(item.idMal) || idOf(key));
    if (entry && eligible(entry)) continue;
    if (next === list) next = { ...list };
    if (item.status || item.manualAdded) next[key] = { ...item, isImported: false };
    else delete next[key];
  }
  for (const entry of entries || []) {
    if (!eligible(entry)) continue;
    const media = entry.media;
    const mal = idOf(media?.idMal) || (provider === 'anilist' ? idOf(getMalId(media?.id)) : 0);
    if (!mal) { skippedNoMal++; continue; }
    const ani = provider === 'anilist' ? idOf(media?.id) : idOf(getAniListId(mal));
    let key = byMal.get(mal);
    if (!key && ani) {
      const aniKey = byAni.get(ani);
      const knownMal = idOf(next[aniKey]?.idMal);
      if (aniKey && (!knownMal || knownMal === mal)) key = aniKey;
    }
    if (!key) key = untyped.get(mal);
    if (!key) {
      // Never overwrite a different title just because MAL and AniList numbers overlap.
      if (!Object.hasOwn(next, String(mal))) key = String(mal);
      else if (ani && !Object.hasOwn(next, String(ani))) key = String(ani);
      else { skippedConflict++; continue; }
    }
    const existing = next[key];
    if (existing?.myListExcluded && !restoreExcluded) continue;
    if (existing?.isImported && (existing.importProvider || 'anilist') !== provider) continue;
    // An existing manual heart is already in My List; do not turn it into an import.
    if (existing && !existing.isImported && (existing.manualAdded || !existing.status)) continue;
    const data = {
      ...existing,
      ...(existing?.myListExcluded && restoreExcluded ? { myListExcluded: false } : {}),
      title: existing?.title || media.title?.english || media.title?.romaji || 'Untitled anime',
      cover: existing?.cover || media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || '',
      idMal: mal,
      idAniList: ani || idOf(existing?.idAniList) || null,
      format: existing?.format || media.format,
      seasonYear: existing?.seasonYear || media.seasonYear,
      importedScore: Number(entry.score),
      progress: existing?.status ? existing.progress : entry.progress,
      bannerImage: existing?.bannerImage || media.bannerImage,
      isImported: true,
      importProvider: provider,
    };
    if (!existing?.isImported) count++;
    if (!existing || Object.keys(data).some(field => data[field] !== existing[field])) {
      if (next === list) next = { ...list };
      next[key] = data;
    }
    byMal.set(mal, key);
    if (ani) byAni.set(ani, key);
  }
  return { list: next, count, skippedNoMal, skippedConflict };
}
