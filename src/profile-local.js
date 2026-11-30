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
    return { ...entry, status: local.status, progress: local.progress, score: local.score, repeat: local.repeat,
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
