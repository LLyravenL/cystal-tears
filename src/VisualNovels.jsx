import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Play, Users, BookOpen, ArrowUpRight,
} from "lucide-react";
import { VISUAL_NOVELS, SHORT_TITLES, walkthroughEmbed } from "./visual-novels.js";
import "./visual-novels.css";

// Two screens, built around the diamond lattice from the reference:
//   stage — the six stories as diamonds, one of them large and lit, with the red SELECT
//           diamond at the corner. Tapping a story leaves it alone on the stage.
//   watch — the walkthrough, and a way to share it in Watch2Gether. Nothing else.

const AUTOCYCLE_MS = 6500;

// Slot 0 is the big lit diamond; the rest fan out to the right of it. Positions are
// percentages of the cluster box and the sizes are in px at scale 1.
const SLOTS = [
  { x: "27%", y: "47%", d: 296 },
  { x: "65%", y: "14%", d: 132 },
  { x: "85%", y: "29%", d: 132 },
  { x: "64%", y: "44%", d: 112 },
  { x: "85%", y: "57%", d: 132 },
  { x: "66%", y: "73%", d: 112 },
];

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("stage"); // stage | watch
  const [active, setActive] = useState(0);
  const [solo, setSolo] = useState(false);
  const [picked, setPicked] = useState(false);
  const stageRef = useRef(null);

  const novel = VISUAL_NOVELS[active];

  // The lit diamond drifts through the six until someone takes over.
  useEffect(() => {
    if (picked || screen !== "stage" || solo) return undefined;
    const timer = setInterval(() => setActive((i) => (i + 1) % VISUAL_NOVELS.length), AUTOCYCLE_MS);
    return () => clearInterval(timer);
  }, [picked, screen, solo]);

  const choose = useCallback((index) => {
    setPicked(true);
    setActive(index);
    setSolo(true);
  }, []);

  const step = useCallback((delta) => {
    setPicked(true);
    setActive((i) => (i + delta + VISUAL_NOVELS.length) % VISUAL_NOVELS.length);
  }, []);

  const back = useCallback(() => {
    if (screen === "watch") setScreen("stage");
    else if (solo) setSolo(false);
    else onClose();
  }, [screen, solo, onClose]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") back();
      else if (screen === "stage" && e.key === "ArrowRight") step(1);
      else if (screen === "stage" && e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, screen, step]);

  // Slow, sparse light — generated once so it never reshuffles on a render.
  const motes = useMemo(() => Array.from({ length: 12 }, (_, i) => ({
    left: `${(i * 41) % 100}%`,
    top: `${(i * 57) % 100}%`,
    size: 3 + ((i * 5) % 5),
    delay: `${-((i * 1.9) % 16).toFixed(2)}s`,
    duration: `${15 + ((i * 11) % 9)}s`,
  })), []);

  // Slot 0 belongs to whichever story is lit; the others keep their order.
  const slotFor = (index) => {
    const order = [active, ...VISUAL_NOVELS.map((_, i) => i).filter((i) => i !== active)];
    return SLOTS[order.indexOf(index)];
  };

  return (
    <div className="vn-shell" role="region" aria-label="Visual Novels">
      <div className="vn-world" aria-hidden="true" />
      {VISUAL_NOVELS.map((n, i) => (
        <div
          key={n.id}
          className={`vn-bg${i === active ? " is-active" : ""}${solo ? " is-solo" : ""}`}
          style={{ backgroundImage: `url("${n.cover}")` }}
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

      <header className="vn-bar">
        <button type="button" className="vn-round vn-glass" onClick={back} aria-label={screen === "watch" ? "Back to the stories" : solo ? "Back to all stories" : "Back to Crystal Tears"}>
          {screen === "stage" && !solo ? <X size={17} /> : <ChevronLeft size={18} />}
        </button>
        <div className="vn-brand vn-glass">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal<span>Tears</span></span>
          <i aria-hidden="true" />
          <BookOpen size={13} />
          <em>Visual Novels</em>
        </div>
      </header>

      {/* ---------------------------------------------------------------- stage */}
      {screen === "stage" && (
        <div
          className={`vn-stage${solo ? " is-solo" : ""}`}
          ref={stageRef}
          onClick={(e) => { if (!e.target.closest(".vn-diamond")) setSolo(false); }}
        >
          <div className="vn-cluster" role="group" aria-label="Choose a story">
            {VISUAL_NOVELS.map((n, i) => {
              const slot = slotFor(i);
              const hero = i === active;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`vn-diamond${hero ? " is-hero" : ""}${solo && !hero ? " is-gone" : ""}`}
                  style={{ "--tint": n.tint, "--s": hero ? SLOTS[0].d : slot.d, "--x": slot.x, "--y": slot.y }}
                  onClick={(e) => { e.stopPropagation(); if (solo && hero) return; choose(i); }}
                  aria-label={`${n.title} — open`}
                  aria-pressed={hero}
                  tabIndex={solo && !hero ? -1 : 0}
                >
                  <span className="vn-diamond-inner">
                    <img src={hero ? n.cover : n.card} alt="" loading="lazy" decoding="async" />
                    <span className="vn-diamond-gloss" />
                    <span className="vn-diamond-label">{SHORT_TITLES[n.id] || n.title}</span>
                  </span>
                </button>
              );
            })}

            {/* The reference's red diamond, in the site's own red-rose. */}
            <button
              type="button"
              className="vn-diamond vn-select"
              onClick={(e) => { e.stopPropagation(); setScreen("watch"); }}
              aria-label={`Watch the ${novel.title} walkthrough`}
            >
              <span className="vn-select-inner">
                <Play size={solo ? 20 : 16} fill="currentColor" />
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
              <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous story">
                <ChevronLeft size={17} />
              </button>
              <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next story">
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------- watch */}
      {screen === "watch" && (
        <div className="vn-screen vn-watch">
          <div className="vn-watch-head">
            <h2>{novel.title}</h2>
          </div>
          <div className="vn-watch-panel vn-glass">
            <div className="vn-player-frame">
              <iframe
                key={novel.id}
                src={walkthroughEmbed(novel)}
                title={`${novel.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                loading="lazy"
              />
            </div>
            <div className="vn-watch-actions">
              <button type="button" className="vn-ct-primary" onClick={() => onWatchTogether?.(novel.firstVideoId)}>
                <Users size={16} /> Watch2Gether
              </button>
              <a className="vn-watch-link" href={`https://www.youtube.com/watch?v=${novel.firstVideoId}&list=${novel.playlistId}`} target="_blank" rel="noreferrer">
                Playlist <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
