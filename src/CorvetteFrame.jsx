import React, { useState } from "react";
import { corvetteUrl, saveCorvetteUrl } from "./corvette.js";
import BilibiliFrame from "./BilibiliFrame.jsx";

export default function CorvetteFrame({ id, episode, title, fallback }) {
  const [custom, setCustom] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const identity = `${id}:${episode}`;
  let storage;
  try { storage = window.localStorage; } catch { /* optional */ }
  const url = custom?.identity === identity ? custom.url : corvetteUrl(storage, id, episode);
  return <div className="corvette-frame">
    {url ? <iframe key={url} src={url} title={`${title} — Corvette episode ${episode}`}
      sandbox="allow-scripts allow-same-origin allow-presentation"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      : fallback ? <BilibiliFrame special={fallback} episode={episode} title={`${title} — Bilibili fallback`} />
      : <div className="corvette-empty"><strong>Corvette · experimental</strong><p>No player link mapped for episode {episode}. Choose another server, or add this episode’s player link.</p></div>}
    <button type="button" className="corvette-edit" onClick={() => { setEditing(!editing); setError(""); setDraft(url || ""); }}>{url ? "Update player link" : "Add player link"}</button>
    {editing && <form className="corvette-form" onSubmit={event => {
      event.preventDefault();
      try { const saved = saveCorvetteUrl(storage, id, episode, draft); setCustom({identity,url:saved}); setEditing(false); setError(""); }
      catch (e) { setError(e.message); }
    }}>
      <label htmlFor={`corvette-${id}-${episode}`}>Episode {episode} player URL</label>
      <input id={`corvette-${id}-${episode}`} type="url" required value={draft} onChange={e => setDraft(e.target.value)} placeholder="https://gotakudl.top/embed/…" />
      <small>Saved for this anime and episode on this browser only. Room guests need their own mapping.</small>
      <div><button type="submit">Use player</button><button type="button" onClick={() => setEditing(false)}>Cancel</button></div>
      {error && <p role="alert">{error}</p>}
    </form>}
  </div>;
}
