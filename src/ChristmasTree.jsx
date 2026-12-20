import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { fetchJikan } from "./catalogue.js";
import ChristmasWishes from "./ChristmasWishes.jsx";
import ChristmasAdmin from "./ChristmasAdmin.jsx";
import "./christmas-tree.css";

// The Christmas picks, in the order the user chose. `mal` is the MyAnimeList ID, checked on its page.
// A title with `mal: null` has no ID here: it is looked up once by its exact title when the tile loads.
export const CHRISTMAS_PICKS = [
  { mal: 66, title: "Azumanga Daioh", cover: "" },
  { mal: 191, title: "Love Hina Christmas Special: Silent Eve", cover: "" },
  { mal: 4224, title: "Toradora!", cover: "" },
  { mal: 759, title: "Tokyo Godfathers", cover: "" },
  { mal: 232, title: "Cardcaptor Sakura", cover: "" },
  { mal: 1887, title: "Lucky Star", cover: "" },
  { mal: 5680, title: "K-On!", cover: "" },
  { mal: 588, title: "Itsudatte My Santa!", cover: "" },
  { mal: null, title: "Kanon (2006)", cover: "" },
  { mal: 7311, title: "The Disappearance of Haruhi Suzumiya", cover: "" },
  { mal: null, title: "Ichigo Mashimaro", cover: "" },
  { mal: 2963, title: "Minami-ke", cover: "" },
  { mal: null, title: "Is the Order a Rabbit?", cover: "" },
  { mal: null, title: "School Rumble", cover: "" },
  { mal: 4181, title: "Clannad: After Story", cover: "" },
  { mal: 16, title: "Honey and Clover", cover: "" },
  { mal: 1313, title: "Digimon Adventure 02", cover: "" },
  { mal: 1957, title: "Wedding Peach DX", cover: "" },
  { mal: 394, title: "Ai Yori Aoshi: Enishi", cover: "" },
  { mal: null, title: "Kimi ni Todoke", cover: "" },
  { mal: 687, title: "Tokyo Mew Mew", cover: "" },
  { mal: 8676, title: "Amagami SS", cover: "" },
  { mal: 508, title: "Hamtaro", cover: "" },
  { mal: 10165, title: "Nichijou: My Ordinary Life", cover: "" },
  { mal: 14741, title: "Love, Chunibyo & Other Delusions!", cover: "" },
];

const coverOf = (a) => a?.images?.jpg?.large_image_url || a?.images?.jpg?.image_url || "";
const sameTitle = (a, title) => [a?.title, a?.title_english, ...(a?.title_synonyms || [])]
  .some((t) => typeof t === "string" && t.trim().toLowerCase() === title.trim().toLowerCase());

// The picks with their IDs and covers. Titles with no ID are matched by exact title; a title that finds
// no exact match stays out of the list rather than opening the wrong anime.
function usePicks() {
  const [picks, setPicks] = useState(CHRISTMAS_PICKS);
  useEffect(() => {
    let cancel = false;
    const apply = (title, patch) => {
      if (!cancel) setPicks((list) => list.map((p) => (p.title === title ? { ...p, ...patch } : p)));
    };
    CHRISTMAS_PICKS.forEach((p) => {
      if (p.mal) {
        if (p.cover) return;
        fetchJikan(`anime/${p.mal}/full`)
          .then((d) => { const url = coverOf(d?.data); if (url) apply(p.title, { cover: url }); })
          .catch(() => {});
      } else {
        fetchJikan(`anime?q=${encodeURIComponent(p.title)}&type=tv&limit=10`)
          .then((d) => {
            const hit = (d?.data || []).find((a) => sameTitle(a, p.title));
            if (hit) apply(p.title, { mal: hit.mal_id, cover: coverOf(hit) });
          })
          .catch(() => {});
      }
    });
    return () => { cancel = true; };
  }, []);
  return picks;
}

// A cover picture only. Tapping it opens that anime's page.
function PickCover({ pick, cover, onOpen }) {
  const open = () => onOpen?.({ id: pick.mal, idMal: pick.mal, title: pick.title, images: { jpg: { large_image_url: cover || "" } } });
  return (
    <button type="button" className="xt-pick" title={pick.title} aria-label={`Open ${pick.title}`} onClick={open}>
      {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <span className="xt-pick-empty" aria-hidden="true">★</span>}
    </button>
  );
}

// The collection tile: three covers fanned out, a title and a count. Tapping it opens the row of titles.
function CollectionTile({ picks, open, onToggle }) {
  const fan = [picks[2], picks[1], picks[0]];
  return (
    <button type="button" className="xt-collection" aria-expanded={open} onClick={onToggle}>
      <span className="xt-fan" aria-hidden="true">
        {fan.map((pick, i) => (
          <span key={pick.title} className={`xt-fan-card xt-fan-${i}`}>
            {pick.cover ? <img src={pick.cover} alt="" loading="lazy" decoding="async" /> : null}
          </span>
        ))}
      </span>
      <span className="xt-col-text">
        <strong>Christmas anime picks</strong>
        <small>{picks.length} titles · tap to {open ? "close" : "browse"}</small>
      </span>
      <ChevronDown size={18} aria-hidden="true" className={`xt-col-chev${open ? " is-open" : ""}`} />
    </button>
  );
}

// The Christmas section on the Home page. The app renders it only while Christmas mode is on,
// and it sits between the featured shows and Continue Watching. Two panels share one grid cell:
// the tree with the anime, and the private admin inbox. They swap with a smooth fade, so nothing overlaps.
export default function ChristmasTreeSection({ onOpen }) {
  const [view, setView] = useState("tree");
  const [count, setCount] = useState(0);
  const [browse, setBrowse] = useState(false);
  const picks = usePicks();
  const railRef = useRef(null);
  // Each click moves the rail by one cover: its width plus the gap between covers.
  const scrollRail = (dir) => {
    const list = railRef.current;
    if (!list) return;
    const card = list.querySelector("li");
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const step = card ? card.getBoundingClientRect().width + gap : 120;
    list.scrollBy({ left: dir * step, behavior: "smooth" });
  };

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
    if (next === "admin") loadCount();
    setView(next);
  };

  return (
    <section className="xt-section glass" aria-labelledby="xt-title"><span className="xmas-tr-orn xmas-tr-top" aria-hidden="true" /><span className="xmas-tr-orn xmas-tr-side" aria-hidden="true" />
      <header className="xt-head">
        <div>
          <p className="xt-eyebrow">Season’s greetings</p>
          <h2 id="xt-title">Our Christmas tree</h2>
        </div>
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
      </header>

      <div className={`xt-panel xt-panel-main${view !== "tree" ? " is-away" : ""}`} inert={view !== "tree"}>
        <div className="xt-stage">
          <figure className="xt-figure">
            <img className="xt-tree" src="/christmas/tree-with-gifts.png" alt="A decorated Christmas tree with presents beneath it" width="469" height="600" decoding="async" />
          </figure>
          <div className="xt-side">
            <div className="xt-wish">
              <ChristmasWishes />
            </div>
            <div className="xt-anime"><span className="xmas-tr-orn xmas-tile-left" aria-hidden="true" /><span className="xmas-tr-orn xmas-tile-right" aria-hidden="true" />
              <CollectionTile picks={picks} open={browse} onToggle={() => setBrowse((b) => !b)} />
              {browse && (
                <div className="xt-rail-wrap">
                  <button type="button" className="xt-ribbon xt-ribbon-left" aria-label="Scroll the anime left" onClick={() => scrollRail(-1)}>
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button type="button" className="xt-ribbon xt-ribbon-right" aria-label="Scroll the anime right" onClick={() => scrollRail(1)}>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                  <ul ref={railRef} className="xt-rail" aria-label="Christmas anime">
                    {picks.filter((pick) => pick.mal).map((pick) => (
                      <li key={pick.title}><PickCover pick={pick} cover={pick.cover} onOpen={onOpen} /></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className={`xt-panel xt-panel-admin${view === "admin" ? " is-open" : ""}`} inert={view !== "admin"}>
        <button type="button" className="xt-back" onClick={() => show("tree")}>
          <ArrowLeft size={14} aria-hidden="true" /> Back to the tree
        </button>
        {/* Keyed on the view, so leaving the admin panel locks it again. */}
        <ChristmasAdmin key={view === "admin" ? "open" : "closed"} />
      </div>
    </section>
  );
}
