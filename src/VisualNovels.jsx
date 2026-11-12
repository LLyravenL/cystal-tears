import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, ArrowUpRight, ArrowRight, Play,
  BookOpen, Users, Compass, Sparkles,
} from "lucide-react";
import { VISUAL_NOVELS, SHORT_TITLES, walkthroughEmbed } from "./visual-novels.js";
import "./visual-novels.css";

// Three light glass screens, all inside the site's own world:
//   stage  — the diamond motion-graphic, cover art behind frosted glass
//   browse — a quiet glass shelf of the six stories
//   watch  — just the player, and a way to share it in Watch2Gether

const AUTOCYCLE_MS = 6500;

// Where each diamond sits inside the cluster (percent of the cluster box).
const DIAMOND_POS = [
  { x: "24%", y: "20%", d: 96 },
  { x: "57%", y: "25%", d: 86 },
  { x: "16%", y: "50%", d: 86 },
  { x: "44%", y: "55%", d: 104 },
  { x: "27%", y: "80%", d: 86 },
  { x: "62%", y: "77%", d: 96 },
];

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("stage"); // stage | browse | watch
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState(false);
  const [tapped, setTapped] = useState(-1);
  const tapTimer = useRef(null);

  const novel = VISUAL_NOVELS[active];

  // Before a visitor picks anything, the stage quietly turns over on its own.
  useEffect(() => {
    if (picked || screen !== "stage") return undefined;
    const timer = setInterval(() => setActive((i) => (i + 1) % VISUAL_NOVELS.length), AUTOCYCLE_MS);
    return () => clearInterval(timer);
  }, [picked, screen]);

  const pick = useCallback((index) => {
    setPicked(true);
    setTapped(index);
    window.clearTimeout(tapTimer.current);
    tapTimer.current = window.setTimeout(() => {
      setActive(index);
      setTapped(-1);
    }, 280);
  }, []);

  const step = useCallback((delta) => {
    setPicked(true);
    setActive((i) => (i + delta + VISUAL_NOVELS.length) % VISUAL_NOVELS.length);
  }, []);

  const openBrowse = useCallback(() => {
    setPicked(true);
    setScreen("browse");
  }, []);

  const openWatch = useCallback((index) => {
    setActive(index);
    setPicked(true);
    setScreen("watch");
  }, []);

  const back = useCallback(() => {
    if (screen === "watch") setScreen("browse");
    else if (screen === "browse") setScreen("stage");
    else onClose();
  }, [screen, onClose]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") back();
      else if (screen === "stage" && e.key === "ArrowRight") step(1);
      else if (screen === "stage" && e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, screen, step]);

  useEffect(() => () => window.clearTimeout(tapTimer.current), []);

  // Slow drifting light, generated once so it never reshuffles on a render.
  const motes = useMemo(() => Array.from({ length: 18 }, (_, i) => ({
    left: `${(i * 37.7) % 100}%`,
    top: `${(i * 53.3) % 100}%`,
    size: 3 + ((i * 7) % 5),
    delay: `${-((i * 1.37) % 14).toFixed(2)}s`,
    duration: `${13 + ((i * 13) % 9)}s`,
  })), []);

  const share = () => {
    if (onWatchTogether) onWatchTogether(novel.firstVideoId);
  };

  return (
    <div className="vn-shell" role="region" aria-label="Visual Novels">
      {/* The site's own world, then the active cover art, then frosted glass. */}
      <div className="vn-world" aria-hidden="true" />
      {VISUAL_NOVELS.map((n, i) => (
        <div
          key={n.id}
          className={`vn-bg${i === active ? " is-active" : ""}`}
          style={{ backgroundImage: `url("${n.cover}")` }}
          aria-hidden="true"
        />
      ))}
      <div className="vn-frost" aria-hidden="true" />
      <div className="vn-motes" aria-hidden="true">
        {motes.map((m, i) => (
          <span key={i} className="vn-mote" style={{
            left: m.left, top: m.top, width: m.size, height: m.size,
            animationDelay: m.delay, animationDuration: m.duration,
          }} />
        ))}
      </div>

      {/* Shared glass bar. */}
      <header className="vn-bar vn-glass">
        <button type="button" className="vn-round" onClick={back} aria-label={screen === "stage" ? "Back to Crystal Tears" : "Go back"}>
          {screen === "stage" ? <X size={17} /> : <ChevronLeft size={18} />}
        </button>
        <div className="vn-brand">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal<span>Tears</span></span>
        </div>
        <div className="vn-bar-divider" aria-hidden="true" />
        <span className="vn-bar-label"><BookOpen size={14} /> Visual Novels</span>
        {screen === "stage" && (
          <button type="button" className="vn-browse-pill" onClick={openBrowse}>
            <Compass size={15} /> Browse all <ArrowRight size={14} />
          </button>
        )}
      </header>

      {/* ---------------------------------------------------------------- stage */}
      {screen === "stage" && (
        <div className="vn-stage" key={novel.id}>
          <div className="vn-title-block">
            <p className="vn-eyebrow"><Sparkles size={12} /> {novel.developer} · {novel.year}</p>
            <h1>{novel.title}</h1>
            <p className="vn-stage-note">A little escape, one story at a time.</p>

            <div className="vn-row">
              <div className="vn-stepper">
                <button type="button" className="vn-round vn-glass" onClick={() => step(-1)} aria-label="Previous story">
                  <ChevronLeft size={18} />
                </button>
                <button type="button" className="vn-round vn-glass" onClick={() => step(1)} aria-label="Next story">
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="vn-track vn-glass" aria-hidden="true">
                <strong>{String(active + 1).padStart(2, "0")}</strong>
                <small>/ {String(VISUAL_NOVELS.length).padStart(2, "0")}</small>
              </div>
            </div>

            <p className="vn-hint">Tap a diamond to turn the stage</p>
          </div>

          <div className="vn-cluster" role="group" aria-label="Choose a story">
            <div className="vn-ring" aria-hidden="true" />
            {VISUAL_NOVELS.map((n, i) => (
              <button
                key={n.id}
                type="button"
                className={`vn-diamond${i === active ? " is-active" : ""}${tapped === i ? " is-tapped" : ""}`}
                style={{ "--tint": n.tint, "--s": DIAMOND_POS[i].d, "--x": DIAMOND_POS[i].x, "--y": DIAMOND_POS[i].y }}
                onClick={() => pick(i)}
                aria-label={`${n.title} — show on stage`}
                aria-pressed={i === active}
              >
                <span className="vn-diamond-inner">
                  <img src={n.card} alt="" loading="lazy" decoding="async" />
                  <span className="vn-diamond-shade" />
                  <span className="vn-diamond-label">{SHORT_TITLES[n.id] || n.title}</span>
                </span>
              </button>
            ))}
            {/* The old red GO is now plain glass: it opens the shelf, it is not the loudest thing here. */}
            <button type="button" className="vn-diamond vn-enter" onClick={openBrowse} aria-label="Browse visual novels">
              <span className="vn-diamond-inner vn-enter-inner">
                <span className="vn-enter-disc"><ArrowUpRight size={19} /></span>
                <span className="vn-enter-label">Browse</span>
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------- browse */}
      {screen === "browse" && (
        <div className="vn-screen vn-browse">
          <div className="vn-screen-head">
            <span className="vn-eyebrow">VISUAL NOVELS · {VISUAL_NOVELS.length} STORIES</span>
            <h2>Browse<span>.</span></h2>
            <p>Pick a story, then settle in for the long way through.</p>
          </div>
          <div className="vn-grid">
            {VISUAL_NOVELS.map((n, i) => (
              <button
                type="button"
                key={n.id}
                className={`vn-card vn-glass${i === active ? " is-current" : ""}`}
                style={{ "--tint": n.tint }}
                onClick={() => openWatch(i)}
                aria-label={`Watch the ${n.title} walkthrough`}
              >
                <span className="vn-card-art">
                  <img src={n.card} alt="" loading="lazy" decoding="async" />
                </span>
                <span className="vn-card-foot">
                  <span>
                    <strong>{n.title}</strong>
                    <small>{n.developer} · {n.year}</small>
                  </span>
                  <span className="vn-card-go"><Play size={14} fill="currentColor" /></span>
                </span>
              </button>
            ))}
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
              <button type="button" className="vn-ct-primary" onClick={share}>
                <Users size={16} /> Watch2Gether
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
