import React from "react";
import { buildProfileStats } from "./profile-stats.js";
import "./stats.css";

const SHADES = ["#00aaca", "#164858", "#5fc8dc", "#2b7f93", "#9be3ee", "#3c6e7a", "#c9f1f7"];
const fmt = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

// Numbered card. span = columns out of 12 on wide screens; stats.css reflows it on narrower ones.
function Card({ index, title, hint, span = 6, className = "", children }) {
  return (
    <section className={`stats-card span-${span} ${className}`}>
      <header className="stats-card-head">
        <span className="stats-card-index">{String(index).padStart(2, "0")}</span>
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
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
        <div className="stats-bar" key={r.label} title={`${r.label}: ${r.count}`}>
          <span className="stats-bar-label">{r.label}</span>
          <i aria-hidden="true"><b style={{ width: `${(r.count / max) * 100}%` }} /></i>
          <span className="stats-bar-count">
            {fmt(r.count)}
            {aside && aside(r) && <small>{aside(r)}</small>}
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
        <div className="stats-col" key={r.label} title={`${r.label}: ${r.count}`}>
          <span className="stats-col-count">{r.count ? fmt(r.count) : ""}</span>
          <div className="stats-col-track">
            <i style={{ height: `${Math.max(r.count ? 4 : 2, (r.count / max) * 100)}%` }} />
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
      <div className="stats-donut-ring">
        <svg viewBox="0 0 42 42" role="img" aria-label={rows.map((r) => `${r.label} ${pct(r.count, total)}%`).join(", ")}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="rgba(11,61,74,0.07)" strokeWidth="4.5" />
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
                strokeWidth="4.5"
                strokeDasharray={`${Math.max(0, len - 0.5)} ${100 - len + 0.5}`}
                strokeDashoffset={25 - offset}
                transform="rotate(-90 21 21)"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="stats-donut-centre">
          <strong>{fmt(total)}</strong>
          <span>titles</span>
        </div>
      </div>
      <ul className="stats-legend">
        {rows.map((r, i) => (
          <li key={r.label}>
            <i style={{ background: SHADES[i % SHADES.length] }} />
            <span>{r.label}</span>
            <b>{fmt(r.count)}</b>
            <em>{pct(r.count, total)}%</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Statistics for the signed-in user's AniList titles (every status, each title once).
export function StatsPanel({ entries, loading, listError }) {
  if (loading && !entries.length) {
    return <div className="stats-state" role="status">Working out your statistics…</div>;
  }
  const s = buildProfileStats(entries);
  const sum = s.summary;
  const crowd = s.crowd;
  // Same heading pattern as the other pages (eyebrow, title with accent dot, subtitle).
  const header = (
    <header className="stats-head">
      <div className="page-title">
        <span className="eyebrow">Statistics</span>
        <h1>Your anime, by the numbers<span>.</span></h1>
        <p>Built from the titles on your AniList list. Each title counts once, whatever its status.</p>
      </div>
      {s.hasData && (
        <div className="stats-kpis glass">
          <div className="stats-kpi">
            <span>Titles</span>
            <strong>{fmt(sum.titles)}</strong>
            <small>on your list</small>
          </div>
          <div className="stats-kpi">
            <span>Completed</span>
            <strong>{sum.completedShare}%</strong>
            <small>{fmt(sum.completed)} of {fmt(sum.titles)} titles</small>
            <i className="stats-kpi-bar" aria-hidden="true"><b style={{ width: `${sum.completedShare}%` }} /></i>
          </div>
          <div className="stats-kpi">
            <span>Mean score</span>
            <strong>{sum.meanScore ?? "—"}</strong>
            <small>{sum.medianScore ? `median ${sum.medianScore} · ${fmt(sum.ratedCount)} rated` : "no ratings yet"}</small>
          </div>
          <div className="stats-kpi">
            <span>Episodes watched</span>
            <strong>{fmt(sum.episodesWatched)}</strong>
            <small>from your progress</small>
          </div>
          <div className="stats-kpi">
            <span>Hours watched</span>
            <strong>{fmt(sum.hoursWatched)}</strong>
            <small>progress × runtime</small>
          </div>
        </div>
      )}
    </header>
  );

  if (listError && !s.hasData) {
    return <div className="stats-page">{header}<div className="stats-state" role="alert"><p>{listError}</p></div></div>;
  }
  if (!s.hasData) {
    return <div className="stats-page">{header}<div className="stats-state"><p>Statistics appear here once your AniList list has titles.</p></div></div>;
  }

  return (
    <div className="stats-page" aria-label="Your statistics">
      {header}
      <div className="stats-grid">
        <Card index={1} title="Status" hint="Where every title on your list sits right now." span={4}>
          <Donut rows={s.statuses} />
        </Card>
        <Card index={2} title="Your scores" hint="How many titles you gave each score, from 1 to 10." span={8}>
          <Columns rows={s.histogram} />
        </Card>

        <Card index={3} title="Genres" hint="Titles per genre, with your average score for that genre." span={7}>
          <Bars rows={s.genres} aside={(r) => (r.mean ? `avg ${r.mean}` : "")} />
        </Card>
        <Card
          index={4}
          title="Against the crowd"
          hint="Your score minus the AniList average for the same title. Above zero means you rate it more generously than AniList users."
          span={5}
        >
          {crowd.compared ? (
            <div className="stats-crowd">
              <div className="stats-crowd-figure">
                <strong>{signed(crowd.meanDiff)}</strong>
                <span>average difference, out of 10</span>
              </div>
              <p className="stats-crowd-note">
                {fmt(crowd.above)} titles above the AniList average, {fmt(crowd.below)} below it.
              </p>
              <ol className="stats-top">
                {crowd.top.map((t) => (
                  <li key={t.id}>
                    {t.cover ? <img src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="stats-top-noimg" />}
                    <span className="stats-top-title">{t.title}</span>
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

        <Card index={5} title="Finished per year" hint="Titles you completed, by the year you finished them." span={6}>
          {s.finishedByYear.length ? <Columns rows={s.finishedByYear} /> : <p className="stats-empty">No completion dates yet.</p>}
        </Card>
        <Card index={6} title="Release decade" hint="When the titles on your list first aired." span={6}>
          <Columns rows={s.decades} />
        </Card>

        <Card index={7} title="Season of release" hint="The season each title premiered in." span={4}>
          <Columns rows={s.seasons} />
        </Card>
        <Card index={8} title="Formats" hint="TV, movies, OVAs and so on." span={4}>
          <Bars rows={s.formats} />
        </Card>
        <Card index={9} title="Top studios" hint="Studios behind the most titles on your list." span={4} className="tablet-full">
          <Bars rows={s.studios} />
        </Card>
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
        <div className="page-title">
          <span className="eyebrow">Statistics</span>
          <h1>Your anime, by the numbers<span>.</span></h1>
          <p>Sign in with AniList to see statistics for the titles on your list.</p>
        </div>
        <div className="stats-state">
          <p>Sign in with AniList to see statistics for your titles.</p>
          <button className="soft-button" onClick={onSignIn}>Go to Profile</button>
        </div>
      </div>
    );
  }
  return <StatsPanel entries={entries} loading={listLoading} listError={listError} />;
}
