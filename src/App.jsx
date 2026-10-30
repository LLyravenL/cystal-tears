import { fetchJikan, mapJikanAnime, mapAniListAnime, apiFetch } from "./catalogue.jsx";
import React, { useEffect, useRef, useState, useMemo, Component } from "react";
import {
  Home, Compass, Play, Heart, Search, Clock3, CalendarDays, Flame,
  ChevronRight, ChevronLeft, X, Sun, Volume2, VolumeX, ArrowUpRight,
  RefreshCw, Sparkles, Leaf, Menu, Check, SlidersHorizontal, BookOpen,
  ExternalLink, Folder, FolderOpen, ChevronDown, Pause, Newspaper,
  Users, LogIn, Music, Trash2
} from "lucide-react";
import "./App.css";
import AccessGate, { lockSite } from "./AccessGate.jsx";
import { createPortal } from "react-dom";
import BaselineTribute from "./BaselineTribute.jsx";
import Discover from "./Discover.jsx";
import BackgroundMusic, { announceScene } from "./BackgroundMusic.jsx";
import TitlePage from "./TitlePage.jsx";
import { useEpisodeImages, EpisodeSources } from "./EpisodeMedia.jsx";
import AniLinkRoom from "./AniLinkRoom.jsx";
import {
  useAniListAccount, AccountPage, SchedulePage, NewsPage, WatchTogetherPage,
} from "./Community.jsx";
import "./v5.css";
import "./v6.css";
import "./v7.css";
import "./batch-one.css";
import featured from "./featured.json";
import { importedFavourites, recommendationSeeds } from "./imports.js";
import { getAniListId } from './id-mapper.js';

const WORLD = "/aero-world.jpg";

const PROVIDERS = {
  mclaren: { label: "McLaren", url: (id, ep, v) => `https://anilink.cc/watch/${id}/${ep}?variant=${v}`, variant: true },
  koenigsegg: { label: "Koenigsegg", url: (id, ep, v) => `https://anixo.buzz/embed/ani/${id}/${ep}/${v}?player=custom`, variant: true },
  bugatti: { label: "Bugatti", url: (id, ep, v) => `https://vidnest.fun/anime/${id}/${ep}/${v}`, variant: true },
  astonmartin: { label: "Aston Martin", url: (id, ep) => `https://megavid.buzz/ani/${id}/${ep}/dub`, note: "Dub only" },
  pagani: { label: "Pagani", sdk: true, variant: true },
  hennessey: { label: "Hennessey", url: (id, ep, v) => `https://aniflow-api-production-c0b0.up.railway.app/embed/ani/${id}/${ep}/${v}?server=flow`, variant: true },
  porsche: { label: "Porsche", url: (id, ep) => `https://aniembed.se/e/${id}/${ep}?autoplay=1` },
};

const SPECIAL = {
  19533: { type: "list", ids: ["IWvuVVU8t5s", "0gwgXPmmFqU", "u4Ljs9caI_U"], note: "YouTube video collection" },
  2075: { type: "playlist", id: "PL5RvzGDGVr-tHCjje6DVG6u37Dnl6aVGe", note: "Full series on YouTube" },
  126891: { type: "youtube", id: "R_F0p6HTn_s" },
  9391: { type: "bilibili", id: "BV11kJH6XEwj", count: 26, note: "Bilibili (fan sub)" },
  13517: { type: "youtube", id: "PWViJ1S8J0Q" },
  116054: { type: "youtube", id: "w9D8ORrEtsE" },
  3313: { type: "playlist", id: "PLUHVcfItK_SfynG3c8H3TNr0_KykT9QNf", note: "Full series on YouTube" },
  19899: { type: "bilibili", id: "BV19s411o7Ud", groups: ["EP 1–2", "EP 3–4", "EP 5–6", "EP 7–8", "EP 9–11"] },
};

const titleOf = (a) => a?.title?.english || a?.title?.romaji || a?.title || "Untitled anime";
const coverOf = (a) => a?.coverImage?.large || a?.images?.jpg?.large_image_url || WORLD;
const clean = (s) => (s || "").replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&mdash;/g, "—").replace(/&nbsp;/g, " ");

function read(key, fallback) { try { const x = JSON.parse(localStorage.getItem(key)); return x ?? fallback; } catch { return fallback; } }
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }

function shuffle(array) {
  let currentIndex = array.length, randomIndex;
  while (currentIndex !== 0) {
    randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;
    [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
  }
  return array;
}

function Thumb({ anime, className = "", banner = false }) {
  const src = (banner ? anime?.bannerImage : null) || coverOf(anime);
  return <img className={className} src={src || WORLD} alt={titleOf(anime)} loading="lazy" decoding="async" onError={(e) => { if (!e.currentTarget.src.endsWith("aero-world.jpg")) e.currentTarget.src = WORLD; }} />;
}

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() { return this.state.error ? <div className="fatal glass"><h1>Something went wrong</h1><p>{String(this.state.error.message)}</p><button className="primary" onClick={() => location.reload()}>Reload</button></div> : this.props.children; }
}

export default function App() {
  const [musicEnabled, setMusicEnabled] = useState(() => {
    try { const saved = localStorage.getItem("ct-music-enabled"); return saved !== null ? JSON.parse(saved) : true; } catch { return true; }
  });

  useEffect(() => { localStorage.setItem("ct-music-enabled", JSON.stringify(musicEnabled)); }, [musicEnabled]);

  return (
    <Boundary>
      <BackgroundMusic enabled={musicEnabled} />
      <AccessGate>
        <AeroApp musicEnabled={musicEnabled} setMusicEnabled={setMusicEnabled} />
      </AccessGate>
    </Boundary>
  );
}

function AeroApp({ musicEnabled, setMusicEnabled }) {
  const [view, setView] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.has("room") ? "together" : params.has("auth") ? "profile" : "home";
  });
  const [returnView, setReturnView] = useState("home");
  
  useEffect(() => { announceScene(view); }, [view]);
  
  const account = useAniListAccount();
  const [section, setSection] = useState("Popular");
  const [discoverSearch, setDiscoverSearch] = useState(true);
  const [genre, setGenre] = useState("All");
  const [menu, setMenu] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia("(max-width:760px)").matches);
  const menuButton = useRef(null);
  const sidebarRef = useRef(null);
  
  useEffect(() => {
    const media = matchMedia("(max-width:760px)");
    const update = () => { setCompact(media.matches); if (!media.matches) setMenu(false); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  
  useEffect(() => {
    if (!menu || !compact) return;
    sidebarRef.current?.querySelector("button")?.focus({ preventScroll: true });
    const handleKey = (event) => {
      if (event.key === "Escape") setMenu(false);
      if (event.key === "Tab") {
        const buttons = sidebarRef.current?.querySelectorAll("button:not([disabled]), a[href]");
        if (!buttons?.length) return;
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => { document.removeEventListener("keydown", handleKey); menuButton.current?.focus({ preventScroll: true }); };
  }, [menu, compact]);

  const [manualList, setWatchlist] = useState(() => { 
    const x = read("watchlist", {}); 
    return x && typeof x === "object" && !Array.isArray(x) ? x : {}; 
  });
  const [syncEnabled, setSyncEnabled] = useState(() => read("ct-anilist-sync-enabled", false));

  const [history, setHistory] = useState(() => { const x = read("ct-aero-history", []); return Array.isArray(x) ? x : []; });
  const [catalog, setCatalog] = useState({ popular: [], trending: [], upcoming: [], season: [], spotlight: featured });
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
  
  useEffect(() => { const h = (e) => setNotice(e.detail); window.addEventListener("ct-catalogue-notice", h); return () => window.removeEventListener("ct-catalogue-notice", h); }, []);
  
  const saved = useMemo(() => Object.entries(manualList).map(([id, item]) => {
    const parsedTitle = typeof item?.title === "string" ? { english: item.title } : item?.title || { english: typeof item === "string" ? item : "Saved anime" };
    const cover = item?.cover || item?.coverImage?.large || WORLD;
    return {
      ...(typeof item === "string" ? { title: parsedTitle } : item),
      id: Number(id),
      title: parsedTitle,
      coverImage: { large: cover },
      bannerImage: item?.bannerImage || cover,
      importManaged: item?.isImported === true
    };
  }), [manualList]);
  
  useEffect(() => write("watchlist", manualList), [manualList]);
  useEffect(() => write("ct-aero-history", history), [history]);
  useEffect(() => write("ct-anilist-sync-enabled", syncEnabled), [syncEnabled]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 3200); return () => clearTimeout(t); }, [notice]);

  const handleSyncToggle = () => {
    if (!syncEnabled) {
      if (!account?.auth?.user) {
        setNotice("Please connect your AniList profile in the Profile tab first.");
        return;
      }
      if (!account.entries || account.entries.length === 0) {
        setNotice("No AniList data found. Try refreshing your profile.");
        return;
      }

      const newItems = { ...manualList };
      let count = 0;
      
      account.entries.forEach(entry => {
        if (entry.score < 7) return;

        const media = entry.media;
        const id = media.idMal || media.id;
        
        if (!newItems[id] || newItems[id].isImported) {
          newItems[id] = {
            title: media.title.english || media.title.romaji,
            cover: media.coverImage?.large || media.coverImage?.medium,
            format: media.format,
            seasonYear: media.seasonYear,
            importedScore: entry.score,
            progress: entry.progress,
            bannerImage: media.bannerImage,
            isImported: true
          };
          count++;
        }
      });

      setWatchlist(newItems);
      setSyncEnabled(true);
      if (count > 0) setNotice(`Successfully imported ${count} titles rated 7-10 from AniList!`);
      else setNotice("No titles rated 7-10 found on your AniList.");
      
    } else {
      const newItems = { ...manualList };
      let count = 0;
      
      Object.keys(newItems).forEach(id => {
        if (newItems[id].isImported === true) {
          delete newItems[id];
          count++;
        }
      });

      setWatchlist(newItems);
      setSyncEnabled(false);
      if (count > 0) setNotice(`Removed ${count} imported titles from your list.`);
    }
  };

  const clearWatchlist = () => {
    if (window.confirm("Are you sure you want to remove ALL anime from your list? This cannot be undone.")) {
      setWatchlist({});
      setSyncEnabled(false);
      setNotice("Your entire list has been cleared.");
    }
  };
  
  useEffect(() => {
    let cancel = false;
    setCatalogLoading(true);
    setCatalogError("");
    
    const loadCatalogue = async () => {
      try {
        const results = await Promise.all([
          fetchJikan("top/anime?limit=18").catch(e => e),
          fetchJikan("top/anime?filter=airing&limit=12").catch(e => e),
          fetchJikan("seasons/upcoming?limit=18").catch(e => e),
          fetchJikan("seasons/now?limit=18").catch(e => e)
        ]);

        if (cancel) return;

        const getSafeData = (res) => {
          if (res instanceof Error) return [];
          return res.data.map(mapJikanAnime).filter(Boolean);
        };
        
        setCatalog({
          popular: getSafeData(results[0]),
          trending: getSafeData(results[1]),
          upcoming: getSafeData(results[2]),
          season: getSafeData(results[3]),
          spotlight: featured 
        });

        const failedResult = results.find(r => r instanceof Error);
        if (failedResult) {
          setCatalogError(`Error loading anime: ${failedResult.message}`);
        }
      } catch (e) {
        if (!cancel) setCatalogError(e.message);
      } finally {
        if (!cancel) setCatalogLoading(false);
      }
    };

    loadCatalogue();
    return () => { cancel = true; };
  }, [reload]);
  
  useEffect(() => {
    let cancel = false;
    const allIds = Object.keys(manualList);
    setRecError("");
    if (!allIds.length) { setRecommendations([]); setRecLoading(false); return; }
    setRecLoading(true);
    
    const shuffledIds = shuffle([...allIds]).slice(0, 3);
    
    const query = `
      query ($idMal: Int) {
        Media(idMal: $idMal) {
          recommendations(sort: RATING_DESC, perPage: 10) {
            nodes {
              mediaRecommendation {
                id
                idMal
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                episodes
                duration
                seasonYear
                averageScore
                genres
                status
                studios(isMain: true) { nodes { name } }
              }
            }
          }
        }
      }
    `;

    Promise.all(shuffledIds.map(id => 
      fetch('/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { idMal: Number(id) } })
      })
      .then(res => res.ok ? res.json() : null)
      .catch(() => null)
    ))
      .then((results) => {
        if (cancel) return;
        let allRecs = [];
        results.forEach(json => {
          if (json && json.data && json.data.Media && json.data.Media.recommendations) {
            const mapped = json.data.Media.recommendations.nodes
              .map(n => mapAniListAnime(n.mediaRecommendation))
              .filter(Boolean);
            allRecs.push(...mapped);
          }
        });
        
        const uniqueRecs = Array.from(new Map(allRecs.map(item => [item.id, item])).values())
          .filter(a => !manualList[a.id]);
          
        setRecommendations(shuffle(uniqueRecs).slice(0, 24));
      })
      .catch((e) => { if (!cancel) setRecError("Could not load AniList recommendations."); })
      .finally(() => { if (!cancel) setRecLoading(false); });
    return () => { cancel = true; };
  }, [manualList]);
  
  useEffect(() => {
    if (!query) { setSearchResults([]); return; }
    let cancel = false;
    setSearchLoading(true);
    setSearchError("");
    fetchJikan(`anime?q=${encodeURIComponent(query)}&limit=25`)
      .then((d) => { if (!cancel) setSearchResults(d.data.map(mapJikanAnime).filter(Boolean)); })
      .catch((e) => { if (!cancel) setSearchError(e.message); })
      .finally(() => { if (!cancel) setSearchLoading(false); });
    return () => { cancel = true; };
  }, [query]);
  
  const heroes = catalog.spotlight;
  
  function nav(next, label) {
    if (next !== "together" && location.search) window.history.replaceState(null, "", location.pathname);
    if (next !== "together") setPartySeed(null);
    setView(next);
    if (next === "discover") setDiscoverSearch(!label);
    if (label) setSection(label);
    setMenu(false);
    document.querySelector(".workspace")?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  
  function toggleSave(anime) {
    const id = String(anime.id);
    if (manualList[id]) {
      setWatchlist((prev) => { const next = { ...prev }; delete next[id]; return next; });
    } else {
      setWatchlist((prev) => ({ ...prev, [id]: { title: titleOf(anime), cover: coverOf(anime), format: anime.format || "", seasonYear: anime.seasonYear || "", bannerImage: anime.bannerImage || "", isImported: false } }));
    }
  }
  
  function record(anime, ep, v = variant) {
    setHistory((prev) => [{ id: anime.id, idAniList: anime.idAniList, title: anime.title, coverImage: anime.coverImage || { large: coverOf(anime) }, bannerImage: anime.bannerImage, episode: ep, variant: v, updatedAt: Date.now(), episodes: anime.episodes, format: anime.format, seasonYear: anime.seasonYear }, ...prev.filter((x) => String(x.id) !== String(anime.id))].slice(0, 30));
  }
  
  function openTitle(anime, ep = 1, v = "sub") { 
    if (view !== "title") setReturnView(view);
    const aniListId = getAniListId(anime.id);
    const enrichedAnime = { ...anime, idAniList: aniListId || anime.id };
    setSelected(enrichedAnime); 
    setEpisode(ep); 
    setVariant(v); 
    nav("title"); 
  }
  
  function hostParty() {
    const playerId = selected.idAniList || selected.id;
    const sp = SPECIAL[playerId];
    const selection = sp?.type === "youtube" || sp?.type === "list" ? { type: "youtube", videoId: sp.id || sp.ids[0] } : { type: "anime", animeId: playerId, title: titleOf(selected), cover: coverOf(selected), episode, episodes: selected.episodes || null, provider, variant };
    setPartySeed(selection);
    nav("together");
  }
  
  function watch(anime, ep = 1, v = "sub") { 
    const aniListId = getAniListId(anime.id);
    const enrichedAnime = { ...anime, idAniList: aniListId || anime.id };
    setSelected(enrichedAnime); 
    setEpisode(ep); 
    setVariant(v); 
    if (anime.status !== "NOT_YET_RELEASED") record(enrichedAnime, ep, v); 
    nav("watch"); 
  }
  
  function changeEpisode(ep) { setEpisode(ep); if (selected) record(selected, ep); }
  function searchSubmit(e) { e.preventDefault(); if (!search.trim()) { setQuery(""); nav("home"); return; } setQuery(search.trim()); nav("search"); }
  
  const busy = catalogLoading && !catalog.popular.length;
  const navItems = [["home", "Home", Home], ["discover", "Discover", Compass], ["list", "My List", Heart], ["news", "News & Updates", Newspaper], ["schedule", "Schedule", CalendarDays], ["together", "Watch2Gether", Users]];
  const shelf = (name, items, key, subtitle) => <Shelf key={key} title={name} subtitle={subtitle} items={items} saved={manualList} onSave={toggleSave} onWatch={openTitle} loading={busy} onAll={() => nav("discover", name)} />;
  
  const accountControl = (
    <button className="account-button" onClick={() => nav("profile")} aria-label={account.auth.user ? "Open AniList profile" : "Sign in with AniList"}>
      {account.auth.user ? (<><img src={account.auth.user.avatar?.medium || WORLD} alt="" /><span>{account.auth.user.name}</span></>) : (<><span className="account-button-icon"><LogIn size={17} /></span><span>Sign in</span></>)}
    </button>
  );
  
  const pageHeader = (
    <header className="topbar glass">
      <button className="icon-button mobile-menu" ref={menuButton} aria-label="Toggle navigation" aria-expanded={menu} aria-controls="site-navigation" onClick={() => setMenu(!menu)}><Menu size={21} /></button>
      {!(view === "home") ? (
        <button className="watch-brand" aria-label="Crystal Tears — return home" onClick={() => nav("home")}><img className="brand-image" src="/site-icon.jpg" alt="" /><span>Crystal <strong>Tears</strong><small>YOUR LITTLE WORLD OF ANIME</small></span></button>
      ) : (
        <form className="search" onSubmit={searchSubmit}>
          <Search size={19} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search anime..." aria-label="Search" />
          <button type="submit" className="text-link">Search</button>
        </form>
      )}
      
      <div className="topbar-actions">
        <button className="icon-button" onClick={() => setMusicEnabled(!musicEnabled)} aria-label={musicEnabled ? "Mute music" : "Unmute music"}>
          {musicEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
        {accountControl}
      </div>
    </header>
  );

  return (
    <div className="app-container">
      {pageHeader}
      
      <div className="layout">
        <aside id="site-navigation" className={`sidebar glass ${menu ? "open" : ""}`} ref={sidebarRef}>
          <div className="nav-links">
            {navItems.map(([id, label, Icon]) => (
              <button key={id} className={`nav-link ${view === id ? "active" : ""}`} onClick={() => nav(id)}>
                <Icon size={20} /> <span>{label}</span>
              </button>
            ))}
          </div>
        </aside>
        
        {menu && <div className="sidebar-overlay" onClick={() => setMenu(false)} />}
        
        <main className="workspace">
          {view === "home" && (
            <div className="home-view">
              {heroes.map((anime, i) => (
                <div className="hero" key={anime.id || i}>
                  <Thumb anime={anime} className="hero-bg" banner />
                  <div className="hero-content">
                    <h1>{titleOf(anime)}</h1>
                    <p>{clean(anime.description || anime.synopsis)}</p>
                    <button className="primary" onClick={() => openTitle(anime)}>Watch Now</button>
                  </div>
                </div>
              ))}
              {shelf("Popular This Season", catalog.season, "season")}
              {shelf("Trending Now", catalog.trending, "trending")}
              {shelf("Upcoming", catalog.upcoming, "upcoming")}
              {shelf("All Time Popular", catalog.popular, "popular")}
            </div>
          )}
          
          {view === "discover" && <Discover search={discoverSearch} onWatch={openTitle} saved={manualList} onSave={toggleSave} />}
          
          {view === "list" && (
            <div className="list-view">
              <div className="view-header">
                <h1>My List</h1>
                <div className="list-actions">
                  <button className="soft-button" onClick={handleSyncToggle}>
                    <Sparkles size={16} /> {syncEnabled ? "Stop Syncing" : "Sync AniList"}
                  </button>
                  <button className="soft-button" onClick={clearWatchlist}><Trash2 size={16} /> Clear List</button>
                </div>
              </div>
              {saved.length > 0 ? (
                <div className="grid-layout">
                  {saved.map(anime => (
                    <div key={anime.id} className="anime-card" onClick={() => openTitle(anime)}>
                      <Thumb anime={anime} />
                      <h3>{titleOf(anime)}</h3>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-state">Your list is empty. Add some anime!</p>
              )}
            </div>
          )}
          
          {view === "search" && (
            <div className="search-view">
              <h1>Search Results for "{query}"</h1>
              {searchLoading ? <div className="loader">Searching...</div> : (
                <div className="grid-layout">
                  {searchResults.map(anime => (
                    <div key={anime.id} className="anime-card" onClick={() => openTitle(anime)}>
                      <Thumb anime={anime} />
                      <h3>{titleOf(anime)}</h3>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          
          {view === "schedule" && <SchedulePage />}
          {view === "news" && <NewsPage upcoming={catalog.upcoming} onWatch={openTitle} />}
          {view === "profile" && <AccountPage account={account} onWatch={openTitle} />}
          {view === "together" && <WatchTogetherPage user={account.auth.user} initialSelection={partySeed} onSeedUsed={() => setPartySeed(null)} providers={PROVIDERS} renderAnime={(sel, opts) => <div>Anime Sync Player (Coming Soon)</div>} searchAnime={async (q) => { const res = await fetchJikan(`anime?q=${encodeURIComponent(q)}`); return res.data.map(mapJikanAnime); }} special={SPECIAL} />}
          
          {view === "title" && selected && (
            <TitlePage 
              anime={selected} 
              onWatch={(v, ep) => watch(selected, ep, v)} 
              saved={!!manualList[selected.id]} 
              onSave={() => toggleSave(selected)} 
              onHostParty={hostParty} 
            />
          )}
          
          {view === "watch" && selected && (
            <div className="watch-view">
              <button className="back-button text-link" onClick={() => nav("title")}>
                <ChevronLeft size={16} /> Back to Details
              </button>
              <div className="video-player-container">
                 {/* Player Placeholder - replace with actual player logic from EpisodeSources */}
                 <div style={{ padding: '50px', textAlign: 'center', background: '#000', color: '#fff' }}>
                   <h2>Playing {titleOf(selected)} - Episode {episode}</h2>
                   <p>Provider: {provider.toUpperCase()} ({variant})</p>
                 </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

// Simple Shelf component for home page
function Shelf({ title, subtitle, items, saved, onSave, onWatch, loading }) {
  if (loading) return <div className="shelf-loading">Loading {title}...</div>;
  if (!items || items.length === 0) return null;
  
  return (
    <div className="shelf">
      <div className="shelf-header">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="shelf-row">
        {items.map(anime => (
          <div key={anime.id} className="shelf-item" onClick={() => onWatch(anime)}>
            <Thumb anime={anime} />
            <h3>{titleOf(anime)}</h3>
          </div>
        ))}
      </div>
    </div>
  );
}
