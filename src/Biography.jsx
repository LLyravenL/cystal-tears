import React from "react";
import { LIGHT_COLORS, bulbTiming, bulbAnimation } from "./christmas-decor.js";

// Christmas only: a string of lights in the top-right corner, drawn in its own box (280 x 130).
const STRING_POINTS = [[276, 6], [240, 4], [204, 18], [176, 38], [150, 34], [124, 50], [112, 78], [132, 104], [170, 100], [200, 82], [234, 74], [262, 56]];
const BULB_COUNT = 14;

// Bulb centres spaced evenly along the wire's length.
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

export default function Biography() {
  return (
    <article className="biography-page">
      <span className="xmas-bio xmas-bio-top xmas-bio-top-1" aria-hidden="true" style={{ left: "4.5%", backgroundImage: "url(/christmas/deco/holly.png)" }} />
      <span className="xmas-bio xmas-bio-top xmas-bio-top-2" aria-hidden="true" style={{ left: "22.7%", backgroundImage: "url(/christmas/deco/bell.png)" }} />
      <span className="xmas-bio xmas-bio-top xmas-bio-top-3" aria-hidden="true" style={{ left: "40.2%", backgroundImage: "url(/christmas/deco/candle.png)" }} />
      <svg className="xmas-bio-string" viewBox="0 0 280 130" aria-hidden="true">
        <polyline className="xmas-bio-wire" points={STRING_POINTS.map((p) => p.join(",")).join(" ")} />
        {BULBS.map((b, i) => (
          <circle key={i} className="xmas-bio-bulb" cx={b.x} cy={b.y} r="4" style={{ fill: b.c, animation: b.anim }} />
        ))}
      </svg>
      <img
        className="biography-picture"
        src="/site-icon.jpg"
        alt="AIR artwork"
      />
      <div className="biography-copy">
        <span className="xmas-bio xmas-bio-card xmas-bio-card-1" aria-hidden="true" style={{ left: "57.7%", backgroundImage: "url(/christmas/deco/gift.svg)" }} />
        <span className="xmas-bio xmas-bio-card xmas-bio-card-2" aria-hidden="true" style={{ left: "77.7%", backgroundImage: "url(/christmas/deco/snowflake.png)" }} />
        <span className="xmas-bio xmas-bio-card xmas-bio-card-3" aria-hidden="true" style={{ left: "92.7%", backgroundImage: "url(/christmas/deco/bauble.png)" }} />
        <span className="xmas-bio xmas-bio-corner" aria-hidden="true" style={{ backgroundImage: "url(/christmas/deco/wreath.svg)" }} />
        <span className="biography-label">the person behind crystal tears</span>
        <h1>
          hey, i’m <strong>Léloill Lyraven Lenoirmystère</strong>
        </h1>
        <p>
          a smol developer making an anime website because apparently watching
          anime wasn't enough.
        </p>
        <p>
          <strong>crystal tears</strong> is my little project inspired by
          frutiger aero, old internet aesthetics, and my questionable life
          decisions.
        </p>
        <p>
          i write code, break things, spend 40 minutes fixing a missing
          semicolon, and somehow call it progress.
        </p>
        <p>
          still learning, still figuring stuff out, and hoping it turns out the
          way i imagined.
        </p>
      </div>
    </article>
  );
}
