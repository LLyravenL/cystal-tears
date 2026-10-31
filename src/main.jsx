import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SplashIntro from "./SplashIntro.jsx";
import "./App.css";

createRoot(document.getElementById("root")).render(
  <>
    <App />
    <SplashIntro />
  </>
);

// Register the service worker only in production builds, so development never serves stale files.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
