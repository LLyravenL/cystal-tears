// Geometry for the Christmas tree on the Home page. Pure data, so it can be checked without a browser.
// The viewBox is 300 x 360. Three tiers with pine-branch skirts sit over a trunk and a tree skirt,
// with presents at the base. Ornaments are scattered by a fixed seed, so the tree looks the same on every load.

export const TREE_VIEWBOX = { width: 300, height: 360 };
const CENTRE = 150;
export const TIERS = [
  { apex: 40, base: 130, half: 54, lights: 9, ornaments: 6 },
  { apex: 92, base: 204, half: 76, lights: 12, ornaments: 10 },
  { apex: 150, base: 270, half: 96, lights: 15, ornaments: 14 },
];
export const ORNAMENT_COLOURS = ["#b8325a", "#d9a441", "#e8eef2", "#3f7fa8", "#ff6b8a", "#8c2a4a"];
export const BULB_COLOURS = ["#ffd27a", "#ff8fa8", "#fff4d6", "#ffc04d"];
const GARLAND_DROP = 22; // garland sits this far above each tier's base
const GARLAND_SAG = 12;  // how far the garland hangs in the middle
const SKIRT_TOP = 268;
const SKIRT_BOTTOM = 290;
const SKIRT_HALF = 74;

const round = (n) => Math.round(n * 10) / 10;

// A small seeded random generator (mulberry32), so the scatter is repeatable.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The half-width of a tier at a given height, so decorations stay inside the green.
function halfWidthAt(tier, y) {
  return (tier.half * (y - tier.apex)) / (tier.base - tier.apex);
}

// A point on a quadratic curve, t from 0 to 1.
function quadPoint(p0, p1, p2, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

// The garland of one tier as its three control points.
function garlineOf(tier) {
  const y = tier.base - GARLAND_DROP;
  const hw = halfWidthAt(tier, y);
  return { p0: [CENTRE - hw, y], p1: [CENTRE, y + GARLAND_SAG * 2], p2: [CENTRE + hw, y] };
}

// The pine-branch skirt: points alternate between a drooping branch tip and a notch above it.
// It runs from the right corner to the left corner, so the tier reads as a bough, not a triangle.
function skirtPoints(tier) {
  const n = Math.max(4, Math.round(tier.half / 11));
  const pts = [];
  for (let k = 0; k <= 2 * n; k += 1) {
    const x = CENTRE + tier.half - (k * tier.half) / n;
    const tip = k % 2 === 0;
    const y = tip ? tier.base + 5 + ((k * 3) % 4) * 0.9 : tier.base - 3;
    pts.push({ x: round(x), y: round(y), tip });
  }
  return pts;
}

export function treeLayout() {
  const rand = seeded(20261219);
  const tiers = TIERS.map((tier) => {
    const pts = skirtPoints(tier);
    const outline = `M ${CENTRE} ${tier.apex} L ${pts.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`;
    return {
      outline,
      shadow: `M ${CENTRE} ${tier.apex} L ${CENTRE + tier.half} ${tier.base} L ${CENTRE} ${tier.base} Z`,
      highlight: `M ${CENTRE} ${tier.apex} L ${CENTRE - tier.half} ${tier.base} L ${CENTRE} ${tier.base} Z`,
      apex: tier.apex,
      base: tier.base,
    };
  });

  // Garlands and their lights, evenly spaced along each curve.
  const garlands = [];
  const lights = [];
  const garlandPoints = [];
  TIERS.forEach((tier, ti) => {
    const { p0, p1, p2 } = garlineOf(tier);
    garlands.push(`M ${round(p0[0])} ${round(p0[1])} Q ${p1[0]} ${p1[1]} ${round(p2[0])} ${round(p2[1])}`);
    for (let i = 0; i < 24; i += 1) garlandPoints.push(quadPoint(p0, p1, p2, i / 23));
    for (let i = 0; i < tier.lights; i += 1) {
      const [x, y] = quadPoint(p0, p1, p2, (i + 0.5) / tier.lights);
      const idx = (lights.length + ti) % BULB_COLOURS.length;
      lights.push({ x: round(x), y: round(y), i: idx });
    }
  });

  // Ornaments: scattered inside the visible part of each tier. A spot is rejected if a later tier covers it,
  // if it sits on a garland, or if it is too close to another ornament.
  const ornaments = [];
  const covered = (x, y, tierIndex) => TIERS.slice(tierIndex + 1).some((later) => {
    if (y <= later.apex) return false;
    const hw = (later.half * (y - later.apex)) / (later.base - later.apex);
    return Math.abs(x - CENTRE) < hw + 3;
  });
  TIERS.forEach((tier, ti) => {
    let placed = 0;
    for (let attempt = 0; attempt < 6000 && placed < tier.ornaments; attempt += 1) {
      const y = tier.apex + 12 + rand() * (tier.base - tier.apex - 22);
      const hw = halfWidthAt(tier, y);
      const x = CENTRE + (rand() * 2 - 1) * (hw - 6);
      if (Math.abs(x - CENTRE) > hw - 6) continue;
      if (covered(x, y, ti)) continue;
      if (garlandPoints.some(([gx, gy]) => Math.hypot(gx - x, gy - y) < 10)) continue;
      if (ornaments.some((o) => Math.hypot(o.x - x, o.y - y) < 17)) continue;
      const kind = rand() < 0.07 ? "star" : "bauble";
      const colour = Math.floor(rand() * ORNAMENT_COLOURS.length);
      ornaments.push({ x: round(x), y: round(y), i: colour, kind });
      placed += 1;
    }
  });

  const starCx = CENTRE;
  return {
    tiers,
    ornaments,
    lights,
    garlands,
    star: starPoints(starCx, 24, 18, 8),
    starGlow: { x: starCx, y: 24 },
    trunk: { x: 138, y: 246, w: 24, h: 40 },
    skirt: {
      d: `M ${CENTRE - SKIRT_HALF} ${SKIRT_TOP} Q ${CENTRE} ${SKIRT_BOTTOM + 8} ${CENTRE + SKIRT_HALF} ${SKIRT_TOP} Z`,
      trim: Array.from({ length: 11 }, (_, i) => {
        const [x, y] = quadPoint([CENTRE - SKIRT_HALF, SKIRT_TOP], [CENTRE, SKIRT_BOTTOM + 8], [CENTRE + SKIRT_HALF, SKIRT_TOP], i / 10);
        return { x: round(x), y: round(y) };
      }),
    },
  };
}

// The tree's star: a ten-point polygon around (cx, cy).
export function starPoints(cx, cy, outer, inner) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${round(cx + radius * Math.cos(angle))},${round(cy + radius * Math.sin(angle))}`);
  }
  return points.join(" ");
}

// Presents at the base of the tree: size, position, colour and ribbon colour.
export const PRESENTS = [
  { x: 46, y: 298, w: 48, h: 32, c: "#b8325a", ribbon: "#d9a441" },
  { x: 118, y: 312, w: 36, h: 24, c: "#d9a441", ribbon: "#b8325a" },
  { x: 204, y: 300, w: 42, h: 30, c: "#1f5b44", ribbon: "#d9a441" },
];
