import React, { useEffect, useState } from "react";
import { apiFetch } from "./network.js";
const cache = new Map();
export function useEpisodeImages(id) {
  const [revision, setRevision] = useState(0),
    [state, setState] = useState({
      id,
      items: [],
      sources: [],
      loading: true,
      error: "",
    });
  useEffect(() => {
    let cancel = false;
    setState({ id, items: [], sources: [], loading: true, error: "" });
    if (!cache.has(id))
      cache.set(
        id,
        apiFetch(`/api/episodes/${id}`)
          .then(async (r) => {
            if (
              !(r.headers.get("content-type") || "").includes(
                "application/json",
              )
            )
              throw Error(
                "The episode-image API is missing. Start the full server or check your Netlify API proxy.",
              );
            const d = await r.json();
            if (!r.ok) throw Error(d.error || "Episode images could not load.");
            return d;
          })
          .catch((e) => {
            cache.delete(id);
            throw e;
          }),
      );
    cache
      .get(id)
      .then((d) => {
        if (!cancel) setState({ ...d, id, loading: false, error: "" });
      })
      .catch((e) => {
        if (!cancel)
          setState({
            id,
            items: [],
            sources: [],
            loading: false,
            error: e.message,
          });
      });
    return () => {
      cancel = true;
    };
  }, [id, revision]);
  const result =
    state.id === id
      ? state
      : { id, items: [], sources: [], loading: true, error: "" };
  return {
    ...result,
    revision,
    retry: () => {
      cache.delete(id);
      setRevision((v) => v + 1);
    },
  };
}
export function EpisodeSources({ art }) {
  return (
    <div className="episode-art-source">
      <p>
        {art.loading ? (
          "Loading episode pictures…"
        ) : (
          <>
            {art.error ? (
              <span role="alert">{art.error}</span>
            ) : (
              <>
                {art.items.length
                  ? `${art.items.length} episode pictures available. `
                  : "No episode pictures supplied for this title. "}
                {art.sources?.map((s, i) => (
                  <React.Fragment key={s.name}>
                    {i > 0 ? " · " : ""}
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.name}
                    </a>
                  </React.Fragment>
                ))}
              </>
            )}
            {art.notice && <span> {art.notice}</span>}
          </>
        )}
      </p>
      <button
        className="retry-episode-images"
        onClick={art.retry}
        disabled={art.loading}
      >
        Retry images
      </button>
    </div>
  );
}
