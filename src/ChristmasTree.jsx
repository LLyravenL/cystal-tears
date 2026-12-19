import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { fetchJikan } from "./catalogue.js";
import ChristmasWishes from "./ChristmasWishes.jsx";
import ChristmasAdmin from "./ChristmasAdmin.jsx";
import "./christmas-tree.css";

// Christmas anime (TV, movie or OVA) with a Christmas arc, episode, special or film. Each MAL ID was checked on its MyAnimeList page.
// A card with a local cover uses it; the others load their cover through the site's own catalogue.
export const CHRISTMAS_PICKS = [
  { mal: 4224, title: "Toradora!", cover: "" },
  { mal: 5680, title: "K-On!", cover: "/5680-cover.jpg" },
  { mal: 2167, title: "Clannad", cover: "" },
  { mal: 6547, title: "Angel Beats!", cover: "" },
  { mal: 191, title: "Love Hina Christmas Special: Silent Eve", cover: "" },
  { mal: 588, title: "Itsudatte My Santa!", cover: "" },
  { mal: 759, title: "Tokyo Godfathers", cover: "" },
  { mal: 8676, title: "Amagami SS", cover: "" },
  { mal: 232, title: "Cardcaptor Sakura", cover: "" },
  { mal: 918, title: "Gintama", cover: "" },
  { mal: 31964, title: "My Hero Academia", cover: "" },
  { mal: 34798, title: "Yuru Camp△", cover: "" },
  { mal: 48926, title: "Komi-san wa, Comyushou desu.", cover: "" },
  { mal: 50631, title: "Komi-san wa, Comyushou desu. 2nd Season", cover: "" },
  { mal: 52198, title: "Kaguya-sama: Love Is War – The First Kiss That Never Ends", cover: "" },
  { mal: 7311, title: "The Disappearance of Haruhi Suzumiya", cover: "" },
  { mal: 210, title: "Ranma ½", cover: "" },
  { mal: 1887, title: "Lucky☆Star", cover: "" },
  { mal: 1313, title: "Digimon Adventure 02", cover: "" },
  { mal: 35968, title: "Wotaku ni Koi wa Muzukashii", cover: "" },
];

// The first four show beside the tree; "See all" shows the full list.
const SIDE_COUNT = 4;

// Presents under the tree: a small, self-contained illustration sized to sit under the tree picture.
const GIFTS = [
  { x: 6, y: 42, w: 40, h: 26, c: "#b8325a", ribbon: "#d9a441" },
  { x: 54, y: 52, w: 30, h: 20, c: "#d9a441", ribbon: "#b8325a" },
  { x: 92, y: 44, w: 36, h: 24, c: "#1f5b44", ribbon: "#d9a441" },
];

// A cover picture only. Tapping it opens that anime's page. The title is kept for screen readers and as a hover hint.
function PickCover({ pick, onOpen }) {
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
  const open = () => onOpen?.({ id: pick.mal, idMal: pick.mal, title: pick.title, images: { jpg: { large_image_url: cover || "" } } });
  return (
    <button type="button" className="xt-pick" title={pick.title} aria-label={`Open ${pick.title}`} onClick={open}>
      {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <span className="xt-pick-empty" aria-hidden="true">★</span>}
    </button>
  );
}

// The Christmas section on the Home page. The app renders it only while Christmas mode is on,
// and it sits between the featured shows and Continue Watching, so it never overlaps anything.
// Three panels share one grid cell: the tree, the full list of Christmas anime, and the private admin inbox.
// Only one is shown at a time, and they swap with a smooth fade.
export default function ChristmasTreeSection({ onOpen }) {
  const [view, setView] = useState("tree");
  const [count, setCount] = useState(0);
  const [everOpened, setEverOpened] = useState(false);

  // Only the number of wishes is public. Refreshed on load, after a wish is sent, and when the admin panel opens.
  const loadCount = () => {
    fetch("/api/wishes/count", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (typeof d?.count === "number") setCount(d.count); })
      .catch(() => {});
  };
  useEffect(() => {
    loadCount();
    window.addEventListener("wishes:changed", loadCount);
    return () => window.removeEventListener("wishes:changed", loadCount);
  }, []);

  const show = (next) => {
    if (next === "all") setEverOpened(true);
    if (next === "admin") loadCount();
    setView(next);
  };

  return (
    <section className="xt-section glass" aria-labelledby="xt-title">
      <button
        type="button"
        className={`xt-admin${view === "admin" ? " is-on" : ""}`}
        onClick={() => show(view === "admin" ? "tree" : "admin")}
        aria-pressed={view === "admin"}
        aria-label={`Admin, ${count} wish${count === 1 ? "" : "es"}`}
      >
        <Lock size={13} aria-hidden="true" />
        <span>Admin</span>
        {count > 0 && <span className="xt-badge" aria-hidden="true">{count}</span>}
      </button>

      <div className={`xt-panel xt-panel-main${view !== "tree" ? " is-away" : ""}`} inert={view !== "tree"}>
        <div className="xt-copy">
          <p className="xt-eyebrow">Season’s greetings</p>
          <h2 id="xt-title">Our Christmas tree</h2>
          <ChristmasWishes />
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
            {CHRISTMAS_PICKS.slice(0, SIDE_COUNT).map((pick) => <PickCover key={pick.mal} pick={pick} onOpen={onOpen} />)}
          </div>
          <button type="button" className="xt-see-all" onClick={() => show("all")}>See all</button>
        </aside>
      </div>

      <div className={`xt-panel xt-panel-all${view === "all" ? " is-open" : ""}`} inert={view !== "all"}>
        <div className="xt-all-head">
          <button type="button" className="xt-see-all" onClick={() => show("tree")}>Back to the tree</button>
          <p className="xt-eyebrow">Christmas anime this season</p>
        </div>
        <div className="xt-all-grid">
          {everOpened && CHRISTMAS_PICKS.map((pick) => <PickCover key={pick.mal} pick={pick} onOpen={onOpen} />)}
        </div>
      </div>

      <div className={`xt-panel xt-panel-admin${view === "admin" ? " is-open" : ""}`} inert={view !== "admin"}>
        <div className="xt-all-head">
          <button type="button" className="xt-see-all" onClick={() => show("tree")}>Back to the tree</button>
          <p className="xt-eyebrow">Wishes</p>
        </div>
        {/* Keyed on the view, so leaving the admin panel locks it again. */}
        <ChristmasAdmin key={view === "admin" ? "open" : "closed"} />
      </div>
    </section>
  );
}
