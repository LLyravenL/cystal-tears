// Christmas overlays for every page. All of it lives in one fixed layer appended to <body>, outside the
// app's own tree and with pointer events off, so it never changes the layout or styling of any page.
// Each page gets its own mix of motifs. Every page has a string of twinkling lights along the bottom edge.

export const LAYER_ID = "xmas-decor";
const COLOURS = ["#f3ecff", "#ffd27a", "#ff6b8a", "#b8325a", "#1f5b44", "#d9a441"];
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#d9a441"];
const GIFT_COLOURS = ["#b8325a", "#1f5b44", "#d9a441", "#8c2a4a"];

// How many of each motif a page shows, the bulbs on its string of lights, and its corner treatment.
export const DECOR_MIX = {
  home: { flakes: 42, sparkles: 8, stars: 0, baubles: 0, bulbs: 30, trees: 6, gifts: 0, corners: "frost" },
  discover: { flakes: 14, sparkles: 4, stars: 34, baubles: 0, bulbs: 24, trees: 0, gifts: 0, corners: "none" },
  title: { flakes: 18, sparkles: 0, stars: 0, baubles: 14, bulbs: 32, trees: 4, gifts: 6, corners: "candy" },
  watch: { flakes: 6, sparkles: 0, stars: 0, baubles: 0, bulbs: 28, trees: 0, gifts: 0, corners: "none" },
  music: { flakes: 14, sparkles: 0, stars: 24, baubles: 0, bulbs: 26, trees: 0, gifts: 4, corners: "frost" },
  together: { flakes: 16, sparkles: 18, stars: 0, baubles: 10, bulbs: 34, trees: 0, gifts: 6, corners: "candy" },
  list: { flakes: 20, sparkles: 0, stars: 0, baubles: 8, bulbs: 30, trees: 5, gifts: 0, corners: "frost" },
  profile: { flakes: 20, sparkles: 0, stars: 0, baubles: 0, bulbs: 36, trees: 3, gifts: 0, corners: "candy" },
  stats: { flakes: 14, sparkles: 8, stars: 16, baubles: 0, bulbs: 24, trees: 0, gifts: 3, corners: "frost" },
  settings: { flakes: 26, sparkles: 0, stars: 0, baubles: 0, bulbs: 30, trees: 6, gifts: 0, corners: "frost" },
  news: { flakes: 22, sparkles: 10, stars: 0, baubles: 0, bulbs: 28, trees: 0, gifts: 0, corners: "none" },
  schedule: { flakes: 14, sparkles: 0, stars: 0, baubles: 0, bulbs: 32, trees: 4, gifts: 5, corners: "frost" },
  search: { flakes: 16, sparkles: 0, stars: 14, baubles: 0, bulbs: 26, trees: 0, gifts: 0, corners: "none" },
  creator: { flakes: 18, sparkles: 10, stars: 0, baubles: 8, bulbs: 30, trees: 3, gifts: 4, corners: "candy" },
  "visual-novels": { flakes: 14, sparkles: 0, stars: 20, baubles: 0, bulbs: 34, trees: 2, gifts: 2, corners: "frost" },
  default: { flakes: 24, sparkles: 6, stars: 0, baubles: 0, bulbs: 30, trees: 2, gifts: 0, corners: "frost" },
};

// The string's wire: a quadratic curve from the left edge to the right, sagging towards the middle.
// Its shape is shared by the drawn wire and the bulb positions, so the bulbs always sit on it.
const WIRE = { start: 4, control: 22, end: 4, height: 24 };
const wireY = (t) => (1 - t) ** 2 * WIRE.start + 2 * t * (1 - t) * WIRE.control + t ** 2 * WIRE.end;

const round = (n) => Math.round(n * 100) / 100;

// Pure: the items for one page. `random` is injectable so the mix can be checked deterministically.
export function buildDecorItems(view, random = Math.random) {
  const known = Object.prototype.hasOwnProperty.call(DECOR_MIX, view) ? view : "default";
  const mix = DECOR_MIX[known];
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
  add("tree", mix.trees, () => ({ x: between(0, 96), size: between(30, 58), c: "#1f5b44" }));
  add("gift", mix.gifts, () => ({ x: between(0, 96), size: between(14, 24), delay: between(-24, 0), dur: between(16, 24), c: pick(GIFT_COLOURS) }));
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
export function mountDecor(view) {
  let layer = document.getElementById(LAYER_ID);
  if (!layer) {
    layer = document.createElement("div");
    layer.id = LAYER_ID;
    layer.className = "xmas-decor";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
  }
  const { items, corners, view: known } = buildDecorItems(view);
  layer.dataset.view = known;
  layer.dataset.corners = corners;
  layer.replaceChildren(...items.map(nodeFor));
  return layer;
}

export function unmountDecor() {
  document.getElementById(LAYER_ID)?.remove();
}

// A page-change shower of confetti, removed once it has fallen.
export function burstDecor(random = Math.random) {
  const layer = document.getElementById(LAYER_ID);
  if (!layer) return [];
  const nodes = [];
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
  setTimeout(() => nodes.forEach((node) => node.remove()), 3200);
  return nodes;
}
