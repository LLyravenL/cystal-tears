import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Play, ArrowUpRight, ChevronLeft, ChevronRight, BookOpen, Sparkles } from "lucide-react";
import { VISUAL_NOVELS, walkthroughEmbed, walkthroughUrl, extraUrl } from "./visual-novels.js";
import "./visual-novels.css";

// The diamond stage: cover art fills the screen, six diamonds sit in a cluster
// like a rhythm game, and tapping one spins it a full turn while the stage
// turns over to that story. GO opens the walkthrough room.

const AUTOCYCLE_MS = 5200;

// Where each diamond sits inside the cluster (percent of the cluster box).
const DIAMOND_POS = [
  { x: "13%", y: "19%", d: 104 },
  { x: "35%", y: "11%", d: 88 },
  { x: "10%", y: "45%", d: 88 },
  { x: "32%", y: "38%", d: 104 },
  { x: "12%", y: "72%", d: 88 },
  { x: "34%", y: "68%", d: 104 },
];

const SHORT = {
  air: "AIR",
  clannad: "CLANNAD",
  kanon: "Kanon",
  "little-busters": "Little Busters!",
  higurashi: "Higurashi",
  "corpse-party": "Corpse Party",
};

export default function VisualNovels({ onClose }) {
  const [active, setActive] = useState(0);
  const [spinning, setSpinning] = useState(-1);
  const [picked, setPicked] = useState(false);
  const [detail, setDetail] = useState(false);
  const spinTimer = useRef(null);
  const rootRef = useRef(null);

  const novel = VISUAL_NOVELS[active];

  // Until the visitor picks a diamond, the stage slowly turns over on its own.
  useEffect(() => {
    if (picked || detail) return undefined;
    const timer = setInterval(() => setActive((i) => (i + 1) % VISUAL_NOVELS.length), AUTOCYCLE_MS);
    return () => clearInterval(timer);
  }, [picked, detail]);

  const pick = useCallback((index) => {
    // Every tap spins — even tapping the title already on stage — then the
    // backdrop turns over to that story once the rotation has finished.
    setPicked(true);
    setSpinning(index);
    window.clearTimeout(spinTimer.current);
    spinTimer.current = window.setTimeout(() => {
      setActive(index);
      setSpinning(-1);
    }, 620);
  }, []);

  const step = useCallback((delta) => {
    setPicked(true);
    setActive((i) => (i + delta + VISUAL_NOVELS.length) % VISUAL_NOVELS.length);
  }, []);

  // Escape closes the walkthrough room first, then the section. Arrows turn the stage.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (detail) setDetail(false);
        else onClose();
      } else if (!detail && e.key === "ArrowRight") step(1);
      else if (!detail && e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose, step]);

  useEffect(() => () => window.clearTimeout(spinTimer.current), []);

  // Floating motes, generated once so they do not reshuffle on every render.
  const motes = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    left: `${(i * 37.7) % 100}%`,
    top: `${(i * 53.3) % 100}%`,
    size: 3 + ((i * 7) % 6),
    delay: `${-((i * 1.37) % 14).toFixed(2)}s`,
    duration: `${9 + ((i * 13) % 10)}s`,
    hue: i % 3,
  })), []);

  const walkthrough = novel.walkthrough;

  return (
    <div className="vn-stage" ref={rootRef} role="region" aria-label="Visual Novels">
      {/* Cover art backdrops — every story is on stage, only the active one is lit. */}
      {VISUAL_NOVELS.map((n, i) => (
        <div
          key={n.id}
          className={`vn-bg${i === active ? " is-active" : ""}`}
          style={{ backgroundImage: `url("${n.cover}")`, "--accent": n.accent }}
          aria-hidden="true"
        />
      ))}
      <div className="vn-veil" aria-hidden="true" />
      <div className="vn-grain" aria-hidden="true" />

      {/* Drifting motes of light. */}
      <div className="vn-motes" aria-hidden="true">
        {motes.map((m, i) => (
          <span
            key={i}
            className={`vn-mote hue-${m.hue}`}
            style={{
              left: m.left, top: m.top, width: m.size, height: m.size,
              animationDelay: m.delay, animationDuration: m.duration,
            }}
          />
        ))}
      </div>

      {/* Top bar. */}
      <header className="vn-topbar">
        <button type="button" className="vn-close" onClick={onClose} aria-label="Back to Crystal Tears">
          <X size={20} />
        </button>
        <div className="vn-brand">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal <strong>Tears</strong></span>
        </div>
        <div className="vn-topbar-label">
          <BookOpen size={15} />
          <span>Visual Novels</span>
        </div>
      </header>

      {/* The title in the middle of the stage, VOEZ-style. */}
      <div className="vn-title-block" key={novel.id} style={{ "--accent": novel.accent }}>
        <p className="vn-kicker">
          <Sparkles size={13} />
          <span>{novel.developer} · {novel.year}</span>
        </p>
        <h1 className="vn-title">{novel.title}</h1>
        <p className="vn-tagline">{novel.tagline}</p>
        <p className="vn-jp">{novel.jp}</p>
      </div>

      {/* Track counter, bottom-left. */}
      <div className="vn-track" aria-hidden="true">
        <span className="vn-track-label">Track</span>
        <span className="vn-track-number">{String(active + 1).padStart(2, "0")}<small> / {String(VISUAL_NOVELS.length).padStart(2, "0")}</small></span>
      </div>

      {/* Prev / next arrows. */}
      <button type="button" className="vn-arrow vn-arrow-prev" onClick={() => step(-1)} aria-label="Previous visual novel">
        <ChevronLeft size={26} />
      </button>
      <button type="button" className="vn-arrow vn-arrow-next" onClick={() => step(1)} aria-label="Next visual novel">
        <ChevronRight size={26} />
      </button>

      {/* The diamond cluster. */}
      <div className="vn-cluster" role="group" aria-label="Choose a visual novel">
        <div className="vn-ring" aria-hidden="true" />
        {VISUAL_NOVELS.map((n, i) => (
          <button
            key={n.id}
            type="button"
            className={`vn-diamond${i === active ? " is-active" : ""}${spinning === i ? " is-spinning" : ""}`}
            style={{ "--accent": n.accent, "--d": `${DIAMOND_POS[i].d}px`, "--x": DIAMOND_POS[i].x, "--y": DIAMOND_POS[i].y }}
            onClick={() => pick(i)}
            aria-label={`${n.title} — show on stage`}
            aria-pressed={i === active}
          >
            <span className="vn-diamond-inner">
              <img src={n.card} alt="" loading="lazy" decoding="async" />
              <span className="vn-diamond-shade" />
              <span className="vn-diamond-label">{SHORT[n.id] || n.title}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="vn-diamond vn-go"
          style={{ "--accent": novel.accent }}
          onClick={() => setDetail(true)}
          aria-label={`Watch the ${novel.title} walkthrough`}
        >
          <span className="vn-diamond-inner vn-go-inner">
            <Play size={30} fill="currentColor" />
            <span className="vn-go-label">GO</span>
          </span>
        </button>
      </div>

      <p className="vn-hint" aria-hidden="true">Tap a diamond to turn the stage · GO to watch the walkthrough</p>

      {/* Walkthrough room. */}
      <div className={`vn-sheet${detail ? " is-open" : ""}`} aria-hidden={!detail}>
        {detail && (
          <div className="vn-sheet-scroll">
            <div className="vn-sheet-bg" style={{ backgroundImage: `url("${novel.cover}")`, "--accent": novel.accent }} aria-hidden="true" />
            <div className="vn-sheet-veil" aria-hidden="true" />
            <div className="vn-sheet-inner">
              <button type="button" className="vn-sheet-close" onClick={() => setDetail(false)} aria-label="Close walkthrough">
                <X size={20} />
              </button>

              <div className="vn-sheet-head">
                <img className="vn-sheet-cover" src={novel.card} alt={`${novel.title} cover art`} />
                <div className="vn-sheet-meta">
                  <p className="vn-sheet-kicker">{novel.developer} · {novel.year}</p>
                  <h2>{novel.title}</h2>
                  <p className="vn-sheet-tagline">{novel.tagline}</p>
                  <p className="vn-sheet-routes">{novel.routes}</p>
                </div>
              </div>

              <p className="vn-sheet-synopsis">{novel.synopsis}</p>

              <div className="vn-player">
                <div className="vn-player-head">
                  <Play size={15} fill="currentColor" />
                  <span>{walkthrough.label}</span>
                  <span className="vn-player-channel">{walkthrough.channel}</span>
                </div>
                <div className="vn-player-frame">
                  <iframe
                    key={novel.id}
                    src={walkthroughEmbed(walkthrough)}
                    title={`${novel.title} — ${walkthrough.label}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
                <p className="vn-player-note">{walkthrough.note} · These stories cannot run in a browser, so the long way through is watched on YouTube.</p>
                <div className="vn-player-actions">
                  <a className="vn-btn vn-btn-primary" href={walkthroughUrl(walkthrough)} target="_blank" rel="noreferrer">
                    Watch full walkthrough <ArrowUpRight size={16} />
                  </a>
                  {walkthrough.extra && (
                    <a className="vn-btn" href={extraUrl(walkthrough.extra)} target="_blank" rel="noreferrer">
                      {walkthrough.extra.label} <ArrowUpRight size={16} />
                    </a>
                  )}
                </div>
              </div>

              <div className="vn-sheet-nav">
                <button type="button" className="vn-btn" onClick={() => step(-1)}>
                  <ChevronLeft size={16} /> Previous
                </button>
                <button type="button" className="vn-btn" onClick={() => step(1)}>
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
