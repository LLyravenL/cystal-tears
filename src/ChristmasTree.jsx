import React, { useMemo } from "react";
import { TREE_VIEWBOX, BAUBLE_COLOURS, BULB_COLOURS, PRESENTS, treeLayout } from "./christmas-tree-layout.js";
import "./christmas-tree.css";

// The Christmas tree section on the Home page. The app only renders it while Christmas mode is on,
// and it sits between the featured shows and Continue Watching, so it never overlaps anything.
export default function ChristmasTreeSection() {
  const { tiers, ornaments, lights, garlands, star, trunk } = useMemo(() => treeLayout(), []);
  return (
    <section className="xt-section glass" aria-labelledby="xt-title">
      <div className="xt-copy">
        <p className="xt-eyebrow">Season’s greetings</p>
        <h2 id="xt-title">Our Christmas tree</h2>
        <p>Trimmed for the season, with a small present for every story on the shelves.</p>
      </div>
      <svg className="xt-tree" viewBox={`0 0 ${TREE_VIEWBOX.width} ${TREE_VIEWBOX.height}`} role="img" aria-label="A decorated Christmas tree with lights, baubles, a garland and presents">
        <defs>
          <linearGradient id="xt-leaf" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#0c3426" />
            <stop offset="0.42" stopColor="#2f8061" />
            <stop offset="0.6" stopColor="#23664b" />
            <stop offset="1" stopColor="#0a2a20" />
          </linearGradient>
          <linearGradient id="xt-trunk-g" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#4a2a1c" />
            <stop offset="0.5" stopColor="#8a5638" />
            <stop offset="1" stopColor="#4a2a1c" />
          </linearGradient>
          <linearGradient id="xt-gold" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff1b8" />
            <stop offset="0.5" stopColor="#e0ac4a" />
            <stop offset="1" stopColor="#a9742a" />
          </linearGradient>
          <linearGradient id="xt-gift-shade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.22" />
          </linearGradient>
          <radialGradient id="xt-shadow">
            <stop offset="0" stopColor="#0b2a3a" stopOpacity="0.45" />
            <stop offset="1" stopColor="#0b2a3a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="xt-glow">
            <stop offset="0" stopColor="#ffd98a" stopOpacity="0.9" />
            <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
          </radialGradient>
          {BAUBLE_COLOURS.map((c, i) => (
            <radialGradient key={`bg-${i}`} id={`xt-bauble-${i}`} cx="0.35" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.25" stopColor={c} />
              <stop offset="1" stopColor={c} stopOpacity="0.85" />
            </radialGradient>
          ))}
        </defs>
        <ellipse className="xt-ground" cx="150" cy="318" rx="140" ry="16" fill="url(#xt-shadow)" />
        <rect className="xt-trunk" x={trunk.x} y={trunk.y} width={trunk.w} height={trunk.h} rx="3" fill="url(#xt-trunk-g)" />
        {tiers.map((tier, i) => (
          <path key={`tier-${i}`} className="xt-tier" d={tier.d} fill="url(#xt-leaf)" stroke="#0a2a20" strokeWidth="1" strokeLinejoin="round" />
        ))}
        {garlands.map((d, i) => <path key={`garland-${i}`} className="xt-garland" d={d} fill="none" stroke="url(#xt-gold)" strokeWidth="1.6" strokeLinecap="round" />)}
        <polygon className="xt-star" points={star} fill="url(#xt-gold)" stroke="#a9742a" strokeWidth="0.6" strokeLinejoin="round" />
        {ornaments.map((o, i) => (
          <g key={`bauble-${i}`} className="xt-bauble">
            <circle cx={o.x} cy={o.y} r="5.2" fill={`url(#xt-bauble-${o.i})`} />
            <circle cx={o.x - 1.8} cy={o.y - 1.8} r="1.1" fill="#fff" opacity="0.85" />
          </g>
        ))}
        {lights.map((light, i) => (
          <g key={`light-${i}`} className="xt-light" style={{ animationDelay: `${(i * 0.37) % 3}s` }}>
            <circle cx={light.x} cy={light.y} r="6" fill="url(#xt-glow)" />
            <circle className="xt-bulb" cx={light.x} cy={light.y} r="2.6" fill={BULB_COLOURS[light.i]} />
          </g>
        ))}
        {PRESENTS.map((p, i) => (
          <g key={`present-${i}`} className="xt-gift">
            <ellipse cx={p.x + p.w / 2} cy={p.y + p.h + 3} rx={p.w / 2 + 4} ry="4" fill="url(#xt-shadow)" />
            <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="2" fill={p.c} />
            <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="2" fill="url(#xt-gift-shade)" />
            <rect x={p.x + p.w / 2 - 3.5} y={p.y} width="7" height={p.h} fill={p.ribbon} />
            <rect x={p.x - 2} y={p.y + p.h / 2 - 3.5} width={p.w + 4} height="7" rx="1" fill={p.ribbon} />
            <path d={`M ${p.x + p.w / 2} ${p.y} C ${p.x + p.w / 2 - 12} ${p.y - 12}, ${p.x + p.w / 2 - 14} ${p.y + 2}, ${p.x + p.w / 2} ${p.y} C ${p.x + p.w / 2 + 12} ${p.y - 12}, ${p.x + p.w / 2 + 14} ${p.y + 2}, ${p.x + p.w / 2} ${p.y}`} fill="none" stroke={p.ribbon} strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ))}
      </svg>
    </section>
  );
}
