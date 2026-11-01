import React from "react";
import { buildProfileStats } from "./profile-stats.js";
import "./stats.css";

const SHADES = ["#00a8ce", "#164858", "#5fc8dc", "#2b7f93", "#8fd6e4", "#3c6e7a", "#b9e7f0", "#6d9fab"];
const fmt = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

// span: columns out of 12 on a wide screen. Narrower screens stack the cards (see stats.css).
function Card({ title, hint, span = 6, children }) {
  return (
    <section className={`stats-card span-${span}`}>
      <header className="stats-card-head">
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </header>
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
    return <div className="stats-state" role="status">Working out your statistics…</div>;
  }
  const s = buildProfileStats(entries);
  if (!s.hasData) {
    return <div className="stats-state">Statistics appear here once your AniList list has titles.</div>;
  }
  const sum = s.summary;
  const crowd = s.crowd;
  return (
    <div className="stats-panel" aria-label="Your statistics">
      <div className="stats-kpis">
        <Kpi label="Titles" value={fmt(sum.titles)} hint="on your AniList list" />
        <Kpi label="Completed" value={`${sum.completedShare}%`} hint={`${fmt(sum.completed)} of ${fmt(sum.titles)} titles`} />
        <Kpi label="Mean score" value={sum.meanScore ?? "—"} hint={sum.medianScore ? `median ${sum.medianScore} · ${fmt(sum.ratedCount)} rated` : "no ratings yet"} />
        <Kpi label="Episodes watched" value={fmt(sum.episodesWatched)} hint="from your progress" />
        <Kpi label="Hours watched" value={fmt(sum.hoursWatched)} hint="progress × runtime" />
      </div>

      <div className="stats-grid">
        <Card title="Status" hint="Where your titles sit right now." span={4}><Donut rows={s.statuses} /></Card>
        <Card title="Your scores" hint="How many titles you gave each score." span={8}><Columns rows={s.histogram} /></Card>

        <Card title="Genres" hint="Titles per genre, with your average score for that genre." span={6}>
          <Bars rows={s.genres} aside={(r) => (r.mean ? `avg ${r.mean}` : "")} />
        </Card>
        <Card
          title="Against the crowd"
          hint="Your score minus the AniList average score for the same title. Above zero means you rate it more generously than AniList users do."
          span={6}
        >
          {crowd.compared ? (
            <div className="stats-crowd">
              <p className="stats-crowd-figure">
                <strong>{signed(crowd.meanDiff)}</strong>
                <span>average difference, out of 10</span>
              </p>
              <p className="stats-crowd-note">
                You score {fmt(crowd.above)} titles above the AniList average and {fmt(crowd.below)} below it.
              </p>
              <ol className="stats-top">
                {crowd.top.map((t) => (
                  <li key={t.id}>
                    {t.cover && <img src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                    <span>{t.title}</span>
                    <b className="stats-gap">{signed(t.diff)}</b>
                    <small>you {t.score} · AniList {t.average}</small>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <p className="stats-empty">Rate a few titles to compare your scores with the AniList average.</p>
          )}
        </Card>

        <Card title="Finished per year" hint="Titles you completed, by the year you finished them." span={6}>
          {s.finishedByYear.length ? <Columns rows={s.finishedByYear} /> : <p className="stats-empty">No completion dates yet.</p>}
        </Card>
        <Card title="Release decade" hint="When the titles on your list were first aired." span={6}>
          <Columns rows={s.decades} />
        </Card>

        <Card title="Season of release" hint="The season each title premiered in." span={4}><Columns rows={s.seasons} /></Card>
        <Card title="Formats" hint="TV, movies, OVAs and so on." span={4}><Bars rows={s.formats} /></Card>
        <Card title="Top studios" hint="Studios behind the most titles on your list." span={4}><Bars rows={s.studios} /></Card>
      </div>
    </div>
  );
}

// Sidebar page. Signed-out visitors are asked to sign in with AniList.
export function StatsView({ account, onSignIn }) {
  const { auth, entries, listLoading, listError } = account;
  if (auth.loading) return <div className="stats-page"><div className="stats-state" role="status">Checking your AniList connection…</div></div>;
  if (!auth.user) {
    return (
      <div className="stats-page">
        <div className="stats-state">
          <p>Sign in with AniList to see statistics for your titles.</p>
          <button className="soft-button" onClick={onSignIn}>Go to Profile</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stats-page">
      <header className="stats-head">
        <p className="stats-eyebrow">Statistics</p>
        <h1>Your anime, by the numbers</h1>
        <p className="stats-sub">Built from the titles on your AniList list. Each title counts once, whatever its status.</p>
      </header>
      {listError && !entries.length ? (
        <div className="stats-state" role="alert"><p>{listError}</p></div>
      ) : (
        <StatsPanel entries={entries} loading={listLoading} />
      )}
    </div>
  );
}
