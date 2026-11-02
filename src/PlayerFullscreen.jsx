import React, { useEffect, useRef, useState } from "react";
import { Maximize, Minimize } from "lucide-react";
import {
  activeFullscreenElement,
  enterElementFullscreen,
  exitElementFullscreen,
} from "./player-fullscreen.js";
import "./player-fullscreen.css";

// Keep this wrapper mounted while entering/leaving fullscreen. Replacing or
// reparenting an iframe would restart playback and, for YouTube, break sync.
export default function PlayerFullscreen({ enabled = false, className = "", label = "Video", children }) {
  const frame = useRef(null);
  const control = useRef(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const enabledNow = useRef(enabled);
  enabledNow.current = enabled;
  const [mode, setMode] = useState(null); // null | "native" | "expanded"
  const [notice, setNotice] = useState("");

  useEffect(() => {
    alive.current = true;
    const node = frame.current;
    const doc = node?.ownerDocument;
    if (!doc) return;
    const sync = () => {
      const own = activeFullscreenElement(doc) === node;
      setMode((current) => own ? "native" : current === "native" ? null : current);
      setNotice("");
    };
    doc.addEventListener("fullscreenchange", sync);
    doc.addEventListener("webkitfullscreenchange", sync);
    return () => {
      alive.current = false;
      doc.removeEventListener("fullscreenchange", sync);
      doc.removeEventListener("webkitfullscreenchange", sync);
      void exitElementFullscreen(node);
    };
  }, []);

  // A host can switch a room to another server while a guest is fullscreen.
  // Leave fullscreen when the new selection is not one of the two allowed sources.
  useEffect(() => {
    if (enabled) return;
    setMode(null);
    setNotice("");
    void exitElementFullscreen(frame.current);
  }, [enabled]);

  // Browsers normally reserve Escape for leaving native fullscreen. Handle it
  // explicitly too, so embedded WebViews that deliver the key but not the UA
  // shortcut still have the same exit behaviour as the viewport fallback.
  useEffect(() => {
    if (mode !== "native") return;
    const doc = frame.current?.ownerDocument;
    if (!doc) return;
    const onKey = (event) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      event.preventDefault();
      void exitElementFullscreen(frame.current).then((exited) => {
        if (exited && alive.current) setMode(null);
      });
    };
    doc.addEventListener("keydown", onKey);
    return () => doc.removeEventListener("keydown", onKey);
  }, [mode]);

  // Viewport fallback for browsers/embeds that deny element fullscreen. This
  // does not reparent the iframe, and explicitly identifies itself as expanded view.
  useEffect(() => {
    if (mode !== "expanded") return;
    const doc = frame.current?.ownerDocument;
    const body = doc?.body;
    if (!doc || !body) return;
    const previousOverflow = body.style.overflow;
    const hadClass = body.classList.contains("ct-player-expanded");
    body.classList.add("ct-player-expanded");
    body.style.overflow = "hidden";
    control.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        setMode(null);
        setNotice("");
      }
    };
    doc.addEventListener("keydown", onKey);
    return () => {
      doc.removeEventListener("keydown", onKey);
      body.style.overflow = previousOverflow;
      if (!hadClass) body.classList.remove("ct-player-expanded");
    };
  }, [mode]);

  async function toggle() {
    const node = frame.current;
    if (!enabledNow.current || !node || busy.current) return;
    busy.current = true;
    setNotice("");
    try {
      if (mode) {
        if (mode === "expanded") {
          setMode(null);
        } else {
          const exited = await exitElementFullscreen(node);
          if (!alive.current) return;
          if (exited) setMode(null);
          else setNotice("Press Esc to leave full screen.");
        }
        return;
      }
      const entered = await enterElementFullscreen(node);
      if (!alive.current) return;
      if (!enabledNow.current) {
        if (entered) await exitElementFullscreen(node);
        return;
      }
      if (entered) {
        setMode("native");
      } else {
        setMode("expanded");
        setNotice("Browser full screen is unavailable. Expanded view is on.");
      }
    } finally {
      busy.current = false;
    }
  }

  const expanded = mode === "expanded";
  const exitLabel = expanded ? "Exit expanded view" : "Exit full screen";
  const Icon = mode ? Minimize : Maximize;
  return (
    <div
      ref={frame}
      className={`${className} fullscreen-player${mode ? ` fullscreen-player--${mode}` : ""}`}
      data-player-fullscreen={enabled ? mode || "off" : "unsupported"}
      role="region"
      aria-label={`${label} player`}
    >
      {children}
      {enabled && (
        <div className="player-fullscreen-controls">
          <button
            ref={control}
            type="button"
            className="player-fullscreen-button"
            onClick={toggle}
            aria-label={`${mode ? exitLabel : "Enter full screen"} for ${label}`}
            aria-pressed={!!mode}
            title={mode ? exitLabel : "Full screen"}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{mode ? exitLabel : "Full screen"}</span>
          </button>
          {notice && <p className="player-fullscreen-notice" role="status">{notice}</p>}
        </div>
      )}
    </div>
  );
}
