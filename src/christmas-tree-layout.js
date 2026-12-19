// Geometry for the Christmas tree on the Home page. Pure data, so it can be checked without a browser.
// The viewBox is 300 x 360. Three tiers with curved skirts sit over a trunk, with presents at the base.

export const TREE_VIEWBOX = { width: 300, height: 360 };
const CENTRE = 150;
export const TIERS = [
  { apex: 40, base: 130, half: 52, rows: 2, perRow: 3, lights: 9 },
  { apex: 90, base: 200, half: 72, rows: 3, perRow: 4, lights: 12 },
  { apex: 150, base: 270, half: 92, rows: 3, perRow: 5, lights: 15 },
];
export const BAUBLE_COLOURS = ["#b8325a", "#d9a441", "#f3ecff", "#ff6b8a", "#8c2a4a"];
export const BULB_COLOURS = ["#ffd27a", "#ff8fa8", "#fff4d6", "#ffc04d"];
const SKIRT_DROP = 12; // how far the bottom of each tier bows below its base

const round = (n) => Math.round(n * 10) / 10;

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

export function treeLayout() {
  const ornaments = [];
  const lights = [];
  const garlands = [];
  const tiers = TIERS.map((tier, ti) => {
    const height = tier.base - tier.apex;
    for (let r = 0; r < tier.rows; r += 1) {
      const y = tier.apex + (height * (r + 1.2)) / (tier.rows + 1.4);
      const half = halfWidthAt(tier, y);
      for (let k = 0; k < tier.perRow; k += 1) {
        const x = CENTRE + half * ((2 * (k + 1)) / (tier.perRow + 1) - 1);
        const idx = (ornaments.length + ti) % BAUBLE_COLOURS.length;
        ornaments.push({ x: round(x), y: round(y), c: BAUBLE_COLOURS[idx], i: idx });
      }
    }
    // The garland hangs as a sagging curve just above the skirt; the lights sit on it, evenly spaced.
    const yGarland = tier.base - 22;
    const hw = halfWidthAt(tier, yGarland);
    const p0 = [CENTRE - hw, yGarland];
    const p1 = [CENTRE, yGarland + 24];
    const p2 = [CENTRE + hw, yGarland];
    garlands.push(`M ${round(p0[0])} ${p0[1]} Q ${p1[0]} ${p1[1]} ${round(p2[0])} ${p2[1]}`);
    for (let i = 0; i < tier.lights; i += 1) {
      const t = (i + 0.5) / tier.lights;
      const [x, y] = quadPoint(p0, p1, p2, t);
      const idx = (lights.length + ti) % BULB_COLOURS.length;
      lights.push({ x: round(x), y: round(y), c: BULB_COLOURS[idx], i: idx });
    }
    // The tier itself: a pointed top, straight sides, and a skirt that bows downward.
    const left = CENTRE - tier.half;
    const right = CENTRE + tier.half;
    const d = `M ${CENTRE} ${tier.apex} L ${right} ${tier.base} Q ${CENTRE} ${tier.base + SKIRT_DROP * 2} ${left} ${tier.base} Z`;
    return { d, apex: tier.apex, base: tier.base };
  });
  return { tiers, ornaments, lights, garlands, star: starPoints(CENTRE, 22, 17, 7), trunk: { x: 136, y: 262, w: 28, h: 50 } };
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
  { x: 50, y: 296, w: 46, h: 30, c: "#b8325a", ribbon: "#d9a441" },
  { x: 116, y: 310, w: 36, h: 24, c: "#d9a441", ribbon: "#b8325a" },
  { x: 206, y: 298, w: 40, h: 28, c: "#1f5b44", ribbon: "#d9a441" },
];
