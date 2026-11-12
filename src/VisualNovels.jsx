import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Users, ArrowUpRight, Smartphone, Play, Sparkles,
} from "lucide-react";
import { VISUAL_NOVELS, walkthroughEmbed } from "./visual-novels.js";
import "./visual-novels.css";

// Visual Novels — a contact sheet on a light table.
//
// Six prints are laid out on a glowing table, each at its own angle, each with a white
// print border and a red grease-pencil number. Pointing at a print straightens it and
// rings it in red pencil; picking one pulls the frame up like a still chosen for the
// screening, and the walkthrough plays on the page behind it.
//
// A contact sheet, not a grid: the angles, the overlapping edges and the pencil marks are
// what make it feel like something a person laid out.

// x / y are percentages of the stage, h is the print height in vh, r its resting angle.
const PRINTS = [
  { x: 46, y: 30, h: 34, r: -4 },
  { x: 72, y: 27.5, h: 27, r: 5 },
  { x: 88, y: 40, h: 23, r: -3 },
  { x: 40, y: 71, h: 33, r: 3 },
  { x: 61, y: 75, h: 27, r: -6 },
  { x: 82, y: 69, h: 24, r: 4 },
];

const PULL_MS = 720;

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("sheet"); // sheet | pulling | reading
  const [hot, setHot] = useState(0);
  const [held, setHeld] = useState(0);
  const timer = useRef(null);

  const showing = VISUAL_NOVELS[hot];
  const current = VISUAL_NOVELS[held];

  const pull = useCallback((index) => {
    setHeld(index);
    setHot(index);
    setScreen("pulling");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setScreen("reading"), PULL_MS);
  }, []);

  const putBack = useCallback(() => {
    setScreen("sheet");
    window.clearTimeout(timer.current);
  }, []);

  const back = useCallback(() => {
    if (screen === "sheet") onClose();
    else putBack();
  }, [screen, onClose, putBack]);

  const step = useCallback((d) => {
    setHot((i) => (i + d + VISUAL_NOVELS.length) % VISUAL_NOVELS.length);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") back();
      else if (screen === "sheet" && e.key === "ArrowRight") step(1);
      else if (screen === "sheet" && e.key === "ArrowLeft") step(-1);
      else if (screen === "sheet" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        pull(hot);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, screen, step, pull, hot]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className={`vn-room${screen === "sheet" ? "" : " is-dark"}`} role="region" aria-label="Visual Novels">
      <div className="vn-table" aria-hidden="true" />
      <div className="vn-glow" aria-hidden="true" />

      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>The Visual Novels table is laid out for landscape.</p>
      </div>

      <header className="vn-bar">
        <button type="button" className="vn-round" onClick={back} aria-label={screen === "sheet" ? "Back to Crystal Tears" : "Back to the table"}>
          {screen === "sheet" ? <X size={18} /> : <ChevronLeft size={18} />}
        </button>
        <div className="vn-brand">
          <img src="/site-icon.jpg" alt="" />
          <span>Crystal<span>Tears</span></span>
          <i aria-hidden="true" />
          <em>Visual Novels</em>
        </div>
        {screen === "sheet" && (
          <div className="vn-bar-right">
            <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous print">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next print">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </header>

      {/* ------------------------------------------------------------ the table */}
      {screen === "sheet" && (
        <div className="vn-sheet">
          <div className="vn-lede">
            <span className="vn-tag"><Sparkles size={11} /> Contact sheet · 06 prints</span>
            <h1>Visual<br />Novels</h1>
            <p className="vn-lede-note">
              Six stories, printed to the table. Point at a frame to read it; pull one to screen it.
            </p>
            <div className="vn-lede-pick" key={showing.id}>
              <span className="vn-lede-num">{String(hot + 1).padStart(2, "0")}</span>
              <div className="vn-lede-titles">
                <strong>{showing.title}</strong>
                <small>{showing.developer} · {showing.year}</small>
              </div>
              <button type="button" className="vn-play" onClick={() => pull(hot)} aria-label={`Screen ${showing.title}`}>
                <Play size={13} fill="currentColor" />
              </button>
            </div>
          </div>

          <div className="vn-prints">
            {VISUAL_NOVELS.map((n, i) => (
              <button
                key={n.id}
                type="button"
                className={`vn-print${i === hot ? " is-hot" : ""}`}
                style={{
                  "--x": `${PRINTS[i].x}%`,
                  "--y": `${PRINTS[i].y}%`,
                  "--h": `${PRINTS[i].h}vh`,
                  "--r": `${PRINTS[i].r}deg`,
                  "--cover": `url("${n.cover}")`,
                }}
                onMouseEnter={() => setHot(i)}
                onFocus={() => setHot(i)}
                onClick={() => pull(i)}
                aria-label={`Screen ${n.title}`}
              >
                <span className="vn-print-img" aria-hidden="true" />
                <span className="vn-print-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="vn-print-name" aria-hidden="true">{n.title}</span>
                <svg className="vn-pencil" viewBox="0 0 100 132" aria-hidden="true">
                  <ellipse cx="50" cy="66" rx="48" ry="63" pathLength="1" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------ pulled frame */}
      {(screen === "pulling" || screen === "reading") && (
        <div className={`vn-pull${screen === "reading" ? " is-done" : ""}`} aria-hidden="true">
          <div className="vn-pull-art" style={{ "--cover": `url("${current.cover}")` }} />
          <div className="vn-pull-flash" />
        </div>
      )}

      {screen === "reading" && (
        <div className="vn-view">
          <div className="vn-view-head">
            <span className="vn-tag"><Play size={10} fill="currentColor" /> Now screening</span>
            <h2>{current.title}</h2>
            <p>{current.developer} · {current.year} · full walkthrough</p>
          </div>
          <div className="vn-view-panel">
            <div className="vn-player">
              <iframe
                key={current.id}
                src={walkthroughEmbed(current)}
                title={`${current.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                loading="lazy"
              />
            </div>
            <div className="vn-view-actions">
              <button type="button" className="vn-primary" onClick={() => onWatchTogether?.(current.firstVideoId)}>
                <Users size={16} /> Watch2Gether
              </button>
              <a className="vn-link" href={`https://www.youtube.com/watch?v=${current.firstVideoId}&list=${current.playlistId}`} target="_blank" rel="noreferrer">
                Playlist <ArrowUpRight size={14} />
              </a>
              <button type="button" className="vn-link vn-link-btn" onClick={putBack}>
                Back to the sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
