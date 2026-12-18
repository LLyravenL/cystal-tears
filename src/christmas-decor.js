// Christmas overlays for every page. All of it lives in one fixed layer appended to <body>, outside the
// app's own tree and with pointer events off, so it never changes the layout or styling of any page.
// Each page gets its own mix of motifs, and each page change throws a burst of ribbons and confetti.

export const LAYER_ID = "xmas-decor";
const COLOURS = ["#f3ecff", "#ffd27a", "#ff6b8a", "#b8325a", "#1f5b44", "#d9a441"];

// How many of each motif a page shows, and its corner treatment. Every page has its own mix.
export const DECOR_MIX = {
  home: { flakes: 42, sparkles: 8, stars: 0, baubles: 0, lights: 0, corners: "frost" },
  discover: { flakes: 14, sparkles: 4, stars: 34, baubles: 0, lights: 0, corners: "none" },
  title: { flakes: 18, sparkles: 0, stars: 0, baubles: 14, lights: 0, corners: "candy" },
  watch: { flakes: 6, sparkles: 0, stars: 0, baubles: 0, lights: 18, corners: "none" },
  music: { flakes: 14, sparkles: 0, stars: 24, baubles: 0, lights: 0, corners: "frost" },
  together: { flakes: 16, sparkles: 18, stars: 0, baubles: 10, lights: 0, corners: "candy" },
  list: { flakes: 20, sparkles: 0, stars: 0, baubles: 8, lights: 0, corners: "frost" },
  profile: { flakes: 20, sparkles: 0, stars: 0, baubles: 0, lights: 12, corners: "candy" },
  stats: { flakes: 14, sparkles: 8, stars: 16, baubles: 0, lights: 0, corners: "frost" },
  settings: { flakes: 26, sparkles: 0, stars: 0, baubles: 0, lights: 0, corners: "frost" },
  news: { flakes: 22, sparkles: 10, stars: 0, baubles: 0, lights: 0, corners: "none" },
  schedule: { flakes: 14, sparkles: 0, stars: 0, baubles: 0, lights: 14, corners: "frost" },
  search: { flakes: 16, sparkles: 0, stars: 14, baubles: 0, lights: 0, corners: "none" },
  creator: { flakes: 18, sparkles: 10, stars: 0, baubles: 8, lights: 0, corners: "candy" },
  "visual-novels": { flakes: 14, sparkles: 0, stars: 20, baubles: 0, lights: 10, corners: "frost" },
  default: { flakes: 24, sparkles: 6, stars: 0, baubles: 0, lights: 0, corners: "frost" },
};

const round = (n) => Math.round(n * 100) / 100;

// Pure: the items for one page. `random` is injectable so the mix can be checked deterministically.
export function buildDecorItems(view, random = Math.random) {
  const known = Object.prototype.hasOwnProperty.call(DECOR_MIX, view) ? view : "default";
  const mix = DECOR_MIX[known];
  const between = (min, max) => round(min + random() * (max - min));
  const items = [];
  const add = (kind, count, make) => {
    for (let i = 0; i < count; i += 1) items.push({ kind, ...make(i, count) });
  };
  add("flake", mix.flakes, () => ({ x: between(0, 100), size: between(3, 9), delay: between(-18, 0), dur: between(9, 20), c: "#ffffff" }));
  add("sparkle", mix.sparkles, () => ({ x: between(0, 100), y: between(5, 95), size: between(3, 6), delay: between(0, 4), dur: between(1.5, 3), c: "#ffffff" }));
  add("star", mix.stars, () => ({ x: between(0, 100), y: between(0, 100), size: between(10, 18), delay: between(0, 6), dur: between(2, 4), c: "#ffd27a" }));
  add("bauble", mix.baubles, () => ({ x: between(0, 100), size: between(12, 20), delay: between(-20, 0), dur: between(14, 26), c: COLOURS[Math.floor(random() * 4)] }));
  add("light", mix.lights, (i, n) => ({ x: round(((i + 0.5) * 100) / n), size: 7, delay: between(0, 2), dur: between(1, 2.4), c: COLOURS[i % 4] }));
  return { items, corners: mix.corners, view: known };
}

function nodeFor(item) {
  const el = document.createElement("span");
  el.className = `xmas-${item.kind}`;
  el.style.setProperty("--x", `${item.x}`);
  if (item.y !== undefined) el.style.setProperty("--y", `${item.y}`);
  if (item.size !== undefined) el.style.setProperty("--size", `${item.size}px`);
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

// A burst of two ribbons and a shower of confetti, removed once they have fallen.
export function burstDecor(random = Math.random) {
  const layer = document.getElementById(LAYER_ID);
  if (!layer) return [];
  const nodes = [];
  [-8, 6].forEach((tilt, i) => {
    const ribbon = document.createElement("span");
    ribbon.className = "xmas-sweep";
    ribbon.style.setProperty("--tilt", `${tilt}deg`);
    ribbon.style.setProperty("--delay", `${i * 160}ms`);
    nodes.push(ribbon);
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
  setTimeout(() => nodes.forEach((node) => node.remove()), 3200);
  return nodes;
}
