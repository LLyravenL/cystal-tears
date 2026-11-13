import React, { useEffect, useMemo, useState } from "react";
import { clearTrace, readTrace } from "./history-trace.js";

// ?vndiag=1 — what this browser can and cannot do.
//
// Three rounds of fixes have gone to a phone none of us can see, so this page asks the browser
// itself. Every row is something that has been a suspect: the archive route, VNDB's own address,
// a picture straight from VNDB's CDN, a picture through our own origin, a local file, the CSS the
// sheet is drawn with, and what the request queue route actually answers — which also says which
// build of the server is live.
//
// It is read-only. Nothing here changes anything.

const VNDB_DIRECT = "https://api.vndb.org/kana/vn";

const CSS_CHECKS = [
  ["inset", "inset: 0px"],
  ["aspect-ratio", "aspect-ratio: 1"],
  ["flex gap", "gap: 1px"],
  ["min()", "width: min(1px, 1px)"],
  ["clamp()", "font-size: clamp(1px, 1px, 1px)"],
  ["place-items", "place-items: center"],
  ["backdrop-filter", "backdrop-filter: blur(1px)"],
  ["position: sticky", "position: sticky"],
  ["object-fit", "object-fit: cover"],
  ["CSS variables", "color: var(--x, red)"],
];

const now = () => (window.performance && performance.now ? performance.now() : Date.now());

async function timed(fn) {
  const start = now();
  try {
    const value = await fn();
    return { ok: true, ms: Math.round(now() - start), value };
  } catch (error) {
    return { ok: false, ms: Math.round(now() - start), value: error };
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const start = now();
    image.onload = () =>
      resolve({ width: image.naturalWidth, height: image.naturalHeight, ms: Math.round(now() - start) });
    image.onerror = () => reject(new Error("the browser refused the picture"));
    image.crossOrigin = "anonymous";
    image.src = url;
    window.setTimeout(() => reject(new Error("no answer in 6 s")), 6000);
  });
}

function Row({ label, state, detail }) {
  const tone = state === "ok" ? "is-ok" : state === "warn" ? "is-warn" : "is-bad";
  return (
    <li className={`vn-diag-row ${tone}`}>
      <span className="vn-diag-dot" aria-hidden="true" />
      <b>{label}</b>
      <span className="vn-diag-detail">{detail}</span>
    </li>
  );
}

export default function VnDiag({ onClose }) {
  const [rows, setRows] = useState([]);
  const [queue, setQueue] = useState(null);
  const [trail, setTrail] = useState(() => readTrace());
  const support = useMemo(() => {
    const out = {};
    for (const [name, rule] of CSS_CHECKS) {
      try {
        out[name] = window.CSS && CSS.supports ? CSS.supports(rule) : false;
      } catch {
        out[name] = false;
      }
    }
    return out;
  }, []);

  useEffect(() => {
    let live = true;
    const push = (row) => {
      if (live) setRows((current) => [...current, row]);
    };

    (async () => {
      const ua = navigator.userAgent || "";
      const chrome = /Chrome\/(\d+)/.exec(ua);
      push({
        label: "This browser",
        state: "warn",
        detail: `${chrome ? `Chrome ${chrome[1]}` : "not Chrome"} · ${window.innerWidth}×${window.innerHeight} · DPR ${window.devicePixelRatio || 1}`,
      });

      for (const [name, rule] of CSS_CHECKS) {
        push({ label: name, state: support[name] ? "ok" : "bad", detail: support[name] ? "supported" : "MISSING" });
      }

      // 1. our own archive route
      const body = {
        filters: ["and", ["search", "=", "clannad"], ["content_rating", "<=", 1]],
        fields: "id,title,image.url",
        results: 3,
      };
      const viaServer = await timed(async () => {
        const res = await fetch("/api/vndb/vn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        return data.results || [];
      });
      push({
        label: "Archive through our server",
        state: viaServer.ok && viaServer.value.length ? "ok" : "bad",
        detail: viaServer.ok
          ? `${viaServer.value.length} results in ${viaServer.ms} ms${viaServer.value[0] ? ` · ${viaServer.value[0].title}` : ""}`
          : `${viaServer.value.message} · ${viaServer.ms} ms`,
      });

      // 2. VNDB's own address, straight from this phone
      const direct = await timed(async () => {
        const res = await fetch(VNDB_DIRECT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()).results || [];
      });
      push({
        label: "Archive straight from VNDB",
        state: direct.ok ? "ok" : "warn",
        detail: direct.ok ? `${direct.value.length} results · ${direct.ms} ms` : `${direct.value.message} · ${direct.ms} ms`,
      });

      // 3. the request queue, which also names the server build - asked before the pictures so
      // it appears immediately instead of waiting on a picture that may hang
      const queueResult = await timed(async () => {
        const res = await fetch("/api/vn/requests", { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
      if (queueResult.ok) {
        const q = queueResult.value;
        setQueue(q);
        const build = Number.isFinite(q.limit)
          ? "current (public queue, five a month)"
          : q.signedIn !== undefined
            ? "older (#119)"
            : "oldest (#118)";
        push({ label: "Request queue route", state: Number.isFinite(q.limit) ? "ok" : "bad", detail: `server build: ${build}` });
        push({
          label: "Queue",
          state: "ok",
          detail: Number.isFinite(q.limit)
            ? `${q.used} of ${q.limit} used this month · ${q.count} on the list`
            : `owner ${q.owner ? "yes" : "no"} · ${q.count || 0} on the list`,
        });
      } else {
        push({ label: "Request queue route", state: "bad", detail: queueResult.value.message });
      }

      // 4. a real cover, both ways
      const sample = viaServer.ok && viaServer.value[0] && viaServer.value[0].image
        ? viaServer.value[0].image.url
        : "https://t.vndb.org/cv/42/2742.jpg";
      const absolute = sample.startsWith("//") ? `https:${sample}` : sample;

      const [proxied, fromCdn, local] = await Promise.all([
        timed(() => loadImage(`/api/vndb/img?u=${encodeURIComponent(absolute.replace(/^http:/, "https:"))}`)),
        timed(() => loadImage(absolute)),
        timed(() => loadImage("/vn-air-2k.jpg")),
      ]);
      push({
        label: "A cover through our server",
        state: proxied.ok ? "ok" : "bad",
        detail: proxied.ok
          ? `${proxied.value.width}×${proxied.value.height} · ${proxied.value.ms} ms`
          : `${proxied.value.message} · ${proxied.ms} ms`,
      });

      push({
        label: "The same cover from VNDB's CDN",
        state: fromCdn.ok ? "ok" : "warn",
        detail: fromCdn.ok
          ? `${fromCdn.value.width}×${fromCdn.value.height} · ${fromCdn.value.ms} ms`
          : `${fromCdn.value.message} · ${fromCdn.ms} ms`,
      });

      push({
        label: "A picture stored on the site",
        state: local.ok ? "ok" : "bad",
        detail: local.ok ? `${local.value.width}×${local.value.height} · ${local.value.ms} ms` : `${local.value.message}`,
      });
    })();

    return () => {
      live = false;
    };
  }, [support]);

  return (
    <div className="vn-diag" role="dialog" aria-label="Browser diagnostics">
      <div className="vn-diag-inner">
        <header>
          <div>
            <strong>What this phone can do</strong>
            <p>Read-only checks for the Visual Novels page. Screenshot this and send it over.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close diagnostics">
            Close
          </button>
        </header>
        <ul className="vn-diag-list">
          {rows.map((row, index) => (
            <Row key={`${row.label}-${index}`} {...row} />
          ))}
          {rows.length < 3 && <li className="vn-diag-row is-warn"><span className="vn-diag-dot" /><b>Working…</b></li>}
        </ul>
        <section className="vn-diag-trace">
          <header className="vn-diag-trace-head">
            <b>Back button, recorded</b>
            <button
              type="button"
              onClick={() => {
                clearTrace();
                setTrail([]);
              }}
            >
              Clear
            </button>
          </header>
          {trail.length === 0 ? (
            <p className="vn-diag-trace-empty">
              Nothing recorded yet. Move through Visual Novels, press Back the way it goes wrong,
              then open this page again — the tape is kept for the tab.
            </p>
          ) : (
            <ol className="vn-diag-trace-list">
              {trail.slice(-14).map((entry, index) => (
                <li key={`${entry.at}-${index}`}>
                  <span>{entry.at}</span>
                  <b>{entry.kind}</b>
                  <em>{entry.marker}</em>
                  <i>len {entry.len}</i>
                </li>
              ))}
            </ol>
          )}
        </section>

        {queue && (
          <details className="vn-diag-raw">
            <summary>The queue route, exactly as it answered</summary>
            <pre>{JSON.stringify(queue, null, 2).slice(0, 900)}</pre>
          </details>
        )}
      </div>
    </div>
  );
}
