import React, { useEffect, useState } from "react";
import { ArrowRight, LockKeyhole, Eye, EyeOff, RefreshCw } from "lucide-react";
import { announceScene } from "./BackgroundMusic.jsx";
export async function lockSite() {
  const a = await fetch("/api/access").then((r) => r.json());
  const r = await fetch("/api/access/lock", {
    method: "POST",
    headers: { "X-CSRF-Token": a.csrf },
  });
  if (r.ok) window.dispatchEvent(new Event("ct-access-expired"));
}
export default function AccessGate({ children }) {
  const [access, setAccess] = useState(null),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [show, setShow] = useState(false);
  useEffect(() => { if (!access?.allowed) announceScene("entrance"); }, [access?.allowed]);
  async function check() {
    setError("");
    try {
      const r = await fetch("/api/access", { cache: "no-store" });
      if (!r.ok)
        throw Error(
          "The entrance server is waking up or unavailable. Please retry in a moment.",
        );
      setAccess(await r.json());
    } catch (e) {
      setAccess({ allowed: false });
      setError(e.message);
    }
  }
  useEffect(() => {
    check();
    const lock = () => {
      setAccess({ allowed: false });
      setPassword("");
      check();
    };
    window.addEventListener("ct-access-expired", lock);
    return () => window.removeEventListener("ct-access-expired", lock);
  }, []);
  async function enter(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let a = access;
      if (!a.csrf) {
        const r = await fetch("/api/access");
        a = await r.json();
      }
      const r = await fetch("/api/access/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": a.csrf },
        body: JSON.stringify({ password }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Unable to enter.");
      setPassword("");
      setAccess(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (access?.allowed) return children;
  return (
    <main className="entrance">
      <div className="entrance-sky" />
      <div className="entrance-orbits" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <section className="entrance-card">
        <div className="entrance-brand">
          <img src="/site-icon.jpg" alt="" />
          <span>
            crystal tears<small>a little corner of the internet</small>
          </span>
        </div>
        <div className="entrance-question">
          <span className="entrance-step">
            a small question before you wander in
          </span>
          <h1>
            Do you know
            <br />
            the way in?
          </h1>
          <p>
            This little world is shared with a few friends.
            <br />
            What’s the secret password?
          </p>
        </div>
        <form onSubmit={enter}>
          <label htmlFor="site-password">Your invitation</label>
          <div className="entrance-field">
            <LockKeyhole size={18} />
            <input
              id="site-password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="The password, please…"
              autoComplete="current-password"
              maxLength={256}
              required
              disabled={!access || busy}
            />
            <button
              type="button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
            >
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <button
            className="entrance-submit"
            disabled={!access || busy || !password.trim()}
          >
            {!access
              ? "Opening the entrance…"
              : busy
                ? "Checking your invitation…"
                : "Let me in"}
            <ArrowRight size={19} />
          </button>
        </form>
        {error && (
          <div className="entrance-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={check}>
              <RefreshCw size={13} />
              Retry connection
            </button>
          </div>
        )}
        <span className="entrance-note">
          take a breath. leave the noisy internet outside.
        </span>
      </section>
    </main>
  );
}
