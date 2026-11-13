import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, Users, Play, X, Loader2, Layers, Check, Plus, ArrowUpRight, Paperclip,
} from "lucide-react";
import { findNovelByTitle, similarNovels } from "./vndb.js";
import { askForNovel } from "./vn-requests.js";

// titlevnpage — the desk the print landed on.
//
// The sheet is a table of prints; opening one drops you at the desk where that print has been
// pinned down. So the page is a physical arrangement, not a layout:
//
//   the cover is taped to the paper, two stills fanned out behind it, a pencil ring drawn
//   round its number, the synopsis typed on a clipped index card leaning against it, the tags
//   torn into strips, the rating pressed on with a stamp, and the name of the novel set large
//   beside it with a red underline drawn under it by hand.
//
// Everything is paper, tape, pencil, ink. Nothing is stretched: the cover is a print at its own
// size, the stills are small, and the page is sharp because of it.
//
// Controls exist only where they do something:
//   GO / Request   play the walkthrough, or ask the owner to add one
//   Watch2Gether   hand it to a room (only when there is a walkthrough)
//   Similar        the archive's neighbours, as a sheet of small prints

const IMG = (url) => (url ? `url("${url}")` : "none");

export default function NovelTitle({
  novel, index, total, onBack, onPick, onWatchTogether, onRequested,
}) {
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState(novel.source === "vndb" ? "ready" : "loading");
  const [playing, setPlaying] = useState(false);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [similarState, setSimilarState] = useState("idle");
  const [ask, setAsk] = useState("idle");
  const [askNote, setAskNote] = useState("");
  const rootRef = useRef(null);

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
    const screens = (novel.screens?.length ? novel.screens : found?.screens) || [];
    return {
      title: novel.title,
      alttitle: novel.alttitle || found?.alttitle || "",
      cover: novel.cover || found?.cover || "",
      screens: screens.slice(0, 2),
      description: found?.description || novel.description || "",
      tags: found?.tags?.length ? found.tags : novel.tags || [],
      tagIds: found?.tagIds || novel.tagIds || [],
      rating: novel.rating ?? found?.rating ?? null,
      votecount: novel.votecount ?? found?.votecount ?? 0,
      length: novel.length || found?.length || "",
      released: novel.released || novel.year || found?.released || "",
      developer: novel.developer || found?.developer || "",
      developerId: found?.developerId || novel.developerId || null,
      content: found?.content || "",
      vndbId: found?.id || (novel.source === "vndb" ? novel.id : ""),
      firstVideoId: novel.firstVideoId || null,
      playlistId: novel.playlistId || null,
    };
  }, [novel, detail]);

  /* A little parallax: the art drifts against the paper and the prints drift the other way,
     so the page has depth the moment a cursor crosses it. Off for touch and reduced motion. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    if (window.matchMedia("(hover: none)").matches) return undefined;

    let frame = 0;
    let nx = 0;
    let ny = 0;

    const apply = () => {
      frame = 0;
      el.style.setProperty("--px", nx.toFixed(3));
      el.style.setProperty("--py", ny.toFixed(3));
    };

    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      nx = (e.clientX - rect.left) / rect.width - 0.5;
      ny = (e.clientY - rect.top) / rect.height - 0.5;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };

    el.addEventListener("pointermove", onMove);
    return () => {
      el.removeEventListener("pointermove", onMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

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

  const sendRequest = () => {
    if (ask === "sending" || ask === "sent" || ask === "already" || !data.vndbId) return;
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

  const year = String(data.released || "").slice(0, 4);
  const [ratingWhole, ...ratingRest] = data.rating != null ? data.rating.toFixed(2).split(".") : ["—"];
  const hasWalkthrough = Boolean(data.firstVideoId);
  const number = index ? String(index).padStart(2, "0") : "";

  const status =
    ask === "sent" || ask === "already"
      ? "Requested"
      : hasWalkthrough
        ? "On the table"
        : "Archive only";

  return (
    <div className="tp" ref={rootRef} role="region" aria-label={`${data.title} — title page`}>
      {/* the art, filling the page behind the paper */}
      <span
        className={`tp-art${data.screens.length ? " is-photo" : " is-cover"}`}
        style={{ backgroundImage: IMG(data.screens[0] || data.cover) }}
        aria-hidden="true"
      />

      {/* paper, a wash of the cover, halftone, the light table */}
      <div className="tp-field" aria-hidden="true">
        <span className="tp-wash" style={{ backgroundImage: IMG(data.cover) }} />
        <span className="tp-dots" />
        <span className="tp-grid" />
      </div>

      <header className="tp-bar">
        <button type="button" className="tp-back" onClick={onBack} aria-label="Back to the contact sheet">
          <ChevronLeft size={18} />
        </button>
        <span className="tp-crumb">
          <em>Crystal Tears</em>
          <i aria-hidden="true" />
          <span>Visual Novels</span>
          {number && (
            <>
              <i aria-hidden="true" />
              <b>{number}{total ? ` / ${String(total).padStart(2, "0")}` : ""}</b>
            </>
          )}
        </span>
        {data.vndbId && <span className="tp-id">{data.vndbId}</span>}
      </header>

      <div className="tp-stage">
        {/* ---------------- the desk: prints, tape, pencil, card, stamp ---------------- */}
        <div className="tp-desk">
          <div className="tp-printstack">
          {data.screens[1] && (
            <span
              className="tp-behind tp-behind-a"
              style={{ backgroundImage: `url("${data.screens[1]}")` }}
              aria-hidden="true"
            />
          )}
          {data.screens[0] && (
            <span
              className="tp-behind tp-behind-b"
              style={{ backgroundImage: `url("${data.screens[0]}")` }}
              aria-hidden="true"
            />
          )}

          <figure className="tp-print">
            <span className="tp-tape tp-tape-tl" aria-hidden="true" />
            <span className="tp-tape tp-tape-br" aria-hidden="true" />
            <span className="tp-print-img" style={{ backgroundImage: IMG(data.cover) }} />
            <svg className="tp-ring" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">
              <ellipse cx="50" cy="66" rx="47" ry="64" pathLength="1" />
            </svg>
            <figcaption>
              {number && <b>{number}</b>}
              <span>{data.developer || "Visual novel"}</span>
            </figcaption>
          </figure>

          <article className="tp-card">
            <Paperclip className="tp-clip" size={22} aria-hidden="true" />
            <span className="tp-card-head">Synopsis</span>
            <p className="tp-card-text">
              {data.description
                ? data.description.length > 330 ? `${data.description.slice(0, 330).trimEnd()}…` : data.description
                : state === "loading"
                  ? "Reading the archive…"
                  : state === "offline"
                    ? "The archive couldn’t be reached, so there’s no synopsis for this one yet."
                    : "No synopsis in the archive for this one."}
            </p>
            <span className="tp-stamp" aria-hidden="true">
              <b>{ratingWhole}{ratingRest.length > 0 && <em>.{ratingRest.join("")}</em>}</b>
              <span>VNDB</span>
              <i>{data.votecount ? data.votecount.toLocaleString() : "unrated"}</i>
            </span>
          </article>
          </div>

          {data.tags.length > 0 && (
            <ul className="tp-strips">
              {data.tags.slice(0, 4).map((t, i) => (
                <li key={t} style={{ "--i": i }}>{t}</li>
              ))}
            </ul>
          )}
        </div>

        {/* ---------------- the name and the action ---------------- */}
        <div className="tp-column">
          <span className="tp-eyebrow">
            {data.content || "Visual novel"}
            {data.vndbId && <i aria-hidden="true" />}
            {data.vndbId && <span>{data.vndbId}</span>}
          </span>

          <h1 className="tp-title">
            <span>{data.title}</span>
            <svg className="tp-underline" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 7.5C58 3.2 118 2.4 176 4.1c42 1.2 82 3.1 122 5.4" pathLength="1" />
            </svg>
          </h1>

          <div className="tp-meta-row">
            <span className={`tp-status${hasWalkthrough ? " is-on" : ""}`}>{status}</span>
            {data.alttitle && data.alttitle !== data.title && (
              <p className="tp-alt">{data.alttitle}</p>
            )}
          </div>

          <div className="tp-facts">
            <div><span>Released</span><strong>{year || "—"}</strong></div>
            <div><span>Length</span><strong>{data.length || "—"}</strong></div>
            <div><span>Developer</span><strong>{data.developer || "—"}</strong></div>
          </div>

          <div className="tp-actions">
            {hasWalkthrough ? (
              <button type="button" className="tp-go" onClick={() => setPlaying(true)}>
                <span>GO</span>
                <small>watch</small>
              </button>
            ) : (
              <button
                type="button"
                className={`tp-request${ask === "sent" || ask === "already" ? " is-asked" : ""}`}
                onClick={sendRequest}
                disabled={ask === "sending" || ask === "sent" || ask === "already" || !data.vndbId}
              >
                {ask === "sent" || ask === "already" ? <Check size={14} /> : <Plus size={14} />}
                <span>
                  {ask === "sent" || ask === "already"
                    ? "Requested"
                    : ask === "sending" ? "Sending…" : "Request to add"}
                </span>
                <small>
                  {ask === "already"
                    ? "already asked"
                    : ask === "sent"
                      ? "the owner will see it"
                      : ask === "failed"
                        ? askNote || "couldn’t send"
                        : "ask for a walkthrough"}
                </small>
              </button>
            )}

            {hasWalkthrough && (
              <button type="button" className="tp-btn" onClick={() => onWatchTogether?.(data.firstVideoId)}>
                <Users size={14} />
                <span>Watch2Gether</span>
              </button>
            )}

            <button type="button" className="tp-btn" onClick={openSimilar}>
              <Layers size={14} />
              <span>Similar</span>
            </button>

            {hasWalkthrough && data.playlistId && (
              <a
                className="tp-btn tp-btn-link"
                href={`https://www.youtube.com/playlist?list=${data.playlistId}`}
                target="_blank"
                rel="noreferrer"
              >
                <Play size={13} />
                <span>Playlist</span>
                <ArrowUpRight size={12} />
              </a>
            )}
          </div>
        </div>
      </div>

      {number && <span className="tp-bignum" aria-hidden="true">{number}</span>}
      {data.alttitle && data.alttitle !== data.title && (
        <span className="tp-spine" aria-hidden="true">{data.alttitle}</span>
      )}

      {/* ------------------------------------------------------------ similar */}
      {similarOpen && (
        <div className="tp-modal" role="dialog" aria-label={`Similar to ${data.title}`}>
          <div className="tp-modal-inner">
            <div className="tp-modal-head">
              <span>Similar to {data.title}</span>
              <button type="button" onClick={() => setSimilarOpen(false)} aria-label="Close similar">
                <X size={15} />
              </button>
            </div>

            {similarState === "reading" && (
              <p className="tp-modal-note"><Loader2 className="tp-spin" size={13} /> Reading the archive…</p>
            )}
            {(similarState === "empty" || similarState === "failed") && (
              <p className="tp-modal-note">The archive had nothing close to this one.</p>
            )}

            {similarState === "ready" && (
              <div className="tp-similar-grid">
                {similar.map((n, i) => (
                  <button
                    key={n.id}
                    type="button"
                    className="tp-mini"
                    style={{ "--cover": IMG(n.cover) }}
                    onClick={() => {
                      setSimilarOpen(false);
                      onPick?.(n);
                    }}
                  >
                    <span className="tp-mini-img" aria-hidden="true" />
                    <span className="tp-mini-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <strong>{n.title}</strong>
                    <small>{n.developer || n.year || ""}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------ the walkthrough */}
      {playing && hasWalkthrough && (
        <div className="tp-player-wrap" role="dialog" aria-label="Walkthrough player">
          <div className="tp-player">
            <div className="tp-player-frame">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${data.firstVideoId}?list=${data.playlistId || ""}&autoplay=1&rel=0`}
                title={`${data.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="tp-player-bar">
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
