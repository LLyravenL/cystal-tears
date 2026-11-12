import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Play, Users, BookOpen, ArrowUpRight, Smartphone,
} from "lucide-react";
import { VISUAL_NOVELS, walkthroughEmbed } from "./visual-novels.js";
import "./visual-novels.css";

// Two screens:
//   browse — every cover as a diamond in the reference's lattice: one large and lit,
//            the others fanned around it, and the red SELECT diamond at the corner.
//            Hovering a tile lights it; clicking one opens that story.
//   watch  — the walkthrough, and a way to share it in Watch2Gether. Nothing else.

const AUTOCYCLE_MS = 7000;

// Slot 0 is the big lit diamond; the rest fan out to the right of it. Percentages are of
// the cluster box, sizes are px at scale 1.
const SLOTS = [
  { x: "33%", y: "50%", d: 44 },
  { x: "68%", y: "18%", d: 16 },
  { x: "86%", y: "34%", d: 15 },
  { x: "66%", y: "45%", d: 13 },
  { x: "87%", y: "57%", d: 16 },
  { x: "69%", y: "73%", d: 15 },
];

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("browse"); // browse | watch
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState(false);
  const [openIndex, setOpenIndex] = useState(0);

  const novel = VISUAL_NOVELS[active];
  const opened = VISUAL_NOVELS[openIndex];

  // The lit diamond drifts through the six until someone takes over.
  useEffect(() => {
    if (picked || screen !== "browse") return undefined;
    const timer = setInterval(() => setActive((i) => (i + 1) % VISUAL_NOVELS.length), AUTOCYCLE_MS);
    return () => clearInterval(timer);
  }, [picked, screen]);

  const open = useCallback((index) => {
    setPicked(true);
    setActive(index);
    setOpenIndex(index);
    setScreen("watch");
  }, []);

  const step = useCallback((delta) => {
    setPicked(true);
    setActive((i) => (i + delta + VISUAL_NOVELS.length) % VISUAL_NOVELS.length);
  }, []);

  const back = useCallback(() => {
    if (screen === "watch") setScreen("browse");
    else onClose();
  }, [screen, onClose]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") back();
      else if (screen === "browse" && e.key === "ArrowRight") step(1);
      else if (screen === "browse" && e.key === "ArrowLeft") step(-1);
      else if (screen === "browse" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        open(active);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, screen, step, open, active]);

  // Slow, sparse light — generated once so it never reshuffles on a render.
  const motes = useMemo(() => Array.from({ length: 12 }, (_, i) => ({
    left: `${(i * 41) % 100}%`,
    top: `${(i * 57) % 100}%`,
    size: 3 + ((i * 5) % 5),
    delay: `${-((i * 1.9) % 16).toFixed(2)}s`,
    duration: `${15 + ((i * 11) % 9)}s`,
  })), []);

  // Slot 0 belongs to whichever cover is lit; the rest keep their order.
  const slotFor = (index) => {
    const order = [active, ...VISUAL_NOVELS.map((_, i) => i).filter((i) => i !== active)];
    return SLOTS[order.indexOf(index)];
  };

  const shown = screen === "watch" ? opened : novel;

  return (
    <div className="vn-shell" role="region" aria-label="Visual Novels">
      <div className="vn-world" aria-hidden="true" />
      {VISUAL_NOVELS.map((n, i) => (
        <div
          key={n.id}
          className={`vn-bg${i === (screen === "watch" ? openIndex : active) ? " is-active" : ""}`}
          style={{ backgroundImage: `url("${n.cover}")` }}
          aria-hidden="true"
        />
      ))}
      <div className="vn-scrim" aria-hidden="true" />
      {/* The stage is built for a landscape frame — phones get asked to turn. */}
      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>Visual Novels opens in landscape.</p>
      </div>

      <div className="vn-motes" aria-hidden="true">
        {motes.map((m, i) => (
          <span key={i} className="vn-mote" style={{
            left: m.left, top: m.top, width: m.size, height: m.size,
            animationDelay: m.delay, animationDuration: m.duration,
          }} />
        ))}
      </div>

      <header className="vn-bar">
        <button type="button" className="vn-round vn-glass" onClick={back} aria-label={screen === "watch" ? "Back to the covers" : "Back to Crystal Tears"}>
          {screen === "watch" ? <ChevronLeft size={18} /> : <X size={17} />}
        </button>
        <div className="vn-brand vn-glass">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal<span>Tears</span></span>
          <i aria-hidden="true" />
          <BookOpen size={13} />
          <em>Visual Novels</em>
        </div>
        {screen === "browse" && (
          <div className="vn-bar-right">
            <button type="button" className="vn-round vn-glass" onClick={() => step(-1)} aria-label="Previous cover">
              <ChevronLeft size={17} />
            </button>
            <button type="button" className="vn-round vn-glass" onClick={() => step(1)} aria-label="Next cover">
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </header>

      {/* ---------------------------------------------------------------- browse */}
      {screen === "browse" && (
        <div className="vn-stage">
          <div
            className="vn-cluster"
            role="group"
            aria-label="Visual novel covers"
            onMouseEnter={() => setPicked(true)}
          >
            {VISUAL_NOVELS.map((n, i) => {
              const slot = slotFor(i);
              const hero = i === active;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`vn-diamond${hero ? " is-hero" : ""}`}
                  style={{ "--tint": n.tint, "--s": hero ? SLOTS[0].d : slot.d, "--x": slot.x, "--y": slot.y }}
                  onMouseEnter={() => { setPicked(true); setActive(i); }}
                  onFocus={() => setActive(i)}
                  onClick={() => open(i)}
                  aria-label={`Open ${n.title}`}
                >
                  <span className="vn-diamond-inner">
                    <img src={n.cover} alt="" loading="lazy" decoding="async" />
                    <span className="vn-diamond-gloss" />
                    <span className="vn-diamond-label">{n.title}</span>
                  </span>
                </button>
              );
            })}

            {/* The reference's red diamond, in the site's own red-rose. */}
            <button
              type="button"
              className="vn-diamond vn-select"
              onClick={() => open(active)}
              aria-label={`Watch the ${novel.title} walkthrough`}
            >
              <span className="vn-select-inner">
                <Play size={18} fill="currentColor" />
                <b>SELECT</b>
              </span>
            </button>
          </div>

          <div className="vn-info vn-glass">
            <span className="vn-eyebrow">{novel.developer} · {novel.year}</span>
            <h1>{novel.title}</h1>
            <div className="vn-info-row">
              <span className="vn-count">
                <b>{String(active + 1).padStart(2, "0")}</b>
                <small>/ {String(VISUAL_NOVELS.length).padStart(2, "0")}</small>
              </span>
              <span className="vn-info-note">Tap a cover to open it</span>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------- watch */}
      {screen === "watch" && (
        <div className="vn-screen vn-watch">
          <div className="vn-watch-head">
            <h2>{shown.title}</h2>
          </div>
          <div className="vn-watch-panel vn-glass">
            <div className="vn-player-frame">
              <iframe
                key={shown.id}
                src={walkthroughEmbed(shown)}
                title={`${shown.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                loading="lazy"
              />
            </div>
            <div className="vn-watch-actions">
              <button type="button" className="vn-ct-primary" onClick={() => onWatchTogether?.(shown.firstVideoId)}>
                <Users size={16} /> Watch2Gether
              </button>
              <a className="vn-watch-link" href={`https://www.youtube.com/watch?v=${shown.firstVideoId}&list=${shown.playlistId}`} target="_blank" rel="noreferrer">
                Playlist <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
