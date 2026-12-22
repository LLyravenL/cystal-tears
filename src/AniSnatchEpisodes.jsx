import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X, Download } from "lucide-react";
import { apiJson } from "./network.js";
import { fetchJikan } from "./catalogue.js";
import "./title-download.css";

// AniSnatch serves one page per episode, addressed by the MyAnimeList id and the episode number.
export const ANISNATCH_BASE = "https://dl.anisnatch.ru/anime/";
export const DOWNLOAD_PAGE_SIZE = 50;

// Defensive caps so a malformed or absurdly large episode total can never
// produce a runaway DOM (which is what froze the tab for long shows like
// Naruto and Detective Conan before the list was paginated).
const MAX_EPISODE_TOTAL = 10000;
const MAX_PAGE_OPTIONS = 60;

export function anisnatchEpisodeUrl(malId, episode) {
  return `${ANISNATCH_BASE}${Number(malId)}/${Number(episode)}`;
}

function positiveCount(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

// The announced total or the episodes already aired for a title still airing.
export function episodeCountFor(anime) {
  const next = positiveCount(anime?.nextAiringEpisode?.episode ?? anime?.nextAiringEpisode);
  return Math.max(positiveCount(anime?.episodes), next > 1 ? next - 1 : 0);
}

function latestListedEpisode(result) {
  if (!Array.isArray(result?.data)) return 0;
  return result.data.reduce((latest, entry) => Math.max(latest, positiveCount(entry?.mal_id ?? entry?.number)), 0);
}

export async function lookupDownloadEpisodes(aniListId, malId) {
  const id = positiveCount(aniListId);
  if (id) {
    try {
      const response = await apiJson('/api/anilist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'query ($id: Int!) { Media(id: $id, type: ANIME) { episodes nextAiringEpisode { episode } } }', variables: { id } }),
        timeout: 12000,
      });
      const count = episodeCountFor(response?.data?.Media);
      if (count) return count;
    } catch { /* The list remains browsable even if AniList is unavailable. */ }
  }
  const mal = positiveCount(malId);
  if (!mal) return 0;
  try {
    const first = await fetchJikan(`anime/${mal}/episodes`, { persist: false });
    const lastPage = positiveCount(first?.pagination?.last_visible_page);
    if (lastPage > 1) {
      const last = await fetchJikan(`anime/${mal}/episodes?page=${lastPage}`, { persist: false }).catch(() => null);
      return Math.max(latestListedEpisode(first), latestListedEpisode(last));
    }
    return latestListedEpisode(first);
  } catch { return 0; }
}

/** A glass panel in the Crystal Tears style; only the current 50 episode links are rendered. */
export default function AniSnatchEpisodes({ title, aniListId, malId, episodes, status, onClose }) {
  const closeRef = useRef(null);
  const bodyRef = useRef(null);
  const [page, setPage] = useState(0);
  const [remoteCount, setRemoteCount] = useState(0);
  const known = positiveCount(episodes);
  const total = Math.min(Math.max(known, remoteCount), MAX_EPISODE_TOTAL);
  const unreleased = status === 'NOT_YET_RELEASED' && !total;
  const pageCount = total ? Math.ceil(total / DOWNLOAD_PAGE_SIZE) : page + 2;
  // Never render more than MAX_PAGE_OPTIONS <option>s, even when the total is huge.
  const visiblePageOptions = useMemo(() => {
    if (pageCount <= MAX_PAGE_OPTIONS) return Array.from({ length: pageCount }, (_, i) => i);
    const half = Math.floor(MAX_PAGE_OPTIONS / 2);
    const start = Math.max(0, Math.min(page - half, pageCount - MAX_PAGE_OPTIONS));
    return Array.from({ length: MAX_PAGE_OPTIONS }, (_, i) => start + i);
  }, [pageCount, page]);
  const firstEpisode = page * DOWNLOAD_PAGE_SIZE + 1;
  const list = useMemo(() => Array.from({ length: unreleased ? 0 : Math.min(DOWNLOAD_PAGE_SIZE, total ? Math.max(0, total - page * DOWNLOAD_PAGE_SIZE) : DOWNLOAD_PAGE_SIZE) }, (_, i) => firstEpisode + i), [total, page, firstEpisode, unreleased]);

  useEffect(() => {
    setPage(0);
    setRemoteCount(0);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [malId]);

  useEffect(() => {
    if (known || unreleased) return undefined;
    let active = true;
    lookupDownloadEpisodes(aniListId, malId).then((count) => { if (active) setRemoteCount(count); });
    return () => { active = false; };
  }, [aniListId, malId, known, unreleased]);

  useEffect(() => {
    if (total && page >= Math.ceil(total / DOWNLOAD_PAGE_SIZE)) setPage(Math.ceil(total / DOWNLOAD_PAGE_SIZE) - 1);
  }, [total, page]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const changePage = (next) => {
    const selected = Math.max(0, total ? Math.min(next, pageCount - 1) : next);
    setPage(selected);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  // Mounted on <body>, so the title page's size and effects never affect where or how fast it draws.
  return createPortal(
    <div className="dl-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="dl-dialog" role="dialog" aria-modal="true" aria-labelledby="dl-title">
        <header className="dl-head">
          <span className="dl-head-icon" aria-hidden="true"><Download size={18} /></span>
          <div className="dl-head-text">
            <small>Crystal Tears · Downloads</small>
            <h2 id="dl-title">{title}</h2>
            <p aria-live="polite">{total ? `${total} episode${total === 1 ? '' : 's'}` : 'Episode count not announced yet'}</p>
          </div>
          <button ref={closeRef} type="button" className="dl-close" aria-label="Close downloads" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        {!unreleased && (pageCount > 1 || page > 0) && (
          <nav className="dl-pagination" aria-label="Download episode groups">
            <button type="button" className="soft-button" disabled={page === 0} aria-label="Previous episode group" onClick={() => changePage(page - 1)}><ChevronLeft size={15} /></button>
            <select aria-label="Episode range" value={page} onChange={(event) => changePage(Number(event.target.value))}>
              {visiblePageOptions.map((i) => <option value={i} key={i}>{i * DOWNLOAD_PAGE_SIZE + 1}–{total ? Math.min((i + 1) * DOWNLOAD_PAGE_SIZE, total) : (i + 1) * DOWNLOAD_PAGE_SIZE}</option>)}
            </select>
            <button type="button" className="soft-button" disabled={Boolean(total && page >= pageCount - 1)} aria-label="Next episode group" onClick={() => changePage(page + 1)}><ChevronRight size={15} /></button>
          </nav>
        )}
        <div className="dl-body" ref={bodyRef}>
          {list.length ? (
            <ol className="dl-episodes" aria-label={`${title} episodes`} start={firstEpisode}>
              {list.map((episode) => (
                <li key={episode}>
                  <a href={anisnatchEpisodeUrl(malId, episode)} target="_blank" rel="noopener noreferrer" aria-label={`Download episode ${episode} of ${title} (opens in a new tab)`}>
                    <span className="dl-episode-number">{String(episode).padStart(2, '0')}</span>
                    <span className="dl-episode-label">Episode {episode}</span>
                    <Download size={14} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ol>
          ) : (
            <>
              <p className="dl-empty">No episode count is listed for this title yet. Episode 1 is still available:</p>
              <a className="dl-episode-one" href={anisnatchEpisodeUrl(malId, 1)} target="_blank" rel="noopener noreferrer">
                <Download size={14} aria-hidden="true" /> Episode 1
              </a>
            </>
          )}
        </div>
        <footer className="dl-foot">{list.length ? `Showing episodes ${firstEpisode}–${list[list.length - 1]}. Choose one to download it.` : 'Episodes are listed in order. Choose one to download it.'}</footer>
      </section>
    </div>,
    document.body,
  );
}
