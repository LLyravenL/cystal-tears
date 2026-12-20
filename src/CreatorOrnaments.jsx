import React from "react";
import { LIGHT_COLORS, bulbTiming, bulbAnimation } from "./christmas-decor.js";

// Christmas-only decorations for the made-by page (CreatorPage in App.jsx).
// The CSS in christmas-pages.css hides all of this unless the Christmas theme is on.

// Wavy string of lights from the top-right of the page down to the right edge, drawn in its own 300 x 260 box.
const STRING_POINTS = [[6, 8], [40, 28], [58, 66], [96, 84], [126, 104], [150, 132], [188, 150], [226, 162], [258, 186], [296, 206]];
const BULB_COUNT = 18;

function bulbsAlong(points, n) {
  const segs = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = segs.reduce((a, b) => a + b, 0);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    let d = ((i + 0.5) / n) * total;
    let k = 0;
    while (k < segs.length - 1 && d > segs[k]) { d -= segs[k]; k += 1; }
    const t = segs[k] ? d / segs[k] : 0;
    const [ax, ay] = points[k];
    const [bx, by] = points[k + 1];
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  }
  return out;
}

const COLOURS = LIGHT_COLORS.classic.colors;
const BULBS = bulbsAlong(STRING_POINTS, BULB_COUNT).map(([x, y], i) => {
  const timing = bulbTiming("twinkle", i, BULB_COUNT, () => ((i * 9301 + 49297) % 233280) / 233280);
  return { x, y, c: COLOURS[i % COLOURS.length], anim: bulbAnimation({ anim: timing.anim, dur: timing.dur, delay: timing.delay }) };
});

const deco = (cls, left, file) => (
  <span key={cls + left} className={`xmas-bio ${cls}`} aria-hidden="true" style={{ left, backgroundImage: `url(/christmas/deco/${file})` }} />
);

// Row of three above the picture, on its top edge.
export function CreatorTopOrnaments() {
  return (
    <>
      {deco("xmas-bio-top", "8%", "holly.png")}
      {deco("xmas-bio-top", "50%", "bell.png")}
      {deco("xmas-bio-top", "92%", "candle.png")}
    </>
  );
}

// Row of three along the card's top edge, plus the wreath at its bottom-right.
export function CreatorCardOrnaments() {
  return (
    <>
      {deco("xmas-bio-card", "12%", "gift.svg")}
      {deco("xmas-bio-card", "50%", "snowflake.png")}
      {deco("xmas-bio-card", "88%", "bauble.png")}
      <span className="xmas-bio xmas-bio-corner" aria-hidden="true" style={{ backgroundImage: "url(/christmas/deco/wreath.svg)" }} />
    </>
  );
}

export function CreatorStrand() {
  return (
    <svg className="xmas-bio-string" viewBox="0 0 300 260" aria-hidden="true">
      <polyline className="xmas-bio-wire" points={STRING_POINTS.map((p) => p.join(",")).join(" ")} />
      {BULBS.map((b, i) => (
        <circle key={i} className="xmas-bio-bulb" cx={b.x} cy={b.y} r="4" style={{ fill: b.c, animation: b.anim }} />
      ))}
    </svg>
  );
}
