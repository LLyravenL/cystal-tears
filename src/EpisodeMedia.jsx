import React, { useEffect, useState } from "react";
import { apiFetch } from "./network.js";
import { fetchTMDbEpisodeArt } from "./catalogue.js";
import { curatedEpisodeArt } from "./episode-art.js";
import { userTitleBackdrop } from "./title-banners.js";

// Episode picture lists, cached per anime and title details for the session.
// A failed load retries on its own (3 s, 8 s, then 20 s). There is no retry button.
const RETRY_DELAYS = [3000, 8000, 20000];
const cache = new Map();

function episodeUrl(id, meta) {
  const q = new URLSearchParams({
    title: meta.title || "",
    alt: meta.alt || "",
    year: String(meta.year || ""),
    episodes: String(meta.episodes || ""),
  });
  return `/api/episodes/${id}?${q.toString()}`;
}

function load(url) {
  if (!cache.has(url)) {
    const work = apiFetch(url)
      .then(async (r) => {
        if (!(r.headers.get("content-type") || "").includes("application/json"))
          throw Error("The episode API is not reachable right now.");
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Episode pictures could not load.");
        return d;
      })
      .catch((e) => {
        cache.delete(url);
        throw e;
      });
    cache.set(url, work);
  }
  return cache.get(url);
}

// meta: { title, alt, year, episodes } from the anime already on the page.
export function useEpisodeImages(id, meta = {}) {
  const url = episodeUrl(id, meta);
  const [revision, setRevision] = useState(0);
  const [tmdb, setTmdb] = useState({ key: '', data: null });
  const tmdbKey = JSON.stringify([id, meta.title, meta.alt, meta.year, meta.episodes, meta.format, meta.aniListId, meta.grouped, meta.bannerOnly]);
  useEffect(() => {
    let cancelled = false;
    setTmdb({ key: tmdbKey, data: null });
    if (!meta.grouped && !meta.bannerOnly && !curatedEpisodeArt(id) && !userTitleBackdrop(id, meta.aniListId)) {
      fetchTMDbEpisodeArt({ malId: id, names: [meta.title, meta.alt], year: meta.year, episodes: meta.episodes, format: meta.format })
        .then(data => { if (!cancelled) setTmdb({ key: tmdbKey, data }); });
    }
    return () => { cancelled = true; };
  }, [tmdbKey]);
  const [state, setState] = useState({ url, items: [], sources: [], loading: true, error: "" });

  useEffect(() => {
    let cancel = false;
    let timer = null;
    if (meta.bannerOnly) return undefined;
    setState({ url, items: [], sources: [], loading: true, error: "" });
    const attempt = (n) => {
      load(url)
        .then((d) => {
          if (!cancel) setState({ ...d, url, loading: false, error: "" });
        })
        .catch((e) => {
          if (cancel) return;
          if (n < RETRY_DELAYS.length) {
            timer = setTimeout(() => attempt(n + 1), RETRY_DELAYS[n]);
            return;
          }
          setState({ url, items: [], sources: [], loading: false, error: e.message });
        });
    };
    attempt(0);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [url, revision, meta.bannerOnly]);

  const result = meta.bannerOnly ? { url, items: [], sources: [], loading: false, error: "" } : state.url === url ? state : { url, items: [], sources: [], loading: true, error: "" };
  const preferred = !meta.bannerOnly && !userTitleBackdrop(id, meta.aniListId) ? curatedEpisodeArt(id) || (tmdb.key === tmdbKey ? tmdb.data : null) : null;
  const merged = new Map(result.items.map(item => [item.number, item]));
  for (const item of preferred?.items || []) {
    const previous = merged.get(item.number);
    merged.set(item.number, { ...item, fallbackThumbnail: previous?.thumbnail || '' });
  }
  return {
    ...result,
    items: [...merged.values()].sort((a, b) => a.number - b.number),
    sources: [...(preferred?.sources || []), ...(result.sources || [])],
    loading: preferred ? false : result.loading,
    error: preferred ? '' : result.error,
    notice: preferred ? '' : result.notice,
    revision,
    retry: () => {
      cache.delete(url);
      setRevision((v) => v + 1);
    },
  };
}

export function EpisodeSources({ art, preferredBanner = "", fallbackBanner = false }) {
  const withPictures = (art.items || []).filter((e) => e.thumbnail).length;
  return (
    <div className="episode-art-source">
      <p>
        {preferredBanner ? (
          "Using the selected title banner for episode artwork when available."
        ) : art.loading ? (
          "Loading episode pictures…"
        ) : art.error ? (
          <span role="alert">{art.error}</span>
        ) : (
          <>
            {withPictures
              ? `${withPictures} episode pictures from `
              : "No episode pictures available for this title. "}
            {art.sources?.map((s, i) => (
              <React.Fragment key={s.name}>
                {i > 0 ? " · " : ""}
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.name}
                </a>
              </React.Fragment>
            ))}
            {art.notice && withPictures > 0 && <span> {art.notice}</span>}
          </>
        )}
      </p>
      {!preferredBanner && fallbackBanner && <p>Missing episode pictures use the title banner.</p>}
    </div>
  );
}
