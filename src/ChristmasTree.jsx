import React, { useMemo } from "react";
import { TREE_VIEWBOX, TIERS, PRESENTS, treeLayout } from "./christmas-tree-layout.js";
import "./christmas-tree.css";

// The Christmas tree section on the Home page. The app only renders it while Christmas mode is on,
// and it sits below the shelves, so it never overlaps anything.
export default function ChristmasTreeSection() {
  const { ornaments, lights, garlands, star } = useMemo(() => treeLayout(), []);
  return (
    <section className="xt-section" aria-labelledby="xt-title">
      <div className="xt-copy">
        <p className="xt-eyebrow">Season’s greetings</p>
        <h2 id="xt-title">Our Christmas tree</h2>
        <p>Trimmed for the season, with a small present for every story on the shelves.</p>
      </div>
      <svg className="xt-tree" viewBox={`0 0 ${TREE_VIEWBOX.width} ${TREE_VIEWBOX.height}`} role="img" aria-label="A decorated Christmas tree with lights, baubles, a garland and presents">
        <ellipse className="xt-ground" cx="150" cy="312" rx="130" ry="14" />
        <rect className="xt-trunk" x="138" y="266" width="24" height="46" />
        {TIERS.map((tier, i) => (
          <polygon key={`tier-${i}`} className="xt-tier" points={`150,${tier.apex} ${150 + tier.half},${tier.base} ${150 - tier.half},${tier.base}`} />
        ))}
        {garlands.map((d, i) => <path key={`garland-${i}`} className="xt-garland" d={d} />)}
        <polygon className="xt-star" points={star} />
        {lights.map((light, i) => (
          <circle key={`light-${i}`} className="xt-bulb" cx={light.x} cy={light.y} r="2.6" fill={light.c} style={{ animationDelay: `${(i * 0.37) % 3}s` }} />
        ))}
        {ornaments.map((o, i) => <circle key={`bauble-${i}`} className="xt-bauble" cx={o.x} cy={o.y} r="5" fill={o.c} />)}
        {PRESENTS.map((p, i) => (
          <g key={`present-${i}`} className="xt-gift">
            <rect x={p.x} y={p.y} width={p.w} height={p.h} fill={p.c} />
            <rect x={p.x + p.w / 2 - 3} y={p.y} width="6" height={p.h} fill={p.ribbon} />
            <rect x={p.x} y={p.y + p.h / 2 - 3} width={p.w} height="6" fill={p.ribbon} />
          </g>
        ))}
      </svg>
    </section>
  );
}
