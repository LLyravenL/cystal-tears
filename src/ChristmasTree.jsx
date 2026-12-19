import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { fetchJikan } from "./catalogue.js";
import ChristmasWishes from "./ChristmasWishes.jsx";
import ChristmasAdmin from "./ChristmasAdmin.jsx";
import "./christmas-tree.css";

// The top 18 Christmas anime (TV, movie or OVA) with a Christmas arc, episode, special or film.
// Each MAL ID was checked on its MyAnimeList page. A card with a local cover uses it; the others load through the catalogue.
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
];

// Loads every cover once, so the fan tile and the row share the same pictures.
function useCovers() {
  const [covers, setCovers] = useState(() => Object.fromEntries(CHRISTMAS_PICKS.map((p) => [p.mal, p.cover || ""])));
  useEffect(() => {
    let cancel = false;
    CHRISTMAS_PICKS.filter((p) => !p.cover).forEach((p) => {
      fetchJikan(`anime/${p.mal}/full`)
        .then((d) => {
          const url = d?.data?.images?.jpg?.large_image_url || d?.data?.images?.jpg?.image_url || "";
          if (!cancel && url) setCovers((c) => ({ ...c, [p.mal]: url }));
        })
        .catch(() => {});
    });
    return () => { cancel = true; };
  }, []);
  return covers;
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
// Decoration pinned to the tile: a stocking whose ornament is picked at random each time the section opens.
const SOCK_FILLS = [["snowflake", "png"], ["holly", "png"], ["bell", "png"], ["bauble", "png"], ["star", "svg"]];
function CollectionTile({ covers, open, onToggle }) {
  const fan = [CHRISTMAS_PICKS[2], CHRISTMAS_PICKS[1], CHRISTMAS_PICKS[0]];
  const [[fillName, fillExt]] = useState(() => [SOCK_FILLS[Math.floor(Math.random() * SOCK_FILLS.length)]]);
  return (
    <button type="button" className="xt-collection" aria-expanded={open} onClick={onToggle}>
      <span className="xt-sock" aria-hidden="true">
        <img className="xt-sock-base" src="/christmas/deco/stocking.png" alt="" decoding="async" />
        <img className="xt-sock-fill" src={`/christmas/deco/${fillName}.${fillExt}`} alt="" decoding="async" />
      </span>
      <span className="xt-fan" aria-hidden="true">
        {fan.map((pick, i) => (
          <span key={pick.mal} className={`xt-fan-card xt-fan-${i}`}>
            {covers[pick.mal] ? <img src={covers[pick.mal]} alt="" loading="lazy" decoding="async" /> : null}
          </span>
        ))}
      </span>
      <span className="xt-col-text">
        <strong>Christmas anime picks</strong>
        <small>{CHRISTMAS_PICKS.length} titles · tap to {open ? "close" : "browse"}</small>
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
  const covers = useCovers();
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
    <section className="xt-section glass" aria-labelledby="xt-title">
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
            <div className="xt-anime">
              <CollectionTile covers={covers} open={browse} onToggle={() => setBrowse((b) => !b)} />
              {browse && (
                <div className="xt-rail-wrap">
                  <button type="button" className="xt-ribbon xt-ribbon-left" aria-label="Scroll the anime left" onClick={() => scrollRail(-1)}>
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button type="button" className="xt-ribbon xt-ribbon-right" aria-label="Scroll the anime right" onClick={() => scrollRail(1)}>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                  <ul ref={railRef} className="xt-rail" aria-label="Christmas anime">
                    {CHRISTMAS_PICKS.map((pick) => (
                      <li key={pick.mal}><PickCover pick={pick} cover={covers[pick.mal]} onOpen={onOpen} /></li>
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
