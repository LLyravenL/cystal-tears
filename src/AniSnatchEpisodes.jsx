import React, { useEffect, useMemo, useRef } from "react";
import { X, Download } from "lucide-react";
import "./title-download.css";

// AniSnatch serves one page per episode, addressed by the AniList id and the episode number.
export const ANISNATCH_BASE = "https://dl.anisnatch.ru/anime/";

export function anisnatchEpisodeUrl(aniListId, episode) {
  return `${ANISNATCH_BASE}${Number(aniListId)}/${Number(episode)}`;
}

// The episode count to list: the announced total, or the episodes already aired for a title still airing.
export function episodeCountFor(anime) {
  const total = Number(anime?.episodes);
  if (Number.isSafeInteger(total) && total > 0) return total;
  const next = Number(anime?.nextAiringEpisode?.episode);
  if (Number.isSafeInteger(next) && next > 1) return next - 1;
  return 0;
}

/** A glass panel in the Crystal Tears style that lists every episode of a title, each one a download link. */
export default function AniSnatchEpisodes({ title, aniListId, episodes, onClose }) {
  const closeRef = useRef(null);
  const list = useMemo(() => Array.from({ length: Math.min(Math.max(episodes, 0), 2000) }, (_, i) => i + 1), [episodes]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dl-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="dl-dialog" role="dialog" aria-modal="true" aria-labelledby="dl-title">
        <header className="dl-head">
          <span className="dl-head-icon" aria-hidden="true"><Download size={18} /></span>
          <div className="dl-head-text">
            <small>Crystal Tears · Downloads</small>
            <h2 id="dl-title">{title}</h2>
            <p>{list.length ? `${list.length} episode${list.length === 1 ? "" : "s"}` : "Episode count not announced yet"}</p>
          </div>
          <button ref={closeRef} type="button" className="dl-close" aria-label="Close downloads" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="dl-body">
          {list.length ? (
            <ol className="dl-episodes" aria-label={`${title} episodes`}>
              {list.map((episode) => (
                <li key={episode}>
                  <a href={anisnatchEpisodeUrl(aniListId, episode)} target="_blank" rel="noopener noreferrer" aria-label={`Download episode ${episode} of ${title} (opens in a new tab)`}>
                    <span className="dl-episode-number">{String(episode).padStart(2, "0")}</span>
                    <span className="dl-episode-label">Episode {episode}</span>
                    <Download size={14} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ol>
          ) : (
            <p className="dl-empty">No episode count is listed for this title yet. Episode 1 is still available:</p>
          )}
          {!list.length && (
            <a className="dl-episode-one" href={anisnatchEpisodeUrl(aniListId, 1)} target="_blank" rel="noopener noreferrer">
              <Download size={14} aria-hidden="true" /> Episode 1
            </a>
          )}
        </div>
        <footer className="dl-foot">Episodes are listed in order. Choose one to download it.</footer>
      </section>
    </div>
  );
}
