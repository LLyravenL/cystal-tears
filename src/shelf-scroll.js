// Cards on each shelf can have different widths; measure the current row on every tap.
export function shelfScrollDistance(cardWidth, gap, isPhone) {
  const pitch = Math.max(0, Number(cardWidth) || 0) + Math.max(0, Number(gap) || 0);
  return pitch * (isPhone ? 2 : 3);
}

export function scrollShelf(row, direction, isPhone, behavior, getStyle = globalThis.getComputedStyle) {
  if (!row?.firstElementChild) return;
  const gap = parseFloat(getStyle(row).columnGap) || 0;
  const width = row.firstElementChild.getBoundingClientRect().width;
  const distance = shelfScrollDistance(width, gap, isPhone);
  row.scrollBy({ left: direction * distance, behavior });
}

// One title per tap, on every device. The row is measured rather than assumed, because a card's
// width changes with the viewport and with the shelf, and a fixed distance either skipped a title
// or stopped halfway through one.
export function stepShelf(row, direction, behavior, getStyle = globalThis.getComputedStyle) {
  if (!row?.firstElementChild) return;
  const gap = parseFloat(getStyle(row).columnGap) || 0;
  const width = row.firstElementChild.getBoundingClientRect().width;
  const distance = Math.round((Number(width) || 0) + gap);
  if (!distance) return;
  row.scrollBy({ left: direction * distance, behavior });
}
