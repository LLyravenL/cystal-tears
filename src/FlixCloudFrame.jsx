import React, { useEffect, useState } from "react";
import { apiJson } from "./network.js";

// Shared by the solo player and watch-together rooms. Never reuse a previous
// episode's URL while the next one resolves, or update after an unmount/switch.
export default function FlixCloudFrame({ id, episode, iframeTitle }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${id}:${episode}:${attempt}`;
  useEffect(() => {
    let cancelled = false;
    apiJson(`/api/players/flixcloud/${id}/${episode}`, { timeout: 15000 })
      .then((data) => { if (!cancelled) setResult({ key, url: data.url }); })
      .catch((error) => { if (!cancelled) setResult({ key, error: error.message }); });
    return () => { cancelled = true; };
  }, [key]);
  if (result?.key !== key) return <p className="player-error" role="status">Loading Hennessey · FlixCloud hard subs…</p>;
  if (!result.url) return <div className="player-error" role="alert">
    <p>{result.error || "No hard-subbed source for this episode. Try another server."}</p>
    <button className="soft-button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
  </div>;
  return <iframe key={key} title={iframeTitle} src={result.url} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
}
