import React, { useRef, useState } from "react";
import { ImagePlus, Send, X } from "lucide-react";
import "./christmas-tree.css";

// The wish bar, beside the tree. Anyone can send as many wishes as they like: text, and up to four photos per wish.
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
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [photos, setPhotos] = useState([]);
  const [status, setStatus] = useState({ state: "idle", text: "" });
  const [focused, setFocused] = useState(false);
  const nameOpen = focused || name.trim().length > 0;
  const fileInput = useRef(null);
  const busy = status.state === "sending" || status.state === "reading";
  const canSend = (message.trim() || photos.length > 0) && !busy;

  async function addPhotos(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0 || files.length === 0) return;
    setStatus({ state: "reading", text: "Preparing photos…" });
    try {
      const added = [];
      for (const file of files.slice(0, room)) {
        if (!file.type.startsWith("image/")) throw Error("Please choose picture files.");
        added.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, url: await shrinkPhoto(file) });
      }
      setPhotos((current) => [...current, ...added]);
      setStatus({ state: "idle", text: "" });
    } catch (error) {
      setStatus({ state: "error", text: error.message || "That photo could not be added." });
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!canSend) return;
    setStatus({ state: "sending", text: "" });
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
      setStatus({ state: "sent", text: "Thank you. Your wish is on its way." });
      window.dispatchEvent(new Event("wishes:changed"));
    } catch (error) {
      setStatus({ state: "error", text: error.message || "The wish could not be sent." });
    }
  }

  return (
    <form
      className="xt-bar-form"
      onSubmit={send}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <div className={`xt-bar${nameOpen ? " is-open" : ""}`}>
        <div className="xt-bar-name-wrap" aria-hidden={!nameOpen}>
          <div className="xt-bar-name-inner">
            <input
              className="xt-bar-name"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name (optional)"
              aria-label="Your name (optional)"
              tabIndex={nameOpen ? 0 : -1}
            />
          </div>
        </div>
        <div className="xt-bar-row">
        <input
          className="xt-bar-input"
          value={message}
          maxLength={600}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Wish the dev…"
          aria-label="Wish the dev"
        />
        <button type="button" className="xt-bar-icon" aria-label="Add photos" title="Add photos" disabled={photos.length >= MAX_PHOTOS || busy} onClick={() => fileInput.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" />
        </button>
        <button type="submit" className="xt-bar-send" aria-label="Send wish" disabled={!canSend}>
          <Send size={15} aria-hidden="true" />
        </button>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
        </div>
      </div>
      {photos.length > 0 && (
        <div className="xt-bar-photos">
          {photos.map((photo, i) => (
            <div className="xt-bar-thumb" key={photo.id}>
              <img src={photo.url} alt={`Photo ${i + 1} for your wish`} />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((current) => current.filter((p) => p.id !== photo.id))}>
                <X size={11} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      {status.text && <p className={`xt-bar-status is-${status.state}`} role={status.state === "error" ? "alert" : "status"}>{status.text}</p>}
    </form>
  );
}
