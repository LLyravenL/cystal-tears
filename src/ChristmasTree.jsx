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
      <svg className="xt-tree" viewBox={`0 0 ${TREE_VIEWBOX.width} ${TREE_VIEWBOX.height}`} role="img" aria-label="A decorated Christmas tree with tinsel, lights, ornaments, a star and presents">
        <defs>
          <linearGradient id="xt-leaf" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#0a2d20" />
            <stop offset="0.36" stopColor="#2a7656" />
            <stop offset="0.6" stopColor="#1f5f46" />
            <stop offset="1" stopColor="#06201a" />
          </linearGradient>
          <linearGradient id="xt-shade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#03140e" stopOpacity="0" />
            <stop offset="1" stopColor="#03140e" stopOpacity="0.5" />
          </linearGradient>
          <linearGradient id="xt-trunk-g" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#3f2316" />
            <stop offset="0.5" stopColor="#8a5638" />
            <stop offset="1" stopColor="#2e190f" />
          </linearGradient>
          <linearGradient id="xt-skirt" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#d2577e" />
            <stop offset="0.6" stopColor="#a8325b" />
            <stop offset="1" stopColor="#6e1a3b" />
          </linearGradient>
          <linearGradient id="xt-gold" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff3c2" />
            <stop offset="0.5" stopColor="#e0ac4a" />
            <stop offset="1" stopColor="#a9742a" />
          </linearGradient>
          <linearGradient id="xt-gift-shade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.25" />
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
            <stop offset="0" stopColor="#fff2b0" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff2b0" stopOpacity="0" />
          </radialGradient>
          {ORNAMENT_COLOURS.map((c, i) => (
            <radialGradient key={`og-${i}`} id={`xt-orn-${i}`} cx="0.36" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.2" stopColor={c} />
              <stop offset="1" stopColor={c} stopOpacity="0.85" />
            </radialGradient>
          ))}
          <clipPath id="xt-skirt-clip">
            <path d={skirt.d} />
          </clipPath>
          {tiers.map((tier, i) => (
            <clipPath key={`clip-${i}`} id={`xt-clip-${i}`}>
              <path d={tier.outline} />
            </clipPath>
          ))}
        </defs>

        <ellipse cx="150" cy="324" rx="136" ry="13" fill="url(#xt-shadow)" />
        <rect x={trunk.x} y={trunk.y} width={trunk.w} height={trunk.h} rx="3" fill="url(#xt-trunk-g)" />

        {tiers.map((tier, i) => (
          <g key={`tier-${i}`} className="xt-tier">
            <path d={tier.outline} fill="url(#xt-leaf)" stroke="#041a12" strokeWidth="0.7" strokeLinejoin="round" />
            <g clipPath={`url(#xt-clip-${i})`}>
              {tier.needles.map((n, k) => n.d && <path key={`n-${k}`} d={n.d} stroke={n.colour} strokeWidth="1.1" strokeLinecap="round" opacity="0.55" fill="none" />)}
              <path d={tier.shade} fill="url(#xt-shade)" />
            </g>
          </g>
        ))}

        <g className="xt-topper">
          <circle cx={starGlow.x} cy={starGlow.y} r="32" fill="url(#xt-starglow)" />
          <polygon points={star} fill="url(#xt-gold)" stroke="#a9742a" strokeWidth="0.6" strokeLinejoin="round" />
        </g>

        {garlands.map((g, i) => (
          <g key={`garland-${i}`} className="xt-garland">
            <path d={g.wire} fill="none" stroke="#14402e" strokeWidth="0.8" />
            {g.tinsel.map((d, k) => <path key={`tinsel-${k}`} d={d} fill="none" stroke={k === 1 ? "url(#xt-gold)" : "#e8eef2"} strokeWidth={k === 1 ? 1.3 : 0.7} strokeDasharray="2.5 1.6" strokeLinecap="round" opacity={k === 1 ? 1 : 0.8} />)}
          </g>
        ))}

        {ornaments.map((o, i) => (
          <g key={`orn-${i}`} className="xt-ornament">
            {o.kind === "star" && (
              <polygon points={starPoints(o.x, o.y, o.r + 1.2, o.r * 0.45)} fill="url(#xt-gold)" stroke="#a9742a" strokeWidth="0.4" strokeLinejoin="round" />
            )}
            {o.kind === "bow" && (
              <g>
                <path d={`M${o.x} ${o.y} L${o.x - o.r - 2} ${o.y - o.r * 0.8} L${o.x - o.r - 2} ${o.y + o.r * 0.8} Z`} fill={ORNAMENT_COLOURS[o.i]} />
                <path d={`M${o.x} ${o.y} L${o.x + o.r + 2} ${o.y - o.r * 0.8} L${o.x + o.r + 2} ${o.y + o.r * 0.8} Z`} fill={ORNAMENT_COLOURS[o.i]} />
                <circle cx={o.x} cy={o.y} r="1.6" fill="#fff4d6" />
              </g>
            )}
            {o.kind === "bauble" && (
              <g>
                <rect x={o.x - 1.4} y={o.y - o.r - 2.6} width="2.8" height="2" rx="0.5" fill="url(#xt-gold)" />
                <circle cx={o.x} cy={o.y} r={o.r} fill={`url(#xt-orn-${o.i})`} />
                <circle cx={o.x - o.r * 0.36} cy={o.y - o.r * 0.36} r={o.r * 0.22} fill="#ffffff" opacity="0.9" />
              </g>
            )}
          </g>
        ))}

        {lights.map((light, i) => (
          <g key={`light-${i}`} className="xt-light" style={{ animationDelay: `${(i * 0.37) % 3}s` }}>
            <circle cx={light.x} cy={light.y} r="6" fill="url(#xt-glow)" />
            <circle className="xt-bulb" cx={light.x} cy={light.y} r="2.4" fill={BULB_COLOURS[light.i]} />
          </g>
        ))}

        <g className="xt-skirt">
          <path d={skirt.d} fill="url(#xt-skirt)" stroke="#5a1430" strokeWidth="0.7" />
          <g clipPath="url(#xt-skirt-clip)">
            {skirt.pleats.map((d, i) => <path key={`p-${i}`} d={d} stroke="#4a0f28" strokeOpacity="0.35" strokeWidth="0.8" fill="none" />)}
          </g>
          {skirt.trim.map((t, i) => <circle key={`t-${i}`} cx={t.x} cy={t.y} r="2" fill="url(#xt-gold)" />)}
        </g>

        {PRESENTS.map((p, i) => (
          <g key={`present-${i}`} className="xt-gift">
            <ellipse cx={p.x + p.w / 2} cy={p.y + p.h + 3} rx={p.w / 2 + 5} ry="4" fill="url(#xt-shadow)" />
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
