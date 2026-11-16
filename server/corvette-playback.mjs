export function canPublishPlayback(selection, data) {
  if (selection?.type === 'youtube') return true;
  return selection?.type === 'anime' && selection.provider === 'corvette' &&
    data.animeId === selection.animeId && data.episode === selection.episode && data.variant === selection.variant;
}
