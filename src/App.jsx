import React, { useEffect, useRef, useState, useMemo, Component } from "react";
import {
  Home,
  Compass,
  Play,
  Heart,
  Search,
  Clock3,
  CalendarDays,
  Flame,
  ChevronRight,
  ChevronLeft,
  X,
  Sun,
  Volume2,
  VolumeX,
  ArrowUpRight,
  RefreshCw,
  Sparkles,
  Leaf,
  Menu,
  Check,
  SlidersHorizontal,
  BookOpen,
  ExternalLink,
  Folder,
  FolderOpen,
  ChevronDown,
  Pause,
  Newspaper,
  Users,
  LogIn,
} from "lucide-react";
import "./App.css";
import AccessGate, { lockSite } from "./AccessGate.jsx";
import Biography from "./Biography.jsx";
import { apiFetch } from "./network.js";
import TitlePage from "./TitlePage.jsx";
import { useEpisodeImages, EpisodeSources } from "./EpisodeMedia.jsx";
import AniLinkRoom from "./AniLinkRoom.jsx";
import {
  useAniListAccount,
  AccountPage,
  SchedulePage,
  NewsPage,
  WatchTogetherPage,
} from "./Community.jsx";
import "./v5.css";

const API = "/api/anilist";
const WORLD = "/aero-world.jpg";
const SPOTLIGHT_IDS = [101, 5680, 622, 180425, 16742];
const SPOTLIGHT_NAMES = {
  101: "AIR",
  5680: "K-On!",
  622: "Hourglass of Summer",
  180425: "With You and the Rain",
  16742: "WataMote",
};
const FIELDS = `id idMal title { english romaji } coverImage { large medium } bannerImage description(asHtml: false) episodes duration format seasonYear averageScore genres status studios(isMain:true){nodes{name}}`;
const GENRES = [
  "All",
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Mystery",
  "Supernatural",
];
const PROVIDERS = {
  mclaren: {
    label: "McLaren",
    url: (id, ep, v) => `https://anilink.cc/watch/${id}/${ep}?variant=${v}`,
    variant: true,
  },
  koenigsegg: {
    label: "Koenigsegg",
    url: (id, ep, v) =>
      `https://anixo.buzz/embed/ani/${id}/${ep}/${v}?player=custom`,
    variant: true,
  },
  bugatti: {
    label: "Bugatti",
    url: (id, ep, v) => `https://vidnest.fun/anime/${id}/${ep}/${v}`,
    variant: true,
  },
  astonmartin: {
    label: "Aston Martin",
    url: (id, ep) => `https://megavid.buzz/ani/${id}/${ep}/dub`,
    note: "Dub only",
  },
  pagani: { label: "Pagani", sdk: true, variant: true },
  hennessey: {
    label: "Hennessey",
    url: (id, ep, v) =>
      `https://aniflow-api-production-c0b0.up.railway.app/embed/ani/${id}/${ep}/${v}?server=flow`,
    variant: true,
  },
  porsche: {
    label: "Porsche",
    url: (id, ep) => `https://aniembed.se/e/${id}/${ep}?autoplay=1`,
  },
};
const SPECIAL = {
  19533: {
    type: "list",
    ids: ["IWvuVVU8t5s", "0gwgXPmmFqU", "u4Ljs9caI_U"],
    note: "YouTube video collection",
  },
  2075: {
    type: "playlist",
    id: "PL5RvzGDGVr-tHCjje6DVG6u37Dnl6aVGe",
    note: "Full series on YouTube",
  },
  126891: { type: "youtube", id: "R_F0p6HTn_s" },
  9391: {
    type: "bilibili",
    id: "BV11kJH6XEwj",
    count: 26,
    note: "Bilibili (fan sub)",
  },
  13517: { type: "youtube", id: "PWViJ1S8J0Q" },
  116054: { type: "youtube", id: "w9D8ORrEtsE" },
  3313: {
    type: "playlist",
    id: "PLUHVcfItK_SfynG3c8H3TNr0_KykT9QNf",
    note: "Full series on YouTube",
  },
  19899: {
    type: "bilibili",
    id: "BV19s411o7Ud",
    groups: ["EP 1–2", "EP 3–4", "EP 5–6", "EP 7–8", "EP 9–11"],
  },
};
const TRIBUTE =
  "Jun Maeda-san's Air holds deeply sad and unforgettable moments for me — both in the story and in my own life. I had planned to watch it in summer, and when I finally did, it felt truly special. Hearing today about his pharyngeal cancer made me realise how connected we can feel to someone we've never met. I still have so many of his works to watch and play. I wish him all the best through this difficult time — and no matter what the outcome will be, he'll always be a legend. You're an amazing person, Jun Maeda-san.";
const TRIBUTE_DESKTOP = [
  "/Air-Cover.png",
  "/Clannad-Cover.jpg",
  "/Kanon-Cover.jpg",
  "/Angel Beats!-Cover.webp",
  "/Little Busters!-Cover.webp",
];
const TRIBUTE_MOBILE = [
  "/Air-Mobile.jpg",
  "/Clannad-Mobile.jpg",
  "/Kanon-Mobile.jpg",
  "/Angel Beats!-Mobile.jpg",
  "/Little Busters!-Mobile.jpg",
];
const titleOf = (a) =>
  a?.title?.english ||
  a?.title?.romaji ||
  (typeof a?.title === "string" ? a.title : "Untitled anime");
const coverOf = (a) =>
  a?.coverImage?.large || a?.coverImage?.medium || a?.cover || "";
const clean = (s) =>
  (s || "")
    .replace(/<br\s*\/?\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ");
function read(key, fallback) {
  try {
    const x = JSON.parse(localStorage.getItem(key));
    return x ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function currentSeason() {
  const month = new Date().getMonth();
  return ["WINTER", "SPRING", "SUMMER", "FALL"][Math.floor(month / 3)];
}
const cache = new Map();
async function gql(query, variables = {}) {
  const key = JSON.stringify([query, variables]);
  if (cache.has(key)) return cache.get(key);
  const res = await apiFetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const data = await res.json();
  if (!res.ok || data.errors)
    throw new Error(
      res.status === 429
        ? "AniList is busy. Please wait a moment and retry."
        : data.errors?.[0]?.message ||
            "Could not reach AniList. Please try again.",
    );
  cache.set(key, data.data);
  return data.data;
}
function Thumb({ anime, className = "", banner = false }) {
  const src = (banner ? anime?.bannerImage : null) || coverOf(anime);
  return (
    <img
      className={className}
      src={src || WORLD}
      alt={titleOf(anime)}
      loading="lazy"
      decoding="async"
      onError={(e) => {
        if (!e.currentTarget.src.endsWith("aero-world.jpg"))
          e.currentTarget.src = WORLD;
      }}
    />
  );
}
class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <div className="fatal glass">
        <h1>Something went wrong</h1>
        <p>{String(this.state.error.message)}</p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  return (
    <Boundary>
      <AccessGate>
        <AeroApp />
      </AccessGate>
    </Boundary>
  );
}

function AeroApp() {
  const [view, setView] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.has("room")
      ? "together"
      : params.has("auth")
        ? "profile"
        : "home";
  });
  const account = useAniListAccount();
  const [section, setSection] = useState("Popular");
  const [genre, setGenre] = useState("All");
  const [menu, setMenu] = useState(false);
  const [compact, setCompact] = useState(
    () => matchMedia("(max-width:760px)").matches,
  );
  const menuButton = useRef(null);
  const sidebarRef = useRef(null);
  useEffect(() => {
    const media = matchMedia("(max-width:760px)");
    const update = () => {
      setCompact(media.matches);
      if (!media.matches) setMenu(false);
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!menu || !compact) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector("button")?.focus({ preventScroll: true });
    const handleKey = (event) => {
      if (event.key === "Escape") setMenu(false);
      if (event.key === "Tab") {
        const buttons = sidebarRef.current?.querySelectorAll(
          "button:not([disabled]), a[href]",
        );
        if (!buttons?.length) return;
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      menuButton.current?.focus({ preventScroll: true });
    };
  }, [menu, compact]);
  const [watchlist, setWatchlist] = useState(() => {
    const x = read("watchlist", {});
    return x && typeof x === "object" && !Array.isArray(x) ? x : {};
  });
  const [history, setHistory] = useState(() => {
    const x = read("ct-aero-history", []);
    return Array.isArray(x) ? x : [];
  });
  const [catalog, setCatalog] = useState({
    popular: [],
    trending: [],
    upcoming: [],
    season: [],
    spotlight: [],
  });
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [reload, setReload] = useState(0);
  const [recommendations, setRecommendations] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selected, setSelected] = useState(null);
  const [episode, setEpisode] = useState(1);
  const [variant, setVariant] = useState("sub");
  const [provider, setProvider] = useState("mclaren");
  const [tribute, setTribute] = useState(false);
  const [partySeed, setPartySeed] = useState(null);
  const [notice, setNotice] = useState("");
  const saved = useMemo(
    () =>
      Object.entries(watchlist).map(([id, item]) => ({
        ...(typeof item === "string" ? { title: { english: item } } : item),
        id: Number(id),
        title:
          typeof item?.title === "string"
            ? { english: item.title }
            : item?.title || {
                english: typeof item === "string" ? item : "Saved anime",
              },
      })),
    [watchlist],
  );
  useEffect(() => write("watchlist", watchlist), [watchlist]);
  useEffect(() => write("ct-aero-history", history), [history]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    let cancel = false;
    setCatalogLoading(true);
    setCatalogError("");
    const q = `query($season:MediaSeason,$year:Int){spotlight:Page(perPage:5){media(id_in:[101,5680,622,180425,16742],type:ANIME){${FIELDS}}} popular:Page(perPage:18){media(type:ANIME,isAdult:false,sort:POPULARITY_DESC){${FIELDS}}} trending:Page(perPage:12){media(type:ANIME,isAdult:false,sort:TRENDING_DESC){${FIELDS}}} upcoming:Page(perPage:18){media(type:ANIME,isAdult:false,status:NOT_YET_RELEASED,sort:POPULARITY_DESC){${FIELDS}}} season:Page(perPage:18){media(type:ANIME,isAdult:false,season:$season,seasonYear:$year,sort:POPULARITY_DESC){${FIELDS}}}}`;
    gql(q, { season: currentSeason(), year: new Date().getFullYear() })
      .then((data) => {
        if (!cancel)
          setCatalog(
            Object.fromEntries(
              Object.entries(data).map(([k, v]) => [k, v.media || []]),
            ),
          );
      })
      .catch((e) => {
        if (!cancel) setCatalogError(e.message);
      })
      .finally(() => {
        if (!cancel) setCatalogLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [reload]);
  useEffect(() => {
    let cancel = false;
    const ids = Object.keys(watchlist).slice(-3);
    setRecError("");
    if (!ids.length) {
      setRecommendations([]);
      setRecLoading(false);
      return;
    }
    setRecLoading(true);
    const q = `query{${ids.map((id, i) => `seed${i}:Media(id:${Number(id)},type:ANIME){recommendations(sort:RATING_DESC,perPage:18){nodes{mediaRecommendation{${FIELDS} isAdult}}}}`).join(" ")}}`;
    gql(q)
      .then((data) => {
        const map = new Map();
        Object.values(data).forEach((m) =>
          m?.recommendations?.nodes?.forEach((n) => {
            const a = n.mediaRecommendation;
            if (a && !a.isAdult && !watchlist[a.id]) {
              const prev = map.get(a.id);
              map.set(a.id, { ...a, weight: (prev?.weight || 0) + 1 });
            }
          }),
        );
        if (!cancel)
          setRecommendations(
            [...map.values()].sort((a, b) => b.weight - a.weight).slice(0, 24),
          );
      })
      .catch((e) => {
        if (!cancel) setRecError(e.message);
      })
      .finally(() => {
        if (!cancel) setRecLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [watchlist]);
  useEffect(() => {
    if (!query) {
      setSearchResults([]);
      return;
    }
    let cancel = false;
    setSearchLoading(true);
    setSearchError("");
    gql(
      `query($search:String){Page(perPage:40){media(search:$search,type:ANIME,isAdult:false,sort:POPULARITY_DESC){${FIELDS}}}}`,
      { search: query },
    )
      .then((d) => {
        if (!cancel) setSearchResults(d.Page.media || []);
      })
      .catch((e) => {
        if (!cancel) setSearchError(e.message);
      })
      .finally(() => {
        if (!cancel) setSearchLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [query]);
  const heroes = SPOTLIGHT_IDS.map((id) =>
    catalog.spotlight.find((a) => a.id === id),
  ).filter(Boolean);
  function nav(next, label) {
    if (next !== "together" && location.search)
      window.history.replaceState(null, "", location.pathname);
    if (next !== "together") setPartySeed(null);
    setView(next);
    if (label) setSection(label);
    setMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function toggleSave(anime) {
    const id = String(anime.id);
    setWatchlist((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else
        next[id] = {
          title: titleOf(anime),
          cover: coverOf(anime),
          format: anime.format || "",
          year: anime.seasonYear || "",
          bannerImage: anime.bannerImage || "",
        };
      return next;
    });
  }
  function record(anime, ep, v = variant) {
    setHistory((prev) =>
      [
        {
          id: anime.id,
          title: anime.title,
          coverImage: anime.coverImage || { large: coverOf(anime) },
          bannerImage: anime.bannerImage,
          episode: ep,
          variant: v,
          updatedAt: Date.now(),
          episodes: anime.episodes,
          format: anime.format,
          seasonYear: anime.seasonYear,
        },
        ...prev.filter((x) => String(x.id) !== String(anime.id)),
      ].slice(0, 30),
    );
  }
  function openTitle(anime, ep = 1, v = "sub") {
    setSelected(anime);
    setEpisode(ep);
    setVariant(v);
    nav("title");
  }
  function hostParty() {
    const sp = SPECIAL[selected.id];
    const selection =
      sp?.type === "youtube" || sp?.type === "list"
        ? { type: "youtube", videoId: sp.id || sp.ids[0] }
        : {
            type: "anime",
            animeId: selected.id,
            title: titleOf(selected),
            cover: coverOf(selected),
            episode,
            episodes: selected.episodes || null,
            provider,
            variant,
          };
    setPartySeed(selection);
    nav("together");
  }
  function watch(anime, ep = 1, v = "sub") {
    setSelected(anime);
    setEpisode(ep);
    setVariant(v);
    if (anime.status !== "NOT_YET_RELEASED") record(anime, ep, v);
    nav("watch");
  }
  function changeEpisode(ep) {
    setEpisode(ep);
    if (selected) record(selected, ep);
  }
  function searchSubmit(e) {
    e.preventDefault();
    if (!search.trim()) {
      setQuery("");
      nav("home");
      return;
    }
    setQuery(search.trim());
    nav("search");
  }
  const busy = catalogLoading && !catalog.popular.length;
  const navItems = [
    ["home", "Home", Home],
    ["discover", "Discover", Compass],
    ["list", "My List", Heart],
    ["news", "News & Updates", Newspaper],
    ["schedule", "Schedule", CalendarDays],
    ["together", "Watch2Gether", Users],
    ["biography", "My biography", BookOpen],
  ];
  const shelf = (name, items, key, subtitle) => (
    <Shelf
      key={key}
      title={name}
      subtitle={subtitle}
      items={items}
      saved={watchlist}
      onSave={toggleSave}
      onWatch={openTitle}
      loading={busy}
      onAll={() => nav("discover", name)}
    />
  );
  let browseItems =
    section === "Upcoming"
      ? catalog.upcoming
      : section === "This Season"
        ? catalog.season
        : section === "Trending Now"
          ? catalog.trending
          : catalog.popular;
  if (genre !== "All")
    browseItems = browseItems.filter((a) => a.genres?.includes(genre));
  return (
    <div className="aero-app theme-light">
      <div className="world-backdrop" aria-hidden="true" />
      {view !== "watch" && view !== "together" && <FloatingBubbles />}
      <button
        className={`navigation-scrim${menu ? " visible" : ""}`}
        onClick={() => setMenu(false)}
        tabIndex={-1}
        aria-hidden="true"
      />
      <div className="app-frame">
        <aside
          id="site-navigation"
          ref={sidebarRef}
          className={`sidebar glass ${menu ? "open" : ""}`}
          inert={compact && !menu}
          aria-label="Main navigation"
        >
          <button
            className="sidebar-close"
            onClick={() => setMenu(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
          <button
            className="brand"
            onClick={() => nav("home")}
            aria-label="Crystal Tears home"
          >
            <img className="brand-image" src="/site-icon.jpg" alt="" />
            <span>
              Crystal<span className="brand-light">Tears</span>
              <small>A LITTLE ESCAPE, EVERY DAY</small>
            </span>
          </button>
          <div className="nav-label">YOUR LITTLE WORLD</div>
          <nav>
            {navItems.map(([id, label, Icon]) => (
              <button
                key={id}
                className={`nav-item ${view === id ? "active" : ""}`}
                onClick={() => nav(id)}
              >
                <span className="nav-icon">
                  <Icon size={18} />
                </span>
                {label}
                {id === "list" && saved.length > 0 && (
                  <span className="count">{saved.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="nav-divider" />
          <div className="nav-label">EXPLORE SOMETHING NEW</div>
          <nav>
            {[
              ["Popular", Flame],
              ["Upcoming", CalendarDays],
              ["This Season", Sun],
            ].map(([label, Icon]) => (
              <button
                key={label}
                className={`nav-item ${view === "discover" && section === label ? "selected" : ""}`}
                onClick={() => nav("discover", label)}
              >
                <span className="nav-icon">
                  <Icon size={18} />
                </span>
                {label}
              </button>
            ))}
          </nav>
          <button className="tribute-link" onClick={() => setTribute(true)}>
            <Leaf size={17} />
            <span>
              A tribute to Jun Maeda<small>Stories that stay with us</small>
            </span>
            <ChevronRight size={15} />
          </button>
          <div className="sidebar-developer">
            <button onClick={() => nav("biography")}>
              <img src="/site-icon.jpg" alt="" />
              <span>
                made by
                <small>
                  Léloill Lyraven
                  <br />
                  Lenoirmystère
                </small>
              </span>
            </button>
            <button
              className="lock-site"
              onClick={() =>
                lockSite().catch(() =>
                  setNotice("Could not lock the site. Please retry."),
                )
              }
            >
              Lock the entrance
            </button>
          </div>
          <div className="sidebar-foot">
            <span className="status-dot" /> YOUR ANIME SANCTUARY
          </div>
        </aside>
        <main className="workspace">
          <header className="topbar glass">
            <button
              className="icon-button mobile-menu"
              ref={menuButton}
              aria-label="Toggle navigation"
              aria-expanded={menu}
              aria-controls="site-navigation"
              onClick={() => setMenu(!menu)}
            >
              <Menu size={21} />
            </button>
            {["watch", "discover", "title", "biography"].includes(view) ? (
              <button
                className="watch-brand"
                aria-label="Crystal Tears — return home"
                onClick={() => nav("home")}
              >
                <img className="brand-image" src="/site-icon.jpg" alt="" />
                <span>
                  Crystal <strong>Tears</strong>
                  <small>YOUR LITTLE WORLD OF ANIME</small>
                </span>
              </button>
            ) : (
              <form className="search" onSubmit={searchSubmit}>
                <Search size={19} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find your next favourite anime…"
                  aria-label="Search anime"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch("");
                      setQuery("");
                      if (view === "search") nav("home");
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
                <button type="submit" className="search-go">
                  Search
                </button>
              </form>
            )}
            <div className="header-tools">
              <button
                className="account-button"
                onClick={() => nav("profile")}
                aria-label={
                  account.auth.user
                    ? "Open AniList profile"
                    : "Sign in with AniList"
                }
              >
                {account.auth.user ? (
                  <>
                    <img
                      src={account.auth.user.avatar?.medium || WORLD}
                      alt=""
                    />
                    <span>{account.auth.user.name}</span>
                  </>
                ) : (
                  <>
                    <span className="account-button-icon">
                      <LogIn size={17} />
                    </span>
                    <span>Sign in</span>
                  </>
                )}
              </button>
            </div>
          </header>
          {view === "home" && (
            <>
              <div className="page-intro">
                <div>
                  <span className="eyebrow">A BREATH OF FRESH AIR</span>
                  <h1>
                    Your next escape starts here<span>.</span>
                  </h1>
                </div>
                <span className="season-label">
                  <Sun size={15} />
                  {currentSeason()[0] +
                    currentSeason().slice(1).toLowerCase()}{" "}
                  {new Date().getFullYear()}
                </span>
              </div>
              <Spotlight
                heroes={heroes}
                saved={watchlist}
                onWatch={openTitle}
                onSave={toggleSave}
              />
              <div className="discovery-strip">
                <span>
                  <Compass size={17} />
                  Where will you wander?
                </span>
                {["All", "Action", "Romance", "Fantasy", "Slice of Life"].map(
                  (g) => (
                    <button
                      key={g}
                      onClick={() => {
                        setGenre(g);
                        nav("discover");
                      }}
                    >
                      {g === "All" ? "Explore all" : g}
                      <ChevronRight size={12} />
                    </button>
                  ),
                )}
              </div>
              {catalogError && (
                <ErrorNotice
                  text={catalogError}
                  retry={() => setReload((x) => x + 1)}
                />
              )}
              <div className="home-shelves">
                <HistoryShelf
                  items={history}
                  onWatch={watch}
                  onRemove={(id) =>
                    setHistory((previous) =>
                      previous.filter((a) => a.id !== id),
                    )
                  }
                  onExplore={() => nav("discover")}
                />
                <section className="home-for-you" aria-label="For You">
                  {recommendations.length || recLoading ? (
                    <Shelf
                      title="For You"
                      subtitle="A little more you. Stories inspired by your favourites."
                      items={recommendations}
                      loading={recLoading}
                      saved={watchlist}
                      onSave={toggleSave}
                      onWatch={openTitle}
                    />
                  ) : (
                    <>
                      <div className="section-heading">
                        <div>
                          <h2>For You</h2>
                          <p>
                            A little more you. Stories inspired by your
                            favourites.
                          </p>
                        </div>
                        <Sparkles size={20} />
                      </div>
                      <div className="home-empty">
                        <span className="home-empty-icon">
                          <Heart size={22} />
                        </span>
                        <div>
                          <h3>
                            {saved.length
                              ? "Your next favourite is on its way"
                              : "Tell us what you love"}
                          </h3>
                          <p>
                            {recError ||
                              (saved.length
                                ? "Try adding a few more anime to your list to find recommendations."
                                : "Save a few favourites using the heart. Your recommendations will live right here.")}
                          </p>
                        </div>
                        <button
                          className="text-link"
                          onClick={() => nav("discover")}
                        >
                          Find a favourite <ChevronRight size={15} />
                        </button>
                      </div>
                    </>
                  )}
                </section>
                {shelf(
                  "Popular",
                  catalog.popular,
                  "popular",
                  "The stories everyone is falling for",
                )}
                {shelf(
                  "Upcoming",
                  catalog.upcoming,
                  "upcoming",
                  "Something wonderful is on the horizon",
                )}
                {shelf(
                  "This Season",
                  catalog.season,
                  "season",
                  "Fresh stories, a new beginning",
                )}
                {saved.length > 0 && (
                  <Shelf
                    title="My List"
                    subtitle="Keep your favourites close."
                    items={saved}
                    saved={watchlist}
                    onSave={toggleSave}
                    onWatch={openTitle}
                    onAll={() => nav("list")}
                  />
                )}
              </div>
            </>
          )}
          {view === "discover" && (
            <>
              <PageTitle
                eyebrow="FOLLOW YOUR CURIOSITY"
                title="A world of stories"
                subtitle="Find something that feels like you."
              />
              <div className="browse-controls glass">
                <div className="tabs">
                  {["Popular", "Trending Now", "Upcoming", "This Season"].map(
                    (x) => (
                      <button
                        key={x}
                        className={section === x ? "active" : ""}
                        onClick={() => setSection(x)}
                      >
                        {x}
                      </button>
                    ),
                  )}
                </div>
                <div className="genre-filter">
                  <SlidersHorizontal size={16} />
                  <select
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    aria-label="Filter by genre"
                  >
                    {GENRES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="section-heading">
                <h2>{section}</h2>
                <span>
                  {browseItems.length} stories
                  {genre !== "All" ? ` · ${genre}` : ""}
                </span>
              </div>
              {catalogError ? (
                <ErrorNotice
                  text={catalogError}
                  retry={() => setReload((x) => x + 1)}
                />
              ) : (
                <AnimeGrid
                  items={browseItems}
                  loading={busy}
                  saved={watchlist}
                  onWatch={openTitle}
                  onSave={toggleSave}
                  empty="No titles in this selection. Try another genre."
                />
              )}
            </>
          )}
          {view === "search" && (
            <>
              <PageTitle
                eyebrow="A STORY IS WAITING"
                title={`Results for “${query}”`}
                subtitle="A little curiosity goes a long way."
              />
              {searchError ? (
                <ErrorNotice text={searchError} />
              ) : (
                <AnimeGrid
                  items={searchResults}
                  loading={searchLoading}
                  saved={watchlist}
                  onWatch={openTitle}
                  onSave={toggleSave}
                  empty="No anime found. Try another title or its Japanese name."
                />
              )}
            </>
          )}
          {view === "list" && (
            <>
              <PageTitle
                eyebrow="KEEP THEM CLOSE"
                title="My List"
                subtitle={`${saved.length} saved ${saved.length === 1 ? "story" : "stories"}. All in your own little corner.`}
              />
              <AnimeGrid
                items={saved}
                saved={watchlist}
                onWatch={openTitle}
                onSave={toggleSave}
                empty="Your list is a blank page. Tap the heart on an anime to save it here."
              />
            </>
          )}
          {view === "biography" && <Biography />}
          {view === "news" && (
            <NewsPage upcoming={catalog.upcoming} onWatch={openTitle} />
          )}
          {view === "schedule" && <SchedulePage onWatch={openTitle} />}
          {view === "profile" && (
            <AccountPage account={account} onWatch={openTitle} />
          )}
          {view === "together" && (
            <WatchTogetherPage
              user={account.auth.user}
              currentAnime={selected}
              currentEpisode={episode}
              initialSelection={partySeed}
              onSeedUsed={() => setPartySeed(null)}
              providers={PROVIDERS}
              special={SPECIAL}
              renderAnime={(selection, roomProps) => (
                <RoomAnimePlayer
                  key={`${selection.animeId}-${selection.episode}-${selection.variant}-${selection.provider}`}
                  selection={selection}
                  {...roomProps}
                />
              )}
              searchAnime={async (term) => {
                const d = await gql(
                  `query($search:String){Page(perPage:8){media(search:$search,type:ANIME,isAdult:false,sort:POPULARITY_DESC){${FIELDS}}}}`,
                  { search: term },
                );
                return d.Page.media;
              }}
            />
          )}
          {view === "title" && selected && (
            <TitlePage
              key={selected.id}
              anime={selected}
              initialEpisode={episode}
              variant={variant}
              fields={FIELDS}
              load={gql}
              saved={!!watchlist[selected.id]}
              onWatch={watch}
              onOpen={openTitle}
              onSave={toggleSave}
              onBack={() => nav("home")}
            />
          )}
          {view === "watch" && selected && (
            <WatchPage
              anime={selected}
              episode={episode}
              onEpisode={changeEpisode}
              variant={variant}
              onVariant={(v) => {
                setVariant(v);
                record(selected, episode, v);
              }}
              provider={provider}
              onProvider={setProvider}
              saved={!!watchlist[selected.id]}
              onSave={() => toggleSave(selected)}
              onBack={() => nav("title")}
              onHostParty={hostParty}
              onWatch={openTitle}
              onLoaded={(a) => {
                setSelected(a);
                if (a.status !== "NOT_YET_RELEASED") record(a, episode);
              }}
            />
          )}
          <footer className="footer">
            <span className="footer-mark">
              <Leaf size={15} />
              Crystal Tears
            </span>
            <button onClick={() => nav("biography")}>
              Léloill Lyraven Lenoirmystère
            </button>
            <button onClick={() => setTribute(true)}>
              Made for the stories that stay <Heart size={12} />
            </button>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast glass" role="status">
          {notice}
        </div>
      )}
      {tribute && <Tribute onClose={() => setTribute(false)} />}
    </div>
  );
}

function FloatingBubbles() {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const handler = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);
  return (
    <div
      className={`floating-bubbles${visible ? "" : " paused"}`}
      aria-hidden="true"
    >
      {Array.from({ length: 10 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${75 + ((i * 19) % 80)}vw`,
            top: "-70px",
            width: `${28 + (i % 3) * 13}px`,
            height: `${28 + (i % 3) * 13}px`,
            animationDelay: `${-i * 3.7}s`,
            animationDuration: `${20 + (i % 4) * 3}s`,
          }}
        />
      ))}
    </div>
  );
}
function EpisodeThumbnail({ entry, number, animeId }) {
  const [attempt, setAttempt] = useState(0);
  const src =
    attempt === 0
      ? `/api/episode-image/${animeId}/${number}`
      : entry?.thumbnail;
  return entry && attempt < 2 ? (
    <img
      key={src}
      src={src}
      alt={`Episode ${number} thumbnail`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttempt((a) => a + 1)}
    />
  ) : (
    <span
      className="episode-image-placeholder"
      aria-label={`Episode ${number}: ${entry ? "image failed to load" : "no image supplied"}`}
    >
      <span>{String(number).padStart(2, "0")}</span>
      <small>{entry ? "IMAGE COULD NOT LOAD" : "NO IMAGE SUPPLIED"}</small>
    </span>
  );
}
function RoomAnimePlayer({ selection, ...roomProps }) {
  const { animeId: id, episode, variant, provider } = selection;
  const special = SPECIAL[id],
    p = PROVIDERS[provider] || PROVIDERS.mclaren;
  if (!special && provider === "mclaren")
    return <AniLinkRoom selection={selection} {...roomProps} />;
  let src = "";
  if (special?.type === "youtube")
    src = `https://www.youtube.com/embed/${special.id}`;
  else if (special?.type === "list")
    src = `https://www.youtube.com/embed/${special.ids[0]}?playlist=${special.ids.slice(1).join(",")}`;
  else if (special?.type === "playlist")
    src = `https://www.youtube.com/embed/videoseries?list=${special.id}`;
  else if (special?.type === "bilibili")
    src = `https://player.bilibili.com/player.html?bvid=${special.id}&page=${episode}&autoplay=1`;
  else if (p.sdk) return <AniPM id={id} episode={episode} variant={variant} />;
  else src = p.url(id, episode, variant);
  return (
    <iframe
      key={`${id}-${episode}-${variant}-${provider}`}
      src={src}
      title={`${selection.title} — independent room player`}
      allow="autoplay; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function Spotlight({ heroes, saved, onWatch, onSave }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const current = index % Math.max(1, heroes.length);
  const hero = heroes[current];
  useEffect(() => {
    const handleVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);
  useEffect(() => {
    if (paused || !visible || heroes.length < 2) return;
    const timeout = setTimeout(
      () => setIndex((i) => (i + 1) % heroes.length),
      11000,
    );
    return () => clearTimeout(timeout);
  }, [index, heroes.length, paused, visible]);
  return (
    <section
      className="hero spotlight"
      aria-label="Featured anime"
      aria-roledescription="carousel"
    >
      <div className="spotlight-artwork" aria-hidden="true">
        {heroes.length ? (
          heroes.map((anime, i) => (
            <div
              key={anime.id}
              className={`spotlight-image${i === current ? " active" : ""}`}
              style={{
                backgroundImage: `url(${anime.bannerImage || coverOf(anime)})`,
              }}
            >
              <img src={anime.bannerImage || coverOf(anime)} alt="" />
            </div>
          ))
        ) : (
          <div
            className="spotlight-image active"
            style={{
              backgroundImage: `url(${WORLD})`,
            }}
          />
        )}
      </div>
      <div className="spotlight-soften" aria-hidden="true" />
      <div className="hero-copy">
        <span className="hero-kicker">
          <span />
          THE SPOTLIGHT
        </span>
        <h2>
          {hero
            ? SPOTLIGHT_NAMES[hero.id] || titleOf(hero)
            : "A world worth getting lost in."}
        </h2>
        <div className="hero-meta">
          <span>{hero?.format?.replaceAll("_", " ") || "ANIME"}</span>
          {hero?.seasonYear && <span>{hero.seasonYear}</span>}
          {hero?.averageScore > 0 && (
            <span>★ {(hero.averageScore / 10).toFixed(1)}</span>
          )}
        </div>
        <p>
          {hero
            ? clean(hero.description).slice(0, 195) +
              (clean(hero.description).length > 195 ? "…" : "")
            : "Find a story that makes you feel everything. Your own little corner of the anime universe."}
        </p>
        <div className="hero-actions">
          <button
            className="primary"
            disabled={!hero}
            onClick={() => onWatch(hero)}
          >
            <Play size={17} fill="currentColor" />
            {hero?.status === "NOT_YET_RELEASED"
              ? "Explore anime"
              : "Explore anime"}
          </button>
          <button
            className="hero-save"
            disabled={!hero}
            onClick={() => onSave(hero)}
          >
            {saved[hero?.id] ? <Check size={18} /> : <Heart size={18} />}My List
          </button>
        </div>
      </div>
      <div className="spotlight-controls">
        <button
          className="spotlight-step"
          aria-label="Previous spotlight anime"
          disabled={heroes.length < 2}
          onClick={() =>
            setIndex((i) => (i - 1 + heroes.length) % heroes.length)
          }
        >
          <ChevronLeft size={21} />
        </button>
        <span className="spotlight-count">
          {String(current + 1).padStart(2, "0")}
          <span> / {String(Math.max(1, heroes.length)).padStart(2, "0")}</span>
        </span>
        <div className="hero-dots">
          {heroes.map((anime, i) => (
            <button
              key={anime.id}
              aria-label={`Feature ${titleOf(anime)}`}
              aria-pressed={i === current}
              onClick={() => setIndex(i)}
              className={i === current ? "active" : ""}
            />
          ))}
        </div>
        <button
          className="spotlight-step"
          aria-label="Next spotlight anime"
          disabled={heroes.length < 2}
          onClick={() => setIndex((i) => (i + 1) % heroes.length)}
        >
          <ChevronRight size={21} />
        </button>
        <button
          className="spotlight-pause"
          onClick={() => setPaused((p) => !p)}
          aria-label={
            paused ? "Play featured slideshow" : "Pause featured slideshow"
          }
        >
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>
      </div>
    </section>
  );
}

function HistoryShelf({ items, onWatch, onRemove, onExplore }) {
  const row = useRef(null);
  return (
    <section className="home-history" aria-label="Continue Watching">
      <div className="section-heading">
        <div>
          <h2>Continue Watching</h2>
          <p>Your story, right where you left your episode selection.</p>
        </div>
        {items.length > 0 && (
          <div className="shelf-actions">
            <svg className="ribbon-knot" viewBox="0 0 36 28" aria-hidden="true">
              <path
                d="M18 13C2 -4 0 18 18 13C34 -4 36 18 18 13M18 13L9 25M18 13L25 25"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              />
            </svg>
            <span className="shelf-total">
              {items.length} {items.length === 1 ? "story" : "stories"}
            </span>
            <button
              className="shelf-arrow"
              onClick={() =>
                row.current?.scrollBy({ left: -600, behavior: "smooth" })
              }
              aria-label="Scroll Continue Watching left"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="shelf-arrow"
              onClick={() =>
                row.current?.scrollBy({ left: 600, behavior: "smooth" })
              }
              aria-label="Scroll Continue Watching right"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      {items.length ? (
        <div className="home-history-row" ref={row}>
          {items.map((anime) => (
            <article className="resume-card" key={anime.id}>
              <div className="resume-art">
                <button
                  onClick={() => onWatch(anime, anime.episode, anime.variant)}
                  aria-label={`Resume ${titleOf(anime)} episode ${anime.episode}`}
                >
                  <Thumb anime={anime} banner />
                  <span className="resume-play">
                    <Play size={21} fill="currentColor" />
                  </span>
                  <span className="resume-episode">
                    EP {String(anime.episode).padStart(2, "0")}
                  </span>
                </button>
                <button
                  className="resume-remove"
                  aria-label={`Remove ${titleOf(anime)} from history`}
                  onClick={() => onRemove(anime.id)}
                >
                  <X size={14} />
                </button>
              </div>
              <button
                className="resume-title"
                onClick={() => onWatch(anime, anime.episode, anime.variant)}
              >
                {titleOf(anime)}
              </button>
              <p>
                Episode {anime.episode} <span>·</span>{" "}
                {(anime.variant || "sub").toUpperCase()} <span>·</span> Resume
                selection
              </p>
            </article>
          ))}
        </div>
      ) : (
        <div className="home-empty">
          <span className="home-empty-icon">
            <Play size={23} />
          </span>
          <div>
            <h3>Your next chapter awaits</h3>
            <p>
              Start an anime. Your last selected episode will be waiting here.
            </p>
          </div>
          <button className="text-link" onClick={onExplore}>
            Explore anime <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

function ServerFolder({ provider, onProvider }) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!container.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="server-folder" ref={container}>
      <button
        ref={trigger}
        className={`server-folder-trigger${open ? " open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="server-folder-options"
      >
        <span className="folder-icon">
          {open ? <FolderOpen size={21} /> : <Folder size={21} />}
        </span>
        <span>
          <strong>Servers</strong>
          <small>
            {PROVIDERS[provider].label}
            {PROVIDERS[provider].note ? ` · ${PROVIDERS[provider].note}` : ""}
          </small>
        </span>
        <span className="folder-count">{Object.keys(PROVIDERS).length}</span>
        <ChevronDown className="folder-chevron" size={16} />
      </button>
      <div
        id="server-folder-options"
        className={`server-folder-content${open ? " expanded" : ""}`}
        inert={!open}
      >
        <div>
          <p className="folder-help">
            Choose a server. If one is unavailable, try another.
          </p>
          <div
            className="server-options"
            role="radiogroup"
            aria-label="Playback server"
          >
            {Object.entries(PROVIDERS).map(([key, p]) => (
              <button
                key={key}
                role="radio"
                aria-checked={key === provider}
                className={key === provider ? "active" : ""}
                onClick={() => {
                  onProvider(key);
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                <span className="server-file-icon">
                  <Play size={14} />
                </span>
                <span>
                  <strong>{p.label}</strong>
                  <small>
                    {p.note || (p.variant ? "Sub & dub" : "Available audio")}
                  </small>
                </span>
                {key === provider ? (
                  <Check size={16} />
                ) : (
                  <ChevronRight size={14} />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SectionHeading({ title, action }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && (
        <button onClick={action}>
          See all <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}
function PageTitle({ eyebrow, title, subtitle }) {
  return (
    <div className="page-title">
      <span className="eyebrow">{eyebrow}</span>
      <h1>
        {title}
        <span>.</span>
      </h1>
      <p>{subtitle}</p>
    </div>
  );
}
function ErrorNotice({ text, retry }) {
  return (
    <div className="error-notice glass" role="alert">
      <p>{text}</p>
      {retry && (
        <button onClick={retry}>
          <RefreshCw size={15} />
          Try again
        </button>
      )}
    </div>
  );
}
function Empty({ title = "Nothing here just yet", text, action }) {
  return (
    <div className="empty-state glass">
      <span className="empty-orb">
        <Leaf size={33} />
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {action && (
        <button className="primary" onClick={action}>
          Explore anime <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}
function AnimeCard({ anime, saved, onWatch, onSave }) {
  return (
    <article className="anime-card">
      <div className="poster">
        <button
          className="poster-link"
          onClick={() => onWatch(anime)}
          aria-label={`Open ${titleOf(anime)}`}
        >
          <Thumb anime={anime} />
          <span className="poster-play">
            <Play size={21} fill="currentColor" />
          </span>
        </button>
        {anime.averageScore > 0 && (
          <span className="rating">
            ★ {(anime.averageScore / 10).toFixed(1)}
          </span>
        )}
        <button
          className={`save-heart ${saved ? "saved" : ""}`}
          onClick={() => onSave(anime)}
          aria-label={`${saved ? "Remove" : "Save"} ${titleOf(anime)}`}
        >
          <Heart size={15} fill={saved ? "currentColor" : "none"} />
        </button>
        {anime.status === "NOT_YET_RELEASED" && (
          <span className="coming-tag">UPCOMING</span>
        )}
      </div>
      <button className="card-name" onClick={() => onWatch(anime)}>
        {titleOf(anime)}
      </button>
      <div className="card-meta">
        {anime.format?.replaceAll("_", " ") || "ANIME"}
        {anime.seasonYear && (
          <>
            {" "}
            <span>·</span> {anime.seasonYear}
          </>
        )}
      </div>
    </article>
  );
}
function AnimeGrid({ items, loading, saved, onWatch, onSave, empty }) {
  if (loading)
    return (
      <div className="anime-grid">
        {Array.from({ length: 12 }, (_, i) => (
          <div className="skeleton-card" key={i}>
            <div />
            <span />
            <small />
          </div>
        ))}
      </div>
    );
  if (!items.length) return <Empty text={empty} />;
  return (
    <div className="anime-grid">
      {items.map((a) => (
        <AnimeCard
          key={a.id}
          anime={a}
          saved={!!saved[a.id]}
          onWatch={onWatch}
          onSave={onSave}
        />
      ))}
    </div>
  );
}
function Shelf({
  title,
  subtitle,
  items,
  loading,
  saved,
  onWatch,
  onSave,
  onAll,
}) {
  const ref = useRef(null);
  return (
    <section className="shelf">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="shelf-actions">
          <svg className="ribbon-knot" viewBox="0 0 36 28" aria-hidden="true">
            <path
              d="M18 13C2 -4 0 18 18 13C34 -4 36 18 18 13M18 13L9 25M18 13L25 25"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
          {onAll && (
            <button onClick={onAll}>
              See all <ChevronRight size={13} />
            </button>
          )}
          <button
            className="shelf-arrow"
            onClick={() =>
              ref.current?.scrollBy({ left: -430, behavior: "smooth" })
            }
            aria-label={`Scroll ${title} left`}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="shelf-arrow"
            onClick={() =>
              ref.current?.scrollBy({ left: 430, behavior: "smooth" })
            }
            aria-label={`Scroll ${title} right`}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="shelf-row" ref={ref}>
        {loading
          ? Array.from({ length: 5 }, (_, i) => (
              <div className="skeleton-card" key={i}>
                <div />
                <span />
                <small />
              </div>
            ))
          : items.map((a) => (
              <AnimeCard
                key={a.id}
                anime={a}
                saved={!!saved[a.id]}
                onWatch={onWatch}
                onSave={onSave}
              />
            ))}
      </div>
      {!loading && !items.length && (
        <p className="muted">No titles available right now.</p>
      )}
    </section>
  );
}
function MiniAnime({ anime, onWatch }) {
  return (
    <button className="mini-anime" onClick={() => onWatch(anime)}>
      <Thumb anime={anime} />
      <span>
        <strong>{titleOf(anime)}</strong>
        <small>
          {anime.format?.replaceAll("_", " ") || "Anime"}
          {anime.averageScore
            ? ` · ★ ${(anime.averageScore / 10).toFixed(1)}`
            : ""}
        </small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
}

function AniPM({ id, episode, variant }) {
  const ref = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false,
      player;
    const mount = ref.current;
    const init = () => {
      if (cancelled) return;
      try {
        if (!window.AniPM?.Player) throw new Error();
        mount.id = `aero-anipm-${id}-${episode}`;
        player = new window.AniPM.Player(`#${mount.id}`, {
          anime: Number(id),
          episode: Number(episode),
          lang: variant,
        });
        setError("");
      } catch {
        setError("This player could not start. Please try another server.");
      }
    };
    let script = document.querySelector("script[data-aero-anipm]");
    const fail = () => {
      if (!cancelled) setError("Could not load this server. Try another one.");
    };
    if (window.AniPM?.Player) init();
    else {
      if (!script) {
        script = document.createElement("script");
        script.src = "https://ani.pm/embed/sdk/v1.js";
        script.dataset.aeroAnipm = "true";
        script.addEventListener("load", init);
        script.addEventListener("error", fail);
        document.head.appendChild(script);
      } else {
        script.addEventListener("load", init);
        script.addEventListener("error", fail);
      }
    }
    return () => {
      cancelled = true;
      script?.removeEventListener("load", init);
      script?.removeEventListener("error", fail);
      try {
        player?.destroy?.();
      } catch {}
      if (mount) mount.innerHTML = "";
    };
  }, [id, episode, variant]);
  return (
    <div className="sdk-player">
      <div ref={ref} style={{ width: "100%", height: "100%" }} />
      {error && <p className="player-error">{error}</p>}
    </div>
  );
}
function WatchPage({
  anime,
  episode,
  onEpisode,
  variant,
  onVariant,
  provider,
  onProvider,
  saved,
  onSave,
  onBack,
  onWatch,
  onLoaded,
  onHostParty,
}) {
  const [detail, setDetail] = useState(anime);
  const extraArt = useEpisodeImages(anime.id);
  const [error, setError] = useState("");
  const [episodePage, setEpisodePage] = useState(() =>
    Math.floor((episode - 1) / 24),
  );
  const [expanded, setExpanded] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [tab, setTab] = useState("Episodes");
  useEffect(() => {
    setEpisodePage(Math.floor((episode - 1) / 24));
  }, [episode, anime.id]);
  useEffect(() => {
    let cancel = false;
    setDetail(anime);
    setError("");
    setExpanded(false);
    setSimilar([]);
    gql(
      `query($id:Int){Media(id:$id,type:ANIME){${FIELDS} streamingEpisodes{title thumbnail site url} recommendations(sort:RATING_DESC,perPage:8){nodes{mediaRecommendation{${FIELDS} isAdult}}}}}`,
      { id: Number(anime.id) },
    )
      .then((d) => {
        if (cancel) return;
        setDetail(d.Media);
        setSimilar(
          d.Media.recommendations?.nodes
            ?.map((x) => x.mediaRecommendation)
            .filter((x) => x && !x.isAdult) || [],
        );
        onLoaded(d.Media);
      })
      .catch((e) => {
        if (!cancel) setError(e.message);
      });
    return () => {
      cancel = true;
    };
  }, [anime.id]);
  const special = SPECIAL[anime.id],
    p = PROVIDERS[provider];
  let src = "";
  if (special?.type === "youtube")
    src = `https://www.youtube.com/embed/${special.id}`;
  else if (special?.type === "playlist")
    src = `https://www.youtube.com/embed/videoseries?list=${special.id}`;
  else if (special?.type === "list")
    src = `https://www.youtube.com/embed/${special.ids[0]}?playlist=${special.ids.slice(1).join(",")}&autoplay=1`;
  else if (special?.type === "bilibili")
    src = `https://player.bilibili.com/player.html?bvid=${special.id}&page=${episode}&autoplay=1`;
  else if (!p.sdk) src = p.url(anime.id, episode, variant);
  const episodeEnabled = !special || special.type === "bilibili";
  const total =
    special?.groups?.length || special?.count || detail?.episodes || 0;
  const episodeArtwork = useMemo(() => {
    const map = new Map(extraArt.items.map((e) => [e.number, e]));
    const seen = new Set(extraArt.items.map((e) => e.thumbnail));
    for (const item of detail?.streamingEpisodes || []) {
      const match =
        item.title?.match(/(?:episode|ep\.?|#)\s*(\d+)/i) ||
        item.title?.match(/^(\d+)\s*[-:]/);
      if (!match || !item.thumbnail || seen.has(item.thumbnail)) continue;
      const number = Number(match[1]);
      if (!map.has(number)) {
        map.set(number, item);
        seen.add(item.thumbnail);
      }
    }
    return map;
  }, [detail?.streamingEpisodes, extraArt.items]);
  const max = total || 99999;
  const episodeCount = total || Math.max(episode, (episodePage + 1) * 24);
  const pageCount = Math.max(1, Math.ceil(episodeCount / 24));
  const firstEpisode = episodePage * 24 + 1;
  const visibleEpisodes = Array.from(
    { length: Math.max(0, Math.min(24, episodeCount - episodePage * 24)) },
    (_, i) => firstEpisode + i,
  );
  return (
    <div className="watch-page">
      <button className="back-link" onClick={onBack}>
        <ChevronLeft size={17} />
        Back to anime details
      </button>
      <div className="watch-layout">
        <section
          className="watch-main glass"
          style={{
            "--player-backdrop": `url("${detail?.bannerImage || coverOf(detail)}")`,
          }}
        >
          <div className="player-title">
            <h1>{titleOf(detail)}</h1>
            <span>
              {special?.groups
                ? special.groups[episode - 1]
                : `Episode ${episode}`}
            </span>
          </div>
          <div className="player-frame">
            {detail?.status === "NOT_YET_RELEASED" ? (
              <div className="unreleased">
                <CalendarDays size={40} />
                <h2>Good things are worth waiting for.</h2>
                <p>
                  This anime hasn’t been released yet. Save it to your list.
                </p>
              </div>
            ) : !special && p.sdk ? (
              <AniPM id={anime.id} episode={episode} variant={variant} />
            ) : (
              <iframe
                key={`${anime.id}-${episode}-${provider}-${variant}`}
                title={`${titleOf(anime)} player`}
                src={src}
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
          </div>
          <div className="playback-controls">
            {episodeEnabled && (
              <>
                <button
                  className="soft-button"
                  disabled={
                    episode <= 1 || detail?.status === "NOT_YET_RELEASED"
                  }
                  onClick={() => onEpisode(episode - 1)}
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>
                <span className="episode-current">
                  Episode <strong>{episode}</strong>
                  {total > 0 && <span> / {total}</span>}
                </span>
                <button
                  className="soft-button"
                  disabled={
                    episode >= max || detail?.status === "NOT_YET_RELEASED"
                  }
                  onClick={() => onEpisode(episode + 1)}
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </>
            )}
            {!special && p.variant && (
              <select
                aria-label="Audio language"
                value={variant}
                onChange={(e) => onVariant(e.target.value)}
              >
                <option value="sub">Subtitled</option>
                <option value="dub">Dubbed</option>
              </select>
            )}
          </div>
          <div className="watch-party-mini">
            <button onClick={onHostParty} aria-label="Host a watch party">
              <Users size={15} />
              <span>watch with friends</span>
              <span className="party-tiny-dot" />
            </button>
          </div>
          {!special && (
            <ServerFolder provider={provider} onProvider={onProvider} />
          )}
          <p className="provider-note">
            {special?.note ||
              p.note ||
              "Player unavailable? Try another server."}{" "}
            <span>Playback is supplied by third-party players.</span>
          </p>
          <div className="watch-details">
            <Thumb anime={detail} />
            <div>
              <div className="watch-meta">
                {detail?.format?.replaceAll("_", " ")} ·{" "}
                {detail?.seasonYear || "Year unknown"}
                {detail?.averageScore
                  ? ` · ★ ${(detail.averageScore / 10).toFixed(1)}`
                  : ""}
              </div>
              <h2>{titleOf(detail)}</h2>
              <div className="tag-row">
                {detail?.genres?.map((g) => (
                  <span key={g}>{g}</span>
                ))}
              </div>
              <div className="detail-actions">
                <button className="primary" onClick={onSave}>
                  {saved ? <Check size={16} /> : <Heart size={16} />}{" "}
                  {saved ? "In My List" : "My List"}
                </button>
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={`https://anilist.co/anime/${anime.id}`}
                >
                  AniList
                </a>
                {detail?.idMal && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://myanimelist.net/anime/${detail.idMal}`}
                  >
                    MAL
                  </a>
                )}
              </div>
            </div>
          </div>
          {error && <p className="error-text">{error}</p>}
          <div className="synopsis">
            <p>
              {expanded
                ? clean(detail?.description)
                : clean(detail?.description).slice(0, 420)}
              {!expanded && clean(detail?.description).length > 420 ? "…" : ""}
            </p>
            {clean(detail?.description).length > 420 && (
              <button
                className="text-link"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Read less" : "Read more"}
              </button>
            )}
          </div>
        </section>
        <aside className="episode-panel glass">
          <div className="tabs">
            {["Episodes", "Details", "Similar"].map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Episodes" &&
            (detail?.status === "NOT_YET_RELEASED" ? (
              <p className="muted">Episodes will be available after release.</p>
            ) : episodeEnabled ? (
              <>
                <div className="episode-section-heading">
                  <p className="muted">
                    {total
                      ? `${total} ${special?.groups ? "groups" : "episodes"}`
                      : "Episode count not confirmed"}
                  </p>
                  <span
                    className="artwork-note"
                    title="Episode-specific images from AniList and matched TVmaze metadata; missing images use numbered placeholders."
                  >
                    Episode artwork
                  </span>
                </div>
                <div className="episode-pagination">
                  <button
                    className="soft-button"
                    disabled={episodePage === 0}
                    aria-label="Previous episode group"
                    onClick={() => setEpisodePage((p) => Math.max(0, p - 1))}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <select
                    aria-label="Episode range"
                    value={episodePage}
                    onChange={(e) => setEpisodePage(Number(e.target.value))}
                  >
                    {Array.from({ length: pageCount }, (_, i) => (
                      <option value={i} key={i}>
                        {i * 24 + 1}–{Math.min((i + 1) * 24, episodeCount)}
                      </option>
                    ))}
                  </select>
                  <button
                    className="soft-button"
                    disabled={!!total && episodePage >= pageCount - 1}
                    aria-label="Next episode group"
                    onClick={() => setEpisodePage((p) => p + 1)}
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
                <div className="episode-art-list">
                  {visibleEpisodes.map((number) => (
                    <button
                      key={number}
                      className={`episode-art-card${episode === number ? " active" : ""}`}
                      onClick={() => onEpisode(number)}
                      aria-label={`Select ${special?.groups?.[number - 1] || `episode ${number}`}`}
                      aria-pressed={episode === number}
                    >
                      <span className="episode-cover">
                        <EpisodeThumbnail
                          key={`${anime.id}-${number}-${extraArt.revision}`}
                          animeId={anime.id}
                          entry={episodeArtwork.get(number)}
                          number={number}
                        />
                        <span className="episode-number">
                          {String(number).padStart(2, "0")}
                        </span>
                        <span className="episode-cover-play">
                          {episode === number ? (
                            <span className="playing-bars">
                              <i />
                              <i />
                              <i />
                            </span>
                          ) : (
                            <Play size={17} fill="currentColor" />
                          )}
                        </span>
                      </span>
                      <span className="episode-art-info">
                        <strong>
                          {special?.groups?.[number - 1] || `Episode ${number}`}
                        </strong>
                        <small>
                          {episode === number
                            ? "Selected episode"
                            : detail?.duration
                              ? `${detail.duration} min`
                              : "Select episode"}
                        </small>
                      </span>
                      {episode === number && (
                        <Check className="episode-selected-check" size={15} />
                      )}
                    </button>
                  ))}
                </div>
                <EpisodeSources art={extraArt} />
                {!total && (
                  <p className="muted episode-unknown">
                    The total is not confirmed by AniList. These are episode
                    selections, not a guarantee of availability.
                  </p>
                )}
              </>
            ) : (
              <p className="muted">
                Select videos using the embedded player’s playlist controls.
              </p>
            ))}
          {tab === "Details" && (
            <dl className="detail-list">
              {[
                ["Format", detail?.format],
                ["Status", detail?.status?.replaceAll("_", " ")],
                ["Episodes", detail?.episodes],
                ["Studio", detail?.studios?.nodes?.[0]?.name],
                ["Year", detail?.seasonYear],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || "Not available"}</dd>
                </div>
              ))}
            </dl>
          )}
          {tab === "Similar" && (
            <div className="mini-list">
              {similar.length ? (
                similar.map((a) => (
                  <MiniAnime key={a.id} anime={a} onWatch={onWatch} />
                ))
              ) : (
                <p className="muted">No similar titles available yet.</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Tribute({ onClose }) {
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [chars, setChars] = useState(0);
  const audio = useRef(null);
  const [mobile, setMobile] = useState(
    () => innerWidth <= 900 || innerHeight > innerWidth,
  );
  const loop = Math.floor(slide / 5);
  useEffect(() => {
    const t = setInterval(() => setSlide((s) => s + 1), 11000);
    const resize = () =>
      setMobile(innerWidth <= 900 || innerHeight > innerWidth);
    addEventListener("resize", resize);
    return () => {
      clearInterval(t);
      removeEventListener("resize", resize);
    };
  }, []);
  useEffect(() => {
    if (loop % 2) return;
    setChars(0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setChars(TRIBUTE.length);
      return;
    }
    const t = setInterval(
      () => setChars((c) => Math.min(c + 2, TRIBUTE.length)),
      110,
    );
    return () => clearInterval(t);
  }, [loop]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", key);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", key);
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <div
      className="tribute-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Tribute to Jun Maeda"
    >
      <img
        key={`${mobile}-${slide % 5}`}
        src={(mobile ? TRIBUTE_MOBILE : TRIBUTE_DESKTOP)[slide % 5]}
        alt="Jun Maeda tribute"
        onError={(e) => (e.currentTarget.src = WORLD)}
      />
      <div className="tribute-gradient" />
      <button
        className="tribute-close"
        onClick={onClose}
        aria-label="Close tribute"
      >
        <X />
      </button>
      <div className="tribute-message">
        <span className="eyebrow">FOR THE STORIES THAT STAY</span>
        <h1>
          Thank you,
          <br />
          Jun Maeda-san.
        </h1>
        <p style={{ opacity: loop % 2 === 0 ? 1 : 0 }}>
          {TRIBUTE.slice(0, chars)}
        </p>
      </div>
      <div className="tribute-bottom">
        <div className="tribute-dots">
          {Array.from({ length: 5 }, (_, i) => (
            <button
              className={slide % 5 === i ? "active" : ""}
              key={i}
              onClick={() => setSlide(loop * 5 + i)}
              aria-label={`Tribute slide ${i + 1}`}
            />
          ))}
        </div>
        <button className="primary" onClick={onClose}>
          Enter Crystal Tears <ChevronRight size={17} />
        </button>
      </div>
      <button
        className="tribute-audio"
        disabled={audioError}
        onClick={() => {
          if (!audio.current) return;
          if (playing) audio.current.pause();
          else {
            audio.current.volume = 0.7;
            audio.current.play().catch(() => setAudioError(true));
          }
        }}
        aria-label={playing ? "Pause tribute music" : "Play tribute music"}
      >
        {playing ? <Volume2 size={20} /> : <VolumeX size={20} />}
        <span>
          {audioError
            ? "Add your tribute music to public/"
            : playing
              ? "Music on"
              : "Play music"}
        </span>
      </button>
      <audio
        ref={audio}
        loop
        preload="none"
        src="/Air (TV), Kanon (2006), Clannad After Story - Key anime piano medley.mp3"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setAudioError(true)}
      />
    </div>
  );
}
