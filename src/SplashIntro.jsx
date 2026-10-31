import { useEffect, useState } from "react";
import "./splash.css";

// Animated intro shown over the app on each new browser session (or PWA cold start).
// It is purely an overlay: the app underneath mounts and behaves exactly as before.
const TITLE = "Crystal Tears";
const TAGLINE = "A brighter place to watch";
const SEEN_KEY = "ct-intro-seen";
const PARTICLES = 14;

function alreadySeen() {
  try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return false; }
}

function markSeen() {
  try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode: just replay next time */ }
}

export default function SplashIntro() {
  const [phase, setPhase] = useState(() => (alreadySeen() ? "done" : "in"));

  useEffect(() => {
    if (phase === "done") return undefined;
    markSeen();

    const reduce = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const total = reduce ? 700 : 2900;
    const timers = [];

    const finish = () => {
      timers.forEach(clearTimeout);
      setPhase("done");
    };

    timers.push(setTimeout(() => setPhase("out"), total - 520));
    timers.push(setTimeout(finish, total));

    // Tap, click or key press skips the intro.
    window.addEventListener("pointerdown", finish);
    window.addEventListener("keydown", finish);

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("pointerdown", finish);
      window.removeEventListener("keydown", finish);
    };
  }, []);

  if (phase === "done") return null;

  return (
    <div className={`ct-splash ct-splash--${phase}`} aria-hidden="true">
      <div className="ct-splash__glow" />

      <div className="ct-splash__particles">
        {Array.from({ length: PARTICLES }, (_, i) => (
          <span
            key={i}
            style={{
              "--x": `${(i * 37) % 100}%`,
              "--d": `${((i * 0.41) % 3).toFixed(2)}s`,
              "--t": `${8 + ((i * 3) % 7)}s`,
              "--s": `${4 + ((i * 5) % 8)}px`,
            }}
          />
        ))}
      </div>

      <div className="ct-splash__stage">
        <div className="ct-splash__logo">
          <div className="ct-splash__frame">
            <img src="/site-icon.jpg" alt="" width="499" height="400" decoding="async" />
            <span className="ct-splash__sheen" />
          </div>
        </div>

        <div className="ct-splash__title">
          {TITLE.split("").map((ch, i) => (
            <span key={i} style={{ "--i": i }}>{ch === " " ? "\u00a0" : ch}</span>
          ))}
        </div>

        <p className="ct-splash__tag">{TAGLINE}</p>
      </div>
    </div>
  );
}
