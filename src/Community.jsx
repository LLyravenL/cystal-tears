import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiFetch, apiJson, roomTicket } from "./network.js";
import {
  ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Check, Clock3,
  Copy, ExternalLink, Heart, Leaf, Link, LoaderCircle, LogIn, LogOut,
  MessageCircle, Newspaper, Pause, Play, RefreshCw, Search, Settings2,
  ShieldCheck, Sparkles, Users, Video, X, User, Maximize, Globe
} from "lucide-react";
import "./community.css";
import { fetchJikan, mapJikanAnime } from "./catalogue.js";
import { getAniListId } from "./id-mapper.js";

const title = (a) => a?.title?.english || a?.title?.romaji || "Anime";
const cover = (a) => a?.coverImage?.large || a?.coverImage?.medium || "";
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const STATUS = [
  ["CURRENT", "Watching"],
  ["COMPLETED", "Completed"],
  ["PLANNING", "Planning"],
  ["DROPPED", "Dropped"],
  ["PAUSED", "Paused"],
  ["REPEATING", "Rewatching"],
];

async function request(url, options = {}) {
  const r = await apiFetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  let d;
  try {
    d = await r.json();
  } catch {
    throw new Error("The community server is not connected. Start the app with npm run dev.");
  }
  if (!r.ok) throw new Error(d.error || "Request failed. Please try again.");
  return d;
}

function Art({ anime, className = "" }) {
  const [failed, setFailed] = useState(false);
  const src = cover(anime) || anime?.images?.jpg?.image_url;
  return src && !failed ? (
    <img className={className} src={src} alt={title(anime)} loading="lazy" onError={() => setFailed(true)} />
  ) : (
    <span className={`art-placeholder ${className}`}><Leaf size={22} /></span>
  );
}

function Heading({ eyebrow, title: label, children }) {
  return (
    <div className="page-title community-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{label}<span>.</span></h1>
      {children && <p>{children}</p>}
    </div>
  );
}

function Loading({ text = "Finding your next little escape…" }) {
  return (
    <div className="community-loading" role="status">
      <LoaderCircle className="gentle-spin" size={23} />
      <span>{text}</span>
    </div>
  );
}

function ErrorBox({ error, retry }) {
  return (
    <div className="community-error" role="alert">
      <p>{error}</p>
      {retry && <button className="text-link" onClick={retry}><RefreshCw size={14} />Try again</button>}
    </div>
  );
}

// Retry schedule for a login that failed because AniList was busy or rate-limited.
// Starts at 15 s, doubles to a 60 s ceiling, and keeps going while the page is open.
const LOGIN_RETRY_FIRST = 15000;
const LOGIN_RETRY_MAX = 60000;

// Errors worth retrying: AniList busy (429), upstream/gateway trouble (5xx), or no response at all.
// A missing profile (404), a bad request, or a locked site are not retried.
function isRetryableLoginError(e) {
  return !e.status || e.status === 429 || e.status >= 500;
}

export function useAniListAccount() {
  const [auth, setAuth] = useState({ user: null, loading: true, error: "" });
  const [entries, setEntries] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [listUpdated, setListUpdated] = useState(null);
  const retryTimer = useRef(null);
  const retryDelay = useRef(LOGIN_RETRY_FIRST);
  const loadedAt = useRef(0);

  const clearRetry = () => {
    clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  const refresh = async () => {
    const savedUsername = localStorage.getItem("ct-anilist-username");
    if (!savedUsername) {
      clearRetry();
      retryDelay.current = LOGIN_RETRY_FIRST;
      setAuth({ user: null, loading: false, error: "" });
      setEntries([]);
      return;
    }

    setAuth(prev => ({ ...prev, loading: true, error: "" }));
    setListLoading(true);
    setListError("");

    try {
      // One AniList request for the profile and the list together. Every request counts against
      // the shared server budget, so login sends one instead of two. The request goes through
      // apiJson, which rejects with the server's own message and re-opens the site gate if needed.
      const accountQuery = `
        query ($name: String) {
          User(name: $name) { id name avatar { large medium } bannerImage siteUrl statistics { anime { count episodesWatched minutesWatched } } }
          MediaListCollection(userName: $name, type: ANIME) {
            lists {
              name
              status
              entries {
                id
                status
                score(format: POINT_10_DECIMAL)
                progress
                repeat
                completedAt { year }
                media {
                  id
                  idMal
                  title { english romaji }
                  coverImage { large medium }
                  bannerImage
                  episodes
                  duration
                  format
                  season
                  seasonYear
                  averageScore
                  genres
                  studios(isMain: true) { nodes { name } }
                }
              }
            }
          }
        }
      `;
      const accountJson = await apiJson('/api/anilist', {
        method: 'POST',
        // X-Fresh asks the server for a new copy of the profile list (it still limits how often).
        headers: { 'Content-Type': 'application/json', 'X-Fresh': '1' },
        body: JSON.stringify({ query: accountQuery, variables: { name: savedUsername } }),
        timeout: 30000
      });
      if (!accountJson.data?.User) {
        const missing = Error(`No AniList profile named "${savedUsername}".`);
        missing.status = 404;
        throw missing;
      }
      clearRetry();
      retryDelay.current = LOGIN_RETRY_FIRST;
      setAuth({ user: accountJson.data.User, loading: false, error: "" });
      if (!accountJson.data.MediaListCollection) {
        setEntries([]);
        setListError("Your AniList list is private or unavailable.");
        return;
      }

      const rawEntries = (accountJson.data.MediaListCollection.lists || []).flatMap(list => list.entries || []);
      const uniqueEntries = Array.from(new Map(rawEntries.map(item => [item.id, item])).values());

      setEntries(uniqueEntries);
      setListUpdated(Date.now());
      loadedAt.current = Date.now();

    } catch (e) {
      // Still logged in (username saved): retry automatically once AniList is free, so the user
      // does not have to refresh or guess when to try again.
      const stillSaved = !!localStorage.getItem("ct-anilist-username");
      const retrying = stillSaved && isRetryableLoginError(e);
      setAuth({ user: null, loading: false, error: retrying ? `${e.message} Trying again automatically.` : e.message });
      setListError(e.message);
      if (e.status === 404) localStorage.removeItem("ct-anilist-username");
      if (retrying) {
        clearRetry();
        const wait = retryDelay.current;
        retryDelay.current = Math.min(wait * 2, LOGIN_RETRY_MAX);
        retryTimer.current = setTimeout(() => { retryTimer.current = null; refresh(); }, wait);
      }
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // Retry right away when the tab comes back, if a retry is waiting.
    // Coming back to the tab reloads the profile if the copy is over two minutes old,
    // so changes made on AniList show up without a full page reload.
    const onVisible = () => {
      if (document.hidden) return;
      if (retryTimer.current) { clearRetry(); refresh(); return; }
      if (loadedAt.current && Date.now() - loadedAt.current > 120000 && localStorage.getItem("ct-anilist-username")) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); clearRetry(); };
  }, []);

  const login = (username) => {
    clearRetry();
    retryDelay.current = LOGIN_RETRY_FIRST;
    localStorage.setItem("ct-anilist-username", username.trim());
    refresh();
  };

  const logout = () => {
    clearRetry();
    retryDelay.current = LOGIN_RETRY_FIRST;
    localStorage.removeItem("ct-anilist-username");
    setAuth({ user: null, loading: false, error: "" });
    setEntries([]);
  };

  return {
    auth, entries, listLoading, listError, listUpdated,
    busy: false, imports: () => {}, logout, login, refresh, reloadList: refresh
  };
}

// 🟢 UPDATED: Aesthetic Aero Visual Login Page
export function AccountPage({ account, onWatch }) {
  const {
    auth, entries, listLoading, listError, listUpdated,
    logout, login, refresh, reloadList
  } = account;
  
  const [usernameInput, setUsernameInput] = useState("");
  const [status, setStatus] = useState("CURRENT");
  const [filter, setFilter] = useState("");

  const currentList = entries.filter(
    (e) => e.status === status && title(e.media).toLowerCase().includes(filter.toLowerCase())
  );

  if (auth.loading) return <Loading text="Checking your AniList connection…" />;
  
  if (!auth.user) {
    return (
      <>
        <style>{`
          .premium-login-layout {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 60px;
            align-items: center;
            max-width: 1100px;
            margin: 40px auto;
            padding: 20px;
          }
          @media (max-width: 900px) {
            .premium-login-layout { grid-template-columns: 1fr; gap: 40px; }
            .aero-visual-container { display: none; }
          }
          .aero-visual-container {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            position: relative;
            min-height: 500px;
            perspective: 1000px;
          }
          .aero-crystal-wrapper {
            position: relative;
            width: 300px;
            height: 300px;
            display: flex;
            align-items: center;
            justify-content: center;
            animation: floatCrystal 8s ease-in-out infinite;
          }
          .aero-crystal {
            width: 160px;
            height: 160px;
            background: linear-gradient(135deg, rgba(255,255,255,0.9), rgba(91,234,255,0.5));
            border: 2px solid rgba(255,255,255,0.9);
            border-radius: 30px;
            transform: rotate(45deg);
            box-shadow: 0 0 60px rgba(91,234,255,0.6), inset 0 0 30px rgba(255,255,255,1);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            position: relative;
            z-index: 2;
          }
          .aero-crystal::after {
            content: '';
            position: absolute;
            top: 15px; left: 15px;
            width: 50%; height: 50%;
            background: linear-gradient(180deg, rgba(255,255,255,0.8), transparent);
            border-radius: 20px;
          }
          .aero-glow {
            position: absolute;
            width: 250px;
            height: 250px;
            background: radial-gradient(circle, rgba(91,234,255,0.4) 0%, transparent 70%);
            border-radius: 50%;
            z-index: 1;
            animation: pulseGlow 4s ease-in-out infinite alternate;
          }
          .aero-bubble {
            position: absolute;
            border-radius: 50%;
            background: radial-gradient(circle at 30% 30%, rgba(255,255,255,0.9), rgba(91,234,255,0.3));
            box-shadow: inset 0 0 10px rgba(255,255,255,0.8), 0 4px 10px rgba(0,0,0,0.1);
            border: 1px solid rgba(255,255,255,0.6);
          }
          .bubble-1 { width: 30px; height: 30px; top: 10%; left: 10%; animation: floatBubble 6s ease-in-out infinite; }
          .bubble-2 { width: 45px; height: 45px; top: 60%; left: 80%; animation: floatBubble 7s ease-in-out infinite reverse; }
          .bubble-3 { width: 20px; height: 20px; top: 80%; left: 20%; animation: floatBubble 5s ease-in-out infinite 1s; }
          .bubble-4 { width: 25px; height: 25px; top: 20%; left: 70%; animation: floatBubble 8s ease-in-out infinite 2s; }
          
          .aero-quote {
            text-align: center;
            margin-top: 40px;
            z-index: 2;
          }
          .aero-quote h2 {
            font-size: 32px;
            color: #164858;
            font-family: "Manrope", sans-serif;
            line-height: 1.2;
            margin-bottom: 8px;
            text-shadow: 0 2px 10px rgba(255,255,255,0.8);
          }
          .aero-quote p {
            font-size: 15px;
            color: #5a7d86;
            letter-spacing: 1px;
            text-transform: uppercase;
            font-weight: 600;
          }
          @keyframes floatCrystal {
            0%, 100% { transform: translateY(0) rotate(0deg); }
            50% { transform: translateY(-20px) rotate(5deg); }
          }
          @keyframes pulseGlow {
            0% { transform: scale(0.9); opacity: 0.6; }
            100% { transform: scale(1.1); opacity: 0.9; }
          }
          @keyframes floatBubble {
            0%, 100% { transform: translateY(0); }
            50% { transform: translateY(-15px); }
          }
        `}</style>

        <Heading eyebrow="ONE PROFILE. ALL YOUR STORIES." title="A place of your own">
          Connect your AniList profile via username.
        </Heading>
        
        <div className="premium-login-layout">
          <section className="login-card glass">
            <span className="anilist-logo">A<span>L</span></span>
            <h2>Your AniList.<br />Your Crystal Tears.</h2>
            <p>Enter your AniList username to pull in your profile stats and public watchlist.</p>
            
            <form onSubmit={(e) => { e.preventDefault(); if(usernameInput.trim()) login(usernameInput); }} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px' }}>
              <label className="field-label" style={{ textAlign: 'left' }}>
                AniList Username
                <input 
                  value={usernameInput} 
                  onChange={(e) => setUsernameInput(e.target.value)} 
                  placeholder="e.g. Lenoirmystere" 
                  required 
                />
              </label>
              <button type="submit" className="primary login-action">
                <LogIn size={17} /> Continue with Username
              </button>
            </form>

            {auth.error && <ErrorBox error={auth.error} />}
          </section>

          {/* 🟢 AESTHETIC AERO VISUAL */}
          <section className="aero-visual-container">
            <div className="aero-crystal-wrapper">
              <div className="aero-glow" />
              <div className="aero-crystal" />
              <div className="aero-bubble bubble-1" />
              <div className="aero-bubble bubble-2" />
              <div className="aero-bubble bubble-3" />
              <div className="aero-bubble bubble-4" />
            </div>
            <div className="aero-quote">
              <h2>Every story<br/>leaves a tear.</h2>
              <p>Welcome to your sanctuary.</p>
            </div>
          </section>
        </div>
      </>
    );
  }

  const u = auth.user;
  const stats = u.statistics?.anime;

  return (
    <>
      <section className="profile-banner glass" style={u.bannerImage ? { backgroundImage: `linear-gradient(90deg,rgba(224,249,252,.98),rgba(224,249,252,.72)),url(${u.bannerImage})` } : {}}>
        <div className="profile-identity">
          {u.avatar?.large ? <img src={u.avatar.large} alt={`${u.name}'s avatar`} /> : <span className="profile-fallback"><Leaf /></span>}
          <div>
            <span className="eyebrow">YOUR OWN LITTLE WORLD</span>
            <h1>{u.name}</h1>
            <a href={u.siteUrl || `https://anilist.co/user/${u.name}`} target="_blank" rel="noreferrer">View AniList profile</a>
          </div>
        </div>
        <button className="soft-button" onClick={logout}><LogOut size={15} /> Sign out</button>
        
        <div className="profile-stats">
          <span><strong>{stats?.count ?? "—"}</strong>Anime on AniList</span>
          <span><strong>{stats?.episodesWatched ?? "—"}</strong>Episodes watched</span>
          <span><strong>{stats?.minutesWatched != null ? Math.round(stats.minutesWatched / 60) : "—"}</strong>Hours watched</span>
        </div>
      </section>

      <div className="profile-status-grid">
        {STATUS.map(([key, label]) => (
          <button
            key={key}
            className={status === key ? "active" : ""}
            onClick={() => setStatus(key)}
          >
            <span>{label}</span>
            <strong>{!listLoading ? entries.filter((e) => e.status === key).length : "—"}</strong>
          </button>
        ))}
      </div>

      <div className="profile-library-tools">
        <h2>{STATUS.find(([key]) => key === status)?.[1]}</h2>
        <div className="library-search">
          <Search size={15} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter this list…"
            aria-label="Filter imported library"
          />
        </div>
        <button className="soft-button" onClick={reloadList} disabled={listLoading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {listLoading ? (
        <Loading text="Bringing your AniList library into view…" />
      ) : listError ? (
        <ErrorBox error={listError} retry={reloadList} />
      ) : currentList.length ? (
        <div className="profile-library">
          <div className="library-table-head">
            <span>ANIME</span>
            <span>PROGRESS</span>
            <span>SCORE</span>
            <span>FORMAT</span>
          </div>
          {currentList.map((e) => (
            <button
              key={e.id}
              className="library-row"
              onClick={() => onWatch(e.media, Math.max(1, Math.min(e.media.episodes || 99999, (e.progress || 0) + 1)))}
            >
              <span className="library-title">
                <Art anime={e.media} />
                <span>
                  <strong>{title(e.media)}</strong>
                  <small>
                    {e.media.seasonYear || "Year unavailable"}
                    {e.repeat > 0 ? ` · Rewatched ${e.repeat}×` : ""}
                  </small>
                </span>
              </span>
              <span className="library-progress">
                <span>{e.progress || 0} / {e.media.episodes || "?"}</span>
                <i><span style={{ width: `${e.media.episodes ? Math.min(100, ((e.progress || 0) / e.media.episodes) * 100) : 0}%` }} /></i>
              </span>
              <span className="library-score">{e.score ? `★ ${e.score}` : "—"}</span>
              <span className="library-format">{e.media.format?.replaceAll("_", " ") || "Anime"}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="profile-no-import glass">
          <BookIcon />
          <h3>No titles in this list yet.</h3>
          <p>Your public AniList library appears to be empty or private.</p>
        </div>
      )}
      {listUpdated && <p className="sync-time">Read from AniList · {new Date(listUpdated).toLocaleString()}</p>}
    </>
  );
}

function BookIcon() {
  return <Heart size={25} />;
}

function monday(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// 🟢 SCHEDULE PAGE
export function SchedulePage({ onWatch }) {
  const [offset, setOffset] = useState(0);
  const [chosen, setChosen] = useState(() => dateKey(new Date()));
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [revision, setRevision] = useState(0);

  const week = useMemo(() => {
    const start = monday(new Date());
    start.setDate(start.getDate() + offset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [offset]);

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    let cancel = false;
    const targetDay = week.find((d) => dateKey(d) === chosen) || week[0];
    const dayName = targetDay.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
    
    setLoading(true); setError("");

    const processScheduleData = (d) => {
      if (cancel) return;
      const mapped = d.data.map((item, idx) => {
        const [h, m] = item.broadcast?.time ? item.broadcast.time.split(':') : ['00', '00'];
        const fakeDate = new Date(targetDay);
        fakeDate.setHours(Number(h) || 0, Number(m) || 0, 0, 0);
        return { 
          id: `${item.mal_id}-${idx}`, 
          media: mapJikanAnime(item), 
          episode: "TBA", 
          airingAt: fakeDate.getTime() / 1000 
        };
      }).filter(item => item.media);
      
      mapped.sort((a, b) => a.airingAt - b.airingAt);
      setItems(mapped);
    };

    fetchJikan(`schedules?filter=${dayName}`)
      .then(processScheduleData)
      .catch((err) => {
        console.warn("Tenrai schedule failed, falling back to Jikan:", err);
        return fetch(`https://api.jikan.moe/v4/schedules?filter=${dayName}`)
          .then(res => {
            if (!res.ok) throw new Error("Jikan fallback also failed.");
            return res.json();
          })
          .then(processScheduleData)
          .catch((fallbackErr) => {
            if (!cancel) setError("Schedule is currently unavailable. Please try again later.");
          });
      })
      .finally(() => { if (!cancel) setLoading(false); });

    return () => { cancel = true; };
  }, [chosen, revision, week]);

  useEffect(() => {
    if (!week.some((d) => dateKey(d) === chosen)) setChosen(dateKey(week[0]));
  }, [week, chosen]);

  const visible = items.filter(
    (x) => dateKey(new Date(x.airingAt * 1000)) === chosen && title(x.media).toLowerCase().includes(filter.toLowerCase())
  ).sort((a, b) => a.airingAt - b.airingAt);

  return (
    <>
      <Heading eyebrow="MAKE ROOM FOR YOUR FAVOURITES" title="The week ahead">
        Airing times from MyAnimeList, shown in your timezone. Broadcast schedules can change.
      </Heading>
      <div className="schedule-toolbar glass">
        <div><CalendarDays size={19} /><strong>{week[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – {week[6].toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</strong></div>
        <span className="timezone"><Clock3 size={13} />{tz}</span>
        <div className="week-actions">
          <button aria-label="Previous week" disabled={offset <= -8} onClick={() => setOffset((x) => x - 1)}><ChevronLeft size={17} /></button>
          <button onClick={() => { setOffset(0); setChosen(dateKey(new Date())); }}>Today</button>
          <button aria-label="Next week" disabled={offset >= 8} onClick={() => setOffset((x) => x + 1)}><ChevronRight size={17} /></button>
        </div>
      </div>
      <div className="week-strip">
        {week.map((d) => (
          <button key={dateKey(d)} className={`${dateKey(d) === chosen ? "active" : ""} ${dateKey(d) === dateKey(new Date()) ? "today" : ""}`} onClick={() => setChosen(dateKey(d))}>
            <small>{d.toLocaleDateString(undefined, { weekday: "short" })}</small>
            <strong>{d.getDate()}</strong>
            <span>{loading ? "…" : `${items.filter((x) => dateKey(new Date(x.airingAt * 1000)) === dateKey(d)).length} airing`}</span>
          </button>
        ))}
      </div>
      <div className="schedule-day-heading">
        <h2>{week.find((d) => dateKey(d) === chosen)?.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</h2>
        <div className="library-search"><Search size={15} /><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find an anime…" aria-label="Filter schedule" /></div>
      </div>
      {loading ? (
        <Loading text="Checking the broadcast schedule…" />
      ) : error ? (
        <ErrorBox error={error} retry={() => setRevision((x) => x + 1)} />
      ) : visible.length ? (
        <div className="schedule-timeline">
          {visible.map((x) => (
            <article className="schedule-slot" key={x.id}>
              <div className="schedule-time">
                <strong>{new Date(x.airingAt * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</strong>
                <span>{x.airingAt * 1000 < Date.now() ? "Aired" : "Scheduled"}</span>
              </div>
              <button className="schedule-anime glass" onClick={() => onWatch(x.media, x.episode)}>
                <Art anime={x.media} />
                <span><small>{x.media.format?.replaceAll("_", " ") || "ANIME"}</small><h3>{title(x.media)}</h3><p>Episode {x.episode}{x.media.episodes ? ` / ${x.media.episodes}` : ""}</p></span>
                <ChevronRight size={19} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="profile-no-import glass"><CalendarDays size={28} /><h3>A little breathing room.</h3><p>No matching broadcasts are listed for this day. Check another day or clear your filter.</p></div>
      )}
      <p className="sync-time">Source: MyAnimeList Schedule · airing does not guarantee availability on a player.</p>
    </>
  );
}

// 🟢 NEWS PAGE
export function NewsPage({ upcoming, onWatch }) {
  const [tab, setTab] = useState("articles");
  const [feed, setFeed] = useState(null);
  const [airing, setAiring] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [airError, setAirError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancel = false;
    setLoading(true); setError("");
    
    request("/api/news").then((d) => { if (!cancel) setFeed(d); }).catch((e) => { if (!cancel) setError(e.message); }).finally(() => { if (!cancel) setLoading(false); });

    fetchJikan(`top/anime?filter=airing&limit=12`).then((data) => {
      if (!cancel && data.data) {
        const mapped = data.data.map((item) => ({ id: item.mal_id, media: mapJikanAnime(item), episode: "TBA", airingAt: Date.now() / 1000 })).filter(x => x.media);
        setAiring(mapped);
      }
    }).catch((e) => { if (!cancel) setAirError(e.message); });

    return () => { cancel = true; };
  }, [revision]);

  return (
    <>
      <Heading eyebrow="A LITTLE CLOSER TO THE ANIME WORLD" title="News & updates">Editorial headlines and airing updates, clearly separated.</Heading>
      <div className="news-tabs tabs glass">
        <button className={tab === "articles" ? "active" : ""} onClick={() => setTab("articles")}><Newspaper size={15} /> Latest articles</button>
        <button className={tab === "anilist" ? "active" : ""} onClick={() => setTab("anilist")}><CalendarDays size={15} /> Airing updates</button>
        <span>{tab === "articles" ? "Source: Crunchyroll News RSS" : "Source: MyAnimeList"}</span>
      </div>
      {tab === "articles" ? (
        loading ? <Loading text="Opening the newsstand…" /> : error ? <ErrorBox error={error} retry={() => setRevision((x) => x + 1)} /> : (
          <>
            <div className="news-grid">
              {feed?.articles?.map((a, i) => (
                <a className={`news-card glass ${i === 0 ? "lead" : ""}`} key={a.url} href={a.url} target="_blank" rel="noreferrer">
                  <div className="news-image">
                    {a.image ? <img src={a.image} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} /> : <Newspaper size={35} />}
                    <span>CRUNCHYROLL NEWS</span>
                  </div>
                  <div className="news-copy">
                    <small>{a.date ? new Date(a.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Latest"}{a.author ? ` · ${a.author}` : ""}</small>
                    <h2>{a.title}</h2>
                    <p>{a.summary}</p>
                    <span className="news-read">Read on Crunchyroll <ArrowUpRight size={15} /></span>
                  </div>
                </a>
              ))}
            </div>
            <p className="sync-time">Headlines and short feed excerpts only. Articles belong to their original publisher.</p>
          </>
        )
      ) : (
        <>
          <div className="section-heading"><div><h2>Popular Anime Airing Now</h2><p>Currently airing shows fetched from MyAnimeList.</p></div></div>
          {airError ? <ErrorBox error={airError} retry={() => setRevision((x) => x + 1)} /> : (
            <div className="airing-updates">
              {airing.map((x) => (
                <button className="airing-update glass" key={x.id} onClick={() => onWatch(x.media, x.episode)}>
                  <Art anime={x.media} />
                  <span><small>MAL · AIRING NOW</small><strong>{title(x.media)}</strong><p>Click to view details</p></span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
          <div className="section-heading news-upcoming-heading"><div><h2>On the horizon</h2><p>Upcoming anime currently listed.</p></div></div>
          <div className="airing-updates">
            {upcoming.slice(0, 12).map((a) => (
              <button key={a.id} className="airing-update glass" onClick={() => onWatch(a)}>
                <Art anime={a} />
                <span><small>UPCOMING</small><strong>{title(a)}</strong><p>{a.seasonYear || "Release date to be announced"} · {a.format?.replaceAll("_", " ") || "Anime"}</p></span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

let youtubeReady;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeReady) return youtubeReady;
  youtubeReady = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      youtubeReady = null;
      document.querySelector("script[data-ct-youtube]")?.remove();
      reject(new Error("YouTube took too long to load. Check your connection, then reselect the video."));
    }, 20000);
    const prior = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { prior?.(); } finally { clearTimeout(timeout); resolve(window.YT); }
    };
    let s = document.querySelector("script[data-ct-youtube]");
    if (!s) {
      s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.dataset.ctYoutube = "true";
      s.onerror = () => { youtubeReady = null; clearTimeout(timeout); s.remove(); reject(new Error("YouTube could not load.")); };
      document.head.appendChild(s);
    }
  });
  return youtubeReady;
}

function SyncedYouTube({ videoId, isHost, playback, onPublish }) {
  const container = useRef(null), player = useRef(null), latest = useRef(playback), publish = useRef(onPublish);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [blocked, setBlocked] = useState(false);
  const received = useRef(performance.now());
  
  publish.current = onPublish;
  useEffect(() => { latest.current = playback; received.current = performance.now(); }, [playback.updatedAt, playback.serverTime]);
  
  const apply = () => {
    const p = player.current, s = latest.current;
    if (!p || !s) return;
    const elapsed = s.playing ? Math.max(0, (s.serverTime || s.updatedAt) - s.updatedAt) / 1000 + (performance.now() - received.current) / 1000 : 0;
    const target = s.time + elapsed;
    try {
      if (Math.abs(p.getCurrentTime() - target) > 1.5) p.seekTo(target, true);
      if (s.playing && p.getPlayerState() !== 1) p.playVideo();
      if (!s.playing && p.getPlayerState() !== 2) p.pauseVideo();
    } catch {}
  };
  
  useEffect(() => {
    let cancel = false, poll;
    setReady(false); setError("");
    loadYouTube().then((YT) => {
      if (cancel || !container.current) return;
      const mount = document.createElement("div");
      container.current.appendChild(mount);
      player.current = new YT.Player(mount, {
        width: "100%", height: "100%", videoId,
        playerVars: { playsinline: 1, controls: isHost ? 1 : 0, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            if (cancel) return;
            setReady(true); apply();
            poll = setInterval(() => {
              if (isHost) {
                const p = player.current;
                try { publish.current({ playing: p.getPlayerState() === 1, time: p.getCurrentTime() }); } catch {}
              } else apply();
            }, 5000);
          },
          onStateChange: (e) => {
            if (isHost && [1, 2, 0].includes(e.data)) publish.current({ playing: e.data === 1, time: e.target.getCurrentTime() });
            if (e.data === 1) setBlocked(false);
          },
          onAutoplayBlocked: () => setBlocked(true),
          onError: () => setError("This YouTube video cannot be embedded or is unavailable. Ask the host to choose another video."),
        },
      });
    }).catch((e) => { if (!cancel) setError(e.message); });
    return () => { cancel = true; clearInterval(poll); try { player.current?.destroy(); } catch {} player.current = null; };
  }, [videoId, isHost]);

  useEffect(() => { if (ready && !isHost) apply(); }, [playback, ready, isHost]);

  return (
    <div className="synced-youtube">
      <div ref={container} />
      {error && <div className="party-player-overlay"><Video size={30} /><p>{error}</p></div>}
      {blocked && !error && <button className="join-playback primary" onClick={() => { player.current?.playVideo(); setBlocked(false); }}>Click to join playback <Play size={15} /></button>}
      {!ready && !error && <span className="youtube-loading">Connecting to YouTube…</span>}
    </div>
  );
}

function youtubeId(value) {
  const s = value.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0];
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(u.hostname)) return u.searchParams.get("v") || u.pathname.split("/").filter(Boolean)[1] || "";
  } catch {}
  return "";
}

// Fullscreen for the whole room player box (works where the embed's own button does not, e.g. Ferrari / YouTube).
function enterFullscreen(el) {
  const go = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (go) go.call(el);
}
const canFullscreen = () =>
  typeof document !== "undefined" && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
// YouTube-backed specials (single video, video list, playlist).
const isYouTubeSpecial = (s) => !!s && ["youtube", "list", "playlist"].includes(s.type);

// 🟢 VIRTUAL BROWSER (experimental) — server-side headless Chromium screencast.
// Frames arrive as "room:screen" (binary JPEG), cursors as "room:cursor".
const VB_W = 1280, VB_H = 720;
const VK_MAP = {
  Enter: 13, Backspace: 8, Tab: 9, Escape: 27, " ": 32, Shift: 16, Control: 17, Alt: 18,
  Meta: 91, CapsLock: 20, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, Insert: 45, Delete: 46,
};
for (let i = 1; i <= 12; i++) VK_MAP["F" + i] = 111 + i;

function VirtualBrowser({ room, send, socketRef }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const latestFrame = useRef(null);
  const rafId = useRef(0);
  const cursorsRef = useRef({});
  const [cursors, setCursors] = useState([]);
  const lastMove = useRef(0);
  const myId = socketRef.current?.id;
  const controlling = !!(myId && room?.controllers?.includes(myId));

  // Screencast frames -> canvas (rAF-throttled, keeps only the newest frame).
  useEffect(() => {
    const s = socketRef.current;
    if (!s) return;
    const draw = () => {
      rafId.current = 0;
      const buf = latestFrame.current;
      latestFrame.current = null;
      if (!buf) return;
      createImageBitmap(new Blob([buf], { type: "image/jpeg" }))
        .then((bmp) => {
          const c = canvasRef.current;
          if (!c) { bmp.close(); return; }
          if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
          c.getContext("2d").drawImage(bmp, 0, 0);
          bmp.close();
        })
        .catch(() => {});
    };
    const onFrame = (buf) => {
      latestFrame.current = buf;
      if (!rafId.current) rafId.current = requestAnimationFrame(draw);
    };
    const onCursor = (c) => {
      cursorsRef.current[c.id] = { ...c, at: Date.now() };
      setCursors(Object.values(cursorsRef.current));
    };
    s.on("room:screen", onFrame);
    s.on("room:cursor", onCursor);
    return () => { s.off("room:screen", onFrame); s.off("room:cursor", onCursor); cancelAnimationFrame(rafId.current); };
  }, [socketRef]);

  // Drop cursors of members who left + stale cursors.
  useEffect(() => {
    const ids = new Set((room?.members || []).map((m) => m.id));
    for (const id of Object.keys(cursorsRef.current)) if (!ids.has(id)) delete cursorsRef.current[id];
    setCursors(Object.values(cursorsRef.current));
    const t = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, c] of Object.entries(cursorsRef.current)) if (now - c.at > 4000) { delete cursorsRef.current[id]; changed = true; }
      if (changed) setCursors(Object.values(cursorsRef.current));
    }, 1000);
    return () => clearInterval(t);
  }, [room?.members]);

  const viewPos = (e) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r || !r.width) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(VB_W, Math.round(((e.clientX - r.left) / r.width) * VB_W))),
      y: Math.max(0, Math.min(VB_H, Math.round(((e.clientY - r.top) / r.height) * VB_H))),
    };
  };
  const btnName = (b) => (b === 2 ? "right" : b === 1 ? "middle" : "left");
  const btnMask = (b) => (b === 0 ? 1 : b === 2 ? 2 : b === 1 ? 4 : 0);
  const emitInput = (data) => { send("room:input", data).catch(() => {}); };

  const onMouseDown = (e) => {
    if (!controlling) return;
    e.preventDefault();
    wrapRef.current?.focus();
    const p = viewPos(e);
    emitInput({ kind: "mouse", type: "mousePressed", button: btnName(e.button), buttons: btnMask(e.button), clickCount: e.detail >= 2 ? 2 : 1, ...p });
  };
  const onMouseUp = (e) => {
    if (!controlling) return;
    e.preventDefault();
    const p = viewPos(e);
    emitInput({ kind: "mouse", type: "mouseReleased", button: btnName(e.button), buttons: 0, clickCount: e.detail >= 2 ? 2 : 1, ...p });
  };
  const onMouseMove = (e) => {
    if (!controlling) return;
    const p = viewPos(e);
    const now = Date.now();
    if (now - lastMove.current < 120) return; // throttle cursor spam
    lastMove.current = now;
    emitInput({ kind: "mouse", type: "mouseMoved", button: "none", buttons: e.buttons, ...p });
  };
  const onContextMenu = (e) => {
    if (!controlling) return;
    e.preventDefault();
    const p = viewPos(e);
    emitInput({ kind: "mouse", type: "mousePressed", button: "right", buttons: 2, clickCount: 1, ...p });
    emitInput({ kind: "mouse", type: "mouseReleased", button: "right", buttons: 0, clickCount: 1, ...p });
  };
  const onWheel = (e) => {
    if (!controlling) return;
    e.preventDefault();
    emitInput({ kind: "wheel", deltaX: Math.round(e.deltaX), deltaY: Math.round(e.deltaY), ...viewPos(e) });
  };
  const onKeyDown = (e) => {
    if (!controlling) return;
    const mods = (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      emitInput({ kind: "key", keyType: "char", key: e.key, code: e.code || "", text: e.key, modifiers: mods, vk: e.key.toUpperCase().charCodeAt(0) });
      return;
    }
    e.preventDefault();
    const vk = VK_MAP[e.key] ?? e.keyCode ?? 0;
    emitInput({ kind: "key", keyType: "rawKeyDown", key: e.key, code: e.code || "", modifiers: mods, vk });
    emitInput({ kind: "key", keyType: "keyUp", key: e.key, code: e.code || "", modifiers: mods, vk });
  };

  return (
    <div className="vb-wrap">
      <canvas ref={canvasRef} className="vb-canvas" />
      <div
        ref={wrapRef}
        className={`vb-input${controlling ? " controlling" : ""}`}
        tabIndex={0}
        role="application"
        aria-label={`Virtual browser screen — ${controlling ? "you have control" : "view only"}`}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onMouseMove={onMouseMove}
        onContextMenu={onContextMenu}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
      />
      {cursors.filter((c) => c.id !== myId && typeof c.x === "number").map((c) => {
        const hue = [...String(c.name)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
        return (
          <div key={c.id} className="vb-cursor" style={{ left: `${(c.x / VB_W) * 100}%`, top: `${(c.y / VB_H) * 100}%` }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill={`hsl(${hue} 90% 60%)`} stroke="#062a3a" strokeWidth="1.5"><path d="M4 2l16 8-7 2-3 7z" /></svg>
            <span style={{ background: `hsl(${hue} 80% 30%)` }}>{c.name}</span>
          </div>
        );
      })}
      <div className="vb-hint">{controlling ? "You are driving the virtual browser" : "View only — the host can grant you control"}</div>
    </div>
  );
}

// 🟢 WATCH TOGETHER PAGE
export function WatchTogetherPage({ user, currentAnime, currentEpisode, initialSelection, onSeedUsed, providers, renderAnime, searchAnime, special }) {
  const [name, setName] = useState(() => user?.name || sessionStorage.getItem("ct-room-name") || "");
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("room") || "");
  const [room, setRoom] = useState(null), [connected, setConnected] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [text, setText] = useState(""), [video, setVideo] = useState(""), [query, setQuery] = useState(""), [results, setResults] = useState([]), [searchBusy, setSearchBusy] = useState(false), [copied, setCopied] = useState(false), [burl, setBurl] = useState("https://en.wikipedia.org");
  const socket = useRef(null), roomCode = useRef(""), chatEnd = useRef(null);
  const nameRef = useRef(name);
  nameRef.current = user?.name || name;
  
  const normalizeRoom = (r) => ({ ...r, playback: { ...r.playback, serverTime: r.serverTime }, telemetry: r.telemetry ? { ...r.telemetry, serverTime: r.serverTime } : null });
  
  useEffect(() => {
    // Production builds must point at the backend (set by the Netlify build). Without it,
    // Socket.IO would try the static host and never reach the room server.
    if (import.meta.env.PROD && !import.meta.env.VITE_REALTIME_URL)
      setError("This build has no room server configured. Redeploy with BACKEND_ORIGIN set.");
    // The room server only accepts connections from its PUBLIC_ORIGIN. Compare it with this
    // site's address so a mismatch is reported in plain words instead of a generic failure.
    let originProblem = "";
    apiFetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (h?.publicOrigin && h.publicOrigin !== location.origin) {
          originProblem = `This site is at ${location.origin}, but the room server only accepts connections from ${h.publicOrigin}. On Render, set PUBLIC_ORIGIN to ${location.origin} and redeploy.`;
          setError(originProblem);
        }
      })
      .catch(() => {});
    const s = io(import.meta.env.VITE_REALTIME_URL || undefined, {
      autoConnect: true, transports: ["websocket", "polling"], withCredentials: false,
      // Render's free tier can take a while to wake up, so allow more time than the 20 s default.
      timeout: 60000,
      auth: async (callback) => { try { callback({ ticket: await roomTicket() }); } catch (e) { setError(e.message); callback({ ticket: "" }); } },
    });
    socket.current = s;
    s.on("access:expired", () => window.dispatchEvent(new Event("ct-access-expired")));
    s.on("connect", () => { setConnected(true); setError(""); if (roomCode.current) s.emit("room:join", { code: roomCode.current, name: nameRef.current }, (d) => { if (d.error) { setError(d.error); setRoom(null); roomCode.current = ""; } else setRoom(normalizeRoom(d.room)); }); });
    s.on("disconnect", () => setConnected(false));
    s.on("connect_error", (err) => {
      if (originProblem) return setError(originProblem);
      const detail = err?.message ? ` (${err.message})` : "";
      setError(`Room connection failed${detail}. If the backend was asleep, wait about a minute and retry. Also check that the site is unlocked.`);
    });
    s.on("room:state", (r) => { setRoom(normalizeRoom(r)); roomCode.current = r.code; });
    s.on("room:playback", (p) => setRoom((r) => (r ? { ...r, playback: p } : r)));
    s.on("room:telemetry", (telemetry) => setRoom((r) => (r ? { ...r, telemetry } : r)));
    s.on("room:chat", (m) => setRoom((r) => r ? { ...r, messages: [...r.messages, m].slice(-80) } : r));
    s.on("room:expired", () => { setError("This room expired. Create a new room to keep watching."); setRoom(null); roomCode.current = ""; });
    return () => s.disconnect();
  }, [user?.id]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [room?.messages?.length]);

  const send = (event, data) => new Promise((resolve, reject) => {
    if (!socket.current?.connected) return reject(new Error("Reconnect to the room server first."));
    socket.current.timeout(8000).emit(event, data, (err, d) => { if (err) reject(new Error("The room server did not respond. Please retry.")); else if (d?.error) reject(new Error(d.error)); else resolve(d); });
  });

  async function enter(create) {
    setBusy(true); setError("");
    try {
      if (!user && !name.trim()) throw new Error("Choose a display name first.");
      sessionStorage.setItem("ct-room-name", name);
      const d = await send(create ? "room:create" : "room:join", { code, name });
      setRoom(normalizeRoom(d.room)); roomCode.current = d.room.code; setCode(d.room.code);
      const u = new URL(location.href); u.search = ""; u.searchParams.set("room", d.room.code); history.replaceState(null, "", u);
      if (create && initialSelection) { await send("room:select", initialSelection); onSeedUsed?.(); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function leave() { try { await send("room:leave", {}); } catch {} setRoom(null); roomCode.current = ""; history.replaceState(null, "", location.pathname); }
  async function choose(data) { try { await send("room:select", data); setError(""); setResults([]); } catch (e) { setError(e.message); } }
  function selectAnime(a) { const aid = a.idAniList || getAniListId(a.id) || a.id; const sp = special[aid]; if (sp?.type === "youtube" || sp?.type === "list") { choose({ type: "youtube", videoId: sp.id || sp.ids[0] }); return; } choose({ type: "anime", animeId: aid, title: title(a), cover: cover(a), episode: 1, episodes: a.episodes || null, variant: "sub", provider: "mclaren" }); }
  async function find(e) { e.preventDefault(); if (!query.trim()) return; setSearchBusy(true); setError(""); try { setResults(await searchAnime(query.trim())); } catch (e) { setError(e.message); } finally { setSearchBusy(false); } }
  async function chat(e) { e.preventDefault(); if (!text.trim()) return; try { await send("room:chat", { text }); setText(""); } catch (e) { setError(e.message); } }

  const isHost = room?.hostId === socket.current?.id;
  const invite = room ? `${location.origin}${location.pathname}?room=${room.code}` : "";
  const selection = room?.selection;
  const playerRef = useRef(null);
  // Full screen button only for YouTube and Ferrari selections — other servers keep their own controls.
  const roomSpecial = selection?.type === "anime" ? special?.[selection.animeId] || special?.[getAniListId(selection.animeId)] : null;
  const roomFullscreenable = !!selection && (selection.type === "youtube" || selection.type === "browser" || (selection.type === "anime" && (providers?.[selection.provider]?.ferrari || isYouTubeSpecial(roomSpecial))));
  const mySocketId = socket.current?.id;
  const hasControl = !!(mySocketId && room?.controllers?.includes(mySocketId));
  async function browse(e) {
    e.preventDefault();
    const url = burl.trim();
    if (!url) return;
    try {
      if (selection?.type === "browser") await send("room:navigate", { url });
      else await choose({ type: "browser", url });
    } catch (err) { setError(err.message); }
  }
  const toggleControl = (memberId, grant) => send("room:control", { memberId, grant }).catch((err) => setError(err.message));

  return (
    <>
      <Heading eyebrow="GOOD STORIES. BETTER COMPANY." title="Watch2Gether">A shared little escape with your favourite people.</Heading>
      {!room ? (
        <div className="party-lobby">
          <section className="party-lobby-card glass">
            <span className="party-orb"><Users size={37} /></span>
            <h2>Save a seat for your friends.</h2>
            {initialSelection && <div className="party-seed"><strong>{initialSelection.type === "anime" ? initialSelection.title : "YouTube video"}</strong><span>{initialSelection.type === "anime" ? `Episode ${initialSelection.episode} · ${providers[initialSelection.provider]?.label} · ${initialSelection.variant.toUpperCase()}` : "Synchronized YouTube"}</span><small>Your room will start with this selection.</small></div>}
            <p>Private-by-link rooms, live chat, and host-controlled YouTube synchronization. No account required to join.</p>
            <label className="field-label">Your display name<input value={user?.name || name} disabled={!!user} onChange={(e) => setName(e.target.value)} maxLength={28} placeholder="What should we call you?" /></label>
            <button className="primary" disabled={!connected || busy} onClick={() => enter(true)}><Users size={17} /> Create a room</button>
            <div className="join-divider"><span>or join a friend</span></div>
            <form className="join-room" onSubmit={(e) => { e.preventDefault(); enter(false); }}><input value={code} maxLength={10} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Room code" aria-label="Room code" /><button className="soft-button" disabled={!connected || busy || !code}>Join <ChevronRight size={16} /></button></form>
            <small className="connection-status"><i className={connected ? "online" : ""} />{connected ? "Room server connected" : "Connecting to room server…"}</small>
          </section>
          <section className="party-explainer">
            <span className="eyebrow">WATCH TOGETHER, HONESTLY</span>
            <h2>One room.<br />Two ways to watch.</h2>
            <div><Video size={22} /><span><h3>YouTube · synchronized</h3><p>The host controls play, pause and seeking. Guests follow with periodic drift correction. Each browser may require a click to start playback.</p></span></div>
            <div><Play size={22} /><span><h3>Other servers · shared selection</h3><p>Share the anime, episode and server. Third-party iframes play independently. The first server also shares the host’s reported position with manual catch-up; remote play/pause is not supported.</p></span></div>
            <div><ShieldCheck size={22} /><span><h3>Small, temporary rooms</h3><p>Up to 12 people. Anyone with the link can join. Rooms and chat are held in server memory, expire after 12 hours, and disappear on restart. Leaving this page leaves the room.</p></span></div>
          </section>
        </div>
      ) : (
        <>
          <div className="room-toolbar glass">
            <span className="room-label"><span className={`live-dot ${connected ? "" : "offline"}`} />{connected ? "ROOM IS LIVE" : "RECONNECTING"}<strong>{room.code}</strong></span>
            <div>
              <button className="soft-button" onClick={async () => { try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setError("Copy the invite link shown below."); } }}>{copied ? <Check size={14} /> : <Copy size={14} />}Invite friends</button>
              <button className="soft-button" onClick={leave}><LogOut size={14} />Leave</button>
            </div>
          </div>
          <div className="invite-line"><Link size={12} /><input readOnly value={invite} aria-label="Room invite link" onFocus={(e) => e.target.select()} /></div>
          <div className="room-layout">
            <section className="room-main">
              <div className="room-player" ref={playerRef}>
                {selection?.type === "browser" ? (
                  <VirtualBrowser key={selection.url} room={room} send={send} socketRef={socket} />
                ) : selection?.type === "youtube" ? (
                  <SyncedYouTube key={`${selection.videoId}-${isHost}`} videoId={selection.videoId} isHost={isHost} playback={room.playback} onPublish={(data) => { send("room:playback", data).catch(() => {}); }} />
                ) : selection?.type === "anime" ? (
                  renderAnime(selection, { isHost, telemetry: room.telemetry, onTelemetry: (data) => send("room:telemetry", data).catch(() => {}) })
                ) : (
                  <div className="party-player-overlay"><Users size={43} /><h2>{isHost ? "What are we watching?" : "Your host is choosing a story."}</h2><p>{isHost ? "Add a YouTube video or select an anime below." : "Stay here. The selection will appear for everyone."}</p></div>
                )}
              </div>
              <div className="room-mode">
                <span>
                  {selection?.type === "youtube" ? (<><span className="synced-badge">SYNCHRONIZED YOUTUBE</span>{isHost ? "You control playback." : "Following the host’s playback."}</>) : selection?.type === "browser" ? (<><span className="synced-badge">VIRTUAL BROWSER · EXPERIMENTAL</span>{hasControl ? "You are driving the shared browser." : "The host is driving; control can be shared."}</>) : selection?.type === "anime" ? (<><span className="independent-badge">INDEPENDENT PLAYBACK</span>{selection.provider === "mclaren" && !special[selection.animeId] && !special[getAniListId(selection.animeId)] ? "This server shares host progress with manual catch-up; guest play/pause remains manual." : "Only the anime, episode and server selection is shared."}</>) : (<>Waiting for a selection</>)}
                  {selection?.type === "browser" && hasControl && !isHost && <button className="soft-button" onClick={() => send("room:control", { release: true }).catch((e) => setError(e.message))}>Release control</button>}
                  {roomFullscreenable && canFullscreen() && <button className="soft-button room-fullscreen" onClick={() => enterFullscreen(playerRef.current)}><Maximize size={14} />Full screen</button>}
                </span>
                {selection?.type === "anime" && <strong>{selection.title} · EP {selection.episode}</strong>}
              </div>
              {isHost && (
                <section className="host-controls glass">
                  <div className="section-heading"><h2>Host controls</h2><span>Only you can change the selection</span></div>
                  <form className="youtube-form" onSubmit={(e) => { e.preventDefault(); const id = youtubeId(video); if (!/^[\w-]{11}$/.test(id)) { setError("Enter a valid YouTube video link or 11-character ID."); return; } choose({ type: "youtube", videoId: id }); }}>
                    <Video size={18} /><input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="Paste a YouTube video link…" aria-label="YouTube video link" /><button className="soft-button">Watch</button>
                  </form>
                  <form className="youtube-form" onSubmit={browse}>
                    <Globe size={18} /><input value={burl} onChange={(e) => setBurl(e.target.value)} placeholder="Open a site in the shared virtual browser…" aria-label="Virtual browser address" /><button className="soft-button">{selection?.type === "browser" ? "Go" : "Browse"}</button>
                  </form>
                  {selection?.type === "anime" && (
                    <div className="room-anime-controls">
                      <button className="soft-button" disabled={selection.episode <= 1} onClick={() => choose({ ...selection, episode: selection.episode - 1 })}><ChevronLeft size={15} />Previous</button>
                      <span>Episode {selection.episode}</span>
                      <button className="soft-button" disabled={!!selection.episodes && selection.episode >= selection.episodes} onClick={() => choose({ ...selection, episode: selection.episode + 1 })}>Next<ChevronRight size={15} /></button>
                      <select aria-label="Room server" value={selection.provider} onChange={(e) => choose({ ...selection, provider: e.target.value })}>{Object.entries(providers).map(([id, p]) => (<option key={id} value={id}>{p.label}</option>))}</select>
                      <select aria-label="Room audio" value={selection.variant} onChange={(e) => choose({ ...selection, variant: e.target.value })}><option value="sub">Sub</option><option value="dub">Dub</option></select>
                    </div>
                  )}
                  <div className="host-anime-picker">
                    <form onSubmit={find}><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Or find an anime to share…" aria-label="Find anime for room" /><button className="text-link" disabled={searchBusy}>{searchBusy ? "Searching…" : "Search"}</button></form>
                    {currentAnime && (<button className="use-current text-link" onClick={() => choose({ type: "anime", animeId: currentAnime.idAniList || currentAnime.id, title: title(currentAnime), cover: cover(currentAnime), episode: currentEpisode, episodes: currentAnime.episodes || null, provider: "mclaren", variant: "sub" })}>Share {title(currentAnime)} · Episode {currentEpisode}</button>)}
                    <div className="room-search-results">{results.slice(0, 8).map((a) => (<button key={a.id} onClick={() => selectAnime(a)}><Art anime={a} /><span>{title(a)}</span><Play size={13} /></button>))}</div>
                  </div>
                </section>
              )}
            </section>
            <aside className="room-chat glass">
              <div className="room-people">
                <h2><Users size={16} />In the room <span>{room.members.length}/12</span></h2>
                <div>{room.members.map((m) => (<span key={m.id} title={m.authenticated ? "AniList member" : "Guest"}>{m.avatar ? <img src={m.avatar} alt="" /> : <i>{m.name[0]?.toUpperCase()}</i>}<strong>{m.name}</strong>{m.id === room.hostId && <span className="host-dot" role="img" aria-label="Room host" />}{selection?.type === "browser" && room.controllers?.includes(m.id) && m.id !== room.hostId && <span className="vb-dot" role="img" aria-label="Has browser control" />}{isHost && selection?.type === "browser" && m.id !== room.hostId && <button className="vb-grant" onClick={() => toggleControl(m.id, !room.controllers?.includes(m.id))}>{room.controllers?.includes(m.id) ? "Revoke" : "Control"}</button>}</span>))}</div>
              </div>
              <div className="chat-heading"><MessageCircle size={15} />Room chat</div>
              <div className="chat-messages" aria-live="polite" aria-relevant="additions">
                {room.messages.length ? (room.messages.map((m) => { const isHost = !!m.from && m.from === room.hostId; return (<article key={m.id}><header><span className="chat-author">{m.avatar ? <img className="chat-avatar" src={m.avatar} alt="" /> : <i className="chat-avatar">{(m.name || "?")[0]?.toUpperCase()}</i>}<strong>{m.name}</strong>{isHost && <span className="host-dot" role="img" aria-label="Room host" />}</span><time>{new Date(m.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time></header><p>{m.text}</p></article>); })) : (<p className="chat-empty">Say hello. A good story is even better with company.</p>)}
                <div ref={chatEnd} />
              </div>
              <form className="chat-compose" onSubmit={chat}><input maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Send a message…" aria-label="Chat message" /><button disabled={!connected || !text.trim()} aria-label="Send message"><ChevronRight size={20} /></button></form>
            </aside>
          </div>
        </>
      )}
      {error && <ErrorBox error={error} retry={() => socket.current?.connect()} />}
    </>
  );
}