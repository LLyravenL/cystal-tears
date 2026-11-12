import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, Users, Play, X, Loader2, Sparkles, Layers, Check, Plus, ArrowUpRight,
} from "lucide-react";
import { findNovelByTitle, similarNovels } from "./vndb.js";
import { askForNovel } from "./vn-requests.js";

// titlevnpage — one novel on the table.
//
// Nothing here is stretched. The cover sits at its own aspect on the right, full height, so
// it is only ever scaled *down* — which is why this page is sharp on a phone and on a
// desktop. The left half is the same paper the contact sheet is printed on, holding the
// writing: title, original title, synopsis, tags, rating, release.
//
// The corner logic is borrowed from a rhythm-game HUD — identity top-left, number top-right,
// a big number bottom-left, a cluster bottom-right with GO shouting — but the materials are
// ours: glass plates with crop marks, print-margin paper, red pencil.
//
// Controls only exist when they do something:
//   GO            plays the walkthrough — only for novels that actually have one
//   Watch2Gether  same condition
//   Similar       the archive's neighbours for this novel, in a panel of small prints
//   back          one step back through the section

const CORNERS = ["tl", "tr", "bl", "br"];

function Plate({ children, className = "" }) {
  return (
    <div className={`tv-plate ${className}`}>
      {CORNERS.map((c) => <i key={c} className={`tv-crop tv-crop-${c}`} aria-hidden="true" />)}
      {children}
    </div>
  );
}

export default function NovelTitle({ novel, onBack, onPick, onWatchTogether, onRequested }) {
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState(novel.source === "vndb" ? "ready" : "loading");
  const [playing, setPlaying] = useState(false);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [similarState, setSimilarState] = useState("idle"); // idle | reading | ready | empty | failed
  const [ask, setAsk] = useState("idle"); // idle | sending | sent | already | failed
  const [askNote, setAskNote] = useState("");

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
    const found = novel.source === "vndb" ? novel : detail;
    return {
      title: novel.title,
      alttitle: novel.alttitle || found?.alttitle || "",
      cover: novel.cover || found?.cover || "",
      description: found?.description || novel.description || "",
      tags: found?.tags?.length ? found.tags : novel.tags || [],
      tagIds: found?.tagIds || novel.tagIds || [],
      rating: novel.rating ?? found?.rating ?? null,
      votecount: novel.votecount ?? found?.votecount ?? 0,
      length: novel.length || found?.length || "",
      /* our prints know their own release year; the archive's is a fallback */
      released: novel.released || novel.year || found?.released || "",
      developer: novel.developer || found?.developer || "",
      developerId: found?.developerId || novel.developerId || null,
      content: found?.content || "",
      firstVideoId: novel.firstVideoId || null,
      playlistId: novel.playlistId || null,
    };
  }, [novel, detail]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (playing) setPlaying(false);
      else if (similarOpen) setSimilarOpen(false);
      else onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, similarOpen, onBack]);

  /* ---------------------------------------------------------------- similar */

  const openSimilar = useCallback(() => {
    setSimilarOpen(true);
    if (similarState === "reading" || similarState === "ready") return;
    setSimilarState("reading");
    similarNovels({ ...novel, tagIds: data.tagIds, developerId: data.developerId }, { limit: 6 })
      .then((list) => {
        setSimilar(list);
        setSimilarState(list.length ? "ready" : "empty");
      })
      .catch(() => setSimilarState("failed"));
  }, [novel, data.tagIds, data.developerId, similarState]);

  const year = String(data.released || "").slice(0, 4);
  const [whole, ...decimals] = data.rating != null ? data.rating.toFixed(2).split(".") : ["—"];

  const startWatching = () => {
    if (data.firstVideoId) setPlaying(true);
  };

  /* "Request to add": a note to the owner, not a public post. */
  const sendRequest = () => {
    if (ask === "sending" || ask === "sent" || ask === "already") return;
    setAsk("sending");
    askForNovel({ id: data.vndbId, title: data.title })
      .then((result) => {
        setAsk(result.already ? "already" : "sent");
        onRequested?.();
      })
      .catch((err) => {
        setAsk("failed");
        setAskNote(String(err?.message || "couldn’t send that").slice(0, 60));
      });
  };

  return (
    <div className="tv" role="region" aria-label={`${data.title} — title page`}>
      {/* the cover at its own aspect, sharp; the paper it's laid on */}
      <div className="tv-art" aria-hidden="true">
        <span className="tv-wash" style={{ backgroundImage: `url("${data.cover}")` }} />
        <span className="tv-panel" style={{ backgroundImage: `url("${data.cover}")` }} />
        <span className="tv-blend" />
        <span className="tv-grid" />
      </div>

      {/* identity, top-left */}
      <div className="tv-who">
        <span className="tv-thumb" style={{ backgroundImage: `url("${data.cover}")` }} />
        <span className="tv-who-text">
          <strong>{data.title}</strong>
          <small>{data.alttitle || data.developer || "Visual novel"}</small>
        </span>
        {state === "loading" && <Loader2 className="tv-spin" size={13} aria-label="Reading the archive" />}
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

      {/* the synopsis, in the print margin */}
      <div className="tv-card">
        <span className="tv-card-eyebrow">{data.content || "Visual novel"}{data.length ? ` · ${data.length}` : ""}</span>
        <p className="tv-card-text">
          {data.description
            ? data.description.length > 300 ? `${data.description.slice(0, 300).trimEnd()}…` : data.description
            : state === "loading"
              ? "Reading the archive…"
              : state === "offline"
                ? "The archive couldn’t be reached, so there’s no synopsis for this one yet."
                : "No synopsis in the archive for this one."}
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

      {/* bottom-right: the cluster */}
      <div className="tv-pad">
        <span className="tv-pad-note">
          {data.firstVideoId ? (
            <>
              <Play size={9} fill="currentColor" /> full walkthrough
              {data.playlistId && (
                <a
                  className="tv-playlist"
                  href={`https://www.youtube.com/playlist?list=${data.playlistId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  playlist <ArrowUpRight size={10} />
                </a>
              )}
            </>
          ) : (
            <><Sparkles size={9} /> not on the table yet</>
          )}
        </span>

        <div className="tv-pad-row">
          <Plate className="tv-chip tv-chip-length">
            <span>Length</span>
            <strong>{data.length || "—"}</strong>
          </Plate>

          <button type="button" className="tv-similar-btn" onClick={openSimilar}>
            <Layers size={13} />
            Similar
          </button>

          {/* only offered where a walkthrough actually exists */}
          {data.firstVideoId && (
            <button
              type="button"
              className="tv-w2g"
              onClick={() => onWatchTogether?.(data.firstVideoId)}
              aria-label="Watch together"
            >
              <Users size={16} />
            </button>
          )}

          {data.firstVideoId ? (
            <button type="button" className="tv-go" onClick={startWatching}>
              <span className="tv-go-word">GO</span>
              <small>watch</small>
            </button>
          ) : (
            <button
              type="button"
              className={`tv-request${ask === "sent" || ask === "already" ? " is-asked" : ""}`}
              onClick={sendRequest}
              disabled={ask === "sending" || ask === "sent" || ask === "already" || !data.vndbId}
            >
              {ask === "sent" || ask === "already" ? <Check size={15} /> : <Plus size={15} />}
              <span>
                {ask === "sent" || ask === "already"
                  ? "Requested"
                  : ask === "sending"
                    ? "Sending…"
                    : "Request to add"}
              </span>
              <small>
                {ask === "already"
                  ? "already on the list"
                  : ask === "sent"
                    ? "the owner will see it"
                    : ask === "failed"
                      ? askNote || "couldn’t send"
                      : "ask for a walkthrough"}
              </small>
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------ similar panel */}
      {similarOpen && (
        <div className="tv-sheet" role="dialog" aria-label={`Similar to ${data.title}`}>
          <div className="tv-sheet-inner">
            <div className="tv-sheet-head">
              <span>Similar to {data.title}</span>
              <button type="button" onClick={() => setSimilarOpen(false)} aria-label="Close similar">
                <X size={15} />
              </button>
            </div>

            {similarState === "reading" && (
              <p className="tv-sheet-note"><Loader2 className="tv-spin" size={13} /> Reading the archive…</p>
            )}
            {(similarState === "empty" || similarState === "failed") && (
              <p className="tv-sheet-note">The archive had nothing close to this one.</p>
            )}

            {similarState === "ready" && (
              <div className="tv-similar-grid">
                {similar.map((n, i) => (
                  <button
                    key={n.id}
                    type="button"
                    className="tv-mini"
                    style={{ "--cover": `url("${n.cover}")` }}
                    onClick={() => {
                      setSimilarOpen(false);
                      onPick?.(n);
                    }}
                  >
                    <span className="tv-mini-img" aria-hidden="true" />
                    <span className="tv-mini-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <strong>{n.title}</strong>
                    <small>{n.developer || n.year || ""}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* the walkthrough, in place */}
      {playing && data.firstVideoId && (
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
