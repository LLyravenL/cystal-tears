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
