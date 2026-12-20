import { useEffect, useMemo, useState } from "react";
import { LIGHT_COLORS, bulbTiming, bulbAnimation } from "./christmas-decor.js";

// Ambience mode: a string of lights around the player frame, in the same style as the page-wide string
// (a wire with bulbs on it), using the Settings colour and pattern. It sits just inside the frame's edge.
const INSET = 7;
const SPACING = 40;
const RADIUS = 14;

// A deterministic 0..1 value per bulb, so the layout does not reshuffle on every render.
const seeded = (i) => ((i * 9301 + 49297) % 233280) / 233280;

// Bulb centres spread evenly around the rectangle's perimeter (clockwise from the top-left corner).
function perimeterPoints(w, h, n) {
  const per = 2 * (w + h);
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    let d = ((i + 0.5) / n) * per;
    let x;
    let y;
    if (d < w) { x = d; y = 0; } else if ((d -= w) < h) { x = w; y = d; } else if ((d -= h) < w) { x = w - d; y = h; } else { d -= w; x = 0; y = h - d; }
    pts.push([x, y]);
  }
  return pts;
}

export default function PlayerLights({ frameRef, enabled, lights }) {
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const frame = frameRef?.current;
    if (!enabled || !frame) return undefined;
    const measure = () => setSize({ w: frame.clientWidth, h: frame.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [enabled, frameRef]);

  const inner = { w: Math.max(0, size.w - INSET * 2), h: Math.max(0, size.h - INSET * 2) };
  const bulbs = useMemo(() => {
    if (!enabled || !inner.w || !inner.h) return [];
    const n = Math.max(8, Math.round((2 * (inner.w + inner.h)) / SPACING));
    const palette = (LIGHT_COLORS[lights?.color] || LIGHT_COLORS.classic).colors;
    return perimeterPoints(inner.w, inner.h, n).map(([x, y], i) => {
      const timing = bulbTiming(lights?.pattern, i, n, () => seeded(i));
      return { x, y, c: palette[i % palette.length], anim: bulbAnimation({ anim: timing.anim, dur: timing.dur, delay: timing.delay }) };
    });
  }, [enabled, inner.w, inner.h, lights?.color, lights?.pattern]);

  if (!enabled || !bulbs.length) return null;

  return (
    <div className="xmas-pf-string" aria-hidden="true">
      <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
        <rect className="xmas-pf-glow" x={INSET} y={INSET} width={inner.w} height={inner.h} rx={RADIUS} />
        <rect className="xmas-pf-wire" x={INSET} y={INSET} width={inner.w} height={inner.h} rx={RADIUS} />
      </svg>
      {bulbs.map((b, i) => (
        <span
          key={i}
          className="xmas-pf-bulb"
          style={{ left: INSET + b.x - 3.5, top: INSET + b.y - 3.5, "--c": b.c, animation: b.anim }}
        />
      ))}
    </div>
  );
}
