import React, { useMemo, useState } from "react";
import { buildProfileStats, selectProfileStatsEntries } from "./profile-stats.js";
import { accountProviderName } from "./account-provider.js";
import "./stats.css";
import ForYouAnalytics from "./ForYouAnalytics.jsx";

// Status donut palette: muted jewel tones (soft sapphire, ocean teal, emerald, deep petrol,
// sapphire blue, slate sapphire, muted teal). Neighbouring slices are separated by lightness
// and hue within the cool blue-green range, with no pale tints that vanish against the light
// panels. Legend swatches use the same order.
const SHADES = ["#6a8eae", "#14707e", "#43aa8b", "#124f5e", "#3a7ca5", "#355070", "#2a9d8f"];
const fmt = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

// Numbered card. span = columns out of 12 on wide screens; stats.css reflows it on narrower ones.
function Card({ index, title, hint, span = 6, className = "", children }) {
  return (
    <section className={`stats-card span-${span} ${className}`}>
      <header className="stats-card-head">
        <span className="stats-card-index">{String(index).padStart(2, "0")}</span>
        <span className={`xmas-stat-orn xmas-so-${index}`} aria-hidden="true" />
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

// Statistics for the signed-in user's titles. Watched activity is the default;
// the Entire list option also includes Planning and entries with no viewing progress.
export function StatsPanel({ entries = [], loading, listError, profileName, provider = "anilist", accountUser, onWatch }) {
  const [scope, setScope] = useState("watched");
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const providerName = accountProviderName(provider);
  const sourceEntries = Array.isArray(entries) ? entries : [];
  const s = useMemo(() => buildProfileStats(selectProfileStatsEntries(sourceEntries, scope), { provider }), [sourceEntries, scope, provider]);
  if (loading && !sourceEntries.length) {
    return <div className="stats-state" role="status">Working out your statistics…</div>;
  }
  const sum = { ...s.summary };
  const accountMinutes = accountUser?.statistics?.anime?.minutesWatched;
  // The watched scope uses the provider's own watch-time total. The entire list keeps its
  // locally computed hours, falling back to that same total only when local runtimes are
  // incomplete (otherwise Entire list would show "unavailable" for a total Profile shows).
  if ((scope === "watched" || sum.hoursWatched === null) && accountMinutes != null && Number.isFinite(Number(accountMinutes))) {
    sum.hoursWatched = Math.round(Number(accountMinutes) / 60);
    sum.hoursWatchedApproximate = Boolean(accountUser.statistics.anime.minutesWatchedApproximate);
  }
  const crowd = s.crowd;
  // Same heading pattern as the other pages (eyebrow, title with accent dot, subtitle).
  const header = (
    <header className="stats-head">
      <div className="page-title">
        <span className="eyebrow">Statistics</span>
        <h1>Your anime, by the numbers<span>.</span></h1>
        <p>
          {profileName ? <>Statistics for <strong>@{profileName}</strong> on {providerName}. </> : `Built from your ${providerName} list. `}
          Each title counts once.
        </p>
      </div>
      <div className="stats-controls">
        {!analyticsOpen && <>
          <div className="stats-scope" role="group" aria-label="Titles included in statistics">
            <span className="xmas-stat-orn xmas-so-scope" aria-hidden="true" />
            <button type="button" aria-pressed={scope === "watched"} onClick={() => setScope("watched")}>Watched</button>
            <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>Entire list</button>
          </div>
          <p>
            <span className="xmas-stat-orn xmas-so-caption" aria-hidden="true" />
            {scope === "watched"
              ? "Only completed or rewatching titles and titles with episode progress. Planning is excluded."
              : "Every status, including Planning and titles with no episode progress."}
          </p>
        </>}
        {accountUser && <button type="button" className="stats-analytics-toggle" aria-pressed={analyticsOpen} onClick={() => setAnalyticsOpen(value => !value)}>
          {analyticsOpen ? "Back to statistics" : "For You analytics"}
          <span className="xmas-stat-orn xmas-so-toggle" aria-hidden="true" />
        </button>}
      </div>
      {s.hasData && !analyticsOpen && (
        <div className="stats-kpis glass">
          <div className="stats-kpi">
            <span>Titles</span>
            <strong>{fmt(sum.titles)}</strong>
            <small>{scope === "watched" ? "with viewing activity" : "on your list"}</small>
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
            <span className="xmas-stat-orn xmas-so-hours" aria-hidden="true" />
            <strong>{fmt(sum.hoursWatched)}</strong>
            <small>{sum.hoursWatched === null ? "runtime unavailable" : sum.hoursWatchedApproximate ? "estimate · 24 min per episode" : "progress × runtime"}</small>
          </div>
        </div>
      )}
    </header>
  );

  if (listError && !sourceEntries.length) {
    return <div className="stats-page">{header}<div className="stats-state" role="alert"><p>{listError}</p></div></div>;
  }
  if (!s.hasData && !analyticsOpen) {
    const message = scope === "watched" && sourceEntries.length
      ? "No watched titles yet. Choose Entire list to include Planning and titles without episode progress."
      : `Statistics appear here once your ${providerName} list has titles.`;
    return <div className="stats-page">{header}<div className="stats-state"><p>{message}</p></div></div>;
  }

  return (
    <div className="stats-page" aria-label="Your statistics">
      {header}
      {analyticsOpen ? <ForYouAnalytics user={accountUser} entries={sourceEntries} onWatch={onWatch} /> : <div className="stats-grid">
        <Card index={1} title="Status" hint={scope === "watched" ? "Where your watched titles sit right now." : "Where every title on your list sits right now."} span={4}>
          <Donut rows={s.statuses} />
        </Card>
        <Card index={2} title="Your scores" hint="How many titles you gave each score, from 1 to 10." span={8}>
          <Columns rows={s.histogram} />
        </Card>

        <Card index={3} title="Genres" hint="Titles per genre; one title can have several genres. ‘avg’ is your mean score." span={7}>
          <Bars rows={s.genres} aside={(r) => (r.mean ? `avg ${r.mean}` : "")} />
        </Card>
        <Card
          index={4}
          title="Against the crowd"
          hint={`Your score minus the ${providerName} average for the same title. Above zero means you rate it more generously than ${providerName} users.`}
          span={5}
        >
          {crowd.compared ? (
            <div className="stats-crowd">
              <div className="stats-crowd-figure">
                <strong>{signed(crowd.meanDiff)}</strong>
                <span>average difference, out of 10</span>
              </div>
              <p className="stats-crowd-note">
                {fmt(crowd.above)} titles above the {providerName} average, {fmt(crowd.below)} below it.
              </p>
              <ol className="stats-top">
                {crowd.top.map((t) => (
                  <li key={t.id}>
                    {t.cover ? <img src={t.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="stats-top-noimg" />}
                    <span className="stats-top-title">{t.title}</span>
                    <b className="stats-gap">{signed(t.diff)}</b>
                    <small>you {t.score} · {providerName} {t.average}</small>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <p className="stats-empty">Rate a few titles to compare your scores with the {providerName} average.</p>
          )}
        </Card>

        <Card index={5} title="Finished per year" hint="Titles you completed, by the year you finished them." span={6}>
          {s.finishedByYear.length ? <Columns rows={s.finishedByYear} /> : <p className="stats-empty">No completion dates yet.</p>}
        </Card>
        <Card index={6} title="Release decade" hint={`When the ${scope === "watched" ? "watched" : "listed"} titles first aired.`} span={6}>
          <Columns rows={s.decades} />
        </Card>

        <Card index={7} title="Season of release" hint={`The season each ${scope === "watched" ? "watched" : "listed"} title premiered in.`} span={4}>
          <Columns rows={s.seasons} />
        </Card>
        <Card index={8} title="Formats" hint="TV, movies, OVAs and so on." span={4}>
          <Bars rows={s.formats} />
        </Card>
        <Card index={9} title="Top studios" hint={`Studios behind the most ${scope === "watched" ? "watched" : "listed"} titles.`} span={4} className="tablet-full">
          <Bars rows={s.studios} />
        </Card>
      </div>}
    </div>
  );
}

// Sidebar page. Signed-out visitors can connect either supported provider on Profile.
export function StatsView({ account, onSignIn, onWatch }) {
  const { auth, entries, listLoading, listError } = account;
  if (auth.loading) return <div className="stats-page"><div className="stats-state" role="status">Checking your profile connection…</div></div>;
  if (!auth.user) {
    return (
      <div className="stats-page">
        <div className="stats-state">
          <p>Sign in with AniList or MyAnimeList to see statistics for your titles.</p>
          <button className="soft-button" onClick={onSignIn}>Go to Profile</button>
        </div>
      </div>
    );
  }
  return <StatsPanel entries={entries} loading={listLoading} listError={listError} profileName={auth.user.name} provider={auth.user.provider} accountUser={auth.user} onWatch={onWatch} />;
}
