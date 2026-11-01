import React from "react";
import { buildProfileStats } from "./profile-stats.js";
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

function Bars({ rows, aside }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="stats-bars">
      {rows.map((r) => (
        <div className="stats-bar" key={r.label}>
          <span className="stats-bar-label" title={r.label}>{r.label}</span>
          <i aria-hidden="true"><b style={{ width: `${(r.count / max) * 100}%` }} /></i>
          <span className="stats-bar-count">
            {fmt(r.count)}
            {aside && aside(r) && <small> · {aside(r)}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Columns({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="stats-cols" role="img" aria-label={rows.map((r) => `${r.label}: ${r.count}`).join(", ")}>
      {rows.map((r) => (
        <div className="stats-col" key={r.label}>
          <span className="stats-col-count">{fmt(r.count)}</span>
          <div className="stats-col-track">
            <i style={{ height: `${(r.count / max) * 100}%` }} />
          </div>
          <span className="stats-col-label">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

// Donut: each slice is a stroke segment on a circle of circumference 100 (r = 15.9155).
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
              strokeDashoffset={25 - offset}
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
            <b>{r.count} · {pct(r.count, total)}%</b>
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

// Statistics for the signed-in user's AniList titles (every status, each title once).
export function StatsPanel({ entries, loading }) {
  if (loading && !entries.length) {
    return <section className="profile-stats stats-state" role="status">Working out your statistics…</section>;
  }
  const s = buildProfileStats(entries);
  if (!s.hasData) {
    return (
      <section className="profile-stats stats-state">
        Statistics appear here once your AniList list has titles.
      </section>
    );
  }
  const sum = s.summary;
  return (
    <section className="profile-stats" aria-label="Your statistics">
      <header className="stats-head">
        <p className="stats-eyebrow">Your statistics</p>
        <p className="stats-sub">Built from the {fmt(s.total)} titles on your AniList list. Each title counts once.</p>
      </header>

      <div className="stats-kpis">
        <Kpi label="Titles" value={fmt(sum.titles)} hint={`${sum.completed} completed`} />
        <Kpi label="Mean score" value={sum.meanScore ?? "—"} hint={sum.medianScore ? `median ${sum.medianScore} · ${sum.ratedCount} rated` : ""} />
        <Kpi label="Episodes watched" value={fmt(sum.episodesWatched)} />
        <Kpi label="Hours watched" value={fmt(sum.hoursWatched)} hint="progress × runtime" />
        <Kpi label="Completed" value={`${sum.completedShare}%`} hint="of all titles" />
      </div>

      <div className="stats-grid">
        <Card title="Status"><Donut rows={s.statuses} /></Card>
        <Card title="Your scores"><Columns rows={s.histogram} /></Card>
        <Card title="Genres" wide>
          <Bars rows={s.genres} aside={(r) => (r.mean ? `avg ${r.mean}` : "")} />
        </Card>
        <Card title="Finished per year">{s.finishedByYear.length ? <Columns rows={s.finishedByYear} /> : <p className="stats-empty">No completion dates yet.</p>}</Card>
        <Card title="Release decade"><Columns rows={s.decades} /></Card>
        <Card title="Season of release"><Columns rows={s.seasons} /></Card>
        <Card title="Formats"><Bars rows={s.formats} /></Card>
        <Card title="Top studios"><Bars rows={s.studios} /></Card>
        <Card title="Against the crowd" wide>
          {s.crowd.compared ? (
            <div className="stats-crowd">
              <p className="stats-crowd-figure">
                <strong>{s.crowd.meanDiff > 0 ? "+" : ""}{s.crowd.meanDiff}</strong>
                <span>average gap from AniList, out of 10</span>
              </p>
              <p className="stats-crowd-note">
                You score {fmt(s.crowd.above)} titles above the AniList average and {fmt(s.crowd.below)} below it.
              </p>
              <ol className="stats-top">
                {s.crowd.top.map((t) => (
                  <li key={t.id}>
                    {t.cover && <img src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                    <span>{t.title}</span>
                    <b className="stats-gap">+{t.diff}</b>
                    <small>you {t.score} · avg {t.average}</small>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <p className="stats-empty">Rate a few titles to compare your scores with the AniList average.</p>
          )}
        </Card>
      </div>
    </section>
  );
}

// Sidebar page. Signed-out visitors are asked to sign in with AniList.
export function StatsView({ account, onSignIn }) {
  const { auth, entries, listLoading, listError } = account;
  if (auth.loading) return <div className="stats-page stats-state" role="status">Checking your AniList connection…</div>;
  if (!auth.user) {
    return (
      <div className="stats-page stats-state">
        <p>Sign in with AniList to see statistics for your titles.</p>
        <button className="soft-button" onClick={onSignIn}>Go to Profile</button>
      </div>
    );
  }
  return (
    <div className="stats-page">
      {listError && !entries.length ? (
        <div className="stats-state" role="alert"><p>{listError}</p></div>
      ) : (
        <StatsPanel entries={entries} loading={listLoading} />
      )}
    </div>
  );
}
