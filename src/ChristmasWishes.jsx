import React, { useRef, useState } from "react";
import "./christmas-tree.css";

// A private box for wishes to the developer. Shown only in Christmas mode, right under the tree.
// Anyone can send as many wishes as they like: text, and up to four photos per wish.
// The wish goes to the server and is never displayed on the site.
const MAX_PHOTOS = 4;
const MAX_EDGE = 1280;
const MAX_BYTES = 1.5 * 1024 * 1024;

const dataUrlBytes = (url) => Math.floor((url.length - url.indexOf(",") - 1) * 0.75);

// Shrinks a photo to a moderate JPEG so it travels quickly. Throws if it still cannot fit.
async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  for (const quality of [0.86, 0.72, 0.55]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (dataUrlBytes(url) <= MAX_BYTES) return url;
  }
  throw Error("That photo is too large. Please choose a smaller one.");
}

export default function ChristmasWishes() {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState([]);
  const [status, setStatus] = useState({ state: "idle", error: "" });
  const fileInput = useRef(null);
  const canSend = (message.trim() || photos.length > 0) && status.state !== "sending" && status.state !== "reading";

  async function addPhotos(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0 || files.length === 0) return;
    setStatus({ state: "reading", error: "" });
    try {
      const added = [];
      for (const file of files.slice(0, room)) {
        if (!file.type.startsWith("image/")) throw Error("Please choose picture files.");
        added.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, url: await shrinkPhoto(file) });
      }
      setPhotos((current) => [...current, ...added]);
      setStatus({ state: "idle", error: "" });
    } catch (error) {
      setStatus({ state: "error", error: error.message || "That photo could not be added." });
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!canSend) return;
    setStatus({ state: "sending", error: "" });
    try {
      const access = await fetch("/api/access", { cache: "no-store" }).then((r) => r.json());
      const response = await fetch("/api/wishes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": access.csrf || "" },
        body: JSON.stringify({ name: name.trim(), message: message.trim(), photos: photos.map((p) => p.url) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || "The wish could not be sent. Please try again.");
      setMessage("");
      setPhotos([]);
      setStatus({ state: "sent", error: "" });
    } catch (error) {
      setStatus({ state: "error", error: error.message || "The wish could not be sent." });
    }
  }

  return (
    <section className="xt-wishes glass" aria-labelledby="xt-wishes-title">
      <div className="xt-wishes-copy">
        <p className="xt-eyebrow">A wish for the developer</p>
        <h2 id="xt-wishes-title">Send a Christmas wish</h2>
        <p>Write as many wishes as you like, and add up to four photos to each. Only the developer can read them. They are never shown on the site.</p>
      </div>
      <form className="xt-wishes-form" onSubmit={send}>
        <label>
          <span>Your name (optional)</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Anonymous" />
        </label>
        <label>
          <span>Your wish</span>
          <textarea value={message} maxLength={600} rows={4} onChange={(e) => setMessage(e.target.value)} placeholder="Write a little Christmas wish…" />
        </label>
        <div className="xt-wishes-photos">
          {photos.map((photo, i) => (
            <div className="xt-wishes-thumb" key={photo.id}>
              <img src={photo.url} alt={`Photo ${i + 1} for your wish`} />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((current) => current.filter((p) => p.id !== photo.id))}>×</button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <>
              <button type="button" className="xt-wishes-add" onClick={() => fileInput.current?.click()}>Add photo{photos.length ? "s" : ""} ({photos.length}/{MAX_PHOTOS})</button>
              <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
            </>
          )}
        </div>
        <div className="xt-wishes-actions">
          <button type="submit" disabled={!canSend}>
            {status.state === "sending" ? "Sending…" : status.state === "reading" ? "Preparing photos…" : "Send wish"}
          </button>
          {status.state === "sent" && <span className="xt-wishes-ok" role="status">Thank you. Your wish is on its way.</span>}
          {status.state === "error" && <span className="xt-wishes-error" role="alert">{status.error}</span>}
        </div>
      </form>
    </section>
  );
}
