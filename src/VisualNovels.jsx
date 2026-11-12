import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Users, BookOpen, ArrowUpRight, Smartphone, Star, Shuffle,
} from "lucide-react";
import { VISUAL_NOVELS, walkthroughEmbed } from "./visual-novels.js";
import "./visual-novels.css";

// Two screens, both built on the reference's composition:
//   browse — the cover art full-bleed behind, one huge lit diamond, the rest fanned to its
//            right, a "Featured" diamond at the left, the red Select diamond at the corner,
//            the title top-right and the story count bottom-left like a score.
//   watch  — the walkthrough, and a way to share it in Watch2Gether. Nothing else.

const AUTOCYCLE_MS = 7000;

// Positions are percentages of the whole stage, so the composition keeps the same shape at
// any window size. Slot 0 is the big lit diamond.
const SLOTS = [
  { x: "36%", y: "51%" },
  { x: "52%", y: "26%" },
  { x: "66%", y: "32%" },
  { x: "54%", y: "41%" },
  { x: "70%", y: "48%" },
  { x: "58%", y: "63%" },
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

  const shuffle = useCallback(() => {
    setPicked(true);
    setActive((i) => {
      let next = i;
      while (next === i) next = Math.floor(Math.random() * VISUAL_NOVELS.length);
      return next;
    });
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
  const motes = useMemo(() => Array.from({ length: 10 }, (_, i) => ({
    left: `${(i * 41) % 100}%`,
    top: `${(i * 57) % 100}%`,
    size: 2 + ((i * 5) % 4),
    delay: `${-((i * 1.9) % 16).toFixed(2)}s`,
    duration: `${15 + ((i * 11) % 9)}s`,
  })), []);

  // Slot 0 belongs to whichever cover is lit; the rest keep their order.
  const slotFor = (index) => {
    const order = [active, ...VISUAL_NOVELS.map((_, i) => i).filter((i) => i !== active)];
    return SLOTS[order.indexOf(index)];
  };

  const shown = screen === "watch" ? opened : novel;
  const lit = screen === "watch" ? openIndex : active;

  return (
    <div className="vn-shell" role="region" aria-label="Visual Novels">
      <div className="vn-world" aria-hidden="true" />
      {VISUAL_NOVELS.map((n, i) => (
        <div
          key={n.id}
          className={`vn-bg${i === lit ? " is-active" : ""}`}
          style={{ backgroundImage: `url("${n.cover}")`, "--tint": n.tint }}
          aria-hidden="true"
        />
      ))}
      <div className="vn-scrim" aria-hidden="true" />
      <div className="vn-motes" aria-hidden="true">
        {motes.map((m, i) => (
          <span key={i} className="vn-mote" style={{
            left: m.left, top: m.top, width: m.size, height: m.size,
            animationDelay: m.delay, animationDuration: m.duration,
          }} />
        ))}
      </div>

      {/* The stage is built for a landscape frame — phones get asked to turn. */}
      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>Visual Novels opens in landscape.</p>
      </div>

      <header className="vn-bar">
        <button type="button" className="vn-round" onClick={back} aria-label={screen === "watch" ? "Back to the covers" : "Back to Crystal Tears"}>
          {screen === "watch" ? <ChevronLeft size={18} /> : <X size={18} />}
        </button>
        <div className="vn-brand">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal<span>Tears</span></span>
          <i aria-hidden="true" />
          <BookOpen size={13} />
          <em>Visual Novels</em>
        </div>
        {screen === "browse" && (
          <div className="vn-bar-right">
            <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous cover">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next cover">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </header>

      {/* ---------------------------------------------------------------- browse */}
      {screen === "browse" && (
        <div className="vn-stage">
          <div className="vn-head">
            <h1>{novel.title}</h1>
            <p>{novel.developer}<span>·</span>{novel.year}</p>
          </div>

          <div className="vn-score">
            <span>Story</span>
            <b>{String(active + 1).padStart(2, "0")}</b>
            <small>/ {String(VISUAL_NOVELS.length).padStart(2, "0")}</small>
          </div>

          <button type="button" className="vn-diamond vn-featured" onClick={() => open(active)} aria-label={`Open ${novel.title}`}>
            <span className="vn-featured-inner">
              <Star size={20} fill="currentColor" />
              <b>Featured</b>
            </span>
          </button>

          <button type="button" className="vn-diamond vn-shuffle" onClick={shuffle} aria-label="Shuffle the lit cover">
            <span className="vn-ghost-inner"><Shuffle size={18} /></span>
          </button>

          {VISUAL_NOVELS.map((n, i) => {
            const slot = slotFor(i);
            const hero = i === active;
            return (
              <button
                key={n.id}
                type="button"
                className={`vn-diamond${hero ? " is-hero" : ""}`}
                style={{ "--x": slot.x, "--y": slot.y, "--tint": n.tint }}
                onMouseEnter={() => { setPicked(true); setActive(i); }}
                onFocus={() => setActive(i)}
                onClick={() => open(i)}
                aria-label={`Open ${n.title}`}
              >
                <span className="vn-diamond-inner">
                  <img src={n.cover} alt="" loading="lazy" decoding="async" />
                  <span className="vn-diamond-gloss" />
                  <span className="vn-num">{String(i + 1).padStart(2, "0")}</span>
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
            <span className="vn-select-inner">Select</span>
          </button>
        </div>
      )}

      {/* ---------------------------------------------------------------- watch */}
      {screen === "watch" && (
        <div className="vn-screen vn-watch">
          <div className="vn-watch-head">
            <h2>{shown.title}</h2>
            <p>{shown.developer} · {shown.year}</p>
          </div>
          <div className="vn-watch-panel">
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
