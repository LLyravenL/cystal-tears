import React, { useState } from "react";
import "./christmas-tree.css";

// A private box for wishes to the developer. Shown only in Christmas mode.
// The wish goes to the server and is never displayed on the site.
export default function ChristmasWishes() {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState({ state: "idle", error: "" });

  async function send(event) {
    event.preventDefault();
    if (!message.trim()) return;
    setStatus({ state: "sending", error: "" });
    try {
      const access = await fetch("/api/access", { cache: "no-store" }).then((r) => r.json());
      const response = await fetch("/api/wishes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": access.csrf || "" },
        body: JSON.stringify({ name: name.trim(), message: message.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || "The wish could not be sent. Please try again.");
      setMessage("");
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
        <p>Only the developer can read this. It is never shown on the site.</p>
      </div>
      <form className="xt-wishes-form" onSubmit={send}>
        <label>
          <span>Your name (optional)</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Anonymous" />
        </label>
        <label>
          <span>Your wish</span>
          <textarea value={message} maxLength={600} rows={4} required onChange={(e) => setMessage(e.target.value)} placeholder="Write a little Christmas wish…" />
        </label>
        <div className="xt-wishes-actions">
          <button type="submit" disabled={status.state === "sending" || !message.trim()}>
            {status.state === "sending" ? "Sending…" : "Send wish"}
          </button>
          {status.state === "sent" && <span className="xt-wishes-ok" role="status">Thank you. Your wish is on its way.</span>}
          {status.state === "error" && <span className="xt-wishes-error" role="alert">{status.error}</span>}
        </div>
      </form>
    </section>
  );
}
