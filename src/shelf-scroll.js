// Move by whole card pitches, using the rendered width and gap at the current viewport.
export function forYouScrollDistance(cardWidth, gap, isPhone) {
  const pitch = Math.max(0, Number(cardWidth) || 0) + Math.max(0, Number(gap) || 0);
  return pitch * (isPhone ? 1 : 3);
}
