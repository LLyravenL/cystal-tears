import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./App.css";
import "./tv.css";
import { installTv } from "./tv.js";
import { applyChristmas, readChristmas } from "./site-theme.js";
import "./christmas-theme.css";
import "./xmas-toggle.css";

// Apply the saved Christmas decoration before the first paint.
applyChristmas(readChristmas());

createRoot(document.getElementById("root")).render(<App />);

// A television remote is a keyboard with four arrows: give them somewhere to go. This does nothing
// at all on a phone, a tablet or a computer — it only wakes up when the browser says it is a set.
installTv();

// Register the service worker only in production builds, so development never serves stale files.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
  // Once a new service worker takes control (a new deploy), reload once so users get the fresh
  // bundle instead of being held on the old one. Only reload when a controller already existed at
  // load time (i.e. an update landed in a tab that was already under the old SW), and never more
  // than once per tab — sessionStorage is guards against any stray loop.
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    if (sessionStorage.getItem("ct-sw-reload")) return;
    sessionStorage.setItem("ct-sw-reload", "1");
    window.location.reload();
  });
}
