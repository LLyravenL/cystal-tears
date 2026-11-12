import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, Shuffle, Users, ExternalLink, Play, X, Loader2, Layers,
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
//
// The art is the widest thing the archive has: a screenshot (1280×720) rather than a cover.
// A 600px cover blown up to fill a desktop is what made this page look soft.
//
// Every control here does something: GO plays, the second button hands it to Watch2Gether,
// the shuffle opens another novel, and the developer plate lists the rest of their work.

const CORNERS = ["tl", "tr", "bl", "br"];

function Plate({ children, className = "" }) {
  return (
    <div className={`tv-plate ${className}`}>
      {CORNERS.map((c) => <i key={c} className={`tv-crop tv-crop-${c}`} aria-hidden="true" />)}
      {children}
    </div>
  );
}

export default function NovelTitle({ novel, onBack, onRandom, onWatchTogether, onDeveloper }) {
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState(novel.source === "vndb" ? "ready" : "loading");
  const [shot, setShot] = useState(0);
  const [playing, setPlaying] = useState(false);

  /* Our six prints carry the cover and the walkthrough; the archive fills in the rest. */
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
    const found = novel.source === "vndb" ? novel : detail;
    return {
      title: novel.title,
      alttitle: novel.alttitle || found?.alttitle || "",
      cover: novel.cover || found?.cover || "",
      screens: (novel.screens?.length ? novel.screens : found?.screens) || [],
      description: found?.description || novel.description || "",
      tags: found?.tags?.length ? found.tags : novel.tags || [],
      rating: novel.rating ?? found?.rating ?? null,
      votecount: novel.votecount ?? found?.votecount ?? 0,
      length: novel.length || found?.length || "",
      /* our prints know their own release year; the archive's is a fallback */
      released: novel.released || novel.year || found?.released || "",
      developer: novel.developer || found?.developer || "",
      developerId: novel.developerId || found?.developerId || null,
      content: found?.content || "",
      vndbId: found?.id || (novel.source === "vndb" ? novel.id : ""),
      firstVideoId: novel.firstVideoId || null,
      playlistId: novel.playlistId || null,
    };
  }, [novel, detail]);

  /* The backdrop drifts through the archive's screenshots. Nothing to operate — it's atmosphere. */
  const backdrops = data.screens.length ? data.screens.slice(0, 5) : [data.cover];

  useEffect(() => {
    if (backdrops.length < 2) return undefined;
    const id = window.setInterval(() => setShot((i) => (i + 1) % backdrops.length), 8000);
    return () => window.clearInterval(id);
  }, [backdrops.length]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (playing) setPlaying(false);
      else onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, onBack]);

  const year = String(data.released || "").slice(0, 4);
  const [whole, ...decimals] = data.rating != null ? data.rating.toFixed(2).split(".") : ["—"];
  const activeShot = backdrops.length ? shot % backdrops.length : 0;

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
        {backdrops.map((src, i) => (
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

      {/* the number, top-right, where the reference puts calibration */}
      <Plate className="tv-meter">
        <span className="tv-meter-label">VNDB rating</span>
        <span className="tv-meter-num">
          {whole}{decimals.length > 0 && <em>.{decimals.join("")}</em>}
        </span>
        <span className="tv-meter-foot">
          {data.votecount ? `${data.votecount.toLocaleString()} votes` : "no votes yet"}
        </span>
      </Plate>

      {/* the writing, in the print margin */}
      <div className="tv-card">
        <span className="tv-card-eyebrow">{data.content || "Visual novel"}{data.length ? ` · ${data.length}` : ""}</span>
        <p className="tv-card-text">
          {data.description
            ? data.description.length > 280 ? `${data.description.slice(0, 280).trimEnd()}…` : data.description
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
        {data.developerId && data.developer && (
          <button
            type="button"
            className="tv-dev"
            onClick={() => onDeveloper?.(data.developerId, data.developer)}
          >
            <Layers size={12} />
            More by {data.developer}
          </button>
        )}

        <span className="tv-pad-note">
          <Play size={9} fill="currentColor" />
          {data.firstVideoId ? "full walkthrough" : "find a walkthrough"}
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
