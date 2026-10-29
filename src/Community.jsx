import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiFetch, roomTicket } from "./network.js";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  Copy,
  ExternalLink,
  Heart,
  Leaf,
  Link,
  LoaderCircle,
  LogIn,
  LogOut,
  MessageCircle,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import "./community.css";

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
    throw new Error(
      "The community server is not connected. Start the app with npm run dev.",
    );
  }
  if (!r.ok) throw new Error(d.error || "Request failed. Please try again.");
  return d;
}

function Art({ anime, className = "" }) {
  const [failed, setFailed] = useState(false);
  const src = cover(anime) || anime?.images?.jpg?.image_url;
  return src && !failed ? (
    <img
      className={className}
      src={src}
      alt={title(anime)}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  ) : (
    <span className={`art-placeholder ${className}`}>
      <Leaf size={22} />
    </span>
  );
}

function Heading({ eyebrow, title: label, children }) {
  return (
    <div className="page-title community-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>
        {label}
        <span>.</span>
      </h1>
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
      {retry && (
        <button className="text-link" onClick={retry}>
          <RefreshCw size={14} />
          Try again
        </button>
      )}
    </div>
  );
}

export function useAniListAccount() {
  const [auth, setAuth] = useState({
    user: null,
    importsEnabled: false,
    configured: false,
    csrf: "",
    loading: true,
    error: "",
  });
  const [entries, setEntries] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [listUpdated, setListUpdated] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  
  const refresh = async () => {
    try {
      const data = await request("/api/auth/me");
      setAuth({ ...data, loading: false, error: "" });
    } catch (e) {
      setAuth((p) => ({ ...p, loading: false, error: e.message }));
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    if (!auth.user || !auth.importsEnabled) {
      setEntries([]);
      setListUpdated(null);
      setListError("");
      setListLoading(false);
      return;
    }
    let cancel = false;
    setListLoading(true);
    setListError("");
    request("/api/library")
      .then((d) => {
        if (!cancel) {
          setEntries(d.entries);
          setListUpdated(d.updatedAt);
        }
      })
      .catch((e) => {
        if (!cancel) setListError(e.message);
      })
      .finally(() => {
        if (!cancel) setListLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [auth.user?.id, auth.importsEnabled, revision]);

  const imports = async (enabled) => {
    setBusy(true);
    try {
      await request("/api/auth/imports", {
        method: "POST",
        headers: { "X-CSRF-Token": auth.csrf },
        body: JSON.stringify({ enabled }),
      });
      setAuth((p) => ({ ...p, importsEnabled: enabled }));
      if (!enabled) {
        setEntries([]);
        setListUpdated(null);
      }
    } catch (e) {
      setListError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await request("/api/auth/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": auth.csrf },
        body: "{}",
      });
      setEntries([]);
      setListUpdated(null);
      setAuth((p) => ({ ...p, user: null, importsEnabled: false }));
      await refresh();
    } catch (e) {
      setListError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return {
    auth,
    entries,
    listLoading,
    listError,
    listUpdated,
    busy,
    imports,
    logout,
    refresh,
    reloadList: () => setRevision((x) => x + 1),
  };
}

export function AccountPage({ account, onWatch }) {
  const {
    auth,
    entries,
    listLoading,
    listError,
    listUpdated,
    busy,
    imports,
    logout,
    refresh,
    reloadList,
  } = account;
  const [status, setStatus] = useState("CURRENT");
  const [filter, setFilter] = useState("");
  const current = entries.filter(
    (e) =>
      e.status === status &&
      title(e.media).toLowerCase().includes(filter.toLowerCase()),
  );
  if (auth.loading) return <Loading text="Checking your AniList connection…" />;
  if (!auth.user)
    return (
      <>
        <Heading
          eyebrow="ONE PROFILE. ALL YOUR STORIES."
          title="A place of your own"
        >
          Connect your AniList profile. You decide whether to bring your library
          along.
        </Heading>
        {new URLSearchParams(location.search).get("auth") === "failed" && (
          <ErrorBox error="AniList could not complete login. Please try again; the owner may need to check the OAuth configuration." />
        )}
        {new URLSearchParams(location.search).get("auth") === "cancelled" && (
          <p className="muted">
            Sign-in was cancelled. No library was imported.
          </p>
        )}
        <div className="login-layout">
          <section className="login-card glass">
            <span className="anilist-logo">
              A<span>L</span>
            </span>
            <h2>
              Your AniList.
              <br />
              Your Crystal Tears.
            </h2>
            <p>
              Use your existing AniList account. No new password. Your name and
              avatar come with you; library imports start off. Enabling imports
              also includes ratings 7–10 in My List and For You.
            </p>
            <div className="login-perks">
              <span>
                <ShieldCheck size={17} />
                Sign in on AniList, not here
              </span>
              <span>
                <Settings2 size={17} />
                Optional, read-only library imports
              </span>
              <span>
                <Heart size={17} />
                Manual saves are kept when imports are disabled
              </span>
            </div>
            {auth.configured ? (
              <a className="primary login-action" href="/api/auth/login">
                <LogIn size={17} />
                Continue with AniList
                <ArrowUpRight size={16} />
              </a>
            ) : (
              <button className="primary login-action" disabled>
                <LogIn size={17} />
                AniList login needs setup
              </button>
            )}
            {auth.error && <ErrorBox error={auth.error} retry={refresh} />}
            <small>
              AniList grants broad token access. Crystal Tears only uses read
              queries; it never edits your AniList lists. Tokens stay on the
              server.
            </small>
          </section>
          <section className="login-explainer">
            <span className="eyebrow">YOU’RE IN CONTROL</span>
            <h2>
              Bring your history.
              <br />
              Or start a new chapter.
            </h2>
            <p>
              After signing in, choose whether to import your Watching,
              Completed, Planning, Dropped, Paused and Rewatching lists. Turn
              imports off whenever you like.
            </p>
            <div className="setup-card">
              <h3>
                {auth.configured
                  ? "Ready when you are"
                  : "Owner setup · one time only"}
              </h3>
              {auth.configured ? (
                <p>
                  Continue with AniList to authorize this site. Imports remain
                  disabled until you explicitly enable them.
                </p>
              ) : (
                <>
                  <ol>
                    <li>
                      Create an application at{" "}
                      <a
                        href="https://anilist.co/settings/developer"
                        target="_blank"
                        rel="noreferrer"
                      >
                        AniList developer settings <ArrowUpRight size={12} />
                      </a>
                      .
                    </li>
                    <li>
                      Set the redirect URL to your site origin followed by{" "}
                      <code>/api/auth/callback</code>.
                    </li>
                    <li>
                      Add the client ID, client secret, public origin and
                      session secret to the server’s <code>.env</code>, then
                      restart.
                    </li>
                  </ol>
                  <p className="setup-url">
                    <strong>Register this callback:</strong>
                    <code>
                      {auth.configured
                        ? auth.redirectUri
                        : `${location.origin}/api/auth/callback`}
                    </code>
                  </p>
                  <p className="muted">
                    For this preview, use its public origin—not localhost. See
                    SETUP.md in the project. Never put the client secret in
                    frontend code.
                  </p>
                </>
              )}
            </div>
          </section>
        </div>
      </>
    );
  const u = auth.user,
    stats = u.statistics?.anime;
  return (
    <>
      <section
        className="profile-banner glass"
        style={
          u.bannerImage
            ? {
                backgroundImage: `linear-gradient(90deg,rgba(224,249,252,.98),rgba(224,249,252,.72)),url(${u.bannerImage})`,
              }
            : {}
        }
      >
        <div className="profile-identity">
          {u.avatar?.large ? (
            <img src={u.avatar.large} alt={`${u.name}'s avatar`} />
          ) : (
            <span className="profile-fallback">
              <Leaf />
            </span>
          )}
          <div>
            <span className="eyebrow">YOUR OWN LITTLE WORLD</span>
            <h1>{u.name}</h1>
            <a
              href={u.siteUrl || `https://anilist.co/user/${u.id}`}
              target="_blank"
              rel="noreferrer"
            >
              View AniList profile
            </a>
          </div>
        </div>
        <button className="soft-button" onClick={logout} disabled={busy}>
          <LogOut size={15} />
          Sign out
        </button>
        <div className="profile-stats">
          <span>
            <strong>{stats?.count ?? "—"}</strong>Anime on AniList
          </span>
          <span>
            <strong>{stats?.episodesWatched ?? "—"}</strong>Episodes watched
          </span>
          <span>
            <strong>
              {stats?.minutesWatched != null
                ? Math.round(stats.minutesWatched / 60)
                : "—"}
            </strong>
            Hours watched
          </span>
        </div>
      </section>
      <section className="import-preference glass">
        <div>
          <span className="eyebrow">YOUR CHOICE</span>
          <h2>AniList library imports</h2>
          <p>
            {auth.importsEnabled
              ? "Read-only imports are on. Ratings 7–10 join My List and help personalize For You. Your AniList account is never modified."
              : "Imports are off. Enable them to show your library and use ratings 7–10 in My List and For You."}
          </p>
        </div>
        <button
          role="switch"
          aria-checked={auth.importsEnabled}
          aria-label="Enable AniList library imports"
          className={`toggle-switch ${auth.importsEnabled ? "on" : ""}`}
          disabled={busy}
          onClick={() => imports(!auth.importsEnabled)}
        >
          <span />
        </button>
      </section>
      <div className="profile-status-grid">
        {STATUS.map(([key, label]) => (
          <button
            key={key}
            className={status === key ? "active" : ""}
            onClick={() => setStatus(key)}
          >
            <span>{label}</span>
            <strong>
              {auth.importsEnabled && !listLoading
                ? entries.filter((e) => e.status === key).length
                : "—"}
            </strong>
          </button>
        ))}
      </div>
      {!auth.importsEnabled ? (
        <div className="profile-no-import glass">
          <Settings2 size={29} />
          <h2>Your library stays with you</h2>
          <p>
            Enable imports above to display your AniList lists here. Disabling
            imports clears this imported view, not your AniList account or local
            favourites.
          </p>
        </div>
      ) : (
        <>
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
            <button
              className="soft-button"
              onClick={reloadList}
              disabled={listLoading}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
          {listLoading ? (
            <Loading text="Bringing your AniList library into view…" />
          ) : listError ? (
            <ErrorBox error={listError} retry={reloadList} />
          ) : current.length ? (
            <div className="profile-library">
              <div className="library-table-head">
                <span>ANIME</span>
                <span>PROGRESS</span>
                <span>SCORE</span>
                <span>FORMAT</span>
              </div>
              {current.map((e) => (
                <button
                  key={e.id}
                  className="library-row"
                  onClick={() =>
                    onWatch(
                      e.media,
                      Math.max(
                        1,
                        Math.min(
                          e.media.episodes || 99999,
                          (e.progress || 0) + 1,
                        ),
                      ),
                    )
                  }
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
                    <span>
                      {e.progress || 0} / {e.media.episodes || "?"}
                    </span>
                    <i>
                      <span
                        style={{
                          width: `${e.media.episodes ? Math.min(100, ((e.progress || 0) / e.media.episodes) * 100) : 0}%`,
                        }}
                      />
                    </i>
                  </span>
                  <span className="library-score">
                    {e.score ? `★ ${e.score}` : "—"}
                  </span>
                  <span className="library-format">
                    {e.media.format?.replaceAll("_", " ") || "Anime"}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="profile-no-import glass">
              <BookIcon />
              <h3>No titles in this list yet.</h3>
              <p>Imports are read-only. Open an anime’s details to review and confirm an AniList update.</p>
            </div>
          )}
          {listUpdated && (
            <p className="sync-time">
              Read from AniList · {new Date(listUpdated).toLocaleString()} ·
              cached for up to 3 minutes
            </p>
          )}
        </>
      )}
      {listError && !auth.importsEnabled && <ErrorBox error={listError} />}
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

// UPDATED: SchedulePage now uses Jikan API instead of AniList
export function SchedulePage({ onWatch }) {
  const [offset, setOffset] = useState(0);
  const [chosen, setChosen] = useState(() => dateKey(new Date()));
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [revision, setRevision] = useState(0);
  const [truncated, setTruncated] = useState(false);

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
    
    setLoading(true);
    setError("");

    // Fetching from Jikan instead of AniList
    fetch(`https://api.jikan.moe/v4/schedules/${dayName}`)
      .then((res) => {
        if (!res.ok) throw new Error("Jikan API limit reached or unavailable.");
        return res.json();
      })
      .then((d) => {
        if (!cancel) {
          const mapped = d.data.map((item, idx) => {
            // Construct an approximate timestamp so the UI sorting works
            const [h, m] = item.broadcast?.time ? item.broadcast.time.split(':') : ['00', '00'];
            const fakeDate = new Date(targetDay);
            fakeDate.setHours(Number(h) || 0, Number(m) || 0, 0, 0);
            
            return {
              id: `${item.mal_id}-${idx}`,
              media: {
                id: item.mal_id,
                title: { english: item.title },
                coverImage: { large: item.images?.jpg?.image_url },
                format: item.type,
                episodes: item.episodes,
                seasonYear: item.year
              },
              episode: "TBA",
              airingAt: fakeDate.getTime() / 1000
            };
          });
          
          mapped.sort((a, b) => a.airingAt - b.airingAt);
          setItems(mapped);
          setTruncated(d.pagination?.has_next_page || false);
        }
      })
      .catch((e) => {
        if (!cancel) setError(e.message);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [chosen, revision, week]);

  useEffect(() => {
    if (!week.some((d) => dateKey(d) === chosen)) setChosen(dateKey(week[0]));
  }, [week, chosen]);

  const visible = items
    .filter(
      (x) =>
        dateKey(new Date(x.airingAt * 1000)) === chosen &&
        title(x.media).toLowerCase().includes(filter.toLowerCase()),
    )
    .sort((a, b) => a.airingAt - b.airingAt);

  return (
    <>
      <Heading eyebrow="MAKE ROOM FOR YOUR FAVOURITES" title="The week ahead">
        Airing times from MyAnimeList (Jikan), shown in your timezone. Broadcast schedules
        can change.
      </Heading>
      <div className="schedule-toolbar glass">
        <div>
          <CalendarDays size={19} />
          <strong>
            {week[0].toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}{" "}
            –{" "}
            {week[6].toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </strong>
        </div>
        <span className="timezone">
          <Clock3 size={13} />
          {tz}
        </span>
        <div className="week-actions">
          <button
            aria-label="Previous week"
            disabled={offset <= -8}
            onClick={() => setOffset((x) => x - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            onClick={() => {
              setOffset(0);
              setChosen(dateKey(new Date()));
            }}
          >
            Today
          </button>
          <button
            aria-label="Next week"
            disabled={offset >= 8}
            onClick={() => setOffset((x) => x + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="week-strip">
        {week.map((d) => (
          <button
            key={dateKey(d)}
            className={`${dateKey(d) === chosen ? "active" : ""} ${dateKey(d) === dateKey(new Date()) ? "today" : ""}`}
            onClick={() => setChosen(dateKey(d))}
          >
            <small>
              {d.toLocaleDateString(undefined, { weekday: "short" })}
            </small>
            <strong>{d.getDate()}</strong>
            <span>
              {loading
                ? "…"
                : `${items.filter((x) => dateKey(new Date(x.airingAt * 1000)) === dateKey(d)).length} airing`}
            </span>
          </button>
        ))}
      </div>
      <div className="schedule-day-heading">
        <h2>
          {week
            .find((d) => dateKey(d) === chosen)
            ?.toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
        </h2>
        <div className="library-search">
          <Search size={15} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find an anime…"
            aria-label="Filter schedule"
          />
        </div>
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
                <strong>
                  {new Date(x.airingAt * 1000).toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </strong>
                <span>
                  {x.airingAt * 1000 < Date.now() ? "Aired" : "Scheduled"}
                </span>
              </div>
              <button
                className="schedule-anime glass"
                onClick={() => onWatch(x.media, x.episode)}
              >
                <Art anime={x.media} />
                <span>
                  <small>
                    {x.media.format?.replaceAll("_", " ") || "ANIME"}
                  </small>
                  <h3>{title(x.media)}</h3>
                  <p>
                    Episode {x.episode}
                    {x.media.episodes ? ` / ${x.media.episodes}` : ""}
                  </p>
                </span>
                <ChevronRight size={19} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="profile-no-import glass">
          <CalendarDays size={28} />
          <h3>A little breathing room.</h3>
          <p>
            No matching broadcasts are listed for this day. Check another day or
            clear your filter.
          </p>
        </div>
      )}
      {truncated && (
        <p className="sync-time">
          The feed reached its page limit. Some entries may be missing.
        </p>
      )}
      <p className="sync-time">
        Source: Jikan (MyAnimeList) Schedule · airing does not guarantee
        availability on a player.
      </p>
    </>
  );
}

// UPDATED: NewsPage now fetches the "Airing" section from Jikan as well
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
    setLoading(true);
    setError("");
    
    // 1. Fetch Editorial News (Backend/RSS)
    request("/api/news")
      .then((d) => {
        if (!cancel) setFeed(d);
      })
      .catch((e) => {
        if (!cancel) setError(e.message);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });

    // 2. Fetch Airing Anime from Jikan (instead of AniList)
    fetch(`https://api.jikan.moe/v4/top/anime?filter=airing&limit=12`)
      .then((res) => {
        if (!res.ok) throw new Error("Jikan API limit reached.");
        return res.json();
      })
      .then((data) => {
        if (!cancel && data.data) {
          const mapped = data.data.map((item) => ({
            id: item.mal_id,
            media: {
              id: item.mal_id,
              title: { english: item.title },
              coverImage: { large: item.images?.jpg?.image_url }
            },
            episode: "TBA",
            airingAt: Date.now() / 1000
          }));
          setAiring(mapped);
        }
      })
      .catch((e) => {
        if (!cancel) setAirError(e.message);
      });

    return () => {
      cancel = true;
    };
  }, [revision]);

  return (
    <>
      <Heading
        eyebrow="A LITTLE CLOSER TO THE ANIME WORLD"
        title="News & updates"
      >
        Editorial headlines and airing updates, clearly separated.
      </Heading>
      <div className="news-tabs tabs glass">
        <button
          className={tab === "articles" ? "active" : ""}
          onClick={() => setTab("articles")}
        >
          <Newspaper size={15} />
          Latest articles
        </button>
        <button
          className={tab === "anilist" ? "active" : ""}
          onClick={() => setTab("anilist")}
        >
          <CalendarDays size={15} />
          Airing updates
        </button>
        <span>
          {tab === "articles"
            ? "Source: Crunchyroll News RSS"
            : "Source: Jikan (MAL)"}
        </span>
      </div>
      {tab === "articles" ? (
        loading ? (
          <Loading text="Opening the newsstand…" />
        ) : error ? (
          <ErrorBox error={error} retry={() => setRevision((x) => x + 1)} />
        ) : (
          <>
            <div className="news-grid">
              {feed?.articles?.map((a, i) => (
                <a
                  className={`news-card glass ${i === 0 ? "lead" : ""}`}
                  key={a.url}
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <div className="news-image">
                    {a.image ? (
                      <img
                        src={a.image}
                        alt=""
                        loading="lazy"
                        onError={(e) =>
                          (e.currentTarget.style.display = "none")
                        }
                      />
                    ) : (
                      <Newspaper size={35} />
                    )}
                    <span>CRUNCHYROLL NEWS</span>
                  </div>
                  <div className="news-copy">
                    <small>
                      {a.date
                        ? new Date(a.date).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })
                        : "Latest"}
                      {a.author ? ` · ${a.author}` : ""}
                    </small>
                    <h2>{a.title}</h2>
                    <p>{a.summary}</p>
                    <span className="news-read">
                      Read on Crunchyroll <ArrowUpRight size={15} />
                    </span>
                  </div>
                </a>
              ))}
            </div>
            <p className="sync-time">
              Headlines and short feed excerpts only. Articles belong to their
              original publisher. Feed refreshed every 10 minutes.
            </p>
          </>
        )
      ) : (
        <>
          <div className="section-heading">
            <div>
              <h2>Popular Anime Airing Now</h2>
              <p>Currently airing shows fetched from MyAnimeList.</p>
            </div>
          </div>
          {airError ? (
            <ErrorBox
              error={airError}
              retry={() => setRevision((x) => x + 1)}
            />
          ) : (
            <div className="airing-updates">
              {airing.map((x) => (
                <button
                  className="airing-update glass"
                  key={x.id}
                  onClick={() => onWatch(x.media, x.episode)}
                >
                  <Art anime={x.media} />
                  <span>
                    <small>MAL · AIRING NOW</small>
                    <strong>{title(x.media)}</strong>
                    <p>Click to view details</p>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
          <div className="section-heading news-upcoming-heading">
            <div>
              <h2>On the horizon</h2>
              <p>Upcoming anime currently listed on AniList.</p>
            </div>
          </div>
          <div className="airing-updates">
            {upcoming.slice(0, 12).map((a) => (
              <button
                key={a.id}
                className="airing-update glass"
                onClick={() => onWatch(a)}
              >
                <Art anime={a} />
                <span>
                  <small>ANILIST · UPCOMING</small>
                  <strong>{title(a)}</strong>
                  <p>
                    {a.seasonYear || "Release date to be announced"} ·{" "}
                    {a.format?.replaceAll("_", " ") || "Anime"}
                  </p>
                </span>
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
      reject(
        new Error(
          "YouTube took too long to load. Check your connection, then reselect the video.",
        ),
      );
    }, 20000);
    const prior = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prior?.();
      } finally {
        clearTimeout(timeout);
        resolve(window.YT);
      }
    };
    let s = document.querySelector("script[data-ct-youtube]");
    if (!s) {
      s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.dataset.ctYoutube = "true";
      s.onerror = () => {
        youtubeReady = null;
        clearTimeout(timeout);
        s.remove();
        reject(new Error("YouTube could not load."));
      };
      document.head.appendChild(s);
    }
  });
  return youtubeReady;
}

function SyncedYouTube({ videoId, isHost, playback, onPublish }) {
  const container = useRef(null),
    player = useRef(null),
    latest = useRef(playback),
    publish = useRef(onPublish);
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [blocked, setBlocked] = useState(false);
  const received = useRef(performance.now());
  publish.current = onPublish;
  useEffect(() => {
    latest.current = playback;
    received.current = performance.now();
  }, [playback.updatedAt, playback.serverTime]);
  const apply = () => {
    const p = player.current,
      s = latest.current;
    if (!p || !s) return;
    const elapsed = s.playing
      ? Math.max(0, (s.serverTime || s.updatedAt) - s.updatedAt) / 1000 +
        (performance.now() - received.current) / 1000
      : 0;
    const target = s.time + elapsed;
    try {
      if (Math.abs(p.getCurrentTime() - target) > 1.5) p.seekTo(target, true);
      if (s.playing && p.getPlayerState() !== 1) p.playVideo();
      if (!s.playing && p.getPlayerState() !== 2) p.pauseVideo();
    } catch {}
  };
  useEffect(() => {
    let cancel = false,
      poll;
    setReady(false);
    setError("");
    loadYouTube()
      .then((YT) => {
        if (cancel || !container.current) return;
        const mount = document.createElement("div");
        container.current.appendChild(mount);
        player.current = new YT.Player(mount, {
          width: "100%",
          height: "100%",
          videoId,
          playerVars: {
            playsinline: 1,
            controls: isHost ? 1 : 0,
            rel: 0,
            origin: location.origin,
          },
          events: {
            onReady: () => {
              if (cancel) return;
              setReady(true);
              apply();
              poll = setInterval(() => {
                if (isHost) {
                  const p = player.current;
                  try {
                    publish.current({
                      playing: p.getPlayerState() === 1,
                      time: p.getCurrentTime(),
                    });
                  } catch {}
                } else apply();
              }, 5000);
            },
            onStateChange: (e) => {
              if (isHost && [1, 2, 0].includes(e.data))
                publish.current({
                  playing: e.data === 1,
                  time: e.target.getCurrentTime(),
                });
              if (e.data === 1) setBlocked(false);
            },
            onAutoplayBlocked: () => setBlocked(true),
            onError: () =>
              setError(
                "This YouTube video cannot be embedded or is unavailable. Ask the host to choose another video.",
              ),
          },
        });
      })
      .catch((e) => {
        if (!cancel) setError(e.message);
      });
    return () => {
      cancel = true;
      clearInterval(poll);
      try {
        player.current?.destroy();
      } catch {}
      player.current = null;
    };
  }, [videoId, isHost]);
  useEffect(() => {
    if (ready && !isHost) apply();
  }, [playback, ready, isHost]);
  return (
    <div className="synced-youtube">
      <div ref={container} />
      {error && (
        <div className="party-player-overlay">
          <Video size={30} />
          <p>{error}</p>
        </div>
      )}
      {blocked && !error && (
        <button
          className="join-playback primary"
          onClick={() => {
            player.current?.playVideo();
            setBlocked(false);
          }}
        >
          Click to join playback <Play size={15} />
        </button>
      )}
      {!ready && !error && (
        <span className="youtube-loading">Connecting to YouTube…</span>
      )}
    </div>
  );
}

function youtubeId(value) {
  const s = value.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0];
    if (
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(u.hostname)
    )
      return (
        u.searchParams.get("v") ||
        u.pathname.split("/").filter(Boolean)[1] ||
        ""
      );
  } catch {}
  return "";
}

export function WatchTogetherPage({
  user,
  currentAnime,
  currentEpisode,
  initialSelection,
  onSeedUsed,
  providers,
  renderAnime,
  searchAnime,
  special,
}) {
  const [name, setName] = useState(
    () => user?.name || sessionStorage.getItem("ct-room-name") || "",
  );
  const [code, setCode] = useState(
    () => new URLSearchParams(location.search).get("room") || "",
  );
  const [room, setRoom] = useState(null),
    [connected, setConnected] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [text, setText] = useState(""),
    [video, setVideo] = useState(""),
    [query, setQuery] = useState(""),
    [results, setResults] = useState([]),
    [searchBusy, setSearchBusy] = useState(false),
    [copied, setCopied] = useState(false);
  const socket = useRef(null),
    roomCode = useRef(""),
    chatEnd = useRef(null);
  const nameRef = useRef(name);
  nameRef.current = user?.name || name;
  const normalizeRoom = (r) => ({
    ...r,
    playback: { ...r.playback, serverTime: r.serverTime },
    telemetry: r.telemetry
      ? { ...r.telemetry, serverTime: r.serverTime }
      : null,
  });
  useEffect(() => {
    const s = io(import.meta.env.VITE_REALTIME_URL || undefined, {
      autoConnect: true,
      transports: ["websocket", "polling"],
      withCredentials: false,
      auth: async (callback) => {
        try {
          callback({ ticket: await roomTicket() });
        } catch (e) {
          setError(e.message);
          callback({ ticket: "" });
        }
      },
    });
    socket.current = s;
    s.on("access:expired", () =>
      window.dispatchEvent(new Event("ct-access-expired")),
    );
    s.on("connect", () => {
      setConnected(true);
      setError("");
      if (roomCode.current)
        s.emit(
          "room:join",
          { code: roomCode.current, name: nameRef.current },
          (d) => {
            if (d.error) {
              setError(d.error);
              setRoom(null);
              roomCode.current = "";
            } else setRoom(normalizeRoom(d.room));
          },
        );
    });
    s.on("disconnect", () => setConnected(false));
    s.on("connect_error", () =>
      setError(
        "Room connection failed. Check that your backend is awake and the site is unlocked, then retry.",
      ),
    );
    s.on("room:state", (r) => {
      setRoom(normalizeRoom(r));
      roomCode.current = r.code;
    });
    s.on("room:playback", (p) =>
      setRoom((r) => (r ? { ...r, playback: p } : r)),
    );
    s.on("room:telemetry", (telemetry) =>
      setRoom((r) => (r ? { ...r, telemetry } : r)),
    );
    s.on("room:chat", (m) =>
      setRoom((r) =>
        r ? { ...r, messages: [...r.messages, m].slice(-80) } : r,
      ),
    );
    s.on("room:expired", () => {
      setError("This room expired. Create a new room to keep watching.");
      setRoom(null);
      roomCode.current = "";
    });
    return () => s.disconnect();
  }, [user?.id]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [room?.messages?.length]);
  const send = (event, data) =>
    new Promise((resolve, reject) => {
      if (!socket.current?.connected)
        return reject(new Error("Reconnect to the room server first."));
      socket.current.timeout(8000).emit(event, data, (err, d) => {
        if (err)
          reject(new Error("The room server did not respond. Please retry."));
        else if (d?.error) reject(new Error(d.error));
        else resolve(d);
      });
    });
  async function enter(create) {
    setBusy(true);
    setError("");
    try {
      if (!user && !name.trim())
        throw new Error("Choose a display name first.");
      sessionStorage.setItem("ct-room-name", name);
      const d = await send(create ? "room:create" : "room:join", {
        code,
        name,
      });
      setRoom(normalizeRoom(d.room));
      roomCode.current = d.room.code;
      setCode(d.room.code);
      const u = new URL(location.href);
      u.search = "";
      u.searchParams.set("room", d.room.code);
      history.replaceState(null, "", u);
      if (create && initialSelection) {
        await send("room:select", initialSelection);
        onSeedUsed?.();
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    try {
      await send("room:leave", {});
    } catch {}
    setRoom(null);
    roomCode.current = "";
    history.replaceState(null, "", location.pathname);
  }
  async function choose(data) {
    try {
      await send("room:select", data);
      setError("");
      setResults([]);
    } catch (e) {
      setError(e.message);
    }
  }
  function selectAnime(a) {
    const sp = special[a.id];
    if (sp?.type === "youtube" || sp?.type === "list") {
      choose({ type: "youtube", videoId: sp.id || sp.ids[0] });
      return;
    }
    choose({
      type: "anime",
      animeId: a.id,
      title: title(a),
      cover: cover(a),
      episode: 1,
      episodes: a.episodes || null,
      variant: "sub",
      provider: "mclaren",
    });
  }
  async function find(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchBusy(true);
    setError("");
    try {
      setResults(await searchAnime(query.trim()));
    } catch (e) {
      setError(e.message);
    } finally {
      setSearchBusy(false);
    }
  }
  async function chat(e) {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await send("room:chat", { text });
      setText("");
    } catch (e) {
      setError(e.message);
    }
  }
  const isHost = room?.hostId === socket.current?.id;
  const invite = room
    ? `${location.origin}${location.pathname}?room=${room.code}`
    : "";
  const selection = room?.selection;
  return (
    <>
      <Heading eyebrow="GOOD STORIES. BETTER COMPANY." title="Watch2Gether">
        A shared little escape with your favourite people.
      </Heading>
      {!room ? (
        <div className="party-lobby">
          <section className="party-lobby-card glass">
            <span className="party-orb">
              <Users size={37} />
            </span>
            <h2>Save a seat for your friends.</h2>
            {initialSelection && (
              <div className="party-seed">
                <strong>
                  {initialSelection.type === "anime"
                    ? initialSelection.title
                    : "YouTube video"}
                </strong>
                <span>
                  {initialSelection.type === "anime"
                    ? `Episode ${initialSelection.episode} · ${providers[initialSelection.provider]?.label} · ${initialSelection.variant.toUpperCase()}`
                    : "Synchronized YouTube"}
                </span>
                <small>Your room will start with this selection.</small>
              </div>
            )}
            <p>
              Private-by-link rooms, live chat, and host-controlled YouTube
              synchronization. No account required to join.
            </p>
            <label className="field-label">
              Your display name
              <input
                value={user?.name || name}
                disabled={!!user}
                onChange={(e) => setName(e.target.value)}
                maxLength={28}
                placeholder="What should we call you?"
              />
            </label>
            <button
              className="primary"
              disabled={!connected || busy}
              onClick={() => enter(true)}
            >
              <Users size={17} />
              Create a room
            </button>
            <div className="join-divider">
              <span>or join a friend</span>
            </div>
            <form
              className="join-room"
              onSubmit={(e) => {
                e.preventDefault();
                enter(false);
              }}
            >
              <input
                value={code}
                maxLength={10}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Room code"
                aria-label="Room code"
              />
              <button
                className="soft-button"
                disabled={!connected || busy || !code}
              >
                Join <ChevronRight size={16} />
              </button>
            </form>
            <small className="connection-status">
              <i className={connected ? "online" : ""} />
              {connected
                ? "Room server connected"
                : "Connecting to room server…"}
            </small>
          </section>
          <section className="party-explainer">
            <span className="eyebrow">WATCH TOGETHER, HONESTLY</span>
            <h2>
              One room.
              <br />
              Two ways to watch.
            </h2>
            <div>
              <Video size={22} />
              <span>
                <h3>YouTube · synchronized</h3>
                <p>
                  The host controls play, pause and seeking. Guests follow with
                  periodic drift correction. Each browser may require a click to
                  start playback.
                </p>
              </span>
            </div>
            <div>
              <Play size={22} />
              <span>
                <h3>Other servers · shared selection</h3>
                <p>
                  Share the anime, episode and server. Third-party iframes play
                  independently. The first server also shares the host’s
                  reported position with manual catch-up; remote play/pause is
                  not supported.
                </p>
              </span>
            </div>
            <div>
              <ShieldCheck size={22} />
              <span>
                <h3>Small, temporary rooms</h3>
                <p>
                  Up to 12 people. Anyone with the link can join. Rooms and chat
                  are held in server memory, expire after 12 hours, and
                  disappear on restart. Leaving this page leaves the room.
                </p>
              </span>
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="room-toolbar glass">
            <span className="room-label">
              <span className={`live-dot ${connected ? "" : "offline"}`} />
              {connected ? "ROOM IS LIVE" : "RECONNECTING"}
              <strong>{room.code}</strong>
            </span>
            <div>
              <button
                className="soft-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2500);
                  } catch {
                    setError("Copy the invite link shown below.");
                  }
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}Invite
                friends
              </button>
              <button className="soft-button" onClick={leave}>
                <LogOut size={14} />
                Leave
              </button>
            </div>
          </div>
          <div className="invite-line">
            <Link size={12} />
            <input
              readOnly
              value={invite}
              aria-label="Room invite link"
              onFocus={(e) => e.target.select()}
            />
          </div>
          <div className="room-layout">
            <section className="room-main">
              <div className="room-player">
                {selection?.type === "youtube" ? (
                  <SyncedYouTube
                    key={`${selection.videoId}-${isHost}`}
                    videoId={selection.videoId}
                    isHost={isHost}
                    playback={room.playback}
                    onPublish={(data) => {
                      send("room:playback", data).catch(() => {});
                    }}
                  />
                ) : selection?.type === "anime" ? (
                  renderAnime(selection, {
                    isHost,
                    telemetry: room.telemetry,
                    onTelemetry: (data) =>
                      send("room:telemetry", data).catch(() => {}),
                  })
                ) : (
                  <div className="party-player-overlay">
                    <Users size={43} />
                    <h2>
                      {isHost
                        ? "What are we watching?"
                        : "Your host is choosing a story."}
                    </h2>
                    <p>
                      {isHost
                        ? "Add a YouTube video or select an anime below."
                        : "Stay here. The selection will appear for everyone."}
                    </p>
                  </div>
                )}
              </div>
              <div className="room-mode">
                <span>
                  {selection?.type === "youtube" ? (
                    <>
                      <span className="synced-badge">SYNCHRONIZED YOUTUBE</span>
                      {isHost
                        ? "You control playback."
                        : "Following the host’s playback."}
                    </>
                  ) : selection?.type === "anime" ? (
                    <>
                      <span className="independent-badge">
                        INDEPENDENT PLAYBACK
                      </span>
                      {selection.provider === "mclaren" &&
                      !special[selection.animeId]
                        ? "This server shares host progress with manual catch-up; guest play/pause remains manual."
                        : "Only the anime, episode and server selection is shared."}
                    </>
                  ) : (
                    <>Waiting for a selection</>
                  )}
                </span>
                {selection?.type === "anime" && (
                  <strong>
                    {selection.title} · EP {selection.episode}
                  </strong>
                )}
              </div>
              {isHost && (
                <section className="host-controls glass">
                  <div className="section-heading">
                    <h2>Host controls</h2>
                    <span>Only you can change the selection</span>
                  </div>
                  <form
                    className="youtube-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const id = youtubeId(video);
                      if (!/^[\w-]{11}$/.test(id)) {
                        setError(
                          "Enter a valid YouTube video link or 11-character ID.",
                        );
                        return;
                      }
                      choose({ type: "youtube", videoId: id });
                    }}
                  >
                    <Video size={18} />
                    <input
                      value={video}
                      onChange={(e) => setVideo(e.target.value)}
                      placeholder="Paste a YouTube video link…"
                      aria-label="YouTube video link"
                    />
                    <button className="soft-button">Watch</button>
                  </form>
                  {selection?.type === "anime" && (
                    <div className="room-anime-controls">
                      <button
                        className="soft-button"
                        disabled={selection.episode <= 1}
                        onClick={() =>
                          choose({
                            ...selection,
                            episode: selection.episode - 1,
                          })
                        }
                      >
                        <ChevronLeft size={15} />
                        Previous
                      </button>
                      <span>Episode {selection.episode}</span>
                      <button
                        className="soft-button"
                        disabled={
                          !!selection.episodes &&
                          selection.episode >= selection.episodes
                        }
                        onClick={() =>
                          choose({
                            ...selection,
                            episode: selection.episode + 1,
                          })
                        }
                      >
                        Next
                        <ChevronRight size={15} />
                      </button>
                      <select
                        aria-label="Room server"
                        value={selection.provider}
                        onChange={(e) =>
                          choose({ ...selection, provider: e.target.value })
                        }
                      >
                        {Object.entries(providers).map(([id, p]) => (
                          <option key={id} value={id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Room audio"
                        value={selection.variant}
                        onChange={(e) =>
                          choose({ ...selection, variant: e.target.value })
                        }
                      >
                        <option value="sub">Sub</option>
                        <option value="dub">Dub</option>
                      </select>
                    </div>
                  )}
                  <div className="host-anime-picker">
                    <form onSubmit={find}>
                      <Search size={16} />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Or find an anime to share…"
                        aria-label="Find anime for room"
                      />
                      <button className="text-link" disabled={searchBusy}>
                        {searchBusy ? "Searching…" : "Search"}
                      </button>
                    </form>
                    {currentAnime && (
                      <button
                        className="use-current text-link"
                        onClick={() =>
                          choose({
                            type: "anime",
                            animeId: currentAnime.id,
                            title: title(currentAnime),
                            cover: cover(currentAnime),
                            episode: currentEpisode,
                            episodes: currentAnime.episodes || null,
                            provider: "mclaren",
                            variant: "sub",
                          })
                        }
                      >
                        Share {title(currentAnime)} · Episode {currentEpisode}
                      </button>
                    )}
                    <div className="room-search-results">
                      {results.slice(0, 8).map((a) => (
                        <button key={a.id} onClick={() => selectAnime(a)}>
                          <Art anime={a} />
                          <span>{title(a)}</span>
                          <Play size={13} />
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
            </section>
            <aside className="room-chat glass">
              <div className="room-people">
                <h2>
                  <Users size={16} />
                  In the room <span>{room.members.length}/12</span>
                </h2>
                <div>
                  {room.members.map((m) => (
                    <span
                      key={m.id}
                      title={m.authenticated ? "AniList member" : "Guest"}
                    >
                      {m.avatar ? (
                        <img src={m.avatar} alt="" />
                      ) : (
                        <i>{m.name[0]?.toUpperCase()}</i>
                      )}
                      <strong>{m.name}</strong>
                      {m.id === room.hostId && <small>HOST</small>}
                    </span>
                  ))}
                </div>
              </div>
              <div className="chat-heading">
                <MessageCircle size={15} />
                Room chat
              </div>
              <div
                className="chat-messages"
                aria-live="polite"
                aria-relevant="additions"
              >
                {room.messages.length ? (
                  room.messages.map((m) => (
                    <article key={m.id}>
                      <header>
                        <strong>{m.name}</strong>
                        <time>
                          {new Date(m.at).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </header>
                      <p>{m.text}</p>
                    </article>
                  ))
                ) : (
                  <p className="chat-empty">
                    Say hello. A good story is even better with company.
                  </p>
                )}
                <div ref={chatEnd} />
              </div>
              <form className="chat-compose" onSubmit={chat}>
                <input
                  maxLength={500}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Send a message…"
                  aria-label="Chat message"
                />
                <button
                  disabled={!connected || !text.trim()}
                  aria-label="Send message"
                >
                  <ChevronRight size={20} />
                </button>
              </form>
            </aside>
          </div>
        </>
      )}
      {error && (
        <ErrorBox error={error} retry={() => socket.current?.connect()} />
      )}
    </>
  );
}