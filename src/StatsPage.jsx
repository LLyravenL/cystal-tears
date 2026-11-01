import React, { useEffect, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { apiJson } from "./network.js";
import "./stats.css";

const SHADES = ["#00a8ce", "#164858", "#5fc8dc", "#2b7f93", "#8fd6e4", "#3c6e7a", "#b9e7f0", "#6d9fab"];
const fmt = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

function Card({ title, children, wide }) {
  return (
    <section className={`stats-card ${wide ? "wide" : ""}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Bars({ rows, limit }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  const max = Math.max(1, ...shown.map((r) => r.count));
  return (
    <div className="stats-bars">
      {shown.map((r) => (
        <div className="stats-bar" key={r.label}>
          <span className="stats-bar-label" title={r.label}>{r.label}</span>
          <i aria-hidden="true"><b style={{ width: `${(r.count / max) * 100}%` }} /></i>
          <span className="stats-bar-count">{fmt(r.count)}</span>
        </div>
      ))}
    </div>
  );
}

function Columns({ rows, unit = "" }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="stats-cols" role="img" aria-label={rows.map((r) => `${r.label}: ${r.count}`).join(", ")}>
      {rows.map((r) => (
        <div className="stats-col" key={r.label}>
          <span className="stats-col-count">{fmt(r.count)}{unit}</span>
          <div className="stats-col-track">
            <i style={{ height: `${(r.count / max) * 100}%` }} />
          </div>
          <span className="stats-col-label">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

// Donut built from stroke segments: each slice is a circle arc (r = 15.9155 gives a circumference of 100).
function Donut({ rows }) {
  const total = rows.reduce((a, r) => a + r.count, 0) || 1;
  let offset = 0;
  return (
    <div className="stats-donut">
      <svg viewBox="0 0 42 42" role="img" aria-label={rows.map((r) => `${r.label} ${pct(r.count, total)}%`).join(", ")}>
        <circle cx="21" cy="21" r="15.9155" fill="none" stroke="rgba(22,72,88,0.08)" strokeWidth="5" />
        {rows.map((r, i) => {
          const len = (r.count / total) * 100;
          const el = (
            <circle
              key={r.label}
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke={SHADES[i % SHADES.length]}
              strokeWidth="5"
              strokeDasharray={`${Math.max(0, len - 0.6)} ${100 - len + 0.6}`}
              strokeDashoffset={-offset + 25}
              transform="rotate(-90 21 21)"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <ul className="stats-legend">
        {rows.map((r, i) => (
          <li key={r.label}>
            <i style={{ background: SHADES[i % SHADES.length] }} />
            <span>{r.label}</span>
            <b>{pct(r.count, total)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Kpi({ label, value, hint }) {
  return (
    <div className="stats-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function StatsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setError("");
    apiJson("/api/stats/catalogue")
      .then((d) => { if (!cancel) setData(d); })
      .catch((e) => { if (!cancel) setError(e.message || "Statistics are unavailable right now."); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [attempt]);

  if (loading && !data) {
    return (
      <div className="stats-page stats-state" role="status">
        <LoaderCircle className="gentle-spin" size={23} /> Counting the catalogue…
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="stats-page stats-state" role="alert">
        <p>{error}</p>
        <button className="soft-button" onClick={() => setAttempt((a) => a + 1)}><RefreshCw size={15} /> Try again</button>
      </div>
    );
  }

  const s = data.summary;
  const generated = data.generatedAt ? new Date(data.generatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return (
    <div className="stats-page">
      <header className="stats-head">
        <p className="stats-eyebrow">Statistics</p>
        <h1>The catalogue, by the numbers</h1>
        <p className="stats-sub">
          Based on the {fmt(data.sample)} most popular anime on AniList, the titles this site shows. Your personal list is not used.
          {generated && <> Updated {generated}.</>}
        </p>
      </header>

      <div className="stats-kpis">
        <Kpi label="Titles" value={fmt(s.titles)} />
        <Kpi label="Median score" value={s.medianScore ?? "—"} hint={s.meanScore ? `mean ${s.meanScore}` : ""} />
        <Kpi label="Median episodes" value={fmt(s.medianEpisodes)} hint={s.meanEpisodes ? `mean ${s.meanEpisodes}` : ""} />
        <Kpi label="Finished" value={`${s.finishedShare}%`} />
        <Kpi label="Airing now" value={`${s.airingShare}%`} />
      </div>

      <div className="stats-grid">
        <Card title="Formats"><Donut rows={data.formats} /></Card>
        <Card title="Status"><Bars rows={data.statuses} /></Card>
        <Card title="Genres" wide><Bars rows={data.genres} /></Card>
        <Card title="Release decade"><Columns rows={data.decades} /></Card>
        <Card title="Season of release"><Columns rows={data.seasons} /></Card>
        <Card title="Average score"><Columns rows={data.scoreBands} /></Card>
        <Card title="Episode count"><Columns rows={data.episodeBands} /></Card>
        <Card title="Top studios"><Bars rows={data.studios} /></Card>
      </div>
    </div>
  );
}
