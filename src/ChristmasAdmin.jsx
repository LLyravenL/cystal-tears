import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import "./christmas-tree.css";

// The private wish inbox. It opens only with the password, which the server checks against its secret.
// Nothing is kept after the panel locks: the wishes and photos live in memory only.
export default function ChristmasAdmin() {
  const [password, setPassword] = useState("");
  const [wishes, setWishes] = useState(null);
  const [photos, setPhotos] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Free the photo previews when the panel locks or closes.
  useEffect(() => () => {
    Object.values(photos).forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);

  async function loadPhotos(list, token) {
    const names = list.flatMap((w) => w.photos || []);
    const entries = await Promise.all(names.map(async (name) => {
      try {
        const r = await fetch(`/api/admin/wish-photos/${encodeURIComponent(name)}`, { cache: "no-store", headers: { "X-Admin-Token": token } });
        if (!r.ok) return null;
        return [name, URL.createObjectURL(await r.blob())];
      } catch {
        return null;
      }
    }));
    setPhotos(Object.fromEntries(entries.filter(Boolean)));
  }

  async function unlock(event) {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/wishes", { cache: "no-store", headers: { "X-Admin-Token": password } });
      if (r.status === 404) throw Error("Wrong password.");
      if (!r.ok) throw Error("The wishes could not be opened right now.");
      const data = await r.json();
      const list = [...data.wishes].reverse();
      setWishes(list);
      await loadPhotos(list, password);
      setPassword("");
    } catch (err) {
      setError(err.message || "The wishes could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  if (!wishes) {
    return (
      <form className="xt-admin-lock" onSubmit={unlock}>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoComplete="off"
          aria-label="Password"
        />
        <button type="submit" disabled={busy || !password}>
          <Lock size={13} aria-hidden="true" /> {busy ? "Opening…" : "Open"}
        </button>
        {error && <p className="xt-admin-error" role="alert">{error}</p>}
      </form>
    );
  }

  return (
    <div className="xt-admin-body">
      <div className="xt-admin-head">
        <span className="xt-admin-count">{wishes.length} wish{wishes.length === 1 ? "" : "es"}</span>
        <button type="button" className="xt-see-all" onClick={() => { setWishes(null); setPhotos({}); }}>Lock</button>
      </div>
      <div className="xt-admin-list">
        {wishes.map((wish) => (
          <article className="xt-admin-item" key={wish.id}>
            <div className="xt-admin-meta">
              <span>{wish.name || "Anonymous"}</span>
              <time dateTime={wish.at}>{new Date(wish.at).toLocaleString()}</time>
            </div>
            {wish.message && <p className="xt-admin-msg">{wish.message}</p>}
            {wish.photos?.length > 0 && (
              <div className="xt-admin-photos">
                {wish.photos.map((name) => (
                  photos[name]
                    ? <img key={name} src={photos[name]} alt={`Photo from ${wish.name || "Anonymous"}`} />
                    : <span key={name} className="xt-admin-missing">Photo unavailable</span>
                ))}
              </div>
            )}
          </article>
        ))}
        {wishes.length === 0 && <p className="xt-admin-msg">No wishes yet.</p>}
      </div>
    </div>
  );
}
