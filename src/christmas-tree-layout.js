// Geometry for the Christmas tree on the Home page. Pure data, so it can be checked without a browser.
// The viewBox is 300 x 360. Three irregular tiers of branches sit over a trunk and a pleated skirt,
// with presents at the base. Every random choice comes from a fixed seed, so the tree looks the same on every load.

export const TREE_VIEWBOX = { width: 300, height: 360 };
const CENTRE = 150;
export const TIERS = [
  { apex: 36, base: 124, half: 50, lights: 9, ornaments: 7 },
  { apex: 82, base: 196, half: 72, lights: 12, ornaments: 11 },
  { apex: 140, base: 262, half: 94, lights: 15, ornaments: 16 },
];
export const ORNAMENT_COLOURS = ["#b8325a", "#d9a441", "#e8eef2", "#3f7fa8", "#ff6b8a", "#8c2a4a"];
export const BULB_COLOURS = ["#ffd27a", "#ff8fa8", "#fff4d6", "#ffc04d"];
export const NEEDLE_COLOURS = ["#0b3324", "#1d5c44", "#2f8061", "#6fbf93"];
const GARLAND_DROP = 20; // garland sits this far above each tier's base
const GARLAND_SAG = 11;  // how far the garland hangs in the middle
const SKIRT_TOP = 262;
const SKIRT_BOTTOM = 286;
const SKIRT_HALF = 84;

const round = (n) => Math.round(n * 10) / 10;

// A small seeded random generator (mulberry32), so the tree is the same on every load.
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

// The half-width of a tier at a given height.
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

// The garland of one tier as three control points.
function garlandOf(tier) {
  const y = tier.base - GARLAND_DROP;
  const hw = halfWidthAt(tier, y);
  return { p0: [CENTRE - hw, y], p1: [CENTRE, y + GARLAND_SAG * 2], p2: [CENTRE + hw, y] };
}

// The branch edge: from the right corner to the left corner, with irregular drooping tips and notches.
function branchEdge(tier, rand) {
  const n = Math.max(4, Math.round(tier.half / 9));
  const pts = [];
  for (let k = 0; k <= 2 * n; k += 1) {
    const x = CENTRE + tier.half - (k * tier.half) / n + (k % 2 === 0 ? 0 : (rand() - 0.5) * 2);
    const tip = k % 2 === 0;
    const y = tip ? tier.base + 3 + rand() * 7 : tier.base - 2 - rand() * 3;
    pts.push({ x: round(x), y: round(y) });
  }
  return pts;
}

// Needle strokes: short, angled marks that give each tier the texture of real branches.
function needles(tier, rand, count) {
  const byColour = NEEDLE_COLOURS.map(() => []);
  let placed = 0;
  for (let attempt = 0; attempt < count * 12 && placed < count; attempt += 1) {
    const y = tier.apex + rand() * (tier.base - tier.apex);
    const hw = halfWidthAt(tier, y);
    const x = CENTRE + (rand() * 2 - 1) * hw;
    if (Math.abs(x - CENTRE) > hw) continue;
    const outward = (x - CENTRE) / Math.max(hw, 1);
    const dx = outward * (5 + rand() * 3);
    const dy = 6 + rand() * 4;
    const colour = Math.floor(rand() * NEEDLE_COLOURS.length);
    byColour[colour].push(`M${round(x)} ${round(y)}l${round(dx)} ${round(dy)}`);
    placed += 1;
  }
  return NEEDLE_COLOURS.map((colour, i) => ({ colour, d: byColour[i].join("") }));
}

export function treeLayout() {
  const rand = seeded(20261219);

  // Tiers, drawn top to bottom so each lower tier overlaps the one above.
  const tiers = TIERS.map((tier) => {
    const edge = branchEdge(tier, rand);
    const outline = `M ${CENTRE} ${tier.apex} L ${edge.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`;
    // A darker band just above the base sits in the shade of the tier above.
    const shade = `M ${CENTRE - tier.half} ${tier.base - 16} Q ${CENTRE} ${tier.base - 4} ${CENTRE + tier.half} ${tier.base - 16} L ${CENTRE + tier.half} ${tier.base + 12} L ${CENTRE - tier.half} ${tier.base + 12} Z`;
    return {
      outline,
      shade,
      needles: needles(tier, rand, Math.round(tier.half * 1.4)),
      apex: tier.apex,
      base: tier.base,
      half: tier.half,
    };
  });

  // Garlands: tinsel strands and the lights on a thin wire, evenly spaced along each curve.
  const garlands = [];
  const lights = [];
  const garlandPoints = [];
  TIERS.forEach((tier, ti) => {
    const { p0, p1, p2 } = garlandOf(tier);
    const d = (dy) => `M ${round(p0[0])} ${round(p0[1] + dy)} Q ${p1[0]} ${round(p1[1] + dy)} ${round(p2[0])} ${round(p2[1] + dy)}`;
    garlands.push({ wire: d(0), tinsel: [d(-1.6), d(0), d(1.6)] });
    for (let i = 0; i < 24; i += 1) garlandPoints.push(quadPoint(p0, p1, p2, i / 23));
    for (let i = 0; i < tier.lights; i += 1) {
      const [x, y] = quadPoint(p0, p1, p2, (i + 0.5) / tier.lights);
      lights.push({ x: round(x), y: round(y), i: (lights.length + ti) % BULB_COLOURS.length });
    }
  });

  // Ornaments: hung in the visible part of each tier. A spot is rejected if a later tier covers it,
  // if it sits on a garland, or if it is too close to another ornament.
  const ornaments = [];
  const covered = (x, y, ti) => TIERS.slice(ti + 1).some((later) => {
    if (y <= later.apex) return false;
    const hw = (later.half * (y - later.apex)) / (later.base - later.apex);
    return Math.abs(x - CENTRE) < hw + 3;
  });
  TIERS.forEach((tier, ti) => {
    let placed = 0;
    for (let attempt = 0; attempt < 8000 && placed < tier.ornaments; attempt += 1) {
      const y = tier.apex + 10 + rand() * (tier.base - tier.apex - 20);
      const hw = halfWidthAt(tier, y);
      const x = CENTRE + (rand() * 2 - 1) * (hw - 6);
      if (Math.abs(x - CENTRE) > hw - 6) continue;
      if (covered(x, y, ti)) continue;
      if (garlandPoints.some(([gx, gy]) => Math.hypot(gx - x, gy - y) < 11)) continue;
      if (ornaments.some((o) => Math.hypot(o.x - x, o.y - y) < 16)) continue;
      const roll = rand();
      const kind = roll < 0.06 ? "star" : roll < 0.14 ? "bow" : "bauble";
      const size = 4.6 + rand() * 1.8;
      ornaments.push({ x: round(x), y: round(y), i: Math.floor(rand() * ORNAMENT_COLOURS.length), kind, r: round(size) });
      placed += 1;
    }
  });

  // The pleated skirt: a fabric curve with fold lines and a gold scalloped trim.
  const skirtTop = (t) => [CENTRE + t * SKIRT_HALF, SKIRT_TOP + Math.abs(t) * 3];
  const pleats = [];
  for (let t = -0.9; t <= 0.91; t += 0.15) {
    const [tx, ty] = skirtTop(t);
    pleats.push(`M${round(tx)} ${round(ty + 3)}L${round(CENTRE + t * (SKIRT_HALF + 12))} ${SKIRT_BOTTOM + 6}`);
  }
  const trim = Array.from({ length: 13 }, (_, i) => {
    const [x, y] = quadPoint([CENTRE - SKIRT_HALF, SKIRT_TOP], [CENTRE, SKIRT_BOTTOM + 10], [CENTRE + SKIRT_HALF, SKIRT_TOP], i / 12);
    return { x: round(x), y: round(y) };
  });

  return {
    tiers,
    ornaments,
    lights,
    garlands,
    star: starPoints(CENTRE, 22, 18, 8),
    starGlow: { x: CENTRE, y: 22 },
    trunk: { x: 139, y: 240, w: 22, h: 40 },
    skirt: {
      d: `M ${CENTRE - SKIRT_HALF} ${SKIRT_TOP} Q ${CENTRE} ${SKIRT_BOTTOM + 10} ${CENTRE + SKIRT_HALF} ${SKIRT_TOP} Q ${CENTRE} ${SKIRT_TOP + 10} ${CENTRE - SKIRT_HALF} ${SKIRT_TOP} Z`,
      pleats,
      trim,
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
  { x: 40, y: 296, w: 50, h: 34, c: "#b8325a", ribbon: "#d9a441" },
  { x: 116, y: 310, w: 38, h: 26, c: "#d9a441", ribbon: "#b8325a" },
  { x: 212, y: 296, w: 44, h: 32, c: "#1f5b44", ribbon: "#d9a441" },
];
