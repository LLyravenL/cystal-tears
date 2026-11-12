import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, Users, Play, X, Loader2, Layers, Check, Plus, ArrowUpRight,
} from "lucide-react";
import { findNovelByTitle, similarNovels } from "./vndb.js";
import { askForNovel } from "./vn-requests.js";

// titlevnpage — the print, pulled off the table and laid out as a spread.
//
// The contact sheet is a table of prints. Opening one should feel like taking that print off
// it: the cover sits here as a print with its white margin and its pencil number, the synopsis
// is typed on an index card resting against it, and the novel's name is set large in the space
// that's left. The rating is a rubber stamp, because that's what a rating on a printed sheet is.
//
// Nothing is stretched: the cover is shown in a print at its own size, never blown up to fill
// a frame. What's behind it is paper, a soft wash of the same cover, and the light-table grid.
//
// Controls are only the ones that do something:
//   GO / Request   play the walkthrough, or ask the owner to add one
//   Watch2Gether   hand the walkthrough to a room (only when there is one)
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
      released: novel.released || novel.year || found?.released || "",
      developer: novel.developer || found?.developer || "",
      developerId: found?.developerId || novel.developerId || null,
      content: found?.content || "",
      vndbId: found?.id || (novel.source === "vndb" ? novel.id : ""),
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

  /* ---------------------------------------------------------------- request */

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

  return (
    <div className="tp" role="region" aria-label={`${data.title} — title page`}>
      {/* paper, a wash of the cover, and the light table */}
      <div className="tp-field" aria-hidden="true">
        <span className="tp-wash" style={{ backgroundImage: IMG(data.cover) }} />
        <span className="tp-grid" />
        <span className="tp-edge" />
      </div>

      <header className="tp-bar">
        <button type="button" className="tp-back" onClick={onBack} aria-label="Back to the contact sheet">
          <ChevronLeft size={18} />
        </button>
        <span className="tp-crumb">
          <em>Crystal Tears</em>
          <i aria-hidden="true" />
          <span>Visual Novels</span>
          {number && <><i aria-hidden="true" /><b>{number}{total ? ` / ${String(total).padStart(2, "0")}` : ""}</b></>}
        </span>
        {data.vndbId && <span className="tp-id">{data.vndbId}</span>}
      </header>

      <div className="tp-stage">
        {/* ---- the print, and the card resting against it ---- */}
        <div className="tp-left">
          <figure className="tp-print">
            <span className="tp-print-img" style={{ backgroundImage: IMG(data.cover) }} />
            <figcaption>
              {number && <b>{number}</b>}
              <span>{data.developer || "Visual novel"}</span>
            </figcaption>
          </figure>

          <article className="tp-card">
            <span className="tp-card-head">Synopsis</span>
            <p className="tp-card-text">
              {data.description
                ? data.description.length > 340 ? `${data.description.slice(0, 340).trimEnd()}…` : data.description
                : state === "loading"
                  ? "Reading the archive…"
                  : state === "offline"
                    ? "The archive couldn’t be reached, so there’s no synopsis for this one yet."
                    : "No synopsis in the archive for this one."}
            </p>
            {data.tags.length > 0 && (
              <ul className="tp-tags">
                {data.tags.slice(0, 5).map((t) => <li key={t}>{t}</li>)}
              </ul>
            )}
          </article>
        </div>

        {/* ---- the name, the facts, the action ---- */}
        <div className="tp-right">
          {number && <span className="tp-ghost" aria-hidden="true">{number}</span>}

          <span className="tp-eyebrow">
            {data.content || "Visual novel"}
            {data.vndbId && <i aria-hidden="true" />}
            {data.vndbId && <span>{data.vndbId}</span>}
          </span>

          <h1 className="tp-title">
            {data.title}
            <svg className="tp-underline" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 7.5C58 3.2 118 2.4 176 4.1c42 1.2 82 3.1 122 5.4" pathLength="1" />
            </svg>
          </h1>

          {data.alttitle && data.alttitle !== data.title && (
            <p className="tp-alt">{data.alttitle}</p>
          )}

          <dl className="tp-facts">
            <div>
              <dt>Released</dt>
              <dd>{year || "—"}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{data.length || "—"}</dd>
            </div>
            <div>
              <dt>Developer</dt>
              <dd>{data.developer || "—"}</dd>
            </div>
          </dl>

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
                    : ask === "sending"
                      ? "Sending…"
                      : "Request to add"}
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
              <button
                type="button"
                className="tp-btn"
                onClick={() => onWatchTogether?.(data.firstVideoId)}
              >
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

      {/* the rating, stamped on the corner like it was pressed there */}
      <span className="tp-stamp" aria-label={`VNDB rating ${data.rating ?? "unrated"}`}>
        <b>{ratingWhole}{ratingRest.length > 0 && <em>.{ratingRest.join("")}</em>}</b>
        <span>VNDB</span>
        <i>{data.votecount ? `${data.votecount.toLocaleString()} votes` : "unrated"}</i>
      </span>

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
