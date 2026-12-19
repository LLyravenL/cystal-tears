import React, { useMemo } from "react";
import { TREE_VIEWBOX, ORNAMENT_COLOURS, BULB_COLOURS, PRESENTS, treeLayout, starPoints } from "./christmas-tree-layout.js";
import "./christmas-tree.css";

// The Christmas tree section on the Home page. The app only renders it while Christmas mode is on,
// and it sits between the featured shows and Continue Watching, so it never overlaps anything.
export default function ChristmasTreeSection() {
  const { tiers, ornaments, lights, garlands, star, starGlow, trunk, skirt } = useMemo(() => treeLayout(), []);
  return (
    <section className="xt-section glass" aria-labelledby="xt-title">
      <div className="xt-copy">
        <p className="xt-eyebrow">Season’s greetings</p>
        <h2 id="xt-title">Our Christmas tree</h2>
        <p>Trimmed for the season, with a small present for every story on the shelves.</p>
      </div>
      <svg className="xt-tree" viewBox={`0 0 ${TREE_VIEWBOX.width} ${TREE_VIEWBOX.height}`} role="img" aria-label="A decorated Christmas tree with lights, ornaments, a garland, a star and presents">
        <defs>
          <linearGradient id="xt-leaf" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#0c3426" />
            <stop offset="0.38" stopColor="#2f8061" />
            <stop offset="0.62" stopColor="#23664b" />
            <stop offset="1" stopColor="#081f18" />
          </linearGradient>
          <linearGradient id="xt-trunk-g" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#4a2a1c" />
            <stop offset="0.5" stopColor="#8a5638" />
            <stop offset="1" stopColor="#3a2014" />
          </linearGradient>
          <linearGradient id="xt-skirt" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#c2456f" />
            <stop offset="1" stopColor="#7d1f43" />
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
          <radialGradient id="xt-starglow">
            <stop offset="0" stopColor="#ffe9a0" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ffe9a0" stopOpacity="0" />
          </radialGradient>
          {ORNAMENT_COLOURS.map((c, i) => (
            <radialGradient key={`og-${i}`} id={`xt-orn-${i}`} cx="0.35" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.22" stopColor={c} />
              <stop offset="1" stopColor={c} stopOpacity="0.9" />
            </radialGradient>
          ))}
          {tiers.map((tier, i) => (
            <clipPath key={`clip-${i}`} id={`xt-clip-${i}`}>
              <path d={tier.outline} />
            </clipPath>
          ))}
        </defs>

        <ellipse cx="150" cy="322" rx="140" ry="14" fill="url(#xt-shadow)" />
        <rect x={trunk.x} y={trunk.y} width={trunk.w} height={trunk.h} rx="3" fill="url(#xt-trunk-g)" />

        {tiers.map((tier, i) => (
          <g key={`tier-${i}`} className="xt-tier">
            <path d={tier.outline} fill="url(#xt-leaf)" stroke="#06170f" strokeWidth="0.8" strokeLinejoin="round" />
            <g clipPath={`url(#xt-clip-${i})`}>
              <path d={tier.shadow} fill="#03140d" opacity="0.28" />
              <path d={tier.highlight} fill="#9fe0bd" opacity="0.07" />
            </g>
          </g>
        ))}

        <g className="xt-topper">
          <circle cx={starGlow.x} cy={starGlow.y} r="30" fill="url(#xt-starglow)" />
          <polygon points={star} fill="url(#xt-gold)" stroke="#a9742a" strokeWidth="0.6" strokeLinejoin="round" />
        </g>

        {garlands.map((d, i) => <path key={`garland-${i}`} d={d} fill="none" stroke="url(#xt-gold)" strokeWidth="1.5" strokeLinecap="round" />)}

        {ornaments.map((o, i) => (
          <g key={`orn-${i}`} className="xt-ornament">
            {o.kind === "star" ? (
              <>
                <polygon points={starPoints(o.x, o.y, 5.2, 2.4)} fill="url(#xt-gold)" stroke="#a9742a" strokeWidth="0.4" strokeLinejoin="round" />
              </>
            ) : (
              <>
                <rect x={o.x - 1.6} y={o.y - 6.4} width="3.2" height="2.2" rx="0.6" fill="url(#xt-gold)" />
                <circle cx={o.x} cy={o.y} r="4.9" fill={`url(#xt-orn-${o.i})`} />
                <circle cx={o.x - 1.7} cy={o.y - 1.8} r="1.1" fill="#fff" opacity="0.9" />
              </>
            )}
          </g>
        ))}

        {lights.map((light, i) => (
          <g key={`light-${i}`} className="xt-light" style={{ animationDelay: `${(i * 0.37) % 3}s` }}>
            <circle cx={light.x} cy={light.y} r="6" fill="url(#xt-glow)" />
            <circle className="xt-bulb" cx={light.x} cy={light.y} r="2.5" fill={BULB_COLOURS[light.i]} />
          </g>
        ))}

        <path d={skirt.d} fill="url(#xt-skirt)" stroke="#5c1632" strokeWidth="0.8" />
        {skirt.trim.map((t, i) => <circle key={`trim-${i}`} cx={t.x} cy={t.y} r="1.9" fill="url(#xt-gold)" />)}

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
