import React, { useMemo, useState } from "react";
import { createProbe } from "./anigato-probe.js";

// A field test for the AniGato / 1337Embed frame: fire candidate control messages at it and read
// back whatever answers. This exists because the embed's docs promise no command channel, while its
// own playground ships an option the docs never mention — so the honest way to find out is to ask
// the frame directly instead of trusting either.
export default function AnigatoProbePanel({ frame, src }) {
  const [state, setState] = useState("idle"); // idle | running | done
  const [rows, setRows] = useState([]);
  const origin = useMemo(() => { try { return new URL(src).origin; } catch { return ""; } }, [src]);
  const replies = rows.filter((row) => row.kind === "reply");

  const run = () => {
    if (state === "running") return;
    setRows([]);
    setState("running");
    const probe = createProbe({
      frame,
      origin,
      onResult: (next) => setRows(next),
      onDone: () => setState("done"),
    });
    probe.start();
  };

  const copy = () => {
    const text = JSON.stringify(rows.map(({ at, ...rest }) => rest), null, 2);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(() => {});
  };

  return (
    <section className="anigato-probe" aria-label="AniGato control-message test">
      <header>
        <strong>{state === "running" ? "Asking the frame…" : state === "done" ? "Test finished" : "Does this player take commands?"}</strong>
        <span className="anigato-probe-actions">
          <button type="button" onClick={run} disabled={state === "running"}>{state === "done" ? "Run again" : "Run test"}</button>
          {rows.length > 0 && <button type="button" onClick={copy}>Copy JSON</button>}
        </span>
      </header>
      {state === "idle" && (
        <p>
          Sends 13 candidate play/pause/seek messages to this frame, one every half second, and records
          everything that comes back. Position beats (<code>time</code>, <code>ready</code>) are listed but ignored —
          we are looking for any reply the docs do not describe.
        </p>
      )}
      {state !== "idle" && (
        <p className={replies.length ? "anigato-probe-verdict found" : "anigato-probe-verdict"}>
          {replies.length
            ? `${replies.length} undocumented repl${replies.length === 1 ? "y" : "ies"} — the frame is talking back.`
            : state === "done"
              ? "No undocumented replies. The frame ignored every command, which matches the docs."
              : "Listening…"}
        </p>
      )}
      {rows.length > 0 && (
        <ol className="anigato-probe-log">
          {rows.slice(-40).map((row, index) => (
            <li key={`${row.at}-${index}`} className={`kind-${row.kind}`}>
              <b>{row.step}</b>
              <em>{row.type}</em>
              <span>{row.source || "—"}</span>
              {row.keys?.length ? <small>{row.keys.join(", ")}</small> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
