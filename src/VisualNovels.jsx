import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Search, Sparkles, Play, Smartphone, Loader2,
} from "lucide-react";
import { VISUAL_NOVELS } from "./visual-novels.js";
import { searchNovels, searchByDeveloper } from "./vndb.js";
import NovelTitle from "./NovelTitle.jsx";
import "./visual-novels.css";

// Visual Novels — a contact sheet on a light table.
//
// Six prints laid on a glowing surface, each at its own angle, each with a white print
// border and a red grease-pencil number. Pointing at a print straightens it and rings it in
// pencil; pulling one opens it into a title page.
//
// The table itself is ours — six novels with 2K covers and a walkthrough each. The search
// field in the corner opens the VNDB archive instead, and whatever you pull from there gets
// the same table and the same title page.
//
// The section owns its own history entries (sheet, then title page), so the browser's back
// gesture steps back through the section — title → sheet → the site — instead of throwing
// you straight out of it.

// x / y are percentages of the stage, h is print height in vh, r the resting angle.
const PRINTS = [
  { x: 46, y: 30, h: 34, r: -4 },
  { x: 72, y: 27.5, h: 27, r: 5 },
  { x: 88, y: 40, h: 23, r: -3 },
  { x: 40, y: 71, h: 33, r: 3 },
  { x: 61, y: 75, h: 27, r: -6 },
  { x: 82, y: 69, h: 24, r: 4 },
];

const SLOTS = PRINTS.length;
const PULL_MS = 700;

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("sheet"); // sheet | pulling | title
  const [items, setItems] = useState(VISUAL_NOVELS);
  const [origin, setOrigin] = useState("library"); // library | archive | developer
  const [devName, setDevName] = useState("");
  const [hot, setHot] = useState(0);
  const [heldNovel, setHeldNovel] = useState(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchState, setSearchState] = useState("idle"); // idle | reading | found | empty | failed
  const [found, setFound] = useState(0);
  const timer = useRef(null);
  const inputRef = useRef(null);

  const showing = items[hot] || items[0];
  const prints = useMemo(() => items.slice(0, SLOTS), [items]);

  /* ---------------------------------------------------------------- history

     One entry for the sheet, one for the title page. Back steps through them; only the
     step off the sheet leaves the section. */

  useEffect(() => {
    if (!window.history.state?.vn) window.history.pushState({ vn: "sheet" }, "");

    const onPop = (e) => {
      const next = e.state?.vn;
      if (next === "sheet") setScreen("sheet");
      else if (next === "title") setScreen("title");
      else onClose();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [onClose]);

  const leave = useCallback(() => {
    window.history.back();
  }, []);

  const pull = useCallback((novel, replace = false) => {
    if (!novel || screen === "pulling") return;
    setHeldNovel(novel);
    setScreen("pulling");
    /* shuffle swaps the print on this page rather than stacking a new one behind it */
    if (replace) window.history.replaceState({ vn: "title" }, "");
    else window.history.pushState({ vn: "title" }, "");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setScreen("title"), PULL_MS);
  }, [screen]);

  const step = useCallback((d) => {
    setHot((i) => (i + d + prints.length) % prints.length);
  }, [prints.length]);

  const randomNovel = useCallback(() => {
    if (prints.length < 2 || !heldNovel) return;
    const i = prints.findIndex((n) => n.id === heldNovel.id);
    pull(prints[(i + 1 + Math.floor(Math.random() * (prints.length - 1))) % prints.length], true);
  }, [prints, heldNovel, pull]);

  /* ---------------------------------------------------------------- the archive */

  const runSearch = useCallback((text) => {
    const controller = new AbortController();
    setSearchState("reading");
    searchNovels(text, { signal: controller.signal, limit: 24 })
      .then((results) => {
        setFound(results.length);
        if (results.length) {
          setItems(results);
          setOrigin("archive");
          setSearchState("found");
        } else {
          setItems(VISUAL_NOVELS);
          setOrigin("library");
          setSearchState("empty");
        }
        setHot(0);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setItems(VISUAL_NOVELS);
        setOrigin("library");
        setSearchState("failed");
        setHot(0);
      });
    return controller;
  }, []);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const text = query.trim();
    if (text.length < 2) {
      setItems(VISUAL_NOVELS);
      setOrigin("library");
      setSearchState("idle");
      setHot(0);
      return undefined;
    }
    let controller = null;
    const id = window.setTimeout(() => {
      controller = runSearch(text);
    }, 340);
    return () => {
      controller?.abort();
      window.clearTimeout(id);
    };
  }, [query, searchOpen, runSearch]);

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  /* Someone asked for the rest of a developer's shelf: same table, new prints. */
  const openDeveloper = useCallback((id, name) => {
    if (!id) return;
    setDevName(name);
    setSearchState("reading");
    searchByDeveloper(id, { limit: 24 })
      .then((results) => {
        if (!results.length) {
          setSearchState("empty");
          return;
        }
        setItems(results);
        setOrigin("developer");
        setFound(results.length);
        setSearchState("found");
        setHot(0);
        setScreen("sheet");
        window.history.pushState({ vn: "sheet" }, "");
      })
      .catch(() => setSearchState("failed"));
  }, []);

  /* ---------------------------------------------------------------- keys */

  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target instanceof HTMLInputElement;

      if (e.key === "Escape") {
        if (screen !== "sheet") leave();
        else if (searchOpen) {
          setSearchOpen(false);
          setQuery("");
        } else leave();
        return;
      }
      if (typing) return;

      if (screen === "sheet" && e.key === "ArrowRight") step(1);
      else if (screen === "sheet" && e.key === "ArrowLeft") step(-1);
      else if (screen === "sheet" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        pull(showing);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave, screen, step, pull, showing, searchOpen]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const eyebrow =
    searchState === "reading"
      ? "Reading the archive…"
      : searchState === "failed"
        ? "Archive unreachable · showing the six"
        : searchState === "empty"
          ? "Nothing matched · showing the six"
          : origin === "developer"
            ? `${devName} · ${found} ${found === 1 ? "novel" : "novels"}`
            : origin === "archive"
              ? `Archive · ${Math.min(found, SLOTS)} of ${found}`
              : "Contact sheet · 06 prints";

  return (
    <div className="vn-room" role="region" aria-label="Visual Novels">
      <div className="vn-table" aria-hidden="true" />
      <div className="vn-glow" aria-hidden="true" />

      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>The Visual Novels table is laid out for landscape.</p>
      </div>

      {screen === "sheet" && (
        <header className="vn-bar">
          <button type="button" className="vn-round" onClick={leave} aria-label="Back to Crystal Tears">
            <X size={18} />
          </button>
          <div className="vn-brand">
            <img src="/site-icon.jpg" alt="" />
            <span>Crystal<span>Tears</span></span>
            <i aria-hidden="true" />
            <em>Visual Novels</em>
          </div>

          <div className="vn-bar-right">
            <div className={`vn-search${searchOpen ? " is-open" : ""}`}>
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the archive…"
                aria-label="Search visual novels on VNDB"
                className="vn-search-input"
              />
              {searchOpen && query && (
                <button type="button" className="vn-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                  <X size={12} />
                </button>
              )}
              <button
                type="button"
                className="vn-search-btn"
                onClick={() => {
                  if (searchOpen) {
                    setSearchOpen(false);
                    setQuery("");
                  } else setSearchOpen(true);
                }}
                aria-label={searchOpen ? "Close search" : "Search visual novels"}
                aria-expanded={searchOpen}
              >
                <Search size={15} />
              </button>
            </div>

            <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous print">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next print">
              <ChevronRight size={18} />
            </button>
          </div>
        </header>
      )}

      {/* ------------------------------------------------------------ the table */}
      {screen === "sheet" && (
        <div className="vn-sheet">
          <div className="vn-lede">
            <span className="vn-tag">
              {searchState === "reading"
                ? <Loader2 className="tv-spin" size={11} />
                : searchOpen ? <Search size={11} /> : <Sparkles size={11} />}
              {eyebrow}
            </span>
            <h1>Visual<br />Novels</h1>
            <p className="vn-lede-note">
              {origin === "developer"
                ? `Everything else from ${devName}, straight off the archive.`
                : origin === "archive"
                  ? "Pulled from the archive. Every cover here is all-ages or suggestive — nothing explicit reaches the table."
                  : "Six stories, printed to the table. Point at a frame to read it; pull one to open it."}
            </p>
            <div className="vn-lede-pick" key={showing?.id}>
              <span className="vn-lede-num">{String(hot + 1).padStart(2, "0")}</span>
              <div className="vn-lede-titles">
                <strong>{showing?.title || "—"}</strong>
                <small>{showing?.developer || "Archive"} · {showing?.year || "—"}</small>
              </div>
              <button
                type="button"
                className="vn-play"
                onClick={() => pull(showing)}
                aria-label={`Open ${showing?.title || "this novel"}`}
              >
                <Play size={13} fill="currentColor" />
              </button>
            </div>
          </div>

          <div className="vn-prints">
            {prints.map((n, i) => (
              <button
                key={`${n.id}-${i}`}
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
                onClick={() => pull(n)}
                aria-label={`Open ${n.title}`}
              >
                <span className="vn-print-img" aria-hidden="true" />
                <span className="vn-print-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="vn-print-name" aria-hidden="true">{n.title}</span>
                <svg className="vn-pencil" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">
                  <ellipse cx="50" cy="66" rx="47" ry="64" pathLength="1" />
                </svg>
              </button>
            ))}
          </div>

          {searchState === "failed" && (
            <p className="vn-empty">The archive isn’t answering. The six on the table still work.</p>
          )}
          {searchState === "empty" && (
            <p className="vn-empty">Nothing on the archive matched that — try a title, a developer, or part of a name.</p>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------ pulling a print */}
      {screen === "pulling" && heldNovel && (
        <div className="vn-pull" aria-hidden="true">
          <div className="vn-pull-art" style={{ "--cover": `url("${heldNovel.cover}")` }} />
          <div className="vn-pull-flash" />
        </div>
      )}

      {/* ------------------------------------------------------------ titlevnpage */}
      {screen === "title" && heldNovel && (
        <NovelTitle
          novel={heldNovel}
          onBack={leave}
          onRandom={randomNovel}
          onDeveloper={openDeveloper}
          onWatchTogether={onWatchTogether}
        />
      )}
    </div>
  );
}
