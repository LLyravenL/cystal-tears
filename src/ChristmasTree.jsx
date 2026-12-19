import React, { useEffect, useState } from "react";
import { fetchJikan } from "./catalogue.js";
import "./christmas-tree.css";

// Christmas-featured anime shown beside the tree, as pictures only. Each MAL ID was checked on its MyAnimeList page.
// A card with a local cover uses it; the others load their cover through the site's own catalogue.
export const CHRISTMAS_PICKS = [
  { mal: 4224, title: "Toradora!", cover: "" },
  { mal: 37999, title: "Kaguya-sama: Love Is War", cover: "" },
  { mal: 5680, title: "K-On!", cover: "/5680-cover.jpg" },
  { mal: 2167, title: "Clannad", cover: "" },
  { mal: 6547, title: "Angel Beats!", cover: "" },
];

// The first four show beside the tree; "See all" shows the full list.
const SIDE_COUNT = 4;

// Presents under the tree: a small, self-contained illustration sized to sit under the tree picture.
const GIFTS = [
  { x: 6, y: 42, w: 40, h: 26, c: "#b8325a", ribbon: "#d9a441" },
  { x: 54, y: 52, w: 30, h: 20, c: "#d9a441", ribbon: "#b8325a" },
  { x: 92, y: 44, w: 36, h: 24, c: "#1f5b44", ribbon: "#d9a441" },
];

// A cover picture only: no text on the card. The title is kept for screen readers and as a hover hint.
function PickCover({ pick }) {
  const [cover, setCover] = useState(pick.cover);
  useEffect(() => {
    if (pick.cover) return undefined;
    let cancel = false;
    fetchJikan(`anime/${pick.mal}/full`)
      .then((d) => {
        const url = d?.data?.images?.jpg?.large_image_url || d?.data?.images?.jpg?.image_url || "";
        if (!cancel && url) setCover(url);
      })
      .catch(() => {});
    return () => { cancel = true; };
  }, [pick.mal, pick.cover]);
  return (
    <div className="xt-pick" title={pick.title}>
      {cover ? <img src={cover} alt={pick.title} loading="lazy" decoding="async" /> : <span className="xt-pick-empty" role="img" aria-label={pick.title}>★</span>}
    </div>
  );
}

// The Christmas section on the Home page. The app renders it only while Christmas mode is on,
// and it sits between the featured shows and Continue Watching, so it never overlaps anything.
// Two panels share one grid cell: the tree, and the full list of Christmas anime. Only one is shown at a time.
export default function ChristmasTreeSection() {
  const [showAll, setShowAll] = useState(false);
  return (
    <section className="xt-section glass" aria-labelledby="xt-title">
      <div className={`xt-panel xt-panel-main${showAll ? " is-away" : ""}`} inert={showAll}>
        <div className="xt-copy">
          <p className="xt-eyebrow">Season’s greetings</p>
          <h2 id="xt-title">Our Christmas tree</h2>
          <p>Trimmed for the season, with a small present for every story on the shelves.</p>
        </div>
        <figure className="xt-figure">
          <img className="xt-tree" src="/christmas/tree.png" alt="A decorated Christmas tree" width="350" height="350" decoding="async" />
          <svg className="xt-gifts" viewBox="0 0 130 72" role="img" aria-label="Presents under the tree">
            <ellipse cx="65" cy="70" rx="62" ry="3.5" fill="#0b2a3a" opacity="0.18" />
            {GIFTS.map((g, i) => (
              <g key={`gift-${i}`}>
                <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill={g.c} />
                <rect x={g.x + g.w / 2 - 2.5} y={g.y} width="5" height={g.h} fill={g.ribbon} />
                <rect x={g.x} y={g.y + g.h / 2 - 2.5} width={g.w} height="5" fill={g.ribbon} />
              </g>
            ))}
          </svg>
        </figure>
        <aside className="xt-picks" aria-label="Christmas anime">
          <div className="xt-picks-grid">
            {CHRISTMAS_PICKS.slice(0, SIDE_COUNT).map((pick) => <PickCover key={pick.mal} pick={pick} />)}
          </div>
          <button type="button" className="xt-see-all" onClick={() => setShowAll(true)}>See all</button>
        </aside>
      </div>
      <div className={`xt-panel xt-panel-all${showAll ? " is-open" : ""}`} inert={!showAll}>
        <div className="xt-all-head">
          <p className="xt-eyebrow">Christmas anime this season</p>
          <button type="button" className="xt-see-all" onClick={() => setShowAll(false)}>Back to the tree</button>
        </div>
        <div className="xt-all-grid">
          {CHRISTMAS_PICKS.map((pick) => <PickCover key={pick.mal} pick={pick} />)}
        </div>
      </div>
    </section>
  );
}
