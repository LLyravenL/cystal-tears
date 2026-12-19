// Geometry for the Christmas tree on the Home page. Pure data, so it can be checked without a browser.
// The viewBox is 300 x 360. The tree is three stacked tiers over a trunk, with presents at its base.

export const TREE_VIEWBOX = { width: 300, height: 360 };
const CENTRE = 150;
export const TIERS = [
  { apex: 40, base: 130, half: 52, rows: 2, perRow: 3 },
  { apex: 90, base: 200, half: 72, rows: 3, perRow: 4 },
  { apex: 150, base: 270, half: 92, rows: 3, perRow: 5 },
];
const BAUBLE_COLOURS = ["#b8325a", "#d9a441", "#f3ecff", "#ff6b8a", "#8c2a4a"];
const BULB_COLOURS = ["#ffd27a", "#ff6b8a", "#f3ecff", "#d9a441"];

const round = (n) => Math.round(n * 10) / 10;

// The half-width of a tier at a given height, so decorations stay inside the green.
function halfWidthAt(tier, y) {
  return (tier.half * (y - tier.apex)) / (tier.base - tier.apex);
}

export function treeLayout() {
  const ornaments = [];
  const lights = [];
  const garlands = [];
  TIERS.forEach((tier, ti) => {
    const height = tier.base - tier.apex;
    for (let r = 0; r < tier.rows; r += 1) {
      const y = tier.apex + (height * (r + 1.2)) / (tier.rows + 1.4);
      const half = halfWidthAt(tier, y);
      for (let k = 0; k < tier.perRow; k += 1) {
        const x = CENTRE + half * ((2 * (k + 1)) / (tier.perRow + 1) - 1);
        ornaments.push({ x: round(x), y: round(y), c: BAUBLE_COLOURS[(ornaments.length + ti) % BAUBLE_COLOURS.length] });
      }
    }
    // Lights are scattered across the tier with a fixed, repeatable pattern.
    const count = 10 + ti * 3;
    for (let i = 0; i < count; i += 1) {
      const y = tier.apex + height * (0.16 + 0.76 * (((i * 7) % count) / count));
      const frac = (((i * 5) % count) + 0.5) / count;
      const x = CENTRE + halfWidthAt(tier, y) * (2 * frac - 1);
      lights.push({ x: round(x), y: round(y), c: BULB_COLOURS[(lights.length + ti) % BULB_COLOURS.length] });
    }
    // A gold garland that sags across each tier, a little above its base.
    const yGarland = tier.base - 22;
    const hw = halfWidthAt(tier, yGarland);
    garlands.push(`M ${round(CENTRE - hw)} ${yGarland} Q ${CENTRE} ${yGarland + 26} ${round(CENTRE + hw)} ${yGarland}`);
  });
  return { ornaments, lights, garlands, star: starPoints(CENTRE, 22, 17, 7) };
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

// Presents at the base of the tree: a box, its ribbon colour, and where it sits.
export const PRESENTS = [
  { x: 52, y: 296, w: 46, h: 32, c: "#b8325a", ribbon: "#d9a441" },
  { x: 118, y: 314, w: 36, h: 24, c: "#d9a441", ribbon: "#b8325a" },
  { x: 204, y: 298, w: 40, h: 30, c: "#1f5b44", ribbon: "#d9a441" },
];
