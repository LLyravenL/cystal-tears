// Christmas overlays for every page. All of it lives in one fixed layer appended to <body>, outside the
// app's own tree and with pointer events off, so it never changes the layout or styling of any page.
// Each page gets its own mix of motifs. Every page has a string of twinkling lights along the bottom edge.

export const LAYER_ID = "xmas-decor";
export const STRAND_ID = "xmas-strand";
export const RISE_ID = "xmas-rise";
export const BURST_ID = "xmas-burst";

// String-light presets: six colour sets and six patterns. A pattern decides how each bulb blinks.
export const LIGHT_COLORS = {
  classic: { label: "Classic multicolour", colors: ["#ff6b8a", "#ffd27a", "#7fd3a0", "#6fb6ff", "#ffffff"] },
  warm: { label: "Warm white", colors: ["#ffe2a8", "#ffd27a", "#fff3d6"] },
  redgreen: { label: "Red & green", colors: ["#ff3b4f", "#2fbf71"] },
  icy: { label: "Icy blue", colors: ["#bfe9ff", "#7fd0ff", "#ffffff"] },
  pinkgold: { label: "Pink & gold", colors: ["#ff8fb1", "#ffd27a"] },
  violet: { label: "Violet dream", colors: ["#c79bff", "#ffd27a", "#8fe3ff"] },
};
export const LIGHT_PATTERNS = {
  twinkle: { label: "Gentle twinkle", blurb: "Each bulb flickers at its own pace." },
  steady: { label: "Steady glow", blurb: "Every bulb stays lit, with no motion." },
  chase: { label: "Chase", blurb: "A bright spark runs along the string." },
  alternate: { label: "Alternate", blurb: "Every other bulb flashes in turn." },
  breathe: { label: "Breathe", blurb: "The whole string swells and fades together." },
  wave: { label: "Wave", blurb: "A slow swell travels from left to right." },
};

// How one bulb blinks under a pattern: its delay, its cycle length and the animation it uses.
export function bulbTiming(pattern, i, n, random = Math.random) {
  const round2 = (x) => Math.round(x * 100) / 100;
  switch (pattern) {
    case "steady": return { delay: 0, dur: 1, anim: "none" };
    case "chase": return { delay: round2((i / n) * 1.6), dur: 1.6, anim: "spike" };
    case "alternate": return { delay: round2((i % 2) * 0.7), dur: 1.4, anim: "blink" };
    case "breathe": return { delay: 0, dur: 4, anim: "breathe" };
    case "wave": return { delay: round2((i / n) * 3), dur: 3, anim: "swell" };
    default: return { delay: round2(-2 + random() * 2), dur: round2(0.8 + random() * 1.4), anim: "twinkle" };
  }
}
const COLOURS = ["#f3ecff", "#ffd27a", "#ff6b8a", "#b8325a", "#1f5b44", "#d9a441"];
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#d9a441"];

// How many of each motif a page shows, the bulbs on its string of lights, and its corner treatment.
// (The Christmas tree and its presents live in their own section on the Home page, not in this layer.)
export const DECOR_MIX = {
  home: { flakes: 42, sparkles: 8, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
  discover: { flakes: 14, sparkles: 4, stars: 34, baubles: 0, bulbs: 24, corners: "none" },
  title: { flakes: 18, sparkles: 0, stars: 0, baubles: 14, bulbs: 32, corners: "candy" },
  watch: { flakes: 6, sparkles: 0, stars: 0, baubles: 0, bulbs: 28, corners: "none" },
  music: { flakes: 0, sparkles: 0, stars: 0, baubles: 0, bulbs: 26, corners: "none" },
  together: { flakes: 16, sparkles: 18, stars: 0, baubles: 10, bulbs: 34, corners: "candy" },
  list: { flakes: 20, sparkles: 0, stars: 0, baubles: 8, bulbs: 30, corners: "frost" },
  profile: { flakes: 0, sparkles: 0, stars: 0, baubles: 0, bulbs: 36, corners: "none" },
  stats: { flakes: 14, sparkles: 8, stars: 16, baubles: 0, bulbs: 24, corners: "frost" },
  settings: { flakes: 26, sparkles: 0, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
  news: { flakes: 22, sparkles: 10, stars: 0, baubles: 0, bulbs: 28, corners: "none" },
  schedule: { flakes: 14, sparkles: 0, stars: 0, baubles: 0, bulbs: 32, corners: "frost" },
  search: { flakes: 16, sparkles: 0, stars: 14, baubles: 0, bulbs: 26, corners: "none" },
  creator: { flakes: 18, sparkles: 0, stars: 0, baubles: 0, bulbs: 30, corners: "none" },
  "visual-novels": { flakes: 14, sparkles: 0, stars: 20, baubles: 0, bulbs: 34, corners: "frost" },
  default: { flakes: 24, sparkles: 6, stars: 0, baubles: 0, bulbs: 30, corners: "frost" },
};

// Ornaments with a PNG artwork (found online, transparent background).
export const PNG_DECO = new Set(["bow", "cane", "candle", "gingerbread", "bell", "bauble", "snowflake", "lantern", "robin", "holly"]);

const FRAMED_VIEWS = new Set(["watch", "title"]);

// Static ornaments per section: pinned to the page's corners. They never move.
// Each spot: which ornament, the corner it is pinned to (br, bl or tr), how far in from the two edges of that
// corner, and its size, in pixels. The top-left corner is left free for the menu button.
export const STATIC_SPOTS = {
  home: [], // removed; the Home ornaments are placed in christmas-pages.css
  discover: [["bauble", "br", 14, 14, 36], ["gingerbread", "bl", 14, 14, 43], ["lantern", "tr", 14, 14, 50], ["berries", "bl", 14, 88, 42], ["star", "tr", 14, 88, 49], ["mitten", "br", 14, 162, 56], ["orange", "bl", 14, 162, 41], ["wreath", "tr", 14, 162, 48], ["ribbon", "br", 14, 236, 55]],
  watch: [],
  title: [],
  music: [], // removed; the room ornaments are placed in christmas-pages.css (MusicPage.jsx)
  together: [], // News and Watch2Gether: only the ornaments placed by the user (christmas-pages.css)
  // My List: its ornaments are anchored to its own elements (christmas-list.css), not placed on the page layer.
  list: [],
  profile: [], // placed in christmas-pages.css and on the banner and Watching row
  stats: [],
  settings: [["pinecone", "bl", 14, 14, 43], ["holly", "tr", 14, 14, 50], ["star", "br", 14, 88, 57], ["bell", "bl", 14, 88, 42], ["gift", "tr", 14, 88, 49], ["orange", "br", 14, 162, 56], ["snowflake", "bl", 14, 162, 41], ["lantern", "tr", 14, 162, 48], ["mitten", "br", 14, 236, 55]],
  news: [],
  schedule: [], // removed; see christmas-pages.css
  search: [["star", "br", 14, 14, 36], ["holly", "bl", 14, 14, 43], ["bauble", "tr", 14, 14, 50], ["snowflake", "br", 14, 88, 57], ["fir", "bl", 14, 88, 42], ["berries", "tr", 14, 88, 49], ["ribbon", "br", 14, 162, 56]],
  creator: [], // Biography: its ornaments are placed on the page itself (Biography.jsx, christmas-pages.css)
  "visual-novels": [["mistletoe", "br", 14, 14, 36], ["cane", "bl", 14, 14, 43], ["holly", "tr", 14, 14, 50], ["star", "br", 14, 88, 57], ["bauble", "bl", 14, 88, 42], ["bell", "tr", 14, 88, 49], ["candle", "bl", 14, 162, 41], ["snowflake", "tr", 14, 162, 48], ["gift", "br", 14, 236, 55], ["lantern", "bl", 14, 236, 40]],
  default: [["holly", "br", 14, 14, 36], ["pinecone", "bl", 14, 14, 43], ["star", "tr", 14, 14, 50], ["bell", "br", 14, 88, 57], ["gift", "bl", 14, 88, 42], ["snowflake", "tr", 14, 88, 49], ["fir", "bl", 14, 162, 41]],
};

// Pages whose ornaments are placed exactly, not stacked.
const EXACT_SPOTS = new Set(["list", "stats", "news", "together", "schedule", "home", "profile", "music", "creator"]);

// Ornaments removed from a single page by request. Each name is dropped from that page only.
const REMOVED_SPOTS = {
  discover: ["cane", "mitten", "wreath", "ribbon", "bauble", "lantern", "star"],
};

// The frame every page shares: holly top-right and a candy cane on the right edge.
// Each spot: ornament, corner, x and y offsets from that corner, size.
export const FRAME_SPOTS = [
  ["holly", "tr", 10, 60, 80],
  ["cane", "br", 6, 240, 70],
];

// The gap kept between two ornaments on the same edge, in pixels.
const SPOT_GAP = 14;

// Each edge (left: bl and tl, right: br and tr) is one column. An ornament keeps its listed height unless it would
// touch the one above it, in which case it moves down to sit just below. So no two ornaments ever overlap.
export function staticSpots(view) {
  const known = Object.prototype.hasOwnProperty.call(STATIC_SPOTS, view) ? view : "default";
  // Views with exact placements: their spots are used as given, with no frame and no stacking.
  if (EXACT_SPOTS.has(known)) return STATIC_SPOTS[known].map(([name, corner, x, y, size]) => ({ kind: "deco", name, corner, x, y, size }));
  const next = { left: 0, right: 0 };
  // The player and title pages frame their own content (christmas-watch.css, christmas-title.css), so they get no corner spots.
  const removed = REMOVED_SPOTS[known] || [];
  const spots = (FRAMED_VIEWS.has(known) ? [] : [...FRAME_SPOTS, ...STATIC_SPOTS[known]]).filter(([name]) => !removed.includes(name));
  return spots.map(([name, corner, x, y, size]) => {
    const edge = corner.endsWith("l") ? "left" : "right";
    const top = Math.max(y, next[edge]);
    next[edge] = top + size + SPOT_GAP;
    return { kind: "deco", name, corner, x, y: top, size };
  });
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
export function buildDecorItems(view, random = Math.random, scale = 1, lights = {}) {
  const palette = (LIGHT_COLORS[lights.color] || LIGHT_COLORS.classic).colors;
  const pattern = LIGHT_PATTERNS[lights.pattern] ? lights.pattern : "twinkle";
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
  // Even coverage, every mount. Pure random x clumps badly at these counts (a few dozen
  // flakes): dense patches here, empty stretches there, re-rolled on every page change —
  // which reads as "all the snow lands on one side". One piece per equal band of the width,
  // jittered inside its band, keeps the fall natural with no empty or doubled-up regions.
  // Sway phases likewise start anywhere in their full cycle, not bunched near the start.
  const spread = (n) => Array.from({ length: n }, (_, i) => round(((i + 0.2 + random() * 0.6) / n) * 100));
  const flakeCount = Math.round(mix.flakes * 1.8);
  const flakeXs = spread(flakeCount);
  add("flake", flakeCount, (i) => {
    const swayDur = between(2.5, 6.5);
    return { x: flakeXs[i], size: between(3, 9), delay: between(-18, 0), dur: between(7, 22), c: "#ffffff", sway: between(6, 22), swayDur, swayDelay: -round(random() * 2 * swayDur) };
  });
  const sparkleXs = spread(mix.sparkles);
  add("sparkle", mix.sparkles, (i) => ({ x: sparkleXs[i], y: between(5, 95), size: between(3, 6), delay: between(0, 4), dur: between(1.5, 3), c: "#ffffff" }));
  const starXs = spread(mix.stars);
  add("star", mix.stars, (i) => ({ x: starXs[i], y: between(0, 100), size: between(10, 18), delay: between(0, 6), dur: between(2, 4), c: "#ffd27a" }));
  const baubleXs = spread(mix.baubles);
  add("bauble", mix.baubles, (i) => ({ x: baubleXs[i], size: between(12, 20), delay: between(-20, 0), dur: between(14, 26), c: COLOURS[Math.floor(random() * 4)] }));
  // Bulbs: evenly spaced along the wire, each sitting on the curve, twinkling at its own pace.
  add("bulb", mix.bulbs, (i, n) => {
    const t = (i + 0.5) / n;
    const timing = bulbTiming(pattern, i, n, random);
    return { x: round(t * 100), y: round(WIRE.height - wireY(t) - 3), size: 7, delay: timing.delay, dur: timing.dur, anim: timing.anim, c: palette.length ? palette[i % palette.length] : pick(BULB_COLOURS) };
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
    // Human-made PNG artwork where we have it; the drawn SVG otherwise.
    const ext = PNG_DECO.has(item.name) ? "png" : "svg";
    el.style.backgroundImage = `url("/christmas/deco/${item.name}.${ext}")`;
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
  if (item.sway !== undefined) el.style.setProperty("--sway", `${item.sway}px`);
  if (item.swayDur !== undefined) el.style.setProperty("--sway-dur", `${item.swayDur}s`);
  if (item.swayDelay !== undefined) el.style.setProperty("--sway-delay", `${item.swayDelay}s`);
  if (item.c) el.style.setProperty("--c", item.c);
  if (item.anim) el.style.animation = bulbAnimation(item);
  return el;
}

// The CSS animation a bulb (and its light pool) uses. Pools share it, so they blink in step with their bulb.
const BULB_KEYFRAMES = {
  twinkle: ["xmas-twinkle-bulb", "ease-in-out", "alternate"],
  blink: ["xmas-blink-bulb", "ease-in-out", "alternate"],
  spike: ["xmas-spike-bulb", "linear", "normal"],
  breathe: ["xmas-breathe-bulb", "ease-in-out", "alternate"],
  swell: ["xmas-swell-bulb", "ease-in-out", "alternate"],
};
export function bulbAnimation(item) {
  const entry = BULB_KEYFRAMES[item.anim];
  if (!entry) return "none";
  const [name, easing, direction] = entry;
  return `${name} ${item.dur}s ${easing} ${item.delay}s infinite ${direction}`;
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

// Speed: a new tab is still loading its app, so the decorations wait until the page has loaded and has painted once.
// Then the snow and the page-change burst start on a quiet main thread instead of competing with the page's own work.
export function whenSettled(fn) {
  const go = () => requestAnimationFrame(() => setTimeout(fn, 350));
  if (typeof document === "undefined" || document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

export function mountDecor(view, lights = {}, ambient = false) {
  let layer = document.getElementById(LAYER_ID);
  if (!layer) {
    layer = document.createElement("div");
    layer.id = LAYER_ID;
    layer.className = "xmas-decor";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
  }
  const { items, corners, view: known } = buildDecorItems(view, Math.random, wantsLightDecor() ? LIGHT_SCALE : 1, lights);
  layer.dataset.view = known;
  layer.dataset.corners = corners;
  layer.dataset.pattern = LIGHT_PATTERNS[lights.pattern] ? lights.pattern : "twinkle";
  const nodes = [];
  const strandNodes = [];
  const riseNodes = [];
  items.forEach((item) => {
    const el = nodeFor(item);
    if (item.kind === "wire" || item.kind === "bulb") strandNodes.push(el);
    else if (item.kind === "bauble" || item.kind === "flake") riseNodes.push(el);
    else nodes.push(el);
  });
  // Ambience mode: a soft dim over the anime player. Each bulb throws a pool of light into the dim,
  // on the same animation as the bulb, so the light and the bulbs flash together.
  if (ambient) {
    const pools = items.filter((item) => item.kind === "bulb" && item.anim).map((item) => {
      const pool = document.createElement("span");
      pool.className = "xmas-halo";
      pool.style.setProperty("--x", `${item.x}`);
      pool.style.setProperty("--y", `${item.y}`);
      pool.style.setProperty("--c", item.c);
      pool.style.animation = bulbAnimation(item);
      return pool;
    });
    const dim = document.createElement("span");
    dim.className = "xmas-ambience";
    nodes.unshift(dim);
    strandNodes.push(...pools);
  }
  // The string of lights is pinned to the bottom of the device screen, not to the bottom of the page.
  const strand = strandElement();
  strand.replaceChildren(...strandNodes);
  // Snow falls and baubles rise through the screen itself, not the page, so both are still there after scrolling.
  riseElement().replaceChildren(...riseNodes);
  layer.replaceChildren(...nodes);
  pauseOffscreen(layer);
  sizeLayer(layer);
  return layer;
}

// Speed: a sparkle or star that is scrolled out of view stops animating until it comes back. Each one is
// animated by CSS, so every off-screen one would still cost the page a style pass on every frame. Pausing it is not
// visible (it is not on screen), and it carries on from the same place when it returns. The hidden-tab and reduced-motion
// rules (christmas-theme.css) still apply on top of this.
let offscreenObserver = null;
function pauseOffscreen(layer) {
  offscreenObserver?.disconnect();
  offscreenObserver = null;
  if (typeof IntersectionObserver === "undefined") return;
  offscreenObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      entry.target.style.animationPlayState = entry.isIntersecting ? "" : "paused";
    });
  });
  layer.querySelectorAll(":scope > .xmas-sparkle, :scope > .xmas-star").forEach((el) => offscreenObserver.observe(el));
}

// The layer covers the whole page, so it scrolls with the content: the bulbs stay at the bottom of the page,
// and the ornaments stay where they are on the page, not on the screen.
let layerObserver = null;
function sizeLayer(layer) {
  // Measure the page with the layer collapsed. Otherwise the layer's own old height counts, and a long page
  // would leave empty space at the bottom of every page visited after it.
  layer.style.height = "0px";
  const page = Math.max(document.documentElement.scrollHeight, window.innerHeight);
  layer.style.height = `${page}px`;
  if (!layerObserver && typeof ResizeObserver !== "undefined") {
    // A burst of resizes (content loading, images arriving) re-measures once per frame, not once per resize.
    let queued = false;
    layerObserver = new ResizeObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const current = document.getElementById(LAYER_ID);
        if (current) sizeLayer(current);
      });
    });
    layerObserver.observe(document.body);
  }
}

function riseElement() {
  let rise = document.getElementById(RISE_ID);
  if (!rise) {
    rise = document.createElement("div");
    rise.id = RISE_ID;
    rise.className = "xmas-rise";
    rise.setAttribute("aria-hidden", "true");
    document.body.appendChild(rise);
  }
  return rise;
}

function strandElement() {
  let strand = document.getElementById(STRAND_ID);
  if (!strand) {
    strand = document.createElement("div");
    strand.id = STRAND_ID;
    strand.className = "xmas-strand";
    strand.setAttribute("aria-hidden", "true");
    document.body.appendChild(strand);
  }
  return strand;
}

// The sound room is a full-screen page above the site, so the page layer cannot show through it.
// It gets its own copy of the view's static ornaments, placed inside the room and scrolling with it.
export function mountRoomDecor(host, view = "music") {
  if (!host) return null;
  host.querySelector(".xmas-room-decor")?.remove();
  const layer = document.createElement("div");
  layer.className = "xmas-room-decor";
  layer.setAttribute("aria-hidden", "true");
  layer.replaceChildren(...staticSpots(view).map(nodeFor));
  host.prepend(layer);
  return layer;
}

export function unmountRoomDecor(host) {
  host?.querySelector(".xmas-room-decor")?.remove();
}

export function unmountDecor() {
  document.getElementById(LAYER_ID)?.remove();
  document.getElementById(STRAND_ID)?.remove();
  document.getElementById(RISE_ID)?.remove();
  document.getElementById(BURST_ID)?.remove();
}

function burstElement() {
  const old = document.getElementById(BURST_ID);
  if (old) old.remove();
  const burst = document.createElement("div");
  burst.id = BURST_ID;
  burst.className = "xmas-burst";
  burst.setAttribute("aria-hidden", "true");
  document.body.appendChild(burst);
  return burst;
}

// A page-change pass: a soft shimmer glides across the screen, with a shower of confetti. Removed once done.
export function burstDecor(random = Math.random) {
  const layer = document.getElementById(LAYER_ID);
  if (!layer) return [];
  // The burst has its own layer, fixed to the screen: the pieces fall to the bottom of the device screen,
  // whatever the page height or scroll position is.
  const burst = burstElement();
  const nodes = [];
  [0, 220].forEach((delay) => {
    const shimmer = document.createElement("span");
    shimmer.className = "xmas-shimmer";
    shimmer.style.setProperty("--delay", `${delay}ms`);
    nodes.push(shimmer);
  });
  const burstXs = Array.from({ length: 32 }, (_, i) => round(((i + 0.2 + random() * 0.6) / 32) * 100));
  for (let i = 0; i < 32; i += 1) {
    const piece = document.createElement("span");
    piece.className = "xmas-piece";
    piece.style.setProperty("--x", `${burstXs[i]}`);
    piece.style.setProperty("--dur", `${round(1.6 + random() * 1.4)}s`);
    piece.style.setProperty("--delay", `${round(random() * 0.5)}s`);
    piece.style.setProperty("--spin", `${round(random() * 720 - 360)}deg`);
    piece.style.setProperty("--c", COLOURS[i % COLOURS.length]);
    nodes.push(piece);
  }
  burst.append(...nodes);
  setTimeout(() => burst.remove(), 3600);
  return nodes;
}
