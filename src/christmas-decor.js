// Christmas overlays for every page. All of it lives in one fixed layer appended to <body>, outside the
// app's own tree and with pointer events off, so it never changes the layout or styling of any page.
// Each page gets its own mix of motifs. Every page has a string of twinkling lights along the bottom edge.

export const LAYER_ID = "xmas-decor";
const COLOURS = ["#f3ecff", "#ffd27a", "#ff6b8a", "#b8325a", "#1f5b44", "#d9a441"];
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#d9a441"];

// How many of each motif a page shows, the bulbs on its string of lights, and its corner treatment.
// (The Christmas tree and its presents live in their own section on the Home page, not in this layer.)
export const DECOR_MIX = {
  home: { flakes: 42, sparkles: 8, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
  discover: { flakes: 14, sparkles: 4, stars: 34, baubles: 0, bulbs: 24, corners: "none" },
  title: { flakes: 18, sparkles: 0, stars: 0, baubles: 14, bulbs: 32, corners: "candy" },
  watch: { flakes: 6, sparkles: 0, stars: 0, baubles: 0, bulbs: 28, corners: "none" },
  music: { flakes: 14, sparkles: 0, stars: 24, baubles: 0, bulbs: 26, corners: "frost" },
  together: { flakes: 16, sparkles: 18, stars: 0, baubles: 10, bulbs: 34, corners: "candy" },
  list: { flakes: 20, sparkles: 0, stars: 0, baubles: 8, bulbs: 30, corners: "frost" },
  profile: { flakes: 20, sparkles: 0, stars: 0, baubles: 0, bulbs: 36, corners: "candy" },
  stats: { flakes: 14, sparkles: 8, stars: 16, baubles: 0, bulbs: 24, corners: "frost" },
  settings: { flakes: 26, sparkles: 0, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
  news: { flakes: 22, sparkles: 10, stars: 0, baubles: 0, bulbs: 28, corners: "none" },
  schedule: { flakes: 14, sparkles: 0, stars: 0, baubles: 0, bulbs: 32, corners: "frost" },
  search: { flakes: 16, sparkles: 0, stars: 14, baubles: 0, bulbs: 26, corners: "none" },
  creator: { flakes: 18, sparkles: 10, stars: 0, baubles: 8, bulbs: 30, corners: "candy" },
  "visual-novels": { flakes: 14, sparkles: 0, stars: 20, baubles: 0, bulbs: 34, corners: "frost" },
  default: { flakes: 24, sparkles: 6, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
};

// Static ornaments per section: pinned to the page's corners. They never move.
// Each spot: which ornament, the corner it is pinned to (br, bl or tr), how far in from the two edges of that
// corner, and its size, in pixels. The top-left corner is left free for the menu button.
export const STATIC_SPOTS = {
  home: [["holly", "br", 14, 14, 64], ["pinecone", "br", 66, 10, 44], ["bauble", "tr", 14, 14, 40], ["star", "bl", 14, 14, 40]],
  discover: [["bauble", "br", 10, 110, 40], ["star", "br", 12, 60, 36], ["wreath", "tr", 12, 12, 56], ["bell", "bl", 12, 12, 40]],
  title: [["wreath", "br", 14, 14, 70], ["holly", "tr", 14, 14, 48], ["bauble", "bl", 14, 96, 36], ["star", "tr", 14, 84, 36]],
  watch: [["bow", "br", 14, 14, 52], ["holly", "tr", 12, 12, 36], ["mistletoe", "bl", 12, 12, 40]],
  music: [["bell", "br", 12, 12, 44], ["bell", "br", 60, 10, 34], ["cane", "tr", 14, 14, 52], ["holly", "bl", 14, 14, 42], ["star", "tr", 14, 84, 34]],
  together: [["holly", "br", 14, 14, 56], ["mistletoe", "br", 64, 12, 40], ["bauble", "tr", 14, 14, 40], ["star", "bl", 14, 14, 36]],
  list: [["cane", "bl", 8, 90, 56], ["wreath", "tr", 12, 12, 46], ["bell", "br", 14, 14, 40], ["star", "tr", 14, 84, 36]],
  profile: [["wreath", "br", 12, 12, 56], ["holly", "bl", 14, 14, 42], ["bauble", "tr", 14, 14, 40], ["star", "bl", 14, 84, 36]],
  stats: [["star", "br", 12, 40, 40], ["bauble", "br", 14, 96, 34], ["holly", "tr", 14, 14, 42], ["bell", "bl", 14, 14, 40]],
  settings: [["bow", "br", 14, 14, 46], ["pinecone", "br", 60, 10, 40], ["holly", "tr", 14, 14, 42], ["star", "bl", 14, 14, 36], ["bell", "tr", 14, 84, 40]],
  news: [["bauble", "br", 12, 90, 38], ["mistletoe", "tr", 14, 14, 44], ["star", "bl", 14, 14, 36], ["bell", "bl", 14, 84, 40]],
  schedule: [["bell", "br", 14, 14, 42], ["holly", "tr", 14, 14, 40], ["star", "bl", 14, 14, 36], ["wreath", "bl", 14, 84, 46]],
  search: [["star", "br", 14, 14, 40], ["holly", "tr", 14, 14, 40], ["bauble", "bl", 14, 14, 36]],
  creator: [["mistletoe", "br", 14, 14, 46], ["bauble", "br", 60, 12, 36], ["star", "tr", 14, 14, 40], ["wreath", "bl", 14, 14, 48]],
  "visual-novels": [["mistletoe", "br", 14, 14, 60], ["cane", "br", 66, 10, 46], ["holly", "br", 100, 12, 40], ["star", "tr", 14, 14, 42], ["bauble", "bl", 14, 14, 38], ["bell", "tr", 14, 84, 44]],
  default: [["holly", "br", 14, 14, 44], ["pinecone", "br", 60, 10, 34], ["star", "tr", 14, 14, 38], ["bell", "bl", 14, 14, 40]],
};

export function staticSpots(view) {
  const known = Object.prototype.hasOwnProperty.call(STATIC_SPOTS, view) ? view : "default";
  return STATIC_SPOTS[known].map(([name, corner, x, y, size]) => ({ kind: "deco", name, corner, x, y, size }));
}

// The string's wire: a quadratic curve from the left edge to the right, sagging towards the middle.
// Its shape is shared by the drawn wire and the bulb positions, so the bulbs always sit on it.
const WIRE = { start: 4, control: 22, end: 4, height: 24 };
const wireY = (t) => (1 - t) ** 2 * WIRE.start + 2 * t * (1 - t) * WIRE.control + t ** 2 * WIRE.end;

const round = (n) => Math.round(n * 100) / 100;

// On small screens and weaker devices the page gets a lighter mix (fewer moving pieces), so it stays smooth.
export const LIGHT_SCALE = 0.6;

// Pure: the items for one page. `random` is injectable so the mix can be checked deterministically.
// `scale` thins every count (1 = the full mix).
export function buildDecorItems(view, random = Math.random, scale = 1) {
  const known = Object.prototype.hasOwnProperty.call(DECOR_MIX, view) ? view : "default";
  const full = DECOR_MIX[known];
  const count = (n) => (scale >= 1 ? n : Math.max(n > 0 ? 1 : 0, Math.round(n * scale)));
  const mix = {
    flakes: count(full.flakes), sparkles: count(full.sparkles), stars: count(full.stars),
    baubles: count(full.baubles), bulbs: count(full.bulbs), corners: full.corners,
  };
  const between = (min, max) => round(min + random() * (max - min));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const items = [{ kind: "wire" }];
  const add = (kind, count, make) => {
    for (let i = 0; i < count; i += 1) items.push({ kind, ...make(i, count) });
  };
  add("flake", mix.flakes, () => ({ x: between(0, 100), size: between(3, 9), delay: between(-18, 0), dur: between(9, 20), c: "#ffffff" }));
  add("sparkle", mix.sparkles, () => ({ x: between(0, 100), y: between(5, 95), size: between(3, 6), delay: between(0, 4), dur: between(1.5, 3), c: "#ffffff" }));
  add("star", mix.stars, () => ({ x: between(0, 100), y: between(0, 100), size: between(10, 18), delay: between(0, 6), dur: between(2, 4), c: "#ffd27a" }));
  add("bauble", mix.baubles, () => ({ x: between(0, 100), size: between(12, 20), delay: between(-20, 0), dur: between(14, 26), c: COLOURS[Math.floor(random() * 4)] }));
  // Bulbs: evenly spaced along the wire, each sitting on the curve, twinkling at its own pace.
  add("bulb", mix.bulbs, (i, n) => {
    const t = (i + 0.5) / n;
    return { x: round(t * 100), y: round(WIRE.height - wireY(t) - 3), size: 7, delay: between(-2, 0), dur: between(0.8, 2.2), c: pick(BULB_COLOURS) };
  });
  items.push(...staticSpots(known));
  return { items, corners: mix.corners, view: known };
}

const SVG_NS = "http://www.w3.org/2000/svg";

function wireNode() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "xmas-wire");
  svg.setAttribute("viewBox", `0 0 100 ${WIRE.height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", `M0 ${WIRE.start} Q50 ${WIRE.control} 100 ${WIRE.end}`);
  svg.appendChild(path);
  return svg;
}

function nodeFor(item) {
  if (item.kind === "wire") return wireNode();
  const el = document.createElement("span");
  el.className = `xmas-${item.kind}`;
  if (item.kind === "deco") {
    el.dataset.name = item.name;
    el.dataset.corner = item.corner;
    el.style.setProperty("--ox", `${item.x}`);
    el.style.setProperty("--oy", `${item.y}`);
    el.style.setProperty("--size", `${item.size}px`);
    return el;
  }
  if (item.x !== undefined) el.style.setProperty("--x", `${item.x}`);
  if (item.y !== undefined) el.style.setProperty("--y", `${item.y}`);
  if (item.size !== undefined) el.style.setProperty("--size", `${item.size}px`);
  if (item.size !== undefined) el.style.setProperty("--half", `${item.size / 2}px`);
  if (item.delay !== undefined) el.style.setProperty("--delay", `${item.delay}s`);
  if (item.dur !== undefined) el.style.setProperty("--dur", `${item.dur}s`);
  if (item.c) el.style.setProperty("--c", item.c);
  return el;
}

// Builds or refreshes the layer for a page. Returns the layer element.
function wantsLightDecor() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  const narrow = window.matchMedia("(max-width: 760px)").matches;
  const weak = (navigator.hardwareConcurrency || 8) <= 4;
  return narrow || weak;
}

// Speed: while the tab is hidden, every decoration animation pauses, so nothing runs in the background.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    document.documentElement.classList.toggle("xmas-idle", document.hidden);
  });
}

export function mountDecor(view) {
  let layer = document.getElementById(LAYER_ID);
  if (!layer) {
    layer = document.createElement("div");
    layer.id = LAYER_ID;
    layer.className = "xmas-decor";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
  }
  const { items, corners, view: known } = buildDecorItems(view, Math.random, wantsLightDecor() ? LIGHT_SCALE : 1);
  layer.dataset.view = known;
  layer.dataset.corners = corners;
  layer.replaceChildren(...items.map(nodeFor));
  return layer;
}

export function unmountDecor() {
  document.getElementById(LAYER_ID)?.remove();
}

// A page-change pass: a soft shimmer glides across the screen, with a shower of confetti. Removed once done.
export function burstDecor(random = Math.random) {
  const layer = document.getElementById(LAYER_ID);
  if (!layer) return [];
  const nodes = [];
  [0, 220].forEach((delay) => {
    const shimmer = document.createElement("span");
    shimmer.className = "xmas-shimmer";
    shimmer.style.setProperty("--delay", `${delay}ms`);
    nodes.push(shimmer);
  });
  for (let i = 0; i < 32; i += 1) {
    const piece = document.createElement("span");
    piece.className = "xmas-piece";
    piece.style.setProperty("--x", `${round(random() * 100)}`);
    piece.style.setProperty("--dur", `${round(1.6 + random() * 1.4)}s`);
    piece.style.setProperty("--delay", `${round(random() * 0.5)}s`);
    piece.style.setProperty("--spin", `${round(random() * 720 - 360)}deg`);
    piece.style.setProperty("--c", COLOURS[i % COLOURS.length]);
    nodes.push(piece);
  }
  layer.append(...nodes);
  setTimeout(() => nodes.forEach((node) => node.remove()), 3400);
  return nodes;
}
