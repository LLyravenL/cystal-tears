import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, Shuffle, Users, ExternalLink, Play, X, Loader2, ChevronRight,
} from "lucide-react";
import { findNovelByTitle } from "./vndb.js";

// titlevnpage — one novel, filling the table.
//
// The reference for this page is a rhythm-game HUD: something huge in the middle, a small
// identity cluster in the top-left corner, a big number bottom-left, and a cluster of square
// controls bottom-right with one of them red and shouting GO. We keep that rhythm and that
// corner logic, but the surfaces are ours: frosted glass plates with contact-sheet crop marks
// instead of the reference's dark bevels, print-margin paper for the writing, and the red
// pencil doing the shouting.

const CORNERS = ["tl", "tr", "bl", "br"];

function Plate({ children, className = "", tone = "glass" }) {
  return (
    <div className={`tv-plate tv-tone-${tone} ${className}`}>
      {CORNERS.map((c) => <i key={c} className={`tv-crop tv-crop-${c}`} aria-hidden="true" />)}
      {children}
    </div>
  );
}

export default function NovelTitle({ novel, onBack, onRandom, onWatchTogether }) {
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState(novel.source === "vndb" ? "ready" : "loading");
  const [view, setView] = useState("cover"); // cover | screens
  const [shot, setShot] = useState(0);
  const [playing, setPlaying] = useState(false);

  /* Our six prints carry the cover and the walkthrough; the archive fills in the writing. */
  useEffect(() => {
    if (novel.source === "vndb") {
      setDetail(novel);
      setState("ready");
      return undefined;
    }
    let live = true;
    const controller = new AbortController();
    setState("loading");
    findNovelByTitle(novel.title, { signal: controller.signal })
      .then((found) => {
        if (!live) return;
        setDetail(found);
        setState(found ? "ready" : "offline");
      })
      .catch((err) => {
        if (!live || err?.name === "AbortError") return;
        setState("offline");
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [novel]);

  const data = useMemo(() => {
    const fromArchive = detail && detail.id !== novel.id ? detail : novel.source === "vndb" ? novel : detail;
    return {
      title: novel.title,
      alttitle: novel.alttitle || fromArchive?.alttitle || "",
      cover: novel.cover || fromArchive?.cover || "",
      screens: novel.screens?.length ? novel.screens : fromArchive?.screens || [],
      description: fromArchive?.description || novel.description || "",
      tags: fromArchive?.tags?.length ? fromArchive.tags : novel.tags || [],
      rating: novel.rating ?? fromArchive?.rating ?? null,
      votecount: novel.votecount ?? fromArchive?.votecount ?? 0,
      length: novel.length || fromArchive?.length || "",
      released: novel.released || fromArchive?.released || novel.year || "",
      developer: novel.developer || fromArchive?.developer || "",
      content: fromArchive?.content || "",
      vndbId: fromArchive?.id || (novel.source === "vndb" ? novel.id : ""),
      firstVideoId: novel.firstVideoId || null,
      playlistId: novel.playlistId || null,
    };
  }, [novel, detail]);

  /* screenshots drift on their own while you look at them */
  useEffect(() => {
    if (view !== "screens" || data.screens.length < 2) return undefined;
    const id = window.setInterval(() => setShot((i) => (i + 1) % data.screens.length), 5200);
    return () => window.clearInterval(id);
  }, [view, data.screens.length]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (playing) setPlaying(false);
      else onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, onBack]);

  const images = view === "screens" && data.screens.length ? data.screens : [data.cover];
  const activeShot = view === "screens" ? shot % Math.max(1, data.screens.length) : 0;

  const year = String(data.released || "").slice(0, 4);
  const rating = data.rating != null ? data.rating.toFixed(1) : "—";

  const startWatching = () => {
    if (data.firstVideoId) {
      setPlaying(true);
      return;
    }
    const q = encodeURIComponent(`${data.title} full walkthrough no commentary`);
    window.open(`https://www.youtube.com/results?search_query=${q}`, "_blank", "noopener");
  };

  return (
    <div className="tv" role="region" aria-label={`${data.title} — title page`}>
      {/* the novel itself, filling the table */}
      <div className="tv-art" aria-hidden="true">
        {images.map((src, i) => (
          <span
            key={`${src}-${i}`}
            className={`tv-shot${i === activeShot ? " is-on" : ""}`}
            style={{ backgroundImage: `url("${src}")` }}
          />
        ))}
        <span className="tv-veil" />
        <span className="tv-grain" />
      </div>

      {/* identity, top-left */}
      <div className="tv-who">
        <span className="tv-thumb" style={{ backgroundImage: `url("${data.cover}")` }} />
        <span className="tv-who-text">
          <strong>{data.title}</strong>
          <small>{data.alttitle || data.developer || "Visual novel"}</small>
        </span>
        {state === "loading" && <Loader2 className="tv-spin" size={13} aria-label="Reading the archive" />}
        {data.vndbId && (
          <a
            className="tv-vndb"
            href={`https://vndb.org/${data.vndbId}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Open on VNDB"
          >
            {data.vndbId} <ExternalLink size={10} />
          </a>
        )}
      </div>

      {/* the number, top-right, the way the reference puts calibration there */}
      <Plate className="tv-meter">
        <span className="tv-meter-label">VNDB rating</span>
        <span className="tv-meter-num">{rating}</span>
        <span className="tv-meter-foot">
          {data.votecount ? `${data.votecount.toLocaleString()} votes` : "no votes yet"}
        </span>
      </Plate>

      {/* the writing, in the print margin */}
      <div className="tv-card">
        <span className="tv-card-eyebrow">{data.content || "Visual novel"}{data.length ? ` · ${data.length}` : ""}</span>
        <p className="tv-card-text">
          {data.description
            ? data.description.length > 300 ? `${data.description.slice(0, 300).trimEnd()}…` : data.description
            : state === "loading"
              ? "Reading the archive…"
              : "No description in the archive for this one."}
        </p>
        {data.tags.length > 0 && (
          <div className="tv-tags">
            {data.tags.slice(0, 6).map((t) => <span key={t}>{t}</span>)}
          </div>
        )}
        <div className="tv-card-meta">
          <span>{data.developer || "Unknown developer"}</span>
          {year && <><i>·</i><span>{year}</span></>}
          {data.length && <><i>·</i><span>{data.length}</span></>}
        </div>
      </div>

      {/* bottom-left: back, and the year instead of a score */}
      <div className="tv-mark">
        <button type="button" className="tv-back" onClick={onBack} aria-label="Back to the contact sheet">
          <ChevronLeft size={20} />
        </button>
        <div className="tv-year">
          <span>Released</span>
          <strong>{year || "—"}</strong>
        </div>
      </div>

      {/* bottom-right: the cluster, GO included */}
      <div className="tv-pad">
        <div className="tv-switch" role="group" aria-label="Artwork">
          <button type="button" className={view === "cover" ? "is-on" : ""} onClick={() => setView("cover")}>
            Cover
          </button>
          <button
            type="button"
            className={view === "screens" ? "is-on" : ""}
            onClick={() => setView("screens")}
            disabled={!data.screens.length}
          >
            Screens
          </button>
        </div>

        <span className="tv-pad-note">
          {view === "screens" && data.screens.length > 1 ? (
            <>
              <button type="button" onClick={() => setShot((i) => (i - 1 + data.screens.length) % data.screens.length)} aria-label="Previous screenshot"><ChevronLeft size={12} /></button>
              {activeShot + 1}/{data.screens.length}
              <button type="button" onClick={() => setShot((i) => (i + 1) % data.screens.length)} aria-label="Next screenshot"><ChevronRight size={12} /></button>
            </>
          ) : (
            <><Play size={9} fill="currentColor" /> {data.firstVideoId ? "full walkthrough" : "find a walkthrough"}</>
          )}
        </span>

        <div className="tv-pad-row">
          <Plate className="tv-chip tv-chip-length">
            <span>Length</span>
            <strong>{data.length || "—"}</strong>
          </Plate>

          <Plate className="tv-chip tv-chip-shuffle">
            <button type="button" onClick={onRandom} aria-label="Open another novel">
              <Shuffle size={15} />
            </button>
          </Plate>

          <button
            type="button"
            className="tv-w2g"
            onClick={() => data.firstVideoId && onWatchTogether?.(data.firstVideoId)}
            disabled={!data.firstVideoId}
            aria-label="Watch together"
          >
            <Users size={16} />
          </button>

          <button type="button" className="tv-go" onClick={startWatching}>
            <span className="tv-go-word">GO</span>
            <small>{data.firstVideoId ? "watch" : "find"}</small>
          </button>
        </div>
      </div>

      {/* the walkthrough, in place */}
      {playing && (
        <div className="tv-player-wrap" role="dialog" aria-label="Walkthrough player">
          <div className="tv-player">
            <div className="tv-player-frame">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${data.firstVideoId}?list=${data.playlistId || ""}&autoplay=1&rel=0`}
                title={`${data.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="tv-player-bar">
              <span>{data.title}</span>
              <button type="button" onClick={() => setPlaying(false)} aria-label="Close the walkthrough">
                <X size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
