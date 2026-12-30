import { historyForAnime, inMyList, removeLocalTracking, toggleMyListEntry, saveProfileTracking, matchesTrackingIdentity } from "./local-tracking.js";
import BilibiliFrame from "./BilibiliFrame.jsx";
import AniLinkRoom from "./AniLinkRoom.jsx";
import AniEmbedRoom from "./AniEmbedRoom.jsx";
import { anipmUrl, ANIPM_ALLOW, messageData } from "./anipm-sync.js";
import { PAGANI_RETRY_MS, paganiPlan, paganiSignal } from "./pagani-subs.js";
import React, { Suspense, useEffect, useRef, useState, useMemo, Component } from "react";
import { Analytics } from '@vercel/analytics/react';
import {
  Home, Compass, Play, Heart, Search, Clock3, CalendarDays, Flame, BarChart3,
  ChevronRight, ChevronLeft, X, Sun, ArrowUpRight,
  RefreshCw, Sparkles, Leaf, Menu, Check, SlidersHorizontal, BookOpen,
  ExternalLink, Folder, FolderOpen, ChevronDown, Pause, Newspaper,
  Users, LogIn, Music, Trash2, Maximize, Snowflake,
} from "lucide-react";
import "./App.css";
import { stepShelf } from "./shelf-scroll.js";
import AccessGate, { lockSite } from "./AccessGate.jsx";
import { createPortal } from "react-dom";
import BaselineTribute from "./BaselineTribute.jsx";
import Discover from "./Discover.jsx";
import BackgroundMusic, { announceScene } from "./BackgroundMusic.jsx";
import { GRAPHICS_DEFAULTS, GRAPHICS_PRESETS, SOUND_DEFAULTS, WATCH_DEFAULTS } from "./site-preferences.js";
import { applyChristmas, readChristmas, setChristmas, readLights, setLights } from "./site-theme.js";
import { mountDecor, unmountDecor, burstDecor, whenSettled } from "./christmas-decor.js";
import PlayerLights from "./PlayerLights.jsx";
import { CreatorTopOrnaments, CreatorCardOrnaments, CreatorStrand } from "./CreatorOrnaments.jsx";
import ChristmasTree from "./ChristmasTree.jsx";
import "./christmas-watch.css";
import "./christmas-list.css";
import "./christmas-pages.css";

// Pages whose top bar carries the Christmas holly (after the brand) and bauble (before the avatar).
const XMAS_TOPBAR_VIEWS = ["list", "stats", "news", "together", "schedule", "profile", "creator"];
import { readLanguage, writeLanguage, translator, LangContext, useT, watchAndTranslate, localisedTitle } from "./i18n.js";
import TitlePage from "./TitlePage.jsx";
import { useEpisodeImages, EpisodeSources } from "./EpisodeMedia.jsx";
import { episodeThumbnailSources } from "./episode-art.js";
import { userTitleBackdrop, userTitleBackdropCandidates, preferredTitleBackdrop, prefersHistoryBackdrop, historyCover } from "./title-banners.js";
import { KITSU_DEFAULT_BANNER } from "./kitsu-banner-default.js";
import { loadKitsuBanner } from "./kitsu-banner-client.js";
const StatsView = React.lazy(() => import("./StatsPanel.jsx").then((module) => ({ default: module.StatsView })));
import MusicPage from "./MusicPage.jsx";
import SettingsPage from "./SettingsPage.jsx";
import { setEyeShade } from "./eye-protection.js";
import VisualNovels from "./VisualNovels.jsx";
import VnDiag from "./VnDiag.jsx";
import { readNavigation } from "./navigation-state.js";
import { installHistoryTrace } from "./history-trace.js";
import { installBuildCheck, reloadForFreshBuild } from "./build-check.js";
import { startRequestWatch } from "./vn-requests.js";
import { RADIO_ELEMENT_ID } from "./radio.js";
import { TAPE_HOST_ID, TAPE_ELEMENT_ID } from "./youtube.js";
import { fadeOutRoom, cancelRoomFade, holdSiteMusic } from "./room-audio.js";
import {
  useAnimeAccount, AccountPage, SchedulePage, NewsPage, WatchTogetherPage,
} from "./Community.jsx";
import { accountProviderName, readSavedAccount, saveSavedAccount } from "./account-provider.js";
import "./v5.css";
import "./v6.css";
import "./v7.css";
import "./batch-one.css";
import "./title-responsive.css";
import "./polish.css";
import "./watch-performance.css";
import "./room-synced.css";
import AnipmRoom from "./AnipmRoom.jsx";
import "./watch-redesign.css";
import { useEpisodeProgress, usePlayerResume, resumeSecondsFor, progressDetailFromMessage, announceEpisodeProgress, crossedAutoNext, crossedAutoNextSeconds, autoNextThreshold } from "./watch-progress.js";
import { readAnixoMessage, ANIXO_ORIGINS } from "./anixo-sync.js";
import { loadYouTubeApi } from "./youtube-api.js";
import featured from "./featured.json";
import { fetchJikan, mapJikanAnime, fetchTMDbBannerCached, fetchTMDbTitleBanner, fetchTMDbPoster, fetchFerrariUrl, fetchBugattiUrl, excludeDonghuaAndHentai, fetchRatedShelf } from "./catalogue.js";
import { curatedTitleLogo, TitleLogo, useTitleLogo } from "./title-logo.jsx";
import { fetchFillerEpisodes } from "./filler-episodes.js";
import { loadVisitedEpisodes, markVisitedEpisode } from "./visited-episodes.js";
import { apiJson } from "./network.js";
import { mapSproutRecommendations, sproutListFingerprint } from "./sprout.js";
import {
  canonicalSavedList, createRecCache, dailyRandom, dayNumber, forYouBatchQuery, forYouSeeds,
  genreDiscoveryQuery, listFingerprint, loadForYou, profileExclusion, shelfSeed, shuffled,
  tasteBatchQuery, titleKey,
} from "./forYou.js";

// Reuse the original browser-local caches for signed-out recommendations.
const guestRecommendationCache = (() => { try { return createRecCache(window.localStorage, { prefix: "ct-foryou-v5-" }); } catch { return null; } })();
const guestTasteCache = (() => { try { return createRecCache(window.localStorage, { prefix: "ct-foryou-taste-v5-", ttlMs: 30 * 24 * 3600 * 1000 }); } catch { return null; } })();

import { importedFavourites, recommendationSeeds } from "./imports.js";
import { reconcileProfileImports, removeProfileImports } from "./profile-imports.js";
import { getAniListId, getMalId } from './id-mapper.js';
import { isTv, scrollBehaviour } from './tv.js';
import FerrariRoom from './FerrariRoom.jsx';
import { bindPlayerOrientation } from './player-orientation.js';
import { artLadder, artMemory, artProxy, artPicture, sharpenArt } from './art.js';
import {
  SPECIAL, isYouTubeSpecial, specialEpisodesSelectable, specialEpisodeTotal, specialEpisodeParts, specialEpisodeName, specialIsPartPlayer, specialYoutubeId, specialEpisodeWarning, megaplayUrl,
} from "./specials.js";

const WORLD = "/aero-world.jpg";

// Keep the episode panel's Similar tab compact: at most 11 recommendations.
const SIMILAR_LIMIT = 11;

// One ornament per sidebar section, so every heading has its own mark.
const NAV_ORNAMENTS = ["holly.png", "bauble.png", "candle.png", "gift.svg", "snowflake.png", "bell.png"];

const SIDEBAR_NAV_GROUPS = [
  { label: "START", items: [["home", "Home", Home]] },
  { label: "DISCOVER", items: [["discover", "Discover", Compass]] },
  { label: "YOUR LIBRARY", items: [["list", "My List", Heart], ["stats", "Statistics", BarChart3]] },
  { label: "COMMUNITY", items: [["news", "News & Updates", Newspaper], ["schedule", "Schedule", CalendarDays], ["together", "Watch2Gether", Users]] },
  { label: "MORE TO EXPLORE", items: [["music", "Music", Music], ["visual-novels", "Visual Novels", BookOpen]] },
  // Site Experience sits last on purpose: the settings doorway stays quiet and out of the way.
  { label: "PREFERENCES", items: [["settings", "Site Experience", SlidersHorizontal]] },
];
const QUICK_EXPLORE_ITEMS = [["Popular", Flame], ["This Season", Sun], ["Upcoming", CalendarDays]];

const PROVIDERS = {
  mclaren: { label: "McLaren", url: (id, ep, v) => `https://anilink.cc/watch/${id}/${ep}?variant=${v === "dub" ? "dub" : "sub"}&autoplay=1&autonext=false`, variant: true, progress: "anilink" },
  // Koenigsegg frames the VidCloud embed (AniList-ID route), which serves the same player as the
  // previous source, so the anixo progress protocol applies unchanged and feeds the episode bars.
  // No sandbox field: this player family refuses sandboxed frames outright ("please remove
  // sandbox"), so its click pop-ups are handled by KoenigseggFrame's click guard instead.
  // Resume rides the route's documented `start=` second plus the anixo seek command. To restore
  // the previous source, point url back at anixoUrl from ./anixo-sync.js.
  koenigsegg: { label: "Koenigsegg", url: (id, ep, v) => `https://vidcloud.sbs/embed/ani/${id}/${ep}?track=${v === "dub" ? "dub" : "sub"}&autoSkip=1&autoNext=0&autoPlay=1`, variant: true, progress: "anixo" },
  bugatti: { label: "Bugatti", bugatti: true, variant: false, progress: "vidstuck" },
  // AniGato's own embed. It posts `time` beats; `t=` is passed because the docs for this host family
  // treat it as an optional start offset, and a host that ignores it simply starts at the top.
  astonmartin: { label: "Aston Martin", url: (id, ep, v) => `https://anigato.lol/embed/anime/${id}/${ep}?audio=${v === "dub" ? "dub" : "sub"}&watermark=CrystalTears`, variant: true, referrerPolicy: "origin", progress: "anigato" },
  // Pagani frames ani.pm's own player page; the flag marks the player whose subtitle version we choose.
  pagani: { label: "Pagani", aniPM: true, variant: true, progress: "anipm" },
  // Retain the provider key for saved preferences and existing watch-party rooms.
  // The same Hennessey slot, served by a different embed. It takes the AniList id the rest of the app uses.
  hennessey: { label: "Hennessey", url: (id, ep, v) => `https://anime.playapi.cyou/embed?id=${id}&ep=${ep}&server=flixcloud&audio=${v === "dub" ? "dub" : "sub"}`, variant: true, progress: "playapi", sandbox: "allow-scripts allow-same-origin allow-presentation allow-fullscreen" },
  // Porsche serves the AniEmbed player (same protocol family McLaren used before AniLink).
  porsche: { label: "Porsche", porsche: true, url: (id, ep) => `https://plyr.animex.one/e/${id}/${ep}?autoplay=1`, variant: false, progress: "aniembed" },
  // TMDB-keyed embed. Its URL needs a TMDB lookup first, so it is resolved by FerrariFrame.
  ferrari: { label: "Ferrari", ferrari: true, variant: false, progress: "vidrift" },
};

// Every server stays selectable in Watch2Gether; McLaren, Porsche and Pagani implement synchronized playback.
const ROOM_PROVIDERS = PROVIDERS;

// Titles are localised by the language in effect: English and Russian keep the
// English name, Japanese prefers the native title.
let currentLanguage = "en";
export function setTitleLanguage(language) { currentLanguage = language; }
const titleOf = (a) => (typeof a?.title === "object"
  ? (localisedTitle(a, currentLanguage) || "Untitled anime")
  : (a?.title || "Untitled anime"));
const coverOf = (a) => a?.coverImage?.large || a?.images?.jpg?.large_image_url || WORLD;
// The featured spotlight can carry the series' own wordmark and a small keepsake from the show.
// Both are optional: without them the slide looks exactly as it did before.
const logoOf = (a) => a?.spotlight?.logo || "";
const keepsakeOf = (a) => a?.spotlight?.keepsake || "";
// A stable class name for each series' artwork styles.
const spotlightSizeClass = (a) => ({ 101: "air", 5680: "kon", 66: "azumanga", 180425: "rain", 16742: "watamote" })[a?.id] || "featured";
const clean = (s) => (s || "").replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&mdash;/g, "—").replace(/&nbsp;/g, " ");

function read(key, fallback) { try { const x = JSON.parse(localStorage.getItem(key)); return x ?? fallback; } catch { return fallback; } }
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
function preferenceObject(key, fallback) {
  const saved = read(key, null);
  return saved && typeof saved === "object" && !Array.isArray(saved) ? { ...fallback, ...saved } : { ...fallback };
}

function Thumb({ anime, className = "", banner = false }) {
  const t = useT();
  // Banner first (when asked for), then the sharpest cover, then the usual one, then the placeholder.
  // A banner that cannot load (for example a missing YouTube trailer still) falls back to the cover,
  // not straight to the placeholder — and every third-party address is followed by the same picture
  // served from this site, because a phone on Android 6 loads the page and then cannot reach the CDN
  // that holds it. A browser that can reach the CDN never asks for the hop.
  const sources = [];
  // An address this browser already watched refuse is not asked again: it would cost the same
  // round trip on every visit for a picture that is never coming.
  const take = (url) => {
    if (!url || sources.includes(url) || artMemory.refused(url)) return;
    sources.push(url);
    const hop = artProxy(url);
    if (hop && !sources.includes(hop) && !artMemory.refused(hop)) sources.push(hop);
  };
  if (banner) take(anime?.bannerImage);
  // Each address the card knows about, as a ladder: the sharper size, the one it was given, and the
  // size below that. A guess about a size that turns out not to exist is then followed by the one
  // that does, instead of by the placeholder.
  for (const known of [anime?.coverImage?.sharp, coverOf(anime)]) {
    for (const url of artLadder(known)) take(url);
  }
  take(WORLD);

  // The same picture is asked for twice before it is given up on. A hundred cards opening at once
  // is exactly the load that earns a 429 from a CDN, and a 429 is a moment, not a missing file.
  const signature = sources.join("|");
  const [step, setStep] = useState(0);
  const [retry, setRetry] = useState(0);
  // The address that actually arrived. Until one has, the picture stays transparent: the browser
  // draws its "missing picture" glyph for every attempt that fails, and two of those in a row is
  // the blink a card used to do before it settled on a picture that works.
  const [readyFor, setReadyFor] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setStep(0); setRetry(0); }, [signature]);

  const src = sources[Math.min(step, sources.length - 1)];
  return <img
    key={`${src}:${retry}`}
    className={className}
    src={src}
    alt={titleOf(anime)}
    loading="lazy"
    decoding="async"
    style={{ transition: "opacity .2s ease", opacity: readyFor === src ? 1 : 0 }}
    onLoad={() => { setReadyFor(src); artMemory.note(src, true); }}
    onError={() => {
      if (retry < 1) {
        setTimeout(() => { if (alive.current) setRetry((count) => count + 1); }, 700);
        return;
      }
      // Remember the refusal so the next card, and the next visit, start past it.
      artMemory.note(src, false);
      if (step + 1 < sources.length) { setStep(step + 1); setRetry(0); }
    }}
  />;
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
  const [musicVolume, setMusicVolume] = useState(() => Math.max(0, Math.min(100, Number(read("ct-music-volume", SOUND_DEFAULTS.musicVolume)) || 0)));

  useEffect(() => { localStorage.setItem("ct-music-enabled", JSON.stringify(musicEnabled)); }, [musicEnabled]);
  useEffect(() => { write("ct-music-volume", musicVolume); }, [musicVolume]);

  return (
    <Boundary>
      <BackgroundMusic enabled={musicEnabled} volume={musicVolume} />
      <AccessGate>
        <AeroApp musicEnabled={musicEnabled} setMusicEnabled={setMusicEnabled} musicVolume={musicVolume} setMusicVolume={setMusicVolume} />
      </AccessGate>
      <Analytics />
    </Boundary>
  );
}

// A player's own fullscreen (its iframe, or the player box) rotates the device. The watch page is two different
// trees (portrait and landscape), so following the rotation would remount the player and drop fullscreen.
// While a player is fullscreen the layout is held; it follows the orientation again when fullscreen ends.
// Theatre mode on phones uses fullscreen on the whole page, so it still follows the orientation.
function playerIsFullscreen() {
  const el = document.fullscreenElement || document.webkitFullscreenElement;
  return !!el && el !== document.documentElement;
}

function useLandscapeWatch() {
  const [landscape, setLandscape] = useState(() => typeof window.matchMedia !== "function" || window.matchMedia("(orientation: landscape)").matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(orientation: landscape)");
    const update = () => { if (!playerIsFullscreen()) setLandscape(media.matches); };
    update();
    media.addEventListener("change", update);
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    return () => {
      media.removeEventListener("change", update);
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("webkitfullscreenchange", update);
    };
  }, []);
  return landscape;
}

function AeroApp({ musicEnabled, setMusicEnabled, musicVolume, setMusicVolume }) {
  const landscapeWatch = useLandscapeWatch();
  const [initialNavigation] = useState(() => readNavigation(window.history.state, location.search));
  const [view, setView] = useState(initialNavigation.view);
  // Christmas decoration: off by default. It adds overlays only; the layout and styling are untouched.
  const [christmas, setChristmasOn] = useState(readChristmas);
  // String-light settings for the Christmas addon: colour, pattern, and ambience mode (anime player only).
  const [xmasLights, setXmasLightsState] = useState(readLights);
  const setXmasLights = (patch) => setXmasLightsState(setLights(patch));
  useEffect(() => { applyChristmas(christmas); }, [christmas]);
  // A player that goes fullscreen turns the phone to landscape, so its picture is not stretched.
  useEffect(() => bindPlayerOrientation(), []);
  // While the decoration is on, each page gets its own overlay mix, and every page change throws a burst of ribbons and confetti.
  useEffect(() => {
    if (!christmas) { unmountDecor(); return undefined; }
    let current = true;
    whenSettled(() => {
      if (!current || document.documentElement.dataset.siteTheme !== "christmas") return;
      mountDecor(view, xmasLights, xmasLights.ambience && view === "watch");
      burstDecor();
    });
    return () => { current = false; };
  }, [view, christmas, xmasLights]);
  const [returnView, setReturnView] = useState(initialNavigation.returnView);
  const [interfaceSounds, setInterfaceSounds] = useState(() => read("ct-interface-sounds", true));
  const [language, setLanguageState] = useState(() => readLanguage());
  const t = useMemo(() => translator(language), [language]);
  const [interfaceVolume, setInterfaceVolume] = useState(() => Math.max(0, Math.min(100, Number(read("ct-interface-volume", SOUND_DEFAULTS.interfaceVolume)) || 0)));
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (read("ct-reduced-motion", null) !== null) return read("ct-reduced-motion", false);
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [graphics, setGraphics] = useState(() => {
    const saved = read("ct-graphics-preferences", null);
    const legacyBubbles = read("ct-ambient-visuals", true);
    // A saved graphics profile always wins. Everyone else starts on High.
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return { ...GRAPHICS_DEFAULTS, ...saved };
    }
    return { ...GRAPHICS_DEFAULTS, ambientBubbles: legacyBubbles };
  });
  const [watchPreferences, setWatchPreferences] = useState(() => preferenceObject("ct-watch-preferences", WATCH_DEFAULTS));
  useEffect(() => { write("ct-interface-sounds", interfaceSounds); }, [interfaceSounds]);
  // The chosen language is remembered and stamped on <html lang> for the browser.
  const setLanguage = (value) => setLanguageState(writeLanguage(value));
  useEffect(() => { writeLanguage(language); setTitleLanguage(language); }, [language]);
  // Translate the whole rendered page — every screen, including the ones that do
  // not import a translator — and keep it translated as content streams in.
  useEffect(() => watchAndTranslate(t), [t]);
  useEffect(() => { write("ct-interface-volume", interfaceVolume); }, [interfaceVolume]);
  useEffect(() => { write("ct-reduced-motion", reducedMotion); }, [reducedMotion]);
  useEffect(() => {
    write("ct-graphics-preferences", graphics);
    write("ct-ambient-visuals", graphics.ambientBubbles);
  }, [graphics]);
  useEffect(() => { write("ct-watch-preferences", watchPreferences); }, [watchPreferences]);
  // Account settings sync. Local storage above saves every setting on this site address the
  // moment it changes. Signed in with AniList, the same bundle also lives on the account, so
  // a new browser or device starts from your settings instead of the defaults: pulled once
  // per visit (sign-in reloads the page, so that is enough), pushed debounced afterwards
  // and skipped while the bundle matches what the account already holds.
  const settingsSyncRef = useRef({ csrf: "", pulled: false, lastSynced: null });
  const settingsBundle = {
    graphics, watchPreferences, interfaceSounds, interfaceVolume, reducedMotion,
    language, christmas, xmasLights, musicEnabled, musicVolume,
  };
  const settingsBundleJson = JSON.stringify(settingsBundle);
  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const me = await apiJson("/api/auth/me");
        if (cancel || !me?.user) return;
        settingsSyncRef.current.csrf = me.csrf || "";
        const data = await apiJson("/api/settings");
        if (cancel) return;
        const bundle = data?.settings;
        settingsSyncRef.current.pulled = true;
        settingsSyncRef.current.lastSynced = bundle && typeof bundle === "object" ? JSON.stringify(bundle) : null;
        if (!bundle || typeof bundle !== "object") return;
        if (bundle.graphics && typeof bundle.graphics === "object") setGraphics({ ...GRAPHICS_DEFAULTS, ...bundle.graphics });
        if (bundle.watchPreferences && typeof bundle.watchPreferences === "object") setWatchPreferences({ ...WATCH_DEFAULTS, ...bundle.watchPreferences });
        if (typeof bundle.interfaceSounds === "boolean") setInterfaceSounds(bundle.interfaceSounds);
        if (Number.isFinite(Number(bundle.interfaceVolume))) setInterfaceVolume(Math.max(0, Math.min(100, Number(bundle.interfaceVolume))));
        if (typeof bundle.reducedMotion === "boolean") setReducedMotion(bundle.reducedMotion);
        if (typeof bundle.language === "string" && bundle.language) setLanguage(bundle.language);
        if (typeof bundle.christmas === "boolean") setChristmasOn(setChristmas(bundle.christmas));
        if (bundle.xmasLights && typeof bundle.xmasLights === "object") setXmasLightsState(setLights(bundle.xmasLights));
        if (typeof bundle.musicEnabled === "boolean") setMusicEnabled(bundle.musicEnabled);
        if (Number.isFinite(Number(bundle.musicVolume))) setMusicVolume(Math.max(0, Math.min(100, Number(bundle.musicVolume))));
      } catch {
        // Signed out, offline, or the session expired: the local settings simply stay.
      }
    })();
    return () => { cancel = true; };
  }, []);
  useEffect(() => {
    const sync = settingsSyncRef.current;
    if (!sync.pulled || !sync.csrf || sync.lastSynced === settingsBundleJson) return;
    const timer = setTimeout(async () => {
      try {
        await apiJson("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": settingsSyncRef.current.csrf },
          body: JSON.stringify({ settings: settingsBundle }),
        });
        settingsSyncRef.current.lastSynced = settingsBundleJson;
      } catch {
        // The local copy is already saved; the next change retries the account copy.
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [settingsBundleJson]);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("ct-motion-reduced", reducedMotion);
    root.classList.toggle("ct-graphics-no-waves", !graphics.backgroundWaves);
    root.classList.toggle("ct-graphics-no-glass", !graphics.glassPanels);
    root.classList.toggle("ct-graphics-no-reflections", !graphics.reflections);
    root.classList.toggle("ct-graphics-no-shadows", !graphics.softShadows);
    root.classList.toggle("ct-graphics-no-glow", !graphics.glowEffects);
    root.classList.toggle("ct-graphics-no-transitions", !graphics.pageTransitions);
    // Speed: the sidebar can use a ready-blurred copy of the wallpaper (see App.css) while the look is unchanged by
    // the visitor's own settings. A dimmed backdrop or a light blur still needs the live effect.
    root.classList.toggle("ct-frosted-still", graphics.glassPanels && graphics.backgroundBrightness === 100 && graphics.glassBlur >= 10);
    root.classList.toggle("ct-graphics-low", graphics.preset === "low");
    root.classList.toggle("ct-artwork-soft", graphics.artworkQuality === "soft");
    root.classList.toggle("ct-artwork-balanced", graphics.artworkQuality === "balanced");
    root.classList.toggle("ct-girl-silhouette", graphics.silhouetteArt === true);
    root.classList.toggle("ct-menu-no-art", graphics.menuArt === false);
    root.style.setProperty("--ct-background-brightness", `${graphics.backgroundBrightness}%`);
    setEyeShade({ enabled: graphics.eyeProtection === true, strength: graphics.eyeProtectionStrength });
    root.style.setProperty("--ct-glass-blur", `${graphics.glassBlur}px`);
    root.style.setProperty("--ct-glow-strength", `${graphics.glowIntensity / 100}`);
    root.style.setProperty("--ct-interface-scale", `${(graphics.interfaceScale || 100) / 100}`);
    root.dataset.ctDensity = graphics.layoutDensity || "comfortable";
    return () => {
      ["ct-motion-reduced","ct-graphics-no-waves","ct-graphics-no-glass","ct-graphics-no-reflections","ct-graphics-no-shadows","ct-graphics-no-glow","ct-graphics-no-transitions","ct-frosted-still","ct-graphics-low","ct-artwork-soft","ct-artwork-balanced","ct-girl-silhouette","ct-menu-no-art"].forEach((name) => root.classList.remove(name));
      ["--ct-background-brightness","--ct-glass-blur","--ct-glow-strength","--ct-interface-scale"].forEach((name) => root.style.removeProperty(name));
      delete root.dataset.ctDensity;
    };
  }, [reducedMotion, graphics]);
  const [titleSyncLaunchId, setTitleSyncLaunchId] = useState(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("anime") || "";
    return params.get("openSync") === "1" && /^\d+$/.test(id) ? id : "";
  });
  const [titleSyncLaunchProvider] = useState(() => new URLSearchParams(location.search).get("syncProvider") === "mal" ? "mal" : "anilist");
  const [titleSyncLaunchNotice, setTitleSyncLaunchNotice] = useState(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get("malAuth");
    const step = params.get("malAuthStep");
    return result === "failed" && step === "token" ? "MAL token exchange failed. Check server logs."
      : result === "failed" && step === "profile" ? "MAL profile check failed. Check server logs."
        : result === "failed" ? "MyAnimeList sign-in did not complete. Check server logs."
          : result === "cancelled" ? "MyAnimeList sign-in was cancelled."
            : "";
  });
  
  useEffect(() => { announceScene(view); }, [view]);
  // The sound room is a full-screen page: the site behind it must not scroll under it.
  useEffect(() => {
    if (view !== "music" && view !== "visual-novels" && view !== "settings") return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [view]);

  // The room's audio belongs to the room. Leaving it — by the close button, by opening an anime from
  // the plate, by any route at all — fades that audio to nothing over five seconds and then stops
  // it. The site's own music is held silent for those five seconds and comes back afterwards from
  // wherever it had got to, so the two are never heard over each other.
  const inRoom = useRef(false);
  // Opening the anime from the player is not the same as leaving the music: the room's audio keeps
  // playing while you look through the results, and only fades once you actually pick a title.
  const carryRoomAudio = useRef(false);
  const carryingRoomAudio = useRef(false);
  useEffect(() => {
    if (view === "music") {
      inRoom.current = true;
      carryRoomAudio.current = false;
      carryingRoomAudio.current = false;
      cancelRoomFade();
      holdSiteMusic(true);
      return;
    }
    if (inRoom.current) {
      inRoom.current = false;
      if (carryRoomAudio.current) {
        carryRoomAudio.current = false;
        carryingRoomAudio.current = true;
        return;
      }
      fadeOutRoom({ onDone: () => holdSiteMusic(false) });
      return;
    }
    // The music is still going from the room: it ends the moment a title is opened, or the moment
    // you wander anywhere that is not the results you came for.
    if (carryingRoomAudio.current && view !== "search") {
      carryingRoomAudio.current = false;
      fadeOutRoom({ onDone: () => holdSiteMusic(false) });
    }
  }, [view]);
  
  const account = useAnimeAccount();
  const accountProviderKey = account.auth.user?.provider || "anilist";
  const accountProvider = accountProviderName(accountProviderKey);
  // One sign-in everywhere. The OAuth sessions (Settings buttons, the list editor) and the
  // device profile (Profile screen) used to be separate systems, so signing in on one side
  // still showed "not connected" on the other and the editor asked all over again. On load,
  // any live OAuth session links the device profile to that account — without overwriting a
  // different saved profile unless this visit just came back from that provider's sign-in —
  // and both sessions go to Settings so its panel tells the truth.
  const [oauthSessions, setOauthSessions] = useState({ anilist: null, mal: null });
  useEffect(() => {
    let cancel = false;
    (async () => {
      const found = { anilist: null, mal: null };
      try { const me = await apiJson("/api/auth/me"); if (me?.user) found.anilist = me.user; } catch {}
      try { const mal = await apiJson("/api/mal-auth/me"); if (mal?.user) found.mal = mal.user; } catch {}
      if (cancel) return;
      if (found.anilist || found.mal) setOauthSessions(found);
      const params = new URLSearchParams(window.location.search);
      const justSignedIn = params.get("auth") === "success" || /success/.test(params.get("malAuth") || "");
      const saved = readSavedAccount(localStorage);
      const mayLink = (provider) => !saved || saved.provider === provider || justSignedIn;
      const link = (provider, username) => {
        if (typeof username !== "string" || !username.trim()) return false;
        if (saved?.provider === provider && saved?.username?.toLowerCase() === username.trim().toLowerCase()) return false;
        saveSavedAccount(localStorage, provider, username.trim());
        return true;
      };
      let linked = false;
      if (found.anilist && mayLink("anilist")) linked = link("anilist", found.anilist.name) || linked;
      if (!linked && found.mal && mayLink("mal")) linked = link("mal", found.mal.name || found.mal.username) || linked;
      if (linked) account.refresh?.();
    })();
    return () => { cancel = true; };
    // Once per visit, deliberately: sign-in returns reload the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [section, setSection] = useState(initialNavigation.section);
  const [discoverSearch, setDiscoverSearch] = useState(initialNavigation.discoverSearch);
  const [genre, setGenre] = useState(initialNavigation.genre);
  const [menu, setMenu] = useState(false);
  // The mobile menu marks <html> so the ambience dim steps aside while the menu is open.
  useEffect(() => { document.documentElement.classList.toggle("xmas-menu-open", menu); }, [menu]);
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

  const [allEntries, setWatchlist] = useState(() => {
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
  const sproutCache = useRef(null);
  const [search, setSearch] = useState(initialNavigation.search);
  const [query, setQuery] = useState(initialNavigation.query);
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selected, setSelected] = useState(initialNavigation.selected);
  const [episode, setEpisode] = useState(initialNavigation.episode);
  const [variant, setVariant] = useState(initialNavigation.variant);
  const [provider, setProvider] = useState(PROVIDERS[initialNavigation.provider] ? initialNavigation.provider : "mclaren");
  const [tribute, setTribute] = useState(false);
  const [partySeed, setPartySeed] = useState(null);
  const [notice, setNotice] = useState("");
  // ?vndiag=1: what this browser can and cannot do, for the phones nobody here can look at.
  // set when the deployed bundle is not the one this page is running: an old phone will happily
  // keep last week's JavaScript, and then every fix looks like it did nothing
  const [staleBuild, setStaleBuild] = useState(false);
  const [vndiag, setVndiag] = useState(() => {
    try {
      return new URLSearchParams(location.search).has("vndiag");
    } catch {
      return false;
    }
  });
  
  useEffect(() => { const h = (e) => setNotice(e.detail); window.addEventListener("ct-catalogue-notice", h); return () => window.removeEventListener("ct-catalogue-notice", h); }, []);
  // The owner hears about "request to add" wherever they are on the site, not only when the
  // Visual Novels sheet happens to be open: one poller for the whole app, shared with its bell.
  useEffect(() => startRequestWatch(), []);
  // Records pushes, replaces and pops for ?vndiag=1, so a Back problem can be read instead of
  // guessed at.
  useEffect(() => installHistoryTrace(), []);
  useEffect(() => installBuildCheck({ onChange: setStaleBuild }), []);
  
  const manualList = useMemo(() => Object.fromEntries(Object.entries(allEntries).filter(([, item]) => inMyList(item))), [allEntries]);
  const allSaved = useMemo(() => Object.entries(allEntries).map(([id, item]) => {
    const parsedTitle = typeof item?.title === "string" ? { english: item.title } : item?.title || { english: typeof item === "string" ? item : "Saved anime" };
    // The address as it was stored: the sharper size is derived where it is drawn, so a size that
    // turns out not to exist can fall back to the one we actually had.
    const cover = item?.cover || item?.coverImage?.large || "";
    // The title page reads MyAnimeList by `id`, so an entry remembered by AniList id is handed over
    // under its MAL id instead — the AniList id stays beside it for everything keyed the other way.
    const idMal = Number(item?.idMal) || (item?.isImported ? Number(id) : getMalId(item?.idAniList) || 0) || 0;
    return {
      ...(typeof item === "string" ? { title: parsedTitle } : item),
      id: idMal || Number(id),
      idMal: idMal || Number(item?.idMal) || 0,
      idAniList: Number(item?.idAniList) || 0,
      title: parsedTitle,
      coverImage: { sharp: sharpenArt(cover), large: cover },
      bannerImage: item?.bannerImage || cover,
      importManaged: item?.isImported === true
    };
  }), [allEntries]);
  const saved = useMemo(() => allSaved.filter((item) => inMyList(item)), [allSaved]);
  
  // The heart on a card asks "is this saved?", and a card can be numbered either way too. One index
  // keyed by every number an entry is known by means a title imported from MyAnimeList shows as saved
  // on an AniList shelf, and one saved from AniList shows as saved everywhere as well.
  const savedIndex = useMemo(() => {
    const index = {};
    for (const [key, item] of Object.entries(manualList)) {
      index[key] = item;
      if (item?.idMal) index[item.idMal] = item;
      if (item?.idAniList) index[item.idAniList] = item;
    }
    return index;
  }, [manualList]);

  useEffect(() => write("watchlist", allEntries), [allEntries]);
  useEffect(() => write("ct-aero-history", history), [history]);
  useEffect(() => write("ct-anilist-sync-enabled", syncEnabled), [syncEnabled]);
  // A card with no picture at all — an import that came back without one, or a save made from a card
  // that had none — is filled in once and written back to the entry so it never has to be asked for
  // again. Anything already holding an address is left alone.
  //
  // The same pass records which catalogue the entry's number belongs to, because a title saved from
  // an AniList shelf is keyed by its AniList id, and the title page reads MyAnimeList: without this
  // the list opened a different show. Two lookups in one request — `byMal` for the entries keyed by
  // MyAnimeList id (everything imported) and `byId` for the ones keyed by AniList id (a title saved
  // from Discover, For You or the editor's shelf).
  const artRepaired = useRef(new Set());
  useEffect(() => {
    const missing = Object.entries(allEntries)
      .filter(([id, item]) => item && (!/^https?:/i.test(String(item.cover || "")) || !Number(item.idMal)) && !artRepaired.current.has(String(id)))
      .slice(0, 24);
    if (!missing.length) return undefined;
    const ids = missing.map(([id]) => Number(id)).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (!ids.length) return undefined;
    for (const [id] of missing) artRepaired.current.add(String(id));
    let cancel = false;
    apiJson("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
      body: JSON.stringify({
        query:
          "query ($ids: [Int]) {" +
          " byMal: Page(page: 1, perPage: 50) { media(idMal_in: $ids, type: ANIME) { id idMal coverImage { extraLarge large medium } bannerImage } }" +
          " byId: Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME) { id idMal coverImage { extraLarge large medium } bannerImage } }" +
          " }",
        variables: { ids },
      }),
      timeout: 30000,
    })
      .then((answer) => {
        if (cancel) return;
        const pairs = [
          ...(answer?.data?.byMal?.media || []).map((media) => [String(media?.idMal || ""), media, "mal"]),
          ...(answer?.data?.byId?.media || []).map((media) => [String(media?.id || ""), media, "id"]),
        ];
        if (!pairs.length) {
          for (const [id] of missing) artRepaired.current.delete(String(id));
          return;
        }
        setWatchlist((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const [key, media, source] of pairs) {
            const entry = next[key];
            if (!key || !entry) continue;
            // An entry already known to be MyAnimeList-keyed must not be read through the AniList
            // lookup: the two catalogues share numbers, and they do not share titles.
            if (source === "id" && Number(entry.idMal)) continue;
            const cover = media?.coverImage?.extraLarge || media?.coverImage?.large || media?.coverImage?.medium || "";
            const patch = {};
            if (cover && !/^https?:/i.test(String(entry.cover || ""))) {
              patch.cover = cover;
              patch.bannerImage = entry.bannerImage || media.bannerImage || cover;
            }
            if (!Number(entry.idMal) && Number(media?.idMal)) patch.idMal = Number(media.idMal);
            if (!Number(entry.idAniList) && Number(media?.id)) patch.idAniList = Number(media.id);
            if (!Object.keys(patch).length) continue;
            next[key] = { ...entry, ...patch };
            changed = true;
          }
          return changed ? next : prev;
        });
      })
      .catch(() => { for (const [id] of missing) artRepaired.current.delete(String(id)); });
    return () => { cancel = true; };
  }, [allEntries]);

  // A successful profile refresh updates and adds qualifying imports. Never
  // interpret a loading, private or failed response as an empty library.
  useEffect(() => {
    if (!syncEnabled || !account.auth.user || account.listLoading || account.listError || !account.listUpdated) return;
    setWatchlist(prev => reconcileProfileImports(prev, account.entries, accountProviderKey).list);
  }, [account.entries, account.auth.user, account.listLoading, account.listError, account.listUpdated, syncEnabled, accountProviderKey]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 3200); return () => clearTimeout(t); }, [notice]);

  // Every title the connected profile already lists, whatever its status — watching, completed,
  // planning, paused, dropped, rewatching. For You is only for titles that are nowhere on that
  // list. Both catalogues' numbers are collected, because AniList and MyAnimeList number the same
  // show differently and a suggestion must not come back through the other catalogue's door; the
  // normalised titles catch the rest.
  const profile = useMemo(() => profileExclusion(account.entries), [account.entries]);
  const sproutProfileFingerprint = useMemo(() => sproutListFingerprint(account.entries, {}), [account.entries]);
  const sproutShuffleFingerprint = useMemo(() => sproutListFingerprint(account.entries, allEntries), [account.entries, allEntries]);

  const handleSyncToggle = () => {
    if (!syncEnabled) {
      if (!account?.auth?.user) {
        setNotice("Please connect your AniList or MyAnimeList profile in the Profile tab first.");
        return;
      }
      if (account.listLoading || account.listError || !account.listUpdated) {
        setNotice(`Your ${accountProvider} list is not ready. Try refreshing your profile.`);
        return;
      }
      const result = reconcileProfileImports(allEntries, account.entries, accountProviderKey, { restoreExcluded: true });
      setWatchlist(result.list);
      setSyncEnabled(true);
      const skippedNote = [
        result.skippedNoMal ? `${result.skippedNoMal} without a MAL id were skipped` : '',
        result.skippedConflict ? `${result.skippedConflict} with conflicting local IDs were skipped` : '',
      ].filter(Boolean).join('; ');
      setNotice(`${result.count ? `Imported ${result.count} titles rated 7-10 from ${accountProvider}.` : `No new titles rated 7-10 to import from ${accountProvider}.`}${skippedNote ? ` ${skippedNote}.` : ''}`);
    } else {
      const result = removeProfileImports(allEntries, account.auth.user ? accountProviderKey : null);
      setWatchlist(result.list);
      setSyncEnabled(false);
      if (result.count) setNotice(`Removed ${result.count} imported titles from your list.`);
    }
  };

  const clearWatchlist = () => {
    if (window.confirm("Are you sure you want to remove ALL anime from your list? This cannot be undone.")) {
      setWatchlist((prev) => Object.fromEntries(Object.entries(prev)
        .filter(([, item]) => item?.status)
        .map(([key, item]) => [key, { ...item, manualAdded: false, isImported: false, myListExcluded: true }])));
      setSyncEnabled(false);
      setNotice("Your entire list has been cleared.");
    }
  };
  
    // 🟢 UPDATED: Better error reporting
  useEffect(() => {
    let cancel = false;
    setCatalogLoading(true);
    setCatalogError("");
    
    const parentalMax = watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null;
    const loadCatalogue = async () => {
      try {
        // With parental controls on, each shelf fetches respectively by rating band
        // (Popular by score, the season shelves by popularity) so it stays full of
        // titles at or below the chosen maximum; off, these are the plain fetches.
        const results = await Promise.allSettled([
          fetchRatedShelf((rating) => rating ? `top/anime?rating=${rating}&limit=18` : "top/anime?limit=18", parentalMax, { sortBy: "score", limit: 18 }),
          fetchJikan("top/anime?filter=airing&limit=12").then((r) => (r?.data || []).map(mapJikanAnime).filter(Boolean)),
          fetchRatedShelf((rating) => rating ? `anime?status=upcoming&order_by=members&sort=desc&rating=${rating}&limit=18` : "seasons/upcoming?limit=18", parentalMax, { sortBy: "popularity", limit: 18 }),
          fetchRatedShelf((rating) => rating ? `anime?status=airing&order_by=members&sort=desc&rating=${rating}&limit=18` : "seasons/now?limit=18", parentalMax, { sortBy: "popularity", limit: 18 }),
        ]);

        if (cancel) return;

        const shelfItems = results.map((res) => res.status === 'fulfilled' ? res.value : []);
        // No donghua or adult titles on any shelf — AniList knows each MAL id's country and
        // adult flag, Jikan does not say. The curated spotlight goes through the same check.
        const kept = new Set(await excludeDonghuaAndHentai([...shelfItems.flat(), ...featured], undefined, parentalMax));
        if (cancel) return;
        const shelfLimits = [18, 12, 18, 18];
        const [popular, trending, upcoming, season] = shelfItems.map((items, i) => items.filter((item) => kept.has(item)).slice(0, shelfLimits[i]));
        const spotlight = featured.filter((item) => kept.has(item));

        setCatalog({
          popular,
          trending,
          upcoming,
          season,
          spotlight
        });

        // 🟢 Check if any request failed and show the REAL error
        const failedResult = results.find(r => r.status === 'rejected');
        if (failedResult) {
          const errorMsg = failedResult.reason?.message || String(failedResult.reason);
          setCatalogError(`Error loading anime: ${errorMsg}`);
        }
      } catch (e) {
        if (!cancel) setCatalogError(e.message);
      } finally {
        if (!cancel) setCatalogLoading(false);
      }
    };

    loadCatalogue();
    return () => { cancel = true; };
  }, [reload, watchPreferences.parentalEnabled, watchPreferences.parentalMax]);
  
  // Keep Sprout's candidates, but give the shelf a deterministic new order each day
  // or when the connected profile / locally saved titles change.
  const guestForYouSeen = useRef(null);
  const [recRetry, setRecRetry] = useState(0);
  const [recommendationDay, setRecommendationDay] = useState(() => dayNumber());
  useEffect(() => {
    const refreshDay = () => setRecommendationDay(dayNumber());
    const timer = window.setInterval(refreshDay, 60000);
    window.addEventListener("focus", refreshDay);
    document.addEventListener("visibilitychange", refreshDay);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refreshDay); document.removeEventListener("visibilitychange", refreshDay); };
  }, []);
  const listStillLoading = account.listLoading && !account.listUpdated;
  useEffect(() => {
    let cancelled = false;
    if (listStillLoading || account.auth.loading) {
      setRecommendations([]); setRecLoading(true); setRecError("");
      return undefined;
    }
    const user = account.auth.user;
    if (!user) {
      sproutCache.current = null;
      const myList = canonicalSavedList(manualList, getMalId);
      const ids = Object.keys(myList);
      const recent = guestForYouSeen.current ? ids.filter(id => !guestForYouSeen.current.has(id)) : [];
      guestForYouSeen.current = new Set(ids);
      const fingerprint = listFingerprint(manualList);
      const seeds = forYouSeeds(myList, Infinity, { recent, random: dailyRandom(shelfSeed(recommendationDay, fingerprint)) });
      setRecError("");
      if (!seeds.length) { setRecommendations([]); setRecLoading(false); return undefined; }
      setRecLoading(true); setRecommendations([]);
      const weights = new Map(ids.map(id => {
        const item = myList[id];
        if (!item?.isImported) return [Number(id), 1];
        const score = Math.min(10, Math.max(7, Number(item.importedScore) || 7));
        return [Number(id), 0.4 + 0.55 * ((score - 7) / 3)];
      }));
      // Also exclude tracked titles that are not favorites; local profile data remains local.
      const excluded = new Set(Object.keys(canonicalSavedList(allEntries, getMalId)));
      const titles = new Set(Object.values(allEntries).flatMap(item => [typeof item === "string" ? item : typeof item?.title === "string" ? item.title : item?.title?.english, item?.title?.romaji]).map(titleKey).filter(Boolean));
      loadForYou(seeds, excluded, {
        anilistBatch: batch => apiJson("/api/anilist", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
          body: JSON.stringify({ query: forYouBatchQuery(batch) }), timeout: 60000,
        }),
        taste: batch => apiJson("/api/anilist", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
          body: JSON.stringify({ query: tasteBatchQuery(batch) }), timeout: 60000,
        }),
        byGenre: (genres, tags) => apiJson("/api/anilist", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
          body: JSON.stringify({ query: genreDiscoveryQuery(genres, 50, tags) }), timeout: 60000,
        }),
        tenrai: id => fetchJikan(`anime/${id}/recommendations`),
        cache: guestRecommendationCache,
      }, 24, dailyRandom(shelfSeed(recommendationDay, fingerprint)), {
        weights, titles, tasteCache: guestTasteCache, cancelled: () => cancelled,
      }).then(result => {
        if (!cancelled) { setRecommendations(result.cards); setRecError(result.error); }
      }).catch(() => {
        if (!cancelled) setRecError("Recommendations are unavailable right now. Please try again.");
      }).finally(() => { if (!cancelled) setRecLoading(false); });
      return () => { cancelled = true; };
    }
    const username = user.sourceName || user.name || "";
    if (!username || !["mal", "anilist"].includes(user.provider)) {
      setRecommendations([]); setRecLoading(false); setRecError("Recommendations are unavailable right now. Please try again."); sproutCache.current = null;
      return undefined;
    }
    setRecLoading(true); setRecError(""); setRecommendations([]);
    const run = async () => {
      try {
        // Only a public username and provider are sent; no local notes or credentials.
        const key = `${user.provider}:${username}:${sproutProfileFingerprint}:${recRetry}`;
        let cached = sproutCache.current;
        if (!cached || cached.key !== key || cached.expires <= Date.now()) {
          const promise = apiJson("/api/sprout-recommendations", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, provider: user.provider }), timeout: 24000,
          });
          cached = { key, promise, expires: Date.now() + 15 * 60 * 1000 };
          sproutCache.current = cached;
        }
        let payload;
        try { payload = await cached.promise; }
        catch (error) { if (sproutCache.current === cached) sproutCache.current = null; throw error; }
        if (cancelled) return;
        const excludedMal = new Set([...Object.keys(canonicalSavedList(allEntries, getMalId)), ...account.entries.map(row => String(row?.media?.idMal || "")).filter(Boolean)]);
        const excludedTitles = new Set([...profile.titles, ...Object.values(allEntries).flatMap(item => [typeof item === "string" ? item : typeof item?.title === "string" ? item.title : item?.title?.english, item?.title?.romaji]).map(titleKey).filter(Boolean)]);
        const cards = mapSproutRecommendations(payload, { excludedMal, excludedTitles, limit: 50 });
        setRecommendations(shuffled(cards, dailyRandom(shelfSeed(recommendationDay, sproutShuffleFingerprint))).slice(0, 24));
        if (!cards.length) setRecError("No new titles are available for this profile right now.");
      } catch {
        if (!cancelled) setRecError("Recommendations are unavailable right now. Please try again.");
      } finally { if (!cancelled) setRecLoading(false); }
    };
    run();
    return () => { cancelled = true; };
  }, [listStillLoading, account.auth.loading, account.auth.user?.provider, account.auth.user?.sourceName, account.auth.user?.name, account.entries, profile.titles, allEntries, manualList, sproutProfileFingerprint, sproutShuffleFingerprint, recommendationDay, recRetry]);

  useEffect(() => {
    if (!query) { setSearchResults([]); return; }
    let cancel = false;
    setSearchLoading(true);
    const parentalMax = watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null;
    setSearchError("");
    fetchJikan(`anime?q=${encodeURIComponent(query)}&limit=25`)
      .then(async (d) => {
        const items = await excludeDonghuaAndHentai(d.data.map(mapJikanAnime).filter(Boolean), undefined, parentalMax);
        if (!cancel) setSearchResults(items);
      })
      .catch((e) => { if (!cancel) setSearchError(e.message); })
      .finally(() => { if (!cancel) setSearchLoading(false); });
    return () => { cancel = true; };
  }, [query, watchPreferences.parentalEnabled, watchPreferences.parentalMax]);
  
  const heroes = catalog.spotlight;
  
  function nav(next, label) {
    if (next !== "together" && location.search) window.history.replaceState(window.history.state, "", location.pathname);
    if (next !== "together") setPartySeed(null);
    setView(next);
    if (next === "discover") setDiscoverSearch(!label);
    if (label) setSection(label);
    setMenu(false);
    document.querySelector(".workspace")?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({ top: 0, behavior: scrollBehaviour() });
  }
  
  // Browser history for the in-app screens. Each screen is a history entry whose state holds
  // what is needed to show it again, so the phone's Back button moves between screens instead of
  // leaving the site. The URL does not change, so Watch Together's ?room= link is unaffected.
  const navKey = [view, section, discoverSearch, genre, returnView, selected ? String(selected.id) : ""].join("|");
  const historyMounted = useRef(false);
  // Set while a popstate is being applied: the state change it causes is the entry we are
  // already on, so it must be described, never pushed.
  const restoring = useRef(false);
  useEffect(() => {
    const snap = { view, section, discoverSearch, genre, returnView, selected: selected || null, episode, variant, provider, search, query };
    // Visual Novels is one screen with its own two views (the sheet and a title page). Its
    // marker has to be written by whoever creates the entry, or it lands on the entry underneath
    // - which is why Back used to step out of the section instead of back to the sheet.
    const vn = view === "visual-novels" ? window.history.state?.vn || "sheet" : undefined;
    try {
      // First run (page load): describe the current entry without adding one.
      if (!historyMounted.current) {
        historyMounted.current = true;
        window.history.replaceState({ ...(window.history.state || {}), ctNav: snap, ...(vn ? { vn } : {}) }, "");
        return;
      }
      if (restoring.current) {
        window.history.replaceState({ ...window.history.state, ctNav: snap, ...(vn ? { vn } : {}) }, "");
        return;
      }
      const cur = window.history.state && window.history.state.ctNav;
      const same = cur && cur.view === view && cur.section === section &&
        cur.discoverSearch === discoverSearch && cur.genre === genre &&
        cur.returnView === returnView &&
        String(cur.selected ? cur.selected.id : "") === (selected ? String(selected.id) : "");
      // The section's own entry must never be replaced while a title page is open over it.
      if (same && (vn ? window.history.state?.vn === vn : true)) {
        window.history.replaceState({ ...window.history.state, ctNav: snap }, "");
        return;
      }
      if (same) {
        window.history.replaceState({ ...window.history.state, ctNav: snap, ...(vn ? { vn } : {}) }, "");
        return;
      }
      // Going back to an entry restores its state, so only a real change adds an entry. A new
      // Visual Novels entry always starts at the sheet, whatever was open on the entry below.
      const entry = view === "visual-novels" ? { ctNav: snap, vn: "sheet" } : { ctNav: snap };
      if (cur) window.history.pushState(entry, "");
      else window.history.replaceState(entry, "");
    } catch {
      // History unavailable or state too large: the site still works, Back just leaves it.
    }
  }, [navKey, episode, variant, provider, search, query]);

  useEffect(() => {
    const onPop = (e) => {
      if (!e.state?.ctNav) return;
      const s = readNavigation(e.state);
      restoring.current = true;
      window.setTimeout(() => {
        restoring.current = false;
      }, 0);
      setView(s.view);
      setSection(s.section);
      setDiscoverSearch(s.discoverSearch);
      setGenre(s.genre);
      setReturnView(s.returnView);
      setSelected(s.selected || null);
      setEpisode(s.episode);
      setVariant(s.variant);
      setProvider(PROVIDERS[s.provider] ? s.provider : "mclaren");
      setSearch(s.search);
      setQuery(s.query);
      setMenu(false);
      if (s.view !== "together") setPartySeed(null);
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Shared link (/share/anime/:id sends people to /?anime=:id): open that title once the app is
  // shown, which is after the site password if it is asked. The parameter is then removed from the
  // URL, keeping the history state so Back still works.
  useEffect(() => {
    const malId = new URLSearchParams(location.search).get("anime");
    if (!malId || !/^\d+$/.test(malId)) return;
    window.history.replaceState(window.history.state, "", location.pathname);
    let cancel = false;
    fetchJikan(`anime/${malId}/full`)
      .then((d) => {
        const mapped = mapJikanAnime(d.data);
        if (mapped && !cancel) openTitle(mapped);
      })
      .catch(() => {});
    return () => { cancel = true; };
  }, []);

  function toggleSave(anime) {
    setWatchlist((prev) => {
      const identity = localWatchlistKey(prev, anime);
      const existing = prev[identity.key];
      const nextEntry = toggleMyListEntry(existing, {
        title: titleOf(anime),
        cover: existing?.cover || coverOf(anime),
        format: anime.format || existing?.format || "",
        seasonYear: anime.seasonYear || existing?.seasonYear || "",
        bannerImage: anime.bannerImage || existing?.bannerImage || "",
        idMal: identity.idMal || existing?.idMal || null,
        idAniList: identity.idAniList || existing?.idAniList || null,
      });
      if (nextEntry) return { ...prev, [identity.key]: nextEntry };
      const next = { ...prev };
      delete next[identity.key];
      return next;
    });
  }

  function localWatchlistKey(list, anime) {
    const idMal = Number(anime?.idMal) || getMalId(anime?.idAniList) || (anime?.idAniList ? 0 : Number(anime?.id) || 0);
    const idAniList = Number(anime?.idAniList) || getAniListId(idMal || anime?.id) || 0;
    // Match savedIndex's last-write behavior if an older import left duplicate catalogue keys.
    const entry = Object.entries(list).reduce((found, candidate) => {
      const [key, item] = candidate;
      const matches = matchesTrackingIdentity(key, item, idMal, idAniList);
      return matches ? candidate : found;
    }, null);
    return {
      key: entry?.[0] || String(idMal || idAniList || anime?.id || ""),
      idMal,
      idAniList,
      found: Boolean(entry),
    };
  }

  // Tracking stays in the profile. Only manual favourites and scores of 7–10 enter My List.
  function saveLocalListEntry(anime, entryForm, { historyUpdatedAt = 0, unknownFields = [], statusSource = "", progressSource = "", scoreSource = "", repeatSource = "" } = {}) {
    setWatchlist((prev) => {
      const { key, idMal, idAniList } = localWatchlistKey(prev, anime);
      if (!key) return prev;
      const existing = prev[key] || {};
      return {
        ...prev,
        [key]: saveProfileTracking(prev[key], {
          title: titleOf(anime),
          cover: existing.cover || coverOf(anime),
          format: anime.format || existing.format || "",
          seasonYear: anime.seasonYear || existing.seasonYear || "",
          bannerImage: anime.bannerImage || existing.bannerImage || "",
          episodes: anime.episodes || existing.episodes || null,
          idMal: idMal || Number(existing.idMal) || null,
          idAniList: idAniList || Number(existing.idAniList) || null,
          unknownFields,
          statusSource,
          progressSource,
          scoreSource,
          repeatSource,
        }, entryForm, historyUpdatedAt),
      };
    });
  }

  function removeLocalListEntry(anime) {
    setWatchlist((prev) => {
      const { key, idMal, idAniList } = localWatchlistKey(prev, anime);
      const next = { ...prev };
      for (const [candidate, item] of Object.entries(prev)) {
        const matches = candidate === key ||
          (idMal > 0 && (candidate === String(idMal) || Number(item?.idMal) === idMal)) ||
          (idAniList > 0 && (candidate === String(idAniList) || Number(item?.idAniList) === idAniList));
        if (matches) {
          const remainder = removeLocalTracking(item);
          if (remainder) next[candidate] = remainder;
          else delete next[candidate];
        }
      }
      return next;
    });
  }
  
  function record(anime, ep, v = variant) {
    const playerId = anime.idAniList || getAniListId(anime.id) || anime.id;
    const recordedVariant = provider === "porsche" && !SPECIAL[playerId] ? "sub" : v;
    setHistory((prev) => [{ id: anime.id, idAniList: anime.idAniList, title: anime.title, coverImage: anime.coverImage || { large: coverOf(anime) }, bannerImage: anime.bannerImage, episode: ep, variant: recordedVariant, updatedAt: Date.now(), episodes: anime.episodes, format: anime.format, seasonYear: anime.seasonYear }, ...prev.filter((x) => String(x.id) !== String(anime.id))].slice(0, 30));
  }
  
  function openTitle(anime, ep = 1, v = watchPreferences.defaultVariant === "dub" ? "dub" : "sub") {
    if (view !== "title") setReturnView(view);
    const aniListId = anime.idAniList || getAniListId(anime.idMal || anime.id);
    // The same rule here as in the list: a card from AniList carries an AniList number in `id`, and
    // the page below asks MyAnimeList for that number — which is a different show, every time.
    const malId = Number(anime.idMal) || getMalId(anime.idAniList) || (anime.idAniList ? 0 : Number(anime.id) || 0) || 0;
    const enrichedAnime = {
      ...anime,
      id: malId || anime.id,
      idMal: malId || anime.idMal,
      idAniList: aniListId || anime.id,
    };
    setSelected(enrichedAnime); 
    setEpisode(ep); 
    setVariant(v); 
    setProvider(PROVIDERS[watchPreferences.defaultProvider] ? watchPreferences.defaultProvider : "mclaren");
    nav("title"); 
  }
  
  function hostParty() {
    const playerId = selected.idAniList || getAniListId(selected.id) || selected.id;
    const sp = SPECIAL[playerId];
    const selection = (sp?.type === "youtube" || (sp?.type === "list" && !sp.roomEpisodes)) ? { type: "youtube", videoId: sp.id || specialYoutubeId(sp, episode) } : { type: "anime", animeId: playerId, title: titleOf(selected), cover: coverOf(selected), episode, episodes: sp?.roomEpisodes ? specialEpisodeTotal(sp) : selected.episodes || null, provider, variant };
    setPartySeed(selection);
    nav("together");
  }
  
  function watch(anime, ep = 1, v = watchPreferences.defaultVariant === "dub" ? "dub" : "sub") {
    const aniListId = anime.idAniList || getAniListId(anime.idMal || anime.id);
    const enrichedAnime = { ...anime, idAniList: aniListId || anime.id };
    setSelected(enrichedAnime); 
    setEpisode(ep); 
    setVariant(v); 
    setProvider(PROVIDERS[watchPreferences.defaultProvider] ? watchPreferences.defaultProvider : "mclaren");
    if (anime.status !== "NOT_YET_RELEASED") record(enrichedAnime, ep, v); 
    nav("watch"); 
  }
  
  function changeEpisode(ep) { setEpisode(ep); if (selected) record(selected, ep); }
  function searchSubmit(e) { e.preventDefault(); if (!search.trim()) { setQuery(""); nav("home"); return; } setQuery(search.trim()); nav("search"); }
  
  const busy = catalogLoading && !catalog.popular.length;
  const shelf = (name, items, key, subtitle) => <Shelf key={key} ornaments={HOME_ROW_DECO[key]} title={name} subtitle={subtitle} items={items} saved={savedIndex} onSave={toggleSave} onWatch={openTitle} loading={busy} onAll={() => nav("discover", name)} />;
  
  const accountControl = view === "profile" ? null : (
    <button className="account-button" onClick={() => nav("profile")} aria-label={account.auth.user ? `Open ${accountProvider} profile` : "Sign in with AniList or MyAnimeList"}>
      {account.auth.user ? (<><img src={account.auth.user.avatar?.medium || WORLD} alt="" /><span>{account.auth.user.name}</span></>) : (<><span className="account-button-icon"><LogIn size={17} /></span><span>Sign in</span></>)}
    </button>
  );
  
  const pageHeader = (
    <header className="topbar glass">
      <button className="icon-button mobile-menu" ref={menuButton} aria-label="Toggle navigation" aria-expanded={menu} aria-controls="site-navigation" onClick={() => setMenu(!menu)}><Menu size={21} /></button>
      {!(view === "home") ? (
        <button className="watch-brand" aria-label="Crystal Tears — return home" onClick={() => nav("home")}><img className="brand-image" src="/site-icon.jpg" alt="" /><span>Crystal <strong>Tears</strong>{XMAS_TOPBAR_VIEWS.includes(view) && <span className="xmas-list-orn xmas-lo-top-holly" aria-hidden="true" />}<small>{t("YOUR LITTLE WORLD OF ANIME")}</small></span></button>
      ) : (
        <form className="search" onSubmit={searchSubmit}>
          <Search size={19} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find your next favourite anime…" aria-label="Search anime" />
          {search && (<button type="button" aria-label="Clear search" onClick={() => { setSearch(""); setQuery(""); if (view === "search") nav("home"); }}><X size={16} /></button>)}
          <button type="submit" className="search-go">Search</button>
        </form>
      )}
      <div className="header-tools">{XMAS_TOPBAR_VIEWS.includes(view) && <span className="xmas-list-orn xmas-lo-top-bauble xmas-lo-top-bauble-flow" aria-hidden="true" />}{accountControl}</div>
      {XMAS_TOPBAR_VIEWS.includes(view) && <span className="xmas-list-orn xmas-lo-top-bauble" aria-hidden="true" />}
      </header>
  );

  return (
    <LangContext.Provider value={t}>
    <div className="aero-app theme-light">
      {/* 🟢 CSS OVERRIDES FOR SPOTLIGHT BANNER & REMOVE BUTTON */}
      <style>{`
        .spotlight-soften { 
          background: linear-gradient(90deg, rgba(224, 249, 252, 0.9) 0%, rgba(224, 249, 252, 0.4) 40%, transparent 100%) !important; 
          backdrop-filter: blur(2px) !important; 
        }
        .spotlight-image { opacity: 0.85 !important; }
        .spotlight-image.active { opacity: 1 !important; }

        /* 🔴 Fixed Resume Remove Button Glow */
        .resume-remove {
          width: 24px !important;
          height: 24px !important;
          padding: 0 !important;
          border-radius: 50% !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          background: rgba(255, 255, 255, 0.6) !important;
          border: 1px solid rgba(255, 255, 255, 0.8) !important;
          color: #164858 !important;
          box-shadow: none !important; /* Kill default glow */
          transition: all 0.3s ease !important;
          backdrop-filter: blur(8px) !important;
          -webkit-backdrop-filter: blur(8px) !important;
          top: 8px !important;
          right: 8px !important;
        }

        /* Only glow cyan when hovering directly over the button */
        .resume-remove:hover {
          background: linear-gradient(135deg, rgba(91,234,255,0.95), rgba(12,181,220,0.95)) !important;
          border-color: #fff !important;
          color: #fff !important;
          box-shadow: 0 0 12px rgba(91, 234, 255, 0.8) !important;
          transform: scale(1.1) !important;
        }

        /* Ensure the parent card hover does NOT make the button glow */
        .resume-card:hover .resume-remove:not(:hover) {
          box-shadow: none !important;
          background: rgba(255, 255, 255, 0.6) !important;
          color: #164858 !important;
          transform: scale(1) !important;
        }
      `}</style>

      <div className="world-backdrop" aria-hidden="true" />
      {/* The two players live outside the page views, so music keeps playing while you browse. */}
      <audio id={RADIO_ELEMENT_ID} preload="none" playsInline aria-hidden="true" />
      {/* The tape is audio, not a video in a frame: this element is the whole player. */}
      <audio id={TAPE_ELEMENT_ID} preload="none" playsInline aria-hidden="true" />
      {/* The wrapper keeps its place in React; the YouTube API owns everything inside it. */}
      <div className="mr-host" aria-hidden="true"><div id={TAPE_HOST_ID} /></div>
      <CreatorMusic active={view === "creator"} />
      {graphics.ambientBubbles && !christmas && graphics.ambientParticles > 0 && view !== "watch" && view !== "together" && view !== "music" && <FloatingBubbles density={graphics.ambientParticles} />}
      <button className={`navigation-scrim${menu ? " visible" : ""}`} onClick={() => setMenu(false)} tabIndex={-1} aria-hidden="true" />
      
      <div className={`app-frame${view === "watch" && landscapeWatch ? " is-watching" : ""}`}>
        <aside id="site-navigation" ref={sidebarRef} className={`sidebar glass ${menu ? " open" : ""}`} inert={compact && !menu} aria-label={t("Main navigation")}>
          <button className="sidebar-close" onClick={() => setMenu(false)} aria-label={t("Close navigation")}><X size={20} /></button>
          <button className="brand" onClick={() => nav("home")} aria-label={t("Crystal Tears home")}>
            <span className="xmas-brand-pic"><img className="brand-image" src="/site-icon.jpg" alt="" /><span className="xmas-brand-hat" aria-hidden="true" /></span>
            <span>Crystal<span className="brand-light">Tears</span><small>{t("A LITTLE ESCAPE, EVERY DAY")}</small></span>
            <span className="xmas-brand-orn" aria-hidden="true" />
          </button>
          <div className="sidebar-nav-content">
            {SIDEBAR_NAV_GROUPS.map(({ label, items }, gi) => (
              <section className="sidebar-nav-section" key={label}>
                <div className="nav-label">{t(label)}<span className="xmas-nav-orn" aria-hidden="true" style={{ backgroundImage: `url(/christmas/deco/${NAV_ORNAMENTS[gi % NAV_ORNAMENTS.length]})` }} /></div>
                <nav aria-label={label.toLowerCase()}>
                  {items.map(([id, itemLabel, Icon]) => (
                    <button key={id} className={`nav-item ${view === id && (id !== "discover" || discoverSearch) ? "active" : ""}`} onClick={() => nav(id)}>
                      <span className="nav-icon"><Icon size={18} /></span>
                      <span className="nav-item-label">{t(itemLabel)}</span>
                      {id === "list" && saved.length > 0 && <span className="count">{saved.length}</span>}
                    </button>
                  ))}
                </nav>
                {label === "DISCOVER" && (
                  <div className="sidebar-quick-discover">
                    <div className="nav-label">{t("QUICK BROWSE")}</div>
                    {QUICK_EXPLORE_ITEMS.map(([quickLabel, Icon]) => (
                      <button key={quickLabel} className={`nav-item ${view === "discover" && !discoverSearch && section === quickLabel ? "selected" : ""}`} onClick={() => nav("discover", quickLabel)}>
                        <span className="nav-icon"><Icon size={18} /></span><span className="nav-item-label">{t(quickLabel)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ))}

          </div>

          <button className="tribute-link" onClick={() => setTribute(true)}>
            <Leaf size={17} /><span>{t("A tribute to Jun Maeda")}<small>{t("Stories that stay with us")}</small></span><ChevronRight size={15} />
          </button>

          <div className="sidebar-developer">
            <button type="button" onClick={() => nav("creator")} style={{ cursor: "pointer" }}>
              <img src="/site-icon.jpg" alt="" />
              <span>{t("made by")}<small>Léloill Lyraven<br />Lenoirmystère</small></span>
            </button>
            <button className="lock-site" onClick={() => lockSite().catch(() => setNotice("Could not lock the site. Please retry."))}>{t("Lock the entrance")}</button>
          </div>
          <div className="sidebar-foot"><span className="status-dot" /> {t("YOUR ANIME SANCTUARY")}</div>
          <button type="button" className={`xmas-toggle${christmas ? " is-on" : ""}`} aria-pressed={christmas} onClick={() => setChristmasOn(setChristmas(!christmas))}><Snowflake size={14} /> {christmas ? t("Christmas on") : t("Christmas")}</button>
        </aside>
        
        <main className={`workspace view-${view}`}>
          {view === "watch" ? null : (view !== "home" && view !== "title" && view !== "music" && pageHeader)}
          
          {view === "home" && (
            <>
              <Spotlight heroes={heroes} saved={savedIndex} onWatch={openTitle} onSave={toggleSave} compact={compact} />
              <div className="home-tools">{pageHeader}</div>
              <div className="discovery-strip"><span className="xmas-disc-orn" aria-hidden="true" />
                <span><Compass size={17} />{t("Where will you wander?")}</span>
                {["All", "Action", "Romance", "Fantasy", "Slice of Life"].map((g) => (
                  <button key={g} onClick={() => { setGenre(g); nav("discover"); }}>{g === "All" ? "Explore all" : g}<ChevronRight size={12} /></button>
                ))}
              </div>
              {catalogError && <ErrorNotice text={catalogError} retry={() => setReload((x) => x + 1)} />}
              {christmas && <ChristmasTree onOpen={openTitle} />}
              <div className="home-shelves">
                <HistoryShelf items={history} onWatch={watch} onRemove={(id) => setHistory((previous) => previous.filter((a) => a.id !== id))} onExplore={() => nav("discover")} />
                <section className="home-for-you" aria-label="For You">
                  {recommendations.length || recLoading ? (
                    <Shelf ornaments={["bauble.png", "gingerbread.png", "bow.png"]} title="For You" subtitle={recLoading ? "Finding recommendations for your profile…" : "A little something for you"} items={recommendations} loading={recLoading} saved={savedIndex} onSave={toggleSave} onWatch={openTitle} />
                  ) : (
                    <>
                      <div className="section-heading"><div><h2>{t("For You")}</h2><p>{t("A little something for you")}</p></div><Sparkles size={20} /></div>
                      <div className="home-empty">
                        <span className="home-empty-icon"><Heart size={22} /></span>
                        <div><h3>{account.auth.user || saved.length ? "Recommendations unavailable" : "Tell us what you love"}</h3><p>{account.auth.user || saved.length ? recError || "We couldn’t find recommendations right now. Please try again." : "Save a few favourites using the heart to find stories for you."}</p></div>
                        {account.auth.user || saved.length ? <button className="text-link" onClick={() => setRecRetry(x => x + 1)}>{t("Try again")}</button> : <button className="text-link" onClick={() => nav("discover")}>{t("Find a favourite")} <ChevronRight size={15} /></button>}
                      </div>
                    </>
                  )}
                </section>
                {saved.length > 0 && <Shelf ornaments={["bell.png", "holly.png", "cane.png"]} title="My List" subtitle="Keep your favourites close." items={saved} saved={savedIndex} onSave={toggleSave} onWatch={openTitle} onAll={() => nav("list")} />}
                {shelf("Popular", catalog.popular, "popular", "The stories everyone is falling for")}
                {shelf("This Season", catalog.season, "season", "Fresh stories, a new beginning")}
                {shelf("Upcoming", catalog.upcoming, "upcoming", "Something wonderful is on the horizon")}
              </div>
            </>
          )}

          <div style={{ display: view === "discover" ? "block" : "none" }}>
            <Discover key={`${discoverSearch}-${section}-${genre}`} category={discoverSearch ? null : section} initialGenre={genre} saved={savedIndex} onWatch={openTitle} onSave={toggleSave} parentalMax={watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null} Grid={AnimeGrid} />
          </div>

          {view === "search" && (
            <>
              <PageTitle eyebrow="A STORY IS WAITING" title={`Results for “${query}”`} subtitle="A little curiosity goes a long way." />
              {searchError ? <ErrorNotice text={searchError} /> : <AnimeGrid items={searchResults} loading={searchLoading} saved={savedIndex} onWatch={openTitle} onSave={toggleSave} empty="No anime found. Try another title or its Japanese name." />}
            </>
          )}
          
          {view === "list" && (
            <>
              <PageTitle decor eyebrow="KEEP THEM CLOSE" title="My List" subtitle={`${saved.length} saved ${saved.length === 1 ? "story" : "stories"}. All in your own little corner.`} />
              
              <div className="glass list-action-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderRadius: '20px', marginBottom: '24px', flexWrap: 'wrap', gap: '16px', boxShadow: '0 10px 30px rgba(0, 0, 0, 0.03)' }}>
                <span className="xmas-list-orn xmas-lo-card" aria-hidden="true" /><span className="xmas-lo-row" aria-hidden="true"><span className="xmas-list-orn xmas-lo-row-gift" /><span className="xmas-list-orn xmas-lo-row-star" /><span className="xmas-list-orn xmas-lo-row-candle" /></span>
                <div className="list-action-intro">
                  <h2 style={{ fontSize: '20px', margin: '0 0 6px', color: '#164858', fontFamily: '"Manrope", sans-serif' }}>{account.auth.user ? `${accountProvider} Sync` : "Profile Sync"}</h2>
                  <p className="muted" style={{ fontSize: '13px', margin: 0 }}>Toggle to import titles rated 7-10 from your connected profile.</p>
                </div>
                <div className="list-action-controls" style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <button className="soft-button" onClick={clearWatchlist} style={{ color: '#d9534f', borderColor: 'rgba(217, 83, 79, 0.3)', background: 'rgba(255, 255, 255, 0.5)' }}>
                    <Trash2 size={16} style={{ marginRight: '6px' }} /> Clear All
                  </button>
                  <button
                    role="switch"
                    aria-checked={syncEnabled}
                    aria-label={account.auth.user ? `Enable ${accountProvider} library sync` : "Enable profile library sync"}
                    className={`toggle-switch ${syncEnabled ? "on" : ""}`}
                    onClick={handleSyncToggle}
                    disabled={!account?.auth?.user}
                    title={!account?.auth?.user ? "Sign in to AniList or MyAnimeList in the Profile tab first" : `Sync ${accountProvider} library`}
                  >
                    <span />
                  </button>
                </div>
              </div>

              <AnimeGrid items={saved} saved={savedIndex} onWatch={openTitle} onSave={toggleSave} empty="Your list is a blank page. Tap the heart on an anime to save it here." />
            </>
          )}
          
          {view === "news" && <NewsPage upcoming={catalog.upcoming} onWatch={openTitle} parentalMax={watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null} />}
          {view === "schedule" && <SchedulePage onWatch={openTitle} parentalMax={watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null} />}
          {view === "stats" && <Suspense fallback={<div className="stats-state" role="status">{t("Loading statistics…")}</div>}><StatsView account={account} onSignIn={() => nav("profile")} onWatch={openTitle} /></Suspense>}
          {view === "profile" && <AccountPage account={account} localEntries={allSaved.filter((item) => item.status)} onWatch={openTitle} />}
          
          {view === "creator" && <CreatorPage />}
          
          {view === "together" && <WatchTogetherPage user={account.auth.user} currentAnime={selected} currentEpisode={episode} initialSelection={partySeed} onSeedUsed={() => setPartySeed(null)} providers={ROOM_PROVIDERS} special={SPECIAL} renderAnime={(selection, roomProps) => <RoomAnimePlayer key={`${selection.animeId}-${selection.episode}-${selection.variant}-${selection.provider}`} selection={selection} {...roomProps} />} searchAnime={async (term) => { const d = await fetchJikan(`anime?q=${encodeURIComponent(term)}&limit=8`); return d.data.map(mapJikanAnime).filter(Boolean); }} />}
          
          {view === "title" && selected && (
            <TitlePage 
              key={selected.id} 
              anime={selected} 
              account={account} 
              accountControl={accountControl} 
              parentalMax={watchPreferences.parentalEnabled ? watchPreferences.parentalMax : null}
              menuControl={<button className="icon-button mobile-menu" aria-label="Toggle navigation" onClick={() => setMenu(!menu)}><Menu size={21}/></button>} 
              initialEpisode={episode} 
              variant={variant} 
              saved={!!savedIndex[selected.id]}
              localEntry={allEntries[localWatchlistKey(allEntries, selected).key] || null}
              historyEntry={historyForAnime(history, selected)}
              initialSyncOpen={!!titleSyncLaunchId && String(selected.idMal || selected.id) === titleSyncLaunchId}
              initialSyncProvider={titleSyncLaunchProvider}
              initialSyncNotice={titleSyncLaunchNotice}
              onSyncOpenConsumed={() => { setTitleSyncLaunchId(""); setTitleSyncLaunchNotice(""); }}
              onWatch={watch} 
              onOpen={openTitle}
              onSave={toggleSave}
              onSaveLocal={saveLocalListEntry}
              onRemoveLocal={removeLocalListEntry}
              onBack={() => nav(returnView)}
            />
          )}
          
          {view === "watch" && selected && <WatchPage
            christmasOn={christmas}
            lightsSettings={xmasLights}
            autoNext={!!watchPreferences.autoNext}
            autoNextAt={watchPreferences.autoNextAt}
            account={account}
            anime={selected}
            episode={episode}
            onEpisode={changeEpisode}
            variant={variant}
            onVariant={(v) => { setVariant(v); record(selected, episode, v); }}
            provider={provider}
            onProvider={(nextProvider) => {
              setProvider(nextProvider);
              // Picking a server in the player makes it the preferred one and saves it the
              // same way the Settings choice does, so the next title opens on it.
              if (PROVIDERS[nextProvider]) setWatchPreferences((current) => (current.defaultProvider === nextProvider ? current : { ...current, defaultProvider: nextProvider }));
            }}
            saved={!!savedIndex[selected.id]}
            onSave={() => toggleSave(selected)}
            onBack={() => nav("title")}
            onHome={() => nav("home")}
            onDiscover={() => nav("discover")}
            onList={() => nav("list")}
            accountControl={accountControl}
            onHostParty={hostParty}
            onWatch={openTitle}
            onLoaded={(a) => { setSelected(prev => ({...a, idAniList: prev.idAniList, titlePageBackdrop: prev.titlePageBackdrop})); if (a.status !== "NOT_YET_RELEASED") record(a, episode); }}
          />}
          
          <footer className="footer">
            <span className="footer-mark"><Leaf size={15} />Crystal Tears</span>
            <button type="button" onClick={() => nav("creator")} style={{ cursor: "pointer" }}>Léloill Lyraven Lenoirmystère</button>
            <button onClick={() => setTribute(true)}>{t("Made for the stories that stay")} <Heart size={12} /></button>
          </footer>
        </main>
      </div>
      {staleBuild && (
        <button type="button" className="build-chip" onClick={reloadForFreshBuild}>
          <RefreshCw size={12} />
          A newer version is live — tap to reload
        </button>
      )}
      {notice && <div className="toast glass" role="status">{notice}</div>}
      {vndiag && createPortal(
        <VnDiag
          onClose={() => {
            setVndiag(false);
            try {
              const url = new URL(location.href);
              url.searchParams.delete("vndiag");
              window.history.replaceState(window.history.state, "", url.pathname + url.search);
            } catch {
              /* the panel is closed either way */
            }
          }}
        />,
        document.body,
      )}
      <BaselineTribute open={tribute} onClose={() => setTribute(false)} />
      {/* The sound room is a page of its own — portalled over the site, the way the tribute is. */}
      {view === "music" && createPortal(
        <MusicPage
          avatar={account.auth.user?.avatar?.medium || ""}
          onClose={() => nav("home")}
          onSearch={(name) => {
            carryRoomAudio.current = true;
            setSearch(name);
            setQuery(name);
            nav("search");
          }}
          onOpenAnime={(match) => {
            // Picking the title itself is the moment the room lets go.
            nav("title");
            // The title page speaks MAL ids (Jikan), and the room looks shows up by AniList id.
            // Handing it the AniList one made it ask Jikan for the wrong show: no banner, no
            // characters, no recommendations — a page that was almost empty.
            const aniListId = match.idAniList || match.id;
            const malId = match.idMal || getMalId(aniListId) || match.id;
            openTitle({ id: malId, idAniList: aniListId, idMal: malId, title: match.title || {}, coverImage: { large: match.cover }, bannerImage: match.bannerImage, seasonYear: match.seasonYear, format: match.format }, 1);
          }}
        />,
        document.body,
      )}
      {view === "settings" && createPortal(
        <SettingsPage
          musicEnabled={musicEnabled}
          setMusicEnabled={setMusicEnabled}
          musicVolume={musicVolume}
          setMusicVolume={setMusicVolume}
          interfaceSounds={interfaceSounds}
          setInterfaceSounds={setInterfaceSounds}
          interfaceVolume={interfaceVolume}
          setInterfaceVolume={setInterfaceVolume}
          reducedMotion={reducedMotion}
          setReducedMotion={setReducedMotion}
          language={language}
          setLanguage={setLanguage}
          graphics={graphics}
          setGraphics={setGraphics}
          watchPreferences={watchPreferences}
          setWatchPreferences={setWatchPreferences}
          account={account}
          oauthSessions={oauthSessions}
          historyCount={history.length}
          onClearHistory={() => setHistory([])}
          onOpenProfile={() => nav("profile")}
          onClose={() => nav("home")}
          christmas={christmas}
          setChristmasOn={(on) => setChristmasOn(setChristmas(on))}
          xmasLights={xmasLights}
          setXmasLights={setXmasLights}
        />,
        document.body,
      )}
      {/* Visual Novels: a diamond stage with the cover art as its backdrop. Its watch room can
          hand the walkthrough straight to a Watch2Gether room, seeded like any other player. */}
      {view === "visual-novels" && createPortal(
        <VisualNovels
          onClose={() => nav("home")}
          onWatchTogether={(selection) => { setPartySeed(selection); nav("together"); }}
        />,
        document.body,
      )}
    </div>
    </LangContext.Provider>
  );
}

function CreatorMusic({ active }) {
  const audioRef = useRef(null);
  const fadeTimer = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    clearInterval(fadeTimer.current);

    if (active) {
      audio.volume = 0;
      audio.play().catch((e) => console.log("Creator audio autoplay blocked", e));
      
      fadeTimer.current = setInterval(() => {
        if (audio.volume < 0.5) {
          audio.volume = Math.min(0.5, audio.volume + 0.025);
        } else {
          clearInterval(fadeTimer.current);
        }
      }, 100);
    } else {
      let currentVol = audio.volume;
      if (currentVol === 0 && audio.paused) return;

      fadeTimer.current = setInterval(() => {
        if (currentVol > 0) {
          currentVol = Math.max(0, currentVol - 0.05);
          audio.volume = currentVol;
        } else {
          clearInterval(fadeTimer.current);
          audio.pause();
          audio.currentTime = 0;
        }
      }, 100);
    }

    return () => clearInterval(fadeTimer.current);
  }, [active]);

  return <audio ref={audioRef} src="/catbox/1rqpgv.mp3" loop />;
}

function CreatorPage() {
  return (
    <div className="xmas-bio-page" style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: '40px', padding: '50px 20px', maxWidth: '950px', margin: '0 auto', alignItems: 'flex-start', minHeight: 'calc(100vh - 200px)' }}>
      <CreatorStrand />
      <div className="xmas-bio-picture" style={{ flex: '0 0 260px', maxWidth: '100%' }}>
        <CreatorTopOrnaments />
        <img src="/creator.jpg" alt="Léloill Lyraven Lenoirmystère" style={{ width: '100%', borderRadius: '12px', border: '2px solid rgba(255, 255, 255, 0.9)', boxShadow: '0 12px 40px rgba(0, 0, 0, 0.15)', objectFit: 'cover' }} onError={(e) => { e.currentTarget.src = "/site-icon.jpg"; }} />
      </div>
      <div className="glass xmas-bio-card-box" style={{ flex: '1 1 450px', minWidth: '300px', padding: '35px 40px', borderRadius: '24px' }}>
        <CreatorCardOrnaments />
        <p style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '2.5px', color: '#5a7d86', marginBottom: '12px', fontWeight: '600' }}>the person behind crystal tears</p>
        <h1 style={{ fontSize: '32px', color: '#164858', marginBottom: '25px', lineHeight: '1.15', letterSpacing: '-1px', fontFamily: '"Manrope", sans-serif' }}>hey, i'm<br/>Léloill Lyraven Lenoirmystère</h1>
        <div style={{ fontSize: '14px', color: '#4b737f', lineHeight: '1.8', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <p>a smol developer making an anime website because apparently watching anime wasn't enough.</p>
          <p><strong>crystal tears</strong> is my little project inspired by frutiger aero, old internet aesthetics, and my questionable life decisions.</p>
          <p>i write code, break things, spend 40 minutes fixing a missing semicolon, and somehow call it progress.</p>
          <p>still learning, still figuring stuff out, and hoping it turns out the way i imagined.</p>
        </div>
      </div>
    </div>
  );
}

function FloatingBubbles({ density = 80 }) {
  const t = useT();
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const handler = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);
  return createPortal(
    <div className={`floating-bubbles${visible ? "" : " paused"}`} aria-hidden="true">
      {Array.from({ length: Math.max(1, Math.min(10, Math.round(density / 10))) }, (_, i) => (
        <i key={i} style={{ left: `${60 + ((i * 17) % 40)}vw`, top: "-70px", width: `${28 + (i % 3) * 13}px`, height: `${28 + (i % 3) * 13}px`, animationDelay: `${-i * 3.7}s`, animationDuration: `${20 + (i % 4) * 3}s` }} />
      ))}
    </div>, document.body
  );
}

// Prefer a user-selected title banner, then the episode image and TMDB fallback.
export function EpisodeThumbnail({ entry, number, animeId, malId, aniListId, fallback, titleBannerOnly = false, titleBannerSources = [] }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const sources = titleBannerOnly ? titleBannerSources : episodeThumbnailSources({ malId, aniListId, animeId, number, thumbnail: entry?.thumbnail, fallback, fallbackThumbnail: entry?.fallbackThumbnail });
  const src = sources[index];
  return src ? (
    <img key={src} src={src} alt={`Episode ${number} thumbnail`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setIndex((i) => i + 1)} />
  ) : (
    <span className="episode-image-placeholder" aria-label={`Episode ${number}: no picture`}>
      <span>{String(number).padStart(2, "0")}</span>
      <small>{t("NO PICTURE")}</small>
    </span>
  );
}

// Fullscreen for the whole player box (works where the embed’s own button does not, e.g. Ferrari).
function enterFullscreen(el) {
  const go = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (go) go.call(el);
}
const canFullscreen = () =>
  typeof document !== "undefined" && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);

// Bugatti (VidStuck) shares this frame component with Ferrari but was never given Ferrari's
// sandbox, so its pop-up redirections sail straight through. Nothing on record says whether
// VidStuck tolerates a sandbox (Ferrari's player does), so Bugatti mounts sandboxed under a
// probe modelled on KoenigseggFrame's: only a real vidstuck progress beat — actual playback —
// keeps it. Silence fails over to today's unsandboxed frame, and an "off" verdict expires
// after a day so a slow first load re-probes on a later visit instead of losing the sandbox.
const BUGATTI_SANDBOX = "allow-scripts allow-same-origin allow-presentation allow-fullscreen";
const BUGATTI_PROBE_MS = 8000;
const BUGATTI_OFF_TTL_MS = 24 * 60 * 60 * 1000;
let bugattiSandboxVerdict = null;
function readBugattiSandboxVerdict() {
  if (bugattiSandboxVerdict) return bugattiSandboxVerdict;
  try {
    const raw = window.localStorage.getItem("ct-bugatti-sandbox") || "";
    if (raw === "on") bugattiSandboxVerdict = "on";
    else if (raw.startsWith("off:")) {
      const at = Number(raw.slice(4));
      if (Number.isFinite(at) && Date.now() - at < BUGATTI_OFF_TTL_MS) bugattiSandboxVerdict = "off";
    }
  } catch { bugattiSandboxVerdict = null; }
  return bugattiSandboxVerdict;
}
function writeBugattiSandboxVerdict(value) {
  bugattiSandboxVerdict = value;
  try { window.localStorage.setItem("ct-bugatti-sandbox", value === "on" ? "on" : `off:${Date.now()}`); } catch { /* storage is optional */ }
}

// TMDB-keyed embed frames: resolve the TMDB TV match and season numbering first.
function TmdbEmbedFrame({ label, resolveUrl, title, episode, iframeTitle, allowEncryptedMedia = false, sandbox, sandboxProbe = false }) {
  const [result, setResult] = useState({ key: "", url: "" });
  const key = label + "|" + title + "|" + episode;
  const frameRef = useRef(null);
  const [probeMode, setProbeMode] = useState(() => (sandboxProbe ? readBugattiSandboxVerdict() || "probe" : null));
  const probeModeRef = useRef(probeMode);
  const frameAliveRef = useRef(false);
  const probeTimerRef = useRef(null);
  const decideProbe = (value) => {
    if (!sandboxProbe || probeModeRef.current !== "probe") return;
    probeModeRef.current = value;
    writeBugattiSandboxVerdict(value);
    if (probeTimerRef.current) { clearTimeout(probeTimerRef.current); probeTimerRef.current = null; }
    setProbeMode(value);
  };
  useEffect(() => {
    let cancel = false;
    resolveUrl(title, episode)
      .then((url) => { if (!cancel) setResult({ key, url: url || "" }); })
      .catch(() => { if (!cancel) setResult({ key, url: "" }); });
    return () => { cancel = true; };
  }, [key]);
  // Probe proof: a real vidstuck progress beat from this frame means playback works sandboxed.
  useEffect(() => {
    if (!sandboxProbe) return undefined;
    const onMessage = (event) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      frameAliveRef.current = true;
      if (progressDetailFromMessage(event, frame, "", "vidstuck")) decideProbe("on");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  // Probe deadline, in windows: a silent frame gets three windows for a slow load, then fails
  // over; a frame that answers but never plays keeps watching, up to twelve windows.
  useEffect(() => {
    if (!sandboxProbe || probeModeRef.current !== "probe") return undefined;
    let stopped = false;
    let windows = 0;
    const arm = () => {
      probeTimerRef.current = setTimeout(() => {
        if (stopped || probeModeRef.current !== "probe") return;
        windows += 1;
        if ((!frameAliveRef.current && windows >= 3) || windows >= 12) decideProbe("off");
        else arm();
      }, BUGATTI_PROBE_MS);
    };
    arm();
    return () => { stopped = true; if (probeTimerRef.current) clearTimeout(probeTimerRef.current); };
  }, []);
  if (result.key !== key) return <p className="player-error">Loading {label}…</p>;
  if (!result.url) return <p className="player-error">{label} has no match for this anime. Try another server.</p>;
  const frameSandbox = sandboxProbe ? (probeMode === "off" ? undefined : BUGATTI_SANDBOX) : sandbox;
  return (
    <iframe
      ref={frameRef}
      key={sandboxProbe ? `${key}|${probeMode === "off" ? "off" : "sandboxed"}` : key}
      title={iframeTitle}
      src={result.url}
      allow={allowEncryptedMedia ? "autoplay; fullscreen; encrypted-media; picture-in-picture" : "autoplay; fullscreen; picture-in-picture"}
      allowFullScreen
      sandbox={frameSandbox}
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function FerrariFrame({ title, episode, iframeTitle, startAt = 0 }) {
  // No popups and no top-level navigation: the same sandbox the Hennessey player uses. Its resume
  // position is sent as a seek command once the player is ready (see usePlayerResume), not in the URL.
  return <TmdbEmbedFrame label="Ferrari" resolveUrl={fetchFerrariUrl} title={title} episode={episode} iframeTitle={iframeTitle} sandbox="allow-scripts allow-same-origin allow-presentation allow-fullscreen" />;
}

function BugattiFrame({ title, episode, iframeTitle, startAt = 0 }) {
  // VidStuck takes the resume position as its `progress` start parameter, resolved into the URL.
  // Sandboxed under a probe (Ferrari's tokens): kept only if VidStuck's progress beats prove
  // playback tolerates it, otherwise the frame fails over unsandboxed — see TmdbEmbedFrame.
  return <TmdbEmbedFrame label="Bugatti" resolveUrl={(title, episode) => fetchBugattiUrl(title, episode, startAt)} title={title} episode={episode} iframeTitle={iframeTitle} allowEncryptedMedia sandboxProbe />;
}

// Koenigsegg's player family is documented to refuse sandboxed frames (a "please remove sandbox"
// overlay), which would rule out the usual popup fix (a sandbox without `allow-popups`) — so the
// guard below is the baseline, and the sandbox is only kept if the probe further down proves
// this player actually tolerates it.
// So a transparent guard covers the video surface — everything except the player's own bottom
// control strip — and clicks that land on it never reach the frame's popunder scripts.
// Play/pause is forwarded with the player's documented postMessage commands, and the guard
// watches for the answering beat: if the player never responds, the guard removes itself for
// that mount and clicks reach the frame again. A working player beats a silent surface.
//
// The sandbox probe runs once per browser. The frame mounts sandboxed (no `allow-popups`, so
// even clicks on the player's own control strip cannot open popunders) and only a real
// `timeupdate` beat — actual playback — proves the player tolerates that. The probe is patient:
// while the player answers beats it keeps watching instead of failing on a timer, and a play
// command gets a generous window to start playback. An "off" verdict expires after a day, so a
// slow first load that earned one unfairly re-probes on a later visit instead of losing the
// sandbox forever. While the frame is unsandboxed (verdict "off"), the guard covers the whole
// surface including the player's control strip — those clicks are where the popunders come
// from — and seeking stays available through the guard (double-click a side, or arrow keys).
const GUARD_ORIGINS = [...ANIXO_ORIGINS, "https://vidcloud.sbs"];
const GUARD_ACK_MS = 3000;
const GUARD_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock";
const GUARD_PROBE_MS = 8000;
const GUARD_CLICK_MS = 10000;
// An "off" verdict is not forever: a slow first load can earn one unfairly, so it expires
// after a day and the next visit probes again. An "on" verdict (actual playback seen) is kept.
const GUARD_OFF_TTL_MS = 24 * 60 * 60 * 1000;
let sandboxVerdict = null;
function readSandboxVerdict() {
  if (sandboxVerdict) return sandboxVerdict;
  try {
    const raw = window.localStorage.getItem("ct-koenigsegg-sandbox") || "";
    if (raw === "on") sandboxVerdict = "on";
    else if (raw.startsWith("off:")) {
      const at = Number(raw.slice(4));
      if (Number.isFinite(at) && Date.now() - at < GUARD_OFF_TTL_MS) sandboxVerdict = "off";
    }
    // A legacy plain "off" (no timestamp) or an expired one falls through and re-probes.
  } catch { sandboxVerdict = null; }
  return sandboxVerdict;
}
function writeSandboxVerdict(value) {
  sandboxVerdict = value;
  try { window.localStorage.setItem("ct-koenigsegg-sandbox", value === "on" ? "on" : `off:${Date.now()}`); } catch { /* storage is optional */ }
}

function KoenigseggFrame({ src, title }) {
  const frameRef = useRef(null);
  const playingRef = useRef(null);
  const lastOriginRef = useRef("");
  const pendingRef = useRef(null);
  const ackTimerRef = useRef(null);
  const timeRef = useRef(null);
  const durationRef = useRef(null);
  const [guarding, setGuarding] = useState(true);
  const [sandboxMode, setSandboxMode] = useState(() => readSandboxVerdict() || "probe");
  const modeRef = useRef(sandboxMode);
  const probeTimersRef = useRef([]);
  const aliveRef = useRef(false);

  const decideSandbox = (value) => {
    // Only the probe decides; a settled verdict never flips mid-episode. If another frame
    // settled it first (module-level verdict), adopt that instead of overriding it.
    if (modeRef.current !== "probe") return;
    const settled = sandboxVerdict;
    if (settled && settled !== value) {
      modeRef.current = settled;
      for (const t of probeTimersRef.current) clearTimeout(t);
      probeTimersRef.current = [];
      setSandboxMode(settled);
      return;
    }
    modeRef.current = value;
    writeSandboxVerdict(value);
    for (const t of probeTimersRef.current) clearTimeout(t);
    probeTimersRef.current = [];
    setSandboxMode(value);
  };

  // Probe deadline: a sandboxed player that produces no beat at all (the refused-sandbox
  // overlay path) fails over to the unsandboxed frame.
  useEffect(() => {
    if (modeRef.current !== "probe") return undefined;
    let stopped = false;
    const arm = () => {
      const t = setTimeout(() => {
        if (stopped || modeRef.current !== "probe") return;
        // No beat at all: the player refused the sandbox (or never loaded) — fail over. A
        // player that answers but has not played yet keeps the sandbox and the probe keeps
        // watching for the timeupdate proof; the click test below bounds that wait.
        if (!aliveRef.current) decideSandbox("off");
        else arm();
      }, GUARD_PROBE_MS);
      probeTimersRef.current.push(t);
    };
    arm();
    return () => { stopped = true; };
  }, []);

  useEffect(() => {
    const onMessage = (event) => {
      const parsed = readAnixoMessage(event, frameRef.current, GUARD_ORIGINS);
      if (!parsed) return;
      aliveRef.current = true;
      if (parsed.time !== null) timeRef.current = parsed.time;
      if (parsed.duration !== null) durationRef.current = parsed.duration;
      if (parsed.name === "timeupdate") decideSandbox("on");
      if (event.origin) lastOriginRef.current = event.origin;
      if (parsed.name === "play" || parsed.name === "timeupdate") playingRef.current = true;
      else if (parsed.name === "pause" || parsed.name === "ended") playingRef.current = false;
      const pending = pendingRef.current;
      if (!pending) return;
      const acked = pending === "play"
        ? parsed.name === "play" || parsed.name === "timeupdate"
        : parsed.name === "pause" || parsed.name === "ended";
      if (acked) {
        pendingRef.current = null;
        if (ackTimerRef.current) { clearTimeout(ackTimerRef.current); ackTimerRef.current = null; }
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      if (ackTimerRef.current) clearTimeout(ackTimerRef.current);
      for (const t of probeTimersRef.current) clearTimeout(t);
      probeTimersRef.current = [];
    };
  }, []);

  // Seeking through the guard: while unsandboxed the guard covers the player's own strip,
  // so its seek bar is unreachable — the player's documented seek command, clamped to the
  // last reported position and duration, keeps seeking one click-free gesture away.
  const seekBy = (delta) => {
    const frame = frameRef.current;
    if (!frame?.contentWindow || timeRef.current === null) return;
    const next = Math.max(0, timeRef.current + delta);
    const target = durationRef.current !== null ? Math.min(next, durationRef.current) : next;
    const targets = lastOriginRef.current ? [lastOriginRef.current] : GUARD_ORIGINS;
    for (const origin of targets) {
      try { frame.contentWindow.postMessage({ command: "seek", time: target }, origin); } catch { /* try the next origin */ }
    }
  };

  const toggle = () => {
    const frame = frameRef.current;
    if (!frame?.contentWindow) return;
    const base = pendingRef.current ? pendingRef.current === "play" : playingRef.current === true;
    const command = base ? "pause" : "play";
    // The route redirects to the player's own host, so the frame's origin is the one it last
    // answered from; until it answers at all, try every origin it is known by (a wrong
    // targetOrigin is silently dropped by the browser).
    const targets = lastOriginRef.current ? [lastOriginRef.current] : GUARD_ORIGINS;
    for (const origin of targets) {
      try { frame.contentWindow.postMessage({ command }, origin); } catch { /* try the next origin */ }
    }
    pendingRef.current = command;
    if (ackTimerRef.current) clearTimeout(ackTimerRef.current);
    ackTimerRef.current = setTimeout(() => {
      pendingRef.current = null;
      ackTimerRef.current = null;
      // No answering beat from a player that has proven it can answer: give the surface back.
      // A player that has not answered anything yet is still loading — a click that lands
      // during the load must not strip the guard for the rest of the episode.
      if (aliveRef.current) setGuarding(false);
    }, GUARD_ACK_MS);
    if (modeRef.current === "probe" && command === "play") {
      const t = setTimeout(() => {
        if (modeRef.current === "probe" && aliveRef.current && playingRef.current !== true) decideSandbox("off");
      }, GUARD_CLICK_MS);
      probeTimersRef.current.push(t);
    }
  };

  // Fullscreen lives below the player with the other servers' button (see the watch-page
  // controls), not on the frame: the player's own button sits in the click-through strip.

  return (
    <div className="player-frame-inner" style={{ position: "relative" }}>
      <iframe ref={frameRef} key={`${src}|${sandboxMode === "off" ? "off" : "sandboxed"}`} title={title} src={src} frameBorder="0" scrolling="no" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen sandbox={sandboxMode === "off" ? undefined : GUARD_SANDBOX} referrerPolicy="strict-origin-when-cross-origin" />
      {guarding && (
        <div
          className={sandboxMode === "off" ? "koenigsegg-guard koenigsegg-guard-full" : "koenigsegg-guard"}
          role="button"
          tabIndex={0}
          aria-label="Play or pause"
          onClick={toggle}
          onDoubleClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seekBy(e.clientX < r.left + r.width / 2 ? -10 : 10);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); seekBy(-10); }
            else if (e.key === "ArrowRight") { e.preventDefault(); seekBy(10); }
          }}
        />
      )}
    </div>
  );
}

// A title that plays as several YouTube parts per episode. The parts play in order, each one starting
// itself, and the last part's end stops the episode: nothing runs on into the next episode, which is a
// press the viewer makes. Their position inside the episode is remembered per title and episode, so
// coming back to it resumes the part they were on rather than the first one.
//
const PART_POSITION_PREFIX = "ct-part-position-v1:";

function readPartPosition(animeId, episode) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(`${PART_POSITION_PREFIX}${animeId}:${episode}`) || "null");
    const part = Number(raw?.part);
    return Number.isFinite(part) && part >= 0 ? part : 0;
  } catch { return 0; }
}

function savePartPosition(animeId, episode, part) {
  try { window.localStorage.setItem(`${PART_POSITION_PREFIX}${animeId}:${episode}`, JSON.stringify({ part })); } catch { /* a full or blocked store is not fatal */ }
}

// `room` turns the same player into a synchronized one: the host publishes the part it is on and its
// clock, a guest does not get its own controls and is pulled back in line when it drifts. Without it
// the player behaves exactly as it did on the watch page.
function YouTubeParts({ animeId, episode, ids, title, room = null }) {
  const t = useT();
  const host = useRef(null);
  const ticker = useRef(null);
  const player = useRef(null);
  const [part, setPart] = useState(() => Math.min(readPartPosition(animeId, episode), Math.max(0, ids.length - 1)));
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const last = ids.length - 1;
  // The parent calls specialEpisodeParts() during render, so a plain video list hands over a fresh
  // array each time. The room re-renders on every telemetry beat, and the player effect below keys on
  // `ids`: without a stable array that effect tore the YouTube player down and rebuilt it every 1.2 s,
  // which restarted the video and made a synced room impossible. The identity is compared by content.
  const idsKey = ids.join("|");
  const idsRef = useRef({ key: idsKey, ids });
  if (idsRef.current.key !== idsKey) idsRef.current = { key: idsKey, ids };
  const videoIds = idsRef.current.ids;
  const [blockedJoin, setBlockedJoin] = useState(false);
  const isHost = !!room?.isHost;
  const guest = !!room && !isHost;
  const follow = room?.playback;
  // The parent rebuilds `room` on every render. Reading it through a ref keeps the publishing beat and
  // the guest's corrections alive across those renders instead of being torn down and restarted.
  const roomRef = useRef(room);
  roomRef.current = room;
  const followRef = useRef(follow);
  followRef.current = follow;
  // The guest never chooses; the host's part is the part everyone watches.
  const followPart = guest && Number.isInteger(follow?.part) ? Math.min(follow.part, last) : null;
  const activePart = followPart !== null ? followPart : part;

  // A guest that is pulled onto another part sees it: the bar reports the part being watched, not a
  // place it can navigate from.
  useEffect(() => {
    if (followPart !== null && followPart !== part) setPart(followPart);
  }, [followPart, part]);

  // Host: publish the clock and the part on a steady beat, so a guest joining mid-episode lands in the
  // right place instead of at the beginning.
  useEffect(() => {
    if (!isHost) return undefined;
    // The room server checks a publish against the selection it holds, so the selection has to travel
    // with every beat: sending only the part and the clock was refused as "does not match the room
    // selection", which is why a host's player never reached a guest.
    const publishNow = () => {
      const video = player.current;
      let time = 0, playing = false;
      try {
        time = Number(video?.getCurrentTime?.()) || 0;
        playing = video?.getPlayerState?.() === (window.YT?.PlayerState?.PLAYING ?? 1);
      } catch { return; }
      roomRef.current?.onPublish?.({ animeId, episode, part: activePart, time, playing, ended: finished });
    };
    const first = setTimeout(publishNow, 300);
    const beat = setInterval(publishNow, 1200);
    return () => { clearTimeout(first); clearInterval(beat); };
  }, [isHost, animeId, episode, activePart, finished]);

  // A new episode starts at its first part, whatever was remembered for the previous one.
  const key = `${animeId}:${episode}`;
  const keyRef = useRef(key);
  if (keyRef.current !== key) {
    keyRef.current = key;
    if (part !== 0) setPart(0);
    if (finished) setFinished(false);
  }

  useEffect(() => { savePartPosition(animeId, episode, part); }, [animeId, episode, part]);

  // The episode's progress is the share of its parts already finished, plus the part playing now.
  // Parts are of different lengths, so a part's own clock is used within its slice: four parts give
  // four quarters, and the bar only fills when the last part actually ends.
  useEffect(() => {
    clearInterval(ticker.current);
    if (!ids.length) return undefined;
    const report = () => {
      const video = player.current;
      // The player knows the real length of what it is playing, which is the only figure that keeps a
      // bar honest for a list of uploads whose lengths nobody declared.
      const duration = Number(video?.getDuration?.()) || 0;
      const at = Number(video?.getCurrentTime?.()) || 0;
      if (!duration || Number.isNaN(at)) return;
      const within = Math.min(1, Math.max(0, at / duration));
      // Rounded to whole percents: a bar is a position, and this keeps a part boundary exactly on its
      // mark instead of a hair short of it through floating point.
      const fraction = Math.round(((part + within) / ids.length) * 100) / 100;
      announceEpisodeProgress(animeId, episode, Math.min(1, fraction));
    };
    report();
    ticker.current = setInterval(report, 1000);
    return () => clearInterval(ticker.current);
  }, [animeId, episode, ids.length, part]);

  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi().then((YT) => {
      if (cancelled || !YT?.Player || !host.current) return;
      const done = (nextPart) => {
        if (cancelled) return;
        if (nextPart <= last) { setPart(nextPart); return; }
        // The end of an episode: stop here and let the viewer choose the next one. The bar is full,
        // because the episode is.
        announceEpisodeProgress(animeId, episode, 1);
        setFinished(true);
      };
      player.current?.destroy?.();
      player.current = new YT.Player(host.current, {
        videoId: videoIds[activePart] || videoIds[0],
        // The next part starts on its own; the first part of an episode waits for nothing either, so
        // pressing an episode is enough to start watching it. A guest does not get controls: the host
        // owns playback, and a guest pressing pause would only fight the next correction.
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1, controls: guest ? 0 : 1, origin: window.location.origin },
        events: {
          onReady: (event) => { if (!cancelled) { setReady(true); setError(""); event.target.playVideo?.(); } },
          onStateChange: (event) => {
            if (cancelled) return;
            const YTState = window.YT?.PlayerState || {};
            if (event.data !== YTState.ENDED) return;
            // Only the host advances an episode; for a guest the host's part change does it.
            if (!guest) done(activePart + 1);
          },
          onError: () => { if (!cancelled) setError("This part could not be played. Try the next episode or another server."); },
        },
      });
    }).catch(() => { if (!cancelled) setError("The video player could not load. Try another server."); });
    return () => { cancelled = true; try { player.current?.destroy?.(); } catch {} player.current = null; };
  }, [animeId, episode, videoIds, activePart, last, guest]);

  // A guest does not drive the player; it is moved to where the host says, within a tolerance so a
  // half-second of network jitter is not a seek. The host's position travels as a clock reading taken
  // one beat up to a second ago, so the room it belongs in is extrapolated while it is playing.
  useEffect(() => {
    if (!guest || !ready) return undefined;
    const correct = () => {
      const target = followRef.current;
      const video = player.current;
      if (!target || !video?.getCurrentTime) return;
      const age = target.serverTime ? Math.max(0, (Date.now() - target.serverTime) / 1000) : 0;
      const wanted = Math.max(0, (Number(target.time) || 0) + (target.playing ? age : 0));
      const drift = Math.abs((Number(video.getCurrentTime()) || 0) - wanted);
      try {
        if (drift > 1.5) video.seekTo(wanted, true);
        const state = video.getPlayerState?.();
        const YTState = window.YT?.PlayerState || {};
        if (target.playing && state !== YTState.PLAYING) video.playVideo?.();
        if (target.playing === false && state === YTState.PLAYING) video.pauseVideo?.();
      } catch { /* a player mid-load is not an error */ }
    };
    correct();
    const timer = setInterval(correct, 1500);
    return () => clearInterval(timer);
  }, [guest, ready]);

  // A browser may refuse to start a guest's video with sound. The host's part and clock still arrive,
  // so the guest is put on the right part and offered one press to join instead of a silent stall.
  useEffect(() => {
    if (!guest || !follow || !ready) return undefined;
    const video = player.current;
    if (!video?.getPlayerState) return undefined;
    const check = () => {
      const target = followRef.current;
      if (!target) return;
      try {
        const state = video.getPlayerState?.();
        const YTState = window.YT?.PlayerState || {};
        setBlockedJoin(target.playing === true && state !== YTState.PLAYING && state !== YTState.BUFFERING);
      } catch { /* a player mid-load is not an error */ }
    };
    check();
    const timer = setInterval(check, 1500);
    return () => clearInterval(timer);
  }, [guest, ready]);

  if (!videoIds.length) return <p className="player-error">No video is configured for this episode yet.</p>;
  const joinPlayback = () => {
    setBlockedJoin(false);
    try { player.current?.playVideo?.(); } catch { /* the host's next beat retries */ }
  };
  return (
    <div className="youtube-parts">
      <div className="youtube-parts-stage">
        <div ref={host} className="youtube-parts-host" title={title} />
        {!ready && !error && <p className="youtube-parts-loading">Loading part {part + 1} of {videoIds.length}…</p>}
        {error && <p className="player-error">{error}</p>}
        {blockedJoin && !error && <button className="join-playback primary" onClick={joinPlayback}>{t("Click to join playback")}</button>}
      </div>
      <div className="youtube-parts-bar">
        <span className="youtube-parts-label">
          {t("Part")}: <strong>{activePart + 1} / {videoIds.length}</strong>
        </span>
        {guest
          ? <span className="youtube-parts-following">{t("Following the host")}</span>
          : videoIds.map((id, index) => (
            <button
              key={id}
              type="button"
              className={`youtube-part${index === activePart ? " is-current" : ""}`}
              aria-current={index === activePart ? "true" : undefined}
              onClick={() => { setFinished(false); setPart(index); }}
            >
              {index + 1}
            </button>
          ))}
        {finished && !guest && <span className="youtube-parts-done">{t("This episode has finished. Choose the next episode to keep watching.")}</span>}
      </div>
    </div>
  );
}

export function RoomAnimePlayer({ selection, isHost, telemetry, onTelemetry }) {
  const { animeId: id, episode, variant, provider } = selection;
  const independentFrame = useRef(null);
  const special = SPECIAL[id] || SPECIAL[getAniListId(id)], p = PROVIDERS[provider] || PROVIDERS.mclaren;
  // These two servers own the room: their players speak a real protocol, so they are chosen before
  // the plain-player branches below ever get a chance to return an unsynchronized frame.
  if (!special && (provider === "pagani" || p.aniPM))
    return <AnipmRoom selection={selection} isHost={isHost} telemetry={telemetry} onTelemetry={onTelemetry} />;
  // Aston Martin stays an independent player: its frame accepts no commands, and its host ignores
  // every start offset tried, so a follow attempt only ever restarted the episode for guests.
  // Koenigsegg is an independent player as well: it reports its clock, and that is all it does
  // reliably, so it feeds the progress bar and nothing else.
  // A part-based title has no frame of its own to share; its player is ours, so it is mounted here
  // before any of the frame branches can claim the selection (an earlier `src = ""` branch used to
  // take it and leave the room with an empty frame that played nothing).
  if (specialIsPartPlayer(special)) return (
    <YouTubeParts
      key={`${id}-${episode}`}
      animeId={id}
      episode={episode}
      ids={specialEpisodeParts(special, episode)}
      title={`${selection.title || "Anime"} — part player`}
      room={{ isHost, playback: telemetry, onPublish: onTelemetry }}
    />
  );
  let src = "";
  if (special?.type === "youtube") src = `https://www.youtube.com/embed/${special.id}`;
  else if (special?.type === "list") src = `https://www.youtube.com/embed/${specialYoutubeId(special, episode)}${special.manualStart ? "?autoplay=0" : ""}`;
  else if (special?.type === "playlist") src = `https://www.youtube.com/embed/videoseries?list=${special.id}`;
  else if (special?.type === "megaplay") src = megaplayUrl(special, episode, variant);
  else if (special?.type === "bilibili") return <BilibiliFrame special={special} episode={episode} title={`${selection.title} — Lamborghini room player`} />;
  else if (p.aniPM) return <AniPM id={id} episode={episode} variant={variant} />; // the plain player, not the room
  else if (p.ferrari) return <FerrariRoom key={`${id}-${episode}`} selection={selection} isHost={isHost} telemetry={telemetry} onTelemetry={onTelemetry} />;
  else if (p.bugatti) return <BugattiFrame title={selection.title || String(id)} episode={episode} iframeTitle={`${selection.title} — independent room player`} />;
  else src = p.url(id, episode, variant);
  if (!special && provider === "mclaren")
    return <AniLinkRoom selection={selection} isHost={isHost} telemetry={telemetry} onTelemetry={onTelemetry} />;
  if (!special && provider === "porsche")
    return <AniEmbedRoom src={src} selection={selection} isHost={isHost} telemetry={telemetry} onTelemetry={onTelemetry} />;
  return (
    <>
      {provider === "koenigsegg" && !special ? (
        <KoenigseggFrame key={`${id}-${episode}-${variant}-${provider}`} title={`${selection.title} — independent room player`} src={src} />
      ) : (
        <div className="player-frame-inner">
          <iframe ref={independentFrame} key={`${id}-${episode}-${variant}-${provider}`} src={src} scrolling="no" title={`${selection.title} — independent room player`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen sandbox={special?.type === "megaplay" ? undefined : p.sandbox} referrerPolicy={p.referrerPolicy || "strict-origin-when-cross-origin"} />
        </div>
      )}
    </>
  );
}

function Spotlight({ heroes, saved, onWatch, onSave, compact }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const current = index % Math.max(1, heroes.length);
  const hero = heroes[current];
  // One banner is painted at a time on a set instead of six stacked behind each other. It looks the
  // same — the others were invisible — and it saves a stick six downloads at boot.
  const tv = isTv();
  const slides = tv && heroes.length ? [heroes[current]] : heroes;
  const activeSlide = tv ? 0 : current;
  // Only the current slide's keepsake is mounted, not one for each pre-rendered banner.
  const keepsake = keepsakeOf(hero);
  
  useEffect(() => {
    const handleVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);
  
  useEffect(() => {
    if (paused || !visible || heroes.length < 2) return;
    const timeout = setTimeout(() => setIndex((i) => (i + 1) % heroes.length), 11000);
    return () => clearTimeout(timeout);
  }, [index, heroes.length, paused, visible]);

  return (
    <section className={`hero spotlight${paused || !visible ? " feature-paused" : ""}${hero ? ` is-${spotlightSizeClass(hero)}` : ""}`} aria-label="Featured anime" aria-roledescription="carousel">
      <span className="xmas-spot-orn xmas-spot-tr" aria-hidden="true" /><span className="xmas-spot-orn xmas-spot-bl" aria-hidden="true" />
      <div className={`spotlight-artwork${keepsake ? " has-keepsake" : ""}`} aria-hidden="true">
        {slides.length ? (
          slides.map((anime, i) => (
            <div key={anime.id} className={`spotlight-image${i === activeSlide ? " active" : ""}`} style={{ backgroundImage: `url(${anime.bannerImage || coverOf(anime)})`, "--feature-backdrop": `url(${anime.bannerImage || coverOf(anime)})`, "--cover-native-width": `${anime.coverNativeWidth || 460}px`, "--banner-native-width": `${anime.bannerNativeWidth || anime.coverNativeWidth || 460}px` }}>
              <picture>
                <source media="(max-width:760px)" srcSet={coverOf(anime)} />
                <img src={anime.bannerImage || coverOf(anime)} alt="" />
              </picture>
            </div>
          ))
        ) : (
          <div className="spotlight-image active" style={{ backgroundImage: `url(${WORLD})` }} />
        )}
        {keepsake && (
          <div className="spotlight-ornament">
            <img key={hero.id} className="ornament-object" src={keepsake} alt="" decoding="async" />
          </div>
        )}
      </div>
      <div className="spotlight-soften" aria-hidden="true" />
      <div className="hero-copy">
        {hero && logoOf(hero) ? (
          <h2 className="hero-wordmark">
            <span className="hero-logo-name">{titleOf(hero)}</span>
            <img className="hero-logo" src={logoOf(hero)} alt="" decoding="async" onError={(e) => e.currentTarget.closest("h2")?.classList.add("logo-missing")} />
          </h2>
        ) : (
          <h2>{hero ? titleOf(hero) : "A world worth getting lost in."}</h2>
        )}
        <div className="hero-meta">
          <span>{hero?.format?.replaceAll("_", " ") || "ANIME"}</span>
          {hero?.seasonYear && <span>{hero.seasonYear}</span>}
          {hero?.averageScore > 0 && <span>★ {(hero.averageScore / 10).toFixed(1)}</span>}
        </div>
        <p>{hero ? clean(hero.description).slice(0, 195) + (clean(hero.description).length > 195 ? "…" : "") : "Find a story that makes you feel everything. Your own little corner of the anime universe."}</p>
        <div className="hero-actions">
          <button className="primary" disabled={!hero} onClick={() => onWatch(hero)}>
            <Play size={17} fill="currentColor" />{hero?.status === "NOT_YET_RELEASED" ? "Explore anime" : "Explore anime"}
          </button>
          <button className="hero-save" disabled={!hero} onClick={() => onSave(hero)}>
            {saved[hero?.id] ? <Check size={18} /> : <Heart size={18} />}My List
          </button>
        </div>
      </div>
      <div className="spotlight-controls">
        <button className="spotlight-step" aria-label="Previous featured anime" disabled={heroes.length < 2} onClick={() => setIndex((i) => (i - 1 + heroes.length) % heroes.length)}><ChevronLeft size={21} /></button>
        <span className="spotlight-count">{String(current + 1).padStart(2, "0")}<span> / {String(Math.max(1, heroes.length)).padStart(2, "0")}</span></span>
        <div className="hero-dots">
          {heroes.map((anime, i) => (
            <button 
              key={anime.id} 
              aria-label={`Feature ${titleOf(anime)}`} 
              aria-pressed={i === current} 
              onClick={() => setIndex(i)} 
              className={i === current ? "active" : ""}
            >
              <span key={i === current ? `progress-${index}` : `dot-${i}`} className="feature-dot-progress" />
            </button>
          ))}
        </div>
        <button className="spotlight-step" aria-label="Next featured anime" disabled={heroes.length < 2} onClick={() => setIndex((i) => (i + 1) % heroes.length)}><ChevronRight size={21} /></button>
        <button className="spotlight-pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play featured slideshow" : "Pause featured slideshow"}>{paused ? <Play size={13} /> : <Pause size={13} />}</button>
      </div>
    </section>
  );
}

// Continue Watching card image, in this order:
//   1. the title's Catbox picture, when it has one;
//   2. the TMDB backdrop for the title;
//   3. the Kitsu banner (the forest default does not count);
//   4. otherwise the cover. The cover is vertical, and the card crops it with object-fit: cover,
//      so it is zoomed in to fill the widescreen frame.
// The cover shows while the lookups are still running, so a card is never empty.
export function HistoryThumb({ anime }) {
  const [banner, setBanner] = useState("");
  const name = titleOf(anime);
  const mal = Number(anime.idMal) || getMalId(anime.idAniList) || (!anime.idAniList ? Number(anime.id) : 0) || 0;
  const ani = Number(anime.idAniList) || getAniListId(mal) || 0;
  const kitsuKey = mal ? `malId=${encodeURIComponent(mal)}` : ani ? `aniListId=${encodeURIComponent(ani)}` : "";
  useEffect(() => {
    let cancel = false;
    setBanner("");
    (async () => {
      const catbox = userTitleBackdropCandidates(mal, ani)[0];
      if (catbox) return catbox;
      const tmdb = await fetchTMDbBannerCached(name).catch(() => null);
      if (tmdb) return tmdb;
      const kitsu = kitsuKey ? await loadKitsuBanner(kitsuKey).catch(() => "") : "";
      if (kitsu && kitsu !== KITSU_DEFAULT_BANNER) return kitsu;
      return "";
    })().then((url) => { if (!cancel) setBanner(url || ""); });
    return () => { cancel = true; };
  }, [name, kitsuKey, mal, ani]);
  return <Thumb anime={{ ...anime, bannerImage: banner }} banner />;
}

function HistoryShelf({ items, onWatch, onRemove, onExplore }) {
  const t = useT();
  const row = useRef(null);
  return (
    <section className="home-history" aria-label="Continue Watching">
      <div className="section-heading">
        <div><h2>{t("Continue Watching")}</h2><p>{t("Your story, right where you left your episode selection.")}</p></div>
        {xmasRow(["candle.png", "lantern.png", "robin.png"])}
        {items.length > 0 && (
          <div className="shelf-actions">
            <svg className="ribbon-knot" viewBox="0 0 36 28" aria-hidden="true"><path d="M18 13C2 -4 0 18 18 13C34 -4 36 18 18 13M18 13L9 25M18 13L25 25" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
            <span className="shelf-total">{items.length} {items.length === 1 ? "story" : "stories"}</span>
            <HeartRibbon title="Continue Watching" onLeft={() => moveShelf(row.current, -1)} onRight={() => moveShelf(row.current, 1)}/>
          </div>
        )}
      </div>
      {items.length ? (
        <div className="home-history-row" ref={row}>
          {items.map((anime) => (
            <article className="resume-card" key={anime.id}>
              <div className="resume-art">
                <button onClick={() => onWatch(anime, anime.episode, anime.variant)} aria-label={`Resume ${titleOf(anime)} episode ${anime.episode}`}>
                  <HistoryThumb anime={anime} />
                  <span className="resume-play"><Play size={21} fill="currentColor" /></span>
                  <span className="resume-episode">EP {String(anime.episode).padStart(2, "0")}</span>
                </button>
                <button
                  className="resume-remove"
                  aria-label={`Remove ${titleOf(anime)} from history`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(anime.id);
                  }}
                >
                  <X size={12} strokeWidth={3} />
                </button>
              </div>
              <button className="resume-title" onClick={() => onWatch(anime, anime.episode, anime.variant)}>{titleOf(anime)}</button>
              <p>Episode {anime.episode} <span>·</span> {(anime.variant || "sub").toUpperCase()} <span>·</span> Resume selection</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="home-empty">
          <span className="home-empty-icon"><Play size={23} /></span>
          <div><h3>{t("Your next chapter awaits")}</h3><p>Start an anime. Your last selected episode will be waiting here.</p></div>
          <button className="text-link" onClick={onExplore}>{t("Explore anime")} <ChevronRight size={15} /></button>
        </div>
      )}
    </section>
  );
}

function ServerFolder({ provider, onProvider }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!container.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div className="server-folder" ref={container}>
      <button ref={trigger} className={`server-folder-trigger${open ? " open" : ""}`} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="server-folder-options">
        <span className="folder-icon">{open ? <FolderOpen size={21} /> : <Folder size={21} />}</span>
        <span><strong>{t("Servers")}</strong><small>{PROVIDERS[provider].label}{PROVIDERS[provider].note ? ` · ${PROVIDERS[provider].note}` : ""}</small></span>
        <span className="folder-count">{Object.keys(PROVIDERS).length}</span>
        <ChevronDown className="folder-chevron" size={16} />
      </button>
      <div id="server-folder-options" className={`server-folder-content${open ? " expanded" : ""}`} inert={!open}>
        <div>
          <p className="folder-help">{t("Choose a server. If one is unavailable, try another.")}</p>
          <div className="server-options" role="radiogroup" aria-label="Playback server">
            {Object.entries(PROVIDERS).map(([key, p]) => (
              <button key={key} role="radio" aria-checked={key === provider} className={key === provider ? "active" : ""} onClick={() => { onProvider(key); setOpen(false); trigger.current?.focus(); }}>
                <span className="server-file-icon"><Play size={14} /></span>
                <span><strong>{p.label}</strong><small>{p.note || (p.variant ? "Sub & dub" : "Available audio")}</small></span>
                {key === provider ? <Check size={16} /> : <ChevronRight size={14} />}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SectionHeading({ title, action }) {
  const t = useT();
  return <div className="section-heading"><h2>{title}</h2>{action && <button onClick={action}>{t("See all")} <ChevronRight size={14} /></button>}</div>;
}

function PageTitle({ eyebrow, title, subtitle, decor = false }) {
  return <div className="page-title"><span className="eyebrow">{eyebrow}</span><h1>{title}<span>.</span>{decor && <span className="xmas-list-orn xmas-lo-title" aria-hidden="true" />}</h1><p>{subtitle}</p></div>;
}

function ErrorNotice({ text, retry }) {
  const t = useT();
  return <div className="error-notice glass" role="alert"><p>{text}</p>{retry && <button onClick={retry}><RefreshCw size={15} />{t("Try again")}</button>}</div>;
}

function Empty({ title = "Nothing here just yet", text, action }) {
  const t = useT();
  return <div className="empty-state glass"><span className="empty-orb"><Leaf size={33} /></span><h2>{title}</h2><p>{text}</p>{action && <button className="primary" onClick={action}>{t("Explore anime")} <ChevronRight size={16} /></button>}</div>;
}

// Second line under a card. For You cards from Tenrai have no format, so they show how many
// recommendations they got instead of a generic label.
function cardMeta(anime) {
  if (anime.format) return anime.format.replaceAll("_", " ");
  if (typeof anime.recommendedBy === "number") {
    const n = anime.recommendedBy;
    return n > 0 ? `${n} ${n === 1 ? "recommendation" : "recommendations"}` : "Recommended";
  }
  return "ANIME";
}

function AnimeCard({ anime, saved, onWatch, onSave, showPredictionSpace = false }) {
  const hasPrediction = Number.isFinite(anime.predictedRating);
  return (
    <article className="anime-card">
      {(hasPrediction || showPredictionSpace) && <div className="card-prediction" aria-label={hasPrediction ? `Predicted rating: ${anime.predictedRating.toFixed(1)} out of 10` : undefined} aria-hidden={hasPrediction ? undefined : true}>
        {hasPrediction && <><span aria-hidden="true">✧</span> {anime.predictedRating.toFixed(1)} <small>predicted</small></>}
      </div>}
      <div className="poster">
        <button className="poster-link" onClick={() => onWatch(anime)} aria-label={`Open ${titleOf(anime)}`}>
          <Thumb anime={anime} />
          <span className="poster-play"><Play size={21} fill="currentColor" /></span>
        </button>
        {anime.averageScore > 0 && <span className="rating">★ {(anime.averageScore / 10).toFixed(1)}</span>}
        <button className={`save-heart ${saved ? "saved" : ""}`} onClick={() => onSave(anime)} aria-label={`${saved ? "Remove" : "Save"} ${titleOf(anime)}`}>
          <Heart size={15} fill={saved ? "currentColor" : "none"} />
        </button>
        {anime.status === "NOT_YET_RELEASED" && <span className="coming-tag">UPCOMING</span>}
      </div>
      <button className="card-name" onClick={() => onWatch(anime)}>{titleOf(anime)}</button>
      {anime.importManaged && <span className="import-rating">{anime.importProvider === "mal" ? "MyAnimeList" : "AniList"} · {anime.importedScore}/10</span>}
      <div className="card-meta">{cardMeta(anime)}{anime.seasonYear && <><span>·</span> {anime.seasonYear}</>}</div>
    </article>
  );
}

function AnimeGrid({ items, loading, saved, onWatch, onSave, empty }) {
  if (loading) return <div className="anime-grid">{Array.from({ length: 12 }, (_, i) => <div className="skeleton-card" key={i}><div /><span /><small /></div>)}</div>;
  if (!items.length) return <Empty text={empty} />;
  return <div className="anime-grid">{items.map((a) => <AnimeCard key={a.id} anime={a} saved={!!saved[a.id]} onWatch={onWatch} onSave={onSave} />)}</div>;
}

function HeartRibbon({title,onLeft,onRight}) {
  const strandId=React.useId().replaceAll(":", "");
  return <div className="heart-ribbon-controls">
    <svg className="heart-ribbon-tails" viewBox="0 0 84 180" aria-hidden="true">
      <path d="M47 54 C30 78 51 99 34 125 S25 150 30 160 M48 54 C63 79 43 101 57 123 S67 145 60 153" fill="none" stroke="#579c73" strokeWidth="1.35" strokeLinecap="round"/>
    </svg>
    <svg className="heart-ribbon-shape" viewBox="0 0 84 62" aria-hidden="true">
      <defs><linearGradient id={strandId} x1="0%" y1="0%" x2="85%" y2="100%"><stop stopColor="#a9d5a8"/><stop offset=".4" stopColor="#4e916c"/><stop offset=".7" stopColor="#7eb88c"/><stop offset="1" stopColor="#397e60"/></linearGradient></defs>
      <g transform="rotate(-12 42 31)">
        <path d="M42 55 C28 43 5 35 5 21 C5 4 27 1 42 15 C57 1 79 4 79 21 C79 35 56 44 42 55" fill="none" stroke={`url(#${strandId})`} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M8 22 C7 8 26 4 40 16 M46 14 C58 5 72 8 75 16" fill="none" stroke="#e4f5d7" strokeWidth=".65" strokeLinecap="round" opacity=".8"/>
      </g>
    </svg>
    <button className="shelf-arrow" aria-label={`Scroll ${title} left`} onClick={onLeft}><ChevronLeft size={17}/></button>
    <button className="shelf-arrow" aria-label={`Scroll ${title} right`} onClick={onRight}><ChevronRight size={17}/></button>
  </div>;
}

// One title moves per tap, whether the row is being dragged on a phone or nudged with the arrows.
function moveShelf(row, direction) {
  stepShelf(row, direction, scrollBehaviour());
}

// A row of three Christmas ornaments (file names from /christmas/deco), set on a section heading.
function xmasRow(names) {
  return <span className="xmas-head-row" aria-hidden="true">{names.map((n) => <span key={n} className="xmas-hr" style={{ backgroundImage: `url(/christmas/deco/${n})` }} />)}</span>;
}
// Each Home section gets its own three ornaments, so no two sections match.
const HOME_ROW_DECO = {
  popular: ["gift.svg", "mistletoe.svg", "star.svg"],
  season: ["wreath.svg", "stocking.svg", "pinecone.svg"],
  upcoming: ["snowman.svg", "mitten.svg", "berries.svg"],
};

function Shelf({ title, subtitle, items, loading, saved, onWatch, onSave, onAll, ornaments }) {
  const t = useT();
  const ref = useRef(null);
  // A television draws a shelf in one row and scrolls it sideways, so cards beyond the first
  // sixteen are never on screen at once. Not building them is the cheapest frame the stick can get.
  const shown = isTv() && items.length > 16 ? items.slice(0, 16) : items;
  const showPredictionSpace = shown.some(anime => Number.isFinite(anime.predictedRating));
  return (
    <section className="shelf">
      <div className="section-heading">
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        {ornaments && xmasRow(ornaments)}
        <div className="shelf-actions">
          <svg className="ribbon-knot" viewBox="0 0 36 28" aria-hidden="true"><path d="M18 13C2 -4 0 18 18 13C34 -4 36 18 18 13M18 13L9 25M18 13L25 25" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
          {onAll && <button onClick={onAll}>{t("See all")} <ChevronRight size={13} /></button>}
          <HeartRibbon title={title} onLeft={() => moveShelf(ref.current, -1)} onRight={() => moveShelf(ref.current, 1)}/>
        </div>
      </div>
      <div className="shelf-row" ref={ref}>
        {loading ? Array.from({ length: 5 }, (_, i) => <div className="skeleton-card" key={i}><div /><span /><small /></div>) : shown.map((a) => <AnimeCard key={a.id} anime={a} saved={!!saved[a.id]} onWatch={onWatch} onSave={onSave} showPredictionSpace={showPredictionSpace} />)}
      </div>
      {!loading && !items.length && <p className="muted">{t("No titles available right now.")}</p>}
    </section>
  );
}

function MiniAnime({ anime, onWatch }) {
  return (
    <button className="mini-anime" onClick={() => onWatch(anime)}>
      <Thumb anime={anime} />
      <span><strong>{titleOf(anime)}</strong><small>{anime.format?.replaceAll("_", " ") || "Anime"}{anime.averageScore ? ` · ★ ${(anime.averageScore / 10).toFixed(1)}` : ""}</small></span>
      <ChevronRight size={15} />
    </button>
  );
}

// Pagani: ani.pm's own player page, framed directly, asked for burned-in subtitles first and plainly
// second, and mirrored across the domains they publish.
//
// Why mirrors matter here: ani.pm lists its own domains on every page ("a lot of domains have been
// taken down"), with anipm.pk as the main one and ani.pm fourth. A domain that has been taken down
// still answers, it just stops serving the player — which is exactly what "this title is not
// available" looks like from the outside. So each subtitle attempt is tried on the mirror their watch
// pages use, and a frame that stays silent moves to the next mirror instead of giving up.
//
// The order of attempts is what was asked for: hard subtitles preferred first, soft second. Hard is
// `hardsub=1`, a preference in their documentation ("where the episode has one"), so it is safe to ask
// for on every episode; soft is the plain embed their own site hands a visitor.
function AniPM({ id, episode, variant, startAt = 0 }) {
  const [step, setStep] = useState(0); // 0: hard, on the first mirror. Then mirrors, then soft.
  const [exhausted, setExhausted] = useState(false);
  const plan = useMemo(() => paganiPlan(), []);
  const current = plan[Math.min(step, plan.length - 1)];
  const src = anipmUrl(id, episode, variant, { ...(current.hard ? { hardsub: "1" } : {}), ...(startAt > 0 ? { start: String(startAt) } : {}) }, { api: false, origin: current.origin });

  useEffect(() => {
    let cancelled = false;
    setExhausted(false);
    const advance = () => {
      if (cancelled) return;
      if (step + 1 < plan.length) setStep(step + 1);
      else setExhausted(true);
    };
    // A frame has no error event of its own, so silence is the only failure signal available to us.
    const timer = setTimeout(advance, PAGANI_RETRY_MS);
    const onMessage = (event) => {
      if (cancelled) return;
      const signal = paganiSignal(messageData(event.data));
      if (!signal) return;
      clearTimeout(timer);
      if (signal === "failed") advance();
    };
    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [id, episode, variant, step, plan]);

  // A new title, episode or audio language starts again at the top of the plan.
  const planKey = `${id}-${episode}-${variant}`;
  const planKeyRef = useRef(planKey);
  if (planKeyRef.current !== planKey) {
    planKeyRef.current = planKey;
    if (step !== 0) setStep(0);
  }

  if (exhausted)
    return (
      <p className="player-error">
        This title did not start on this server. Try another server, or open it on ani.pm.
      </p>
    );

  return (
    <iframe
      key={`${id}-${episode}-${variant}-${step}`}
      className="anipm-embed"
      title="Anime player"
      src={src}
      allow={ANIPM_ALLOW}
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
function episodeTitle(value, number) {
  const text=String(value || "").replace(/^(?:episode|ep\.?)\s*\d+\s*(?:[-–—:.]\s*)?/i, "").replace(/^\d+\s*[-–—:.]\s*/, "").trim();
  return text || `Episode ${number}`;
}

// Resolve the same title backdrop when entering via resume/direct navigation.
// The already displayed image is carried from TitlePage whenever available.
function useEpisodeTitleBanner(anime, detail, identitySettled) {
  const known = anime.titlePageBackdrop || "";
  const mal = anime.idMal || getMalId(anime.idAniList) || (!anime.idAniList ? anime.id : 0);
  const ani = anime.idAniList || getAniListId(Number(mal));
  const sameDetail = Number(detail?.idMal || detail?.id) === Number(mal);
  const current = sameDetail ? detail : anime;
  const names = [anime.title?.english, anime.title?.romaji, anime.title?.native, current.title?.english, current.title?.romaji, current.title?.native]
    .filter((name, index, all) => typeof name === "string" && name.trim() && all.indexOf(name) === index);
  const historyName = titleOf(anime);
  const historyPreferred = prefersHistoryBackdrop(mal, names);
  const cover = historyPreferred ? historyCover(anime) : "";
  const waitingForDetail = Boolean(mal && !identitySettled && (!current.format || !current.seasonYear));
  const key = JSON.stringify([mal, ani, names, current.format || anime.format || "", current.seasonYear || anime.seasonYear || null, historyPreferred, historyName, cover]);
  const [resolved, setResolved] = useState({ key: "", sources: [] });
  useEffect(() => {
    if (known || waitingForDetail) return undefined;
    let cancelled = false;
    const [malId, aniId, terms, format, year, historyFirst, name, historyPoster] = JSON.parse(key);
    const idParam = malId ? `malId=${encodeURIComponent(malId)}` : aniId ? `aniListId=${encodeURIComponent(aniId)}` : "";
    Promise.all([
      historyFirst ? fetchTMDbBannerCached(name).catch(() => null) : Promise.resolve(null),
      fetchTMDbTitleBanner({ names: terms, format, year }).catch(() => null),
      idParam ? loadKitsuBanner(idParam, { timeout: 30000 }).catch(() => "") : Promise.resolve(""),
    ]).then(([history, tmdb, kitsu]) => {
      const selected = history || (historyFirst ? historyPoster : "") || preferredTitleBackdrop(malId) || tmdb;
      if (!cancelled) setResolved({ key, sources: [...new Set([
        ...userTitleBackdropCandidates(malId, aniId), ...artPicture(selected),
        ...artPicture(historyFirst && history ? historyPoster : ""), ...artPicture(kitsu === KITSU_DEFAULT_BANNER ? "" : kitsu),
      ])] });
    });
    return () => { cancelled = true; };
  }, [known, key, waitingForDetail]);
  return known ? [...new Set([known, ...artPicture(known)])] : !waitingForDetail && resolved.key === key ? resolved.sources : [];
}

function WatchTaskbar({ detail, logo, artwork, portrait = false, onBack, onHome, onDiscover, onList, accountControl }) {
  const t = useT();
  return (
    <header
      className={`watch-player-header${portrait ? " watch-player-header-portrait" : ""}`}
      aria-label="Watch navigation"
      style={artwork ? { "--watch-header-art": `url("${artwork}")` } : undefined}
    >
      {artwork && <div className="watch-header-art" aria-hidden="true"><span /><span /></div>}
      <div className="watch-header-identity">
        <div className="watch-header-brand-block">
          <div className="watch-header-brand-row">
            <button className="watch-title-back" onClick={onBack} aria-label="Back to title page" title="Back to title page"><ChevronLeft size={18} /></button>
            <button className="watch-nav-brand" onClick={onHome} aria-label={t("Crystal Tears home")}>
              <img src="/site-icon.jpg" alt="" /><span>Crystal<span>Tears</span><small>{t("A LITTLE ESCAPE, EVERY DAY")}</small></span>
            </button>
          </div>
          {!portrait && <div className="watch-header-titleline">
            <div className="watch-title-current" role="img" aria-label={titleOf(detail)}>
              <TitleLogo logo={logo} className="watch-title-logo" />
            </div>
          </div>}
        </div>
        <nav className="watch-nav-primary" aria-label={t("Main navigation")}>
          <button onClick={onHome} aria-label="Home"><Home size={17} /><span>Home</span></button>
          <button onClick={onDiscover} aria-label="Discover"><Compass size={17} /><span>Discover</span></button>
          <button onClick={onList} aria-label="My List"><Heart size={17} /><span>My List</span></button>
        </nav>
        {accountControl && <div className="watch-nav-account">{accountControl}</div>}
      </div>
    </header>
  );
}

export function WatchPage({ anime, christmasOn = false, lightsSettings, autoNext = false, autoNextAt = 0.98, episode, onEpisode, variant, onVariant, provider, onProvider, saved, onSave, onBack, onHome, onDiscover, onList, accountControl, onWatch, onLoaded, onHostParty }) {
  const t = useT();
  const landscapeWatch = useLandscapeWatch();
  // Desktop theatre mode (ambience only): the player fills the height between the ribbon and the bottom string.
  const [theatre, setTheatre] = useState(false);
  const ambienceOn = !!(christmasOn && lightsSettings?.ambience);
  const theatreOn = theatre && ambienceOn;
  const [detail, setDetail] = useState(anime);
  const [settledDetailId, setSettledDetailId] = useState("");
  const playerId = anime.idAniList || getAniListId(anime.id) || anime.id;
  const special = SPECIAL[playerId];
  const titleBannerOnly = !!special?.titleBannerCovers;
  const titleBannerSources = useEpisodeTitleBanner(anime, detail, settledDetailId === String(anime.id));
  const titleMalId = Number(anime.idMal || getMalId(anime.idAniList) || (!anime.idAniList ? anime.id : 0));
  const featuredTitle = featured.find((item) => Number(item.idMal || item.id) === titleMalId);
  const watchLogo = useTitleLogo({ anime, detail, knownLogo: curatedTitleLogo(anime), identitySettled: settledDetailId === String(anime.id) });
  const [loadedPlayerLogo, setLoadedPlayerLogo] = useState("");
  const playerLogoReady = Boolean(watchLogo && loadedPlayerLogo === watchLogo);
  const artMeta = { bannerOnly: titleBannerOnly, title: titleOf(anime), alt: anime.title?.romaji || "", year: anime.seasonYear || "", episodes: anime.episodes || "", format: anime.format, aniListId: anime.idAniList, grouped: !!SPECIAL[anime.idAniList || getAniListId(anime.id) || anime.id]?.groups };
  const extraArt = useEpisodeImages(anime.id, artMeta);
  const frameRef = useRef(null);
  // Phones: theatre mode asks for fullscreen and a landscape lock, so the screen rotates; the landscape theatre layout applies.
  const phoneTheatreRef = useRef(false);
  const theatreClick = async () => {
    if (theatre) { setTheatre(false); return; }
    setTheatreBase(frameRef.current?.offsetHeight || 0);
    if (window.matchMedia?.("(pointer: coarse)").matches) {
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        await screen.orientation.lock("landscape");
        phoneTheatreRef.current = true;
      } catch { /* this browser cannot rotate the screen: theatre still applies in landscape */ }
    }
    setTheatre(true);
  };
  // Leaving theatre mode on a phone unlocks the screen and leaves fullscreen.
  useEffect(() => {
    if (theatreOn || !phoneTheatreRef.current) return;
    phoneTheatreRef.current = false;
    try { screen.orientation?.unlock?.(); } catch { /* ignore */ }
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, [theatreOn]);
  // If the browser leaves fullscreen (back gesture), leave theatre mode too.
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement && phoneTheatreRef.current) setTheatre(false); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  // Theatre mode: a tap outside the player's sides, or Escape, leaves theatre mode. The page dim steps aside while it is on.
  useEffect(() => {
    if (!theatreOn) return undefined;
    document.documentElement.classList.add("xmas-theatre");
    const onDown = (e) => {
      if (e.target.closest?.("button,a,input,select,textarea,iframe")) return;
      const r = frameRef.current?.getBoundingClientRect();
      if (r && (e.clientX < r.left || e.clientX > r.right)) setTheatre(false);
    };
    const onKey = (e) => { if (e.key === "Escape") setTheatre(false); };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.classList.remove("xmas-theatre");
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [theatreOn]);
  const [theatreBase, setTheatreBase] = useState(0);
  const [error, setError] = useState("");
  const [episodePage, setEpisodePage] = useState(() => Math.floor((episode - 1) / 24));
  const [expanded, setExpanded] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [tab, setTab] = useState("Episodes");
  const [poster, setPoster] = useState({ id: "", url: "" });
  const posterUrl = poster.id === anime.id ? poster.url : "";
  const watchHeaderArtwork = titleBannerSources[0] || posterUrl || coverOf(detail);

  useEffect(() => { setEpisodePage(Math.floor((episode - 1) / 24)); }, [episode, anime.id]);

  // Blurred player background: vertical poster from TVMaze, else TMDB, else the cover.
  useEffect(() => {
    let cancel = false;
    setPoster({ id: "", url: "" });
    const name = titleOf(anime);
    const alt = anime.title?.romaji || "";
    const year = anime.seasonYear || "";
    apiJson(`/api/anime-poster?title=${encodeURIComponent(name)}&alt=${encodeURIComponent(alt)}&year=${encodeURIComponent(year)}`, { timeout: 15000 })
      .then((d) => d.poster?.url || fetchTMDbPoster(name))
      .catch(() => fetchTMDbPoster(name))
      .then((url) => { if (!cancel) setPoster({ id: anime.id, url: url || "" }); })
      .catch(() => {});
    return () => { cancel = true; };
  }, [anime.id]);

  useEffect(() => {
    let cancel = false;
    setDetail(anime); setError(""); setExpanded(false); setSimilar([]);
    
    Promise.all([
      fetchJikan(`anime/${anime.id}/full`),
      fetchJikan(`anime/${anime.id}/recommendations`)
    ])
    .then(([fullData, recData]) => {
      if (cancel) return;
      const mappedDetail = mapJikanAnime(fullData.data);
      setDetail({ ...mappedDetail, idAniList: anime.idAniList });
      // Jikan can return a long recommendations list (and occasional duplicate
      // entries). Keep the first 11 unique titles other than the current anime.
      const recommendations = Array.isArray(recData.data) ? recData.data : [];
      const seen = new Set();
      const limitedSimilar = [];
      for (const item of recommendations) {
        const mapped = mapJikanAnime(item.entry);
        if (!mapped || !mapped.id) continue;
        const key = String(mapped.id);
        if (key === String(anime.id) || seen.has(key)) continue;
        seen.add(key);
        limitedSimilar.push(mapped);
        if (limitedSimilar.length >= SIMILAR_LIMIT) break;
      }
      setSimilar(limitedSimilar);
      onLoaded({ ...mappedDetail, idAniList: anime.idAniList });
    })
    .catch((e) => { if (!cancel) setError(e.message); })
    .finally(() => { if (!cancel) setSettledDetailId(String(anime.id)); });
    
    return () => { cancel = true; };
  }, [anime.id]);

  const p = PROVIDERS[provider];
  const malId = Number(anime.idMal || anime.id);
  // Grouped specials use group numbers, not one-to-one MAL episode numbers.
  const fillerEnabled = !special?.groups;
  const [fillerEpisodes, setFillerEpisodes] = useState(() => new Set());

  useEffect(() => {
    let cancel = false;
    setFillerEpisodes(new Set());
    if (!fillerEnabled || !Number.isSafeInteger(malId) || malId < 1) {
      return () => { cancel = true; };
    }
    fetchFillerEpisodes(malId)
      .then((numbers) => { if (!cancel) setFillerEpisodes(numbers); })
      .catch(() => {});
    return () => { cancel = true; };
  }, [malId, fillerEnabled]);

  // Resume where this episode was left off on this device. Read once per episode and server, so the
  // player URL stays still while the episode plays: a start offset in the URL for the players that
  // take one (McLaren, Aston Martin, Hennessey, Pagani, Bugatti; Koenigsegg takes both the start offset and the seek), and a seek command for the
  // players that accept one (Porsche, Koenigsegg, Ferrari).
  const resumeAt = useMemo(() => resumeSecondsFor(playerId, episode), [playerId, episode, provider]);
  usePlayerResume({ protocol: special?.progress || p.progress, seconds: resumeAt, frameRef, enabled: !special, mountKey: `${playerId}-${episode}-${provider}-${variant}` });

  let src = "";
  if (special?.type === "youtube") src = `https://www.youtube.com/embed/${special.id}`;
  else if (special?.type === "playlist") src = `https://www.youtube.com/embed/videoseries?list=${special.id}`;
  else if (specialIsPartPlayer(special)) src = "";
  else if (special?.type === "list") src = `https://www.youtube.com/embed/${specialYoutubeId(special, episode)}?autoplay=${special.manualStart ? 0 : 1}`;
  else if (special?.type === "megaplay") src = megaplayUrl(special, episode, variant);

  else if (p.bugatti) src = "";
  else if (!p.aniPM && !p.ferrari) {
    src = p.url(playerId, episode, variant);
    if (resumeAt > 0 && provider === "mclaren") src += `&start=${resumeAt}`;
    else if (resumeAt > 0 && provider === "astonmartin") src += `&t=${resumeAt}`;
    else if (resumeAt > 0 && provider === "koenigsegg") src += `&start=${resumeAt}`;
    else if (resumeAt > 0 && provider === "hennessey") src += `&startAt=${resumeAt}`;
  }
  const episodeEnabled = specialEpisodesSelectable(special);
  const total = specialEpisodeTotal(special, detail?.episodes || 0);
  const { fractions: episodeProgress, remainingSeconds } = useEpisodeProgress({ animeId: playerId, episode, provider, protocol: special?.progress || p.progress, special, src, frameRef });
  // Autoplay needs a progress feed from this player. A player without one gets a note instead.
  const progressFeed = Boolean(special?.progress || p.progress);
  const canAutoNext = autoNext && progressFeed && episodeEnabled && total > 0 && episode < total && detail?.status !== "NOT_YET_RELEASED";
  const autoNextSeen = useRef({ episode: null, last: 0 });
  useEffect(() => {
    const now = episodeProgress[episode];
    const left = remainingSeconds?.[episode];
    if (typeof now !== "number" && typeof left !== "number") return;
    const seen = autoNextSeen.current;
    if (seen.episode !== episode) { autoNextSeen.current = { episode, last: now, lastLeft: left }; return; }
    // Seconds from the end first (99% means the last 2 seconds); a player that
    // never reports a duration still crosses by percentage.
    const crossed = typeof left === "number" && typeof seen.lastLeft === "number"
      ? crossedAutoNextSeconds(seen.lastLeft, left, autoNextAt)
      : crossedAutoNext(seen.last, now, autoNextThreshold(autoNextAt));
    seen.last = now;
    seen.lastLeft = left;
    if (crossed && canAutoNext) onEpisode(episode + 1);
  }, [episodeProgress, remainingSeconds, episode, canAutoNext, autoNextAt]);

  // A full soft-green glass card marks episodes already opened on this device.
  const [visitedEpisodes, setVisitedEpisodes] = useState(() => loadVisitedEpisodes(malId));
  useEffect(() => {
    setVisitedEpisodes(loadVisitedEpisodes(malId));
  }, [malId]);
  useEffect(() => {
    const current = Number(episode);
    if (
      !Number.isSafeInteger(malId) || malId < 1 ||
      !Number.isSafeInteger(current) || current < 1 ||
      (total && current > total) ||
      detail?.status === "NOT_YET_RELEASED"
    ) return;
    setVisitedEpisodes((prev) => {
      if (prev.has(current)) return prev;
      const next = new Set(prev);
      next.add(current);
      return next;
    });
    markVisitedEpisode(malId, current);
  }, [malId, episode, total, detail?.status]);

  const episodeArtwork = useMemo(() => {
    const map = new Map(extraArt.items.map((e) => [e.number, e]));
    return map;
  }, [extraArt.items]);

  const max = total || 99999;
  const episodeCount = total || Math.max(episode, (episodePage + 1) * 24);
  const pageCount = Math.max(1, Math.ceil(episodeCount / 24));
  const firstEpisode = episodePage * 24 + 1;
  const visibleEpisodes = Array.from({ length: Math.max(0, Math.min(24, episodeCount - episodePage * 24)) }, (_, i) => firstEpisode + i);

  if (!landscapeWatch) return (
    <div className="watch-page">
      <WatchTaskbar detail={detail} logo={watchLogo} artwork={watchHeaderArtwork} portrait onBack={onBack} onHome={onHome} onDiscover={onDiscover} onList={onList} accountControl={accountControl} />
      <div className="watch-layout">
        <section className="watch-main glass" style={{ "--player-backdrop": `url("${posterUrl || coverOf(detail)}")` }}>
          <div className="player-title">
            <div className={`watch-player-title-group${playerLogoReady ? " has-logo" : ""}`}>
              <TitleLogo
                logo={watchLogo}
                className="watch-player-logo"
                onLoad={() => setLoadedPlayerLogo(watchLogo)}
                onError={() => setLoadedPlayerLogo("")}
              />
              <h1 className={playerLogoReady ? "watch-visually-hidden" : ""}>{titleOf(detail)}</h1>
            </div>
            <span>{special?.parts ? specialEpisodeName(special, episode) || `Episode ${episode}` : special?.groups ? special.groups[episode - 1] : `Episode ${episode}`}</span>
          </div>
          {specialEpisodeWarning(special, episode) && <p role="note" className="provider-note">{specialEpisodeWarning(special, episode)}</p>}
          <div className="player-frame" ref={frameRef}><PlayerLights frameRef={frameRef} enabled={!!(christmasOn && lightsSettings?.ambience)} lights={lightsSettings} /><div className="xmas-pf-layer" aria-hidden="true"><span className="xmas-pf xmas-pf-holly" /><span className="xmas-pf xmas-pf-cane" /><span className="xmas-pf xmas-pf-bow" /><span className="xmas-pf xmas-pf-bell" /></div>
            {detail?.status === "NOT_YET_RELEASED" ? (
              <div className="unreleased"><CalendarDays size={40} /><h2>{t("Good things are worth waiting for.")}</h2><p>This anime hasn’t been released yet. Save it to your list.</p></div>

            ) : specialIsPartPlayer(special) ? (
              <YouTubeParts
                key={`${playerId}-${episode}`}
                animeId={playerId}
                episode={episode}
                ids={specialEpisodeParts(special, episode)}
                title={`${titleOf(anime)} — part player`}
              />

            ) : special?.type === "bilibili" ? (
              <BilibiliFrame special={special} episode={episode} title={`${titleOf(anime)} — Lamborghini player`} />
            ) : !special && p.aniPM ? (
              <AniPM id={playerId} episode={episode} variant={variant} startAt={resumeAt} />

            ) : !special && p.ferrari ? (
              <FerrariFrame key={`${provider}-${anime.id}`} title={titleOf(anime)} episode={episode} iframeTitle={`${titleOf(anime)} player`} startAt={resumeAt} />
            ) : !special && p.bugatti ? (
              <BugattiFrame key={`${provider}-${anime.id}`} title={titleOf(anime)} episode={episode} iframeTitle={`${titleOf(anime)} player`} startAt={resumeAt} />
            ) : provider === "koenigsegg" && !special ? (
              <KoenigseggFrame key={`${playerId}-${episode}-${provider}-${variant}`} title={`${titleOf(anime)} player`} src={src} />
            ) : (
              <div className="player-frame-inner">
                <iframe key={`${playerId}-${episode}-${provider}-${variant}`} title={`${titleOf(anime)} player`} src={src} frameBorder="0" scrolling="no" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen sandbox={special?.type === "megaplay" ? undefined : p.sandbox} referrerPolicy={p.referrerPolicy || "strict-origin-when-cross-origin"} />
              </div>
            )}
          </div>
          <div className="playback-controls">
            {episodeEnabled && (
              <>
                <button className="soft-button" disabled={episode <= 1 || detail?.status === "NOT_YET_RELEASED"} onClick={() => onEpisode(episode - 1)}><ChevronLeft size={16} />{t("Previous")}</button>
                <span className="episode-current">Episode <strong>{episode}</strong>{total > 0 && <span> / {total}</span>}</span>
                <button className="soft-button" disabled={episode >= max || detail?.status === "NOT_YET_RELEASED"} onClick={() => onEpisode(episode + 1)}>{t("Next")}<ChevronRight size={16} /></button>
              </>
            )}
            {autoNext && !progressFeed && <p className="watch-autonext-note">Autoplay can't follow this player, so use Next to change episodes.</p>}
            {((!special && (p.ferrari || p.porsche || provider === "koenigsegg")) || isYouTubeSpecial(special)) && canFullscreen() && <button className="soft-button" onClick={() => enterFullscreen(frameRef.current)}><Maximize size={15} />{t("Full screen")}</button>}
            {((!special && p.variant) || special?.type === "megaplay") && <select aria-label="Audio language" value={variant} onChange={(e) => onVariant(e.target.value)}><option value="sub">{t("Subtitled")}</option><option value="dub">{t("Dubbed")}</option></select>}
          </div>
          {ambienceOn && <button type="button" className="soft-button xmas-theatre-btn xmas-theatre-portrait" aria-pressed={theatreOn} onClick={theatreClick}><Maximize size={15} />{theatreOn ? "Exit theatre mode" : "Theatre mode"}</button>}
          <div className="watch-party-mini"><button onClick={onHostParty} aria-label="Host a watch party"><Users size={15} /><span>watch with friends</span><span className="party-tiny-dot" /></button></div>
          {!special && <ServerFolder provider={provider} onProvider={onProvider} />}
          <p className="provider-note">{special?.note || p.note || "Player unavailable? Try another server."} <span>{t("Playback is supplied by third-party players.")}</span></p>
          <div className="watch-details">
            <Thumb anime={detail} />
            <div>
              <div className="watch-meta">{detail?.format?.replaceAll("_", " ")} · {detail?.seasonYear || "Year unknown"}{detail?.averageScore ? ` · ★ ${(detail.averageScore / 10).toFixed(1)}` : ""}</div>
              <h2>{titleOf(detail)}</h2>
              <div className="tag-row">{detail?.genres?.map((g) => <span key={g}>{g}</span>)}</div>
              <div className="detail-actions">
                <button className="primary" onClick={onSave}>{saved ? <Check size={16} /> : <Heart size={16} />} {saved ? "In My List" : "My List"}</button>
                {detail?.idMal && <a target="_blank" rel="noreferrer" href={`https://myanimelist.net/anime/${detail.idMal}`}>MAL</a>}
                {(anime.idAniList || getAniListId(anime.idMal || anime.id)) && <a target="_blank" rel="noreferrer" href={`https://anilist.co/anime/${anime.idAniList || getAniListId(anime.idMal || anime.id)}`}>AniList</a>}
              </div>
            </div>
          </div>
          {error && <p className="error-text">{error}</p>}
          <div className="synopsis">
            <p>{expanded ? clean(detail?.description) : clean(detail?.description).slice(0, 420)}{!expanded && clean(detail?.description).length > 420 ? "…" : ""}</p>
            {clean(detail?.description).length > 420 && <button className="text-link" onClick={() => setExpanded(!expanded)}>{expanded ? "Read less" : "Read more"}</button>}
          </div>
        </section>
        <aside className="episode-panel glass">
          <div className="tabs">{["Episodes", "Details", "Similar"].map((t) => <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}</button>)}</div>
          {tab === "Episodes" && (detail?.status === "NOT_YET_RELEASED" ? <p className="muted">{t("Episodes will be available after release.")}</p> : episodeEnabled ? (
            <>
              <div className="episode-section-heading"><p className="muted">{total ? `${total} ${special?.groups ? "groups" : "episodes"}` : "Episode count not confirmed"}</p><span className="artwork-note">Episode artwork</span></div>
              <div className="episode-pagination">
                <button className="soft-button" disabled={episodePage === 0} aria-label="Previous episode group" onClick={() => setEpisodePage((p) => Math.max(0, p - 1))}><ChevronLeft size={15} /></button>
                <select aria-label="Episode range" value={episodePage} onChange={(e) => setEpisodePage(Number(e.target.value))}>{Array.from({ length: pageCount }, (_, i) => <option value={i} key={i}>{i * 24 + 1}–{Math.min((i + 1) * 24, episodeCount)}</option>)}</select>
                <button className="soft-button" disabled={!!total && episodePage >= pageCount - 1} aria-label="Next episode group" onClick={() => setEpisodePage((p) => p + 1)}><ChevronRight size={15} /></button>
              </div>
              <div className="episode-art-list">
                {visibleEpisodes.map((number) => {
                  const isFiller = fillerEnabled && fillerEpisodes.has(number);
                  const isVisited = visitedEpisodes.has(number);
                  const markerTitle = [
                    isFiller ? "Filler episode according to MyAnimeList" : null,
                    isVisited ? "Previously viewed on this device" : null,
                  ].filter(Boolean).join(" · ") || undefined;
                  return (
                  <button key={number} className={`episode-art-card${episode === number ? " active" : ""}${isFiller ? " filler" : ""}${isVisited ? " visited" : ""}`} onClick={() => onEpisode(number)} aria-label={`Select ${special?.groups?.[number - 1] || `episode ${number}`}${isFiller ? ", filler episode" : ""}${isVisited ? ", previously viewed" : ""}`} aria-describedby={`watch-episode-progress-${number}`} aria-pressed={episode === number} data-filler={isFiller ? "true" : undefined} data-visited={isVisited ? "true" : undefined} title={markerTitle}>
                    <span className="episode-cover">
                      <EpisodeThumbnail key={`${anime.id}-${number}-${extraArt.revision}-${episodeArtwork.get(number)?.thumbnail || ""}-${titleBannerSources.join("|")}-${malId}-${anime.idAniList || ""}`} animeId={anime.id} malId={malId} aniListId={anime.idAniList} entry={episodeArtwork.get(number)} number={number} fallback={titleBannerSources} titleBannerOnly={titleBannerOnly} titleBannerSources={titleBannerSources} />
                      <span className="episode-number">{String(number).padStart(2, "0")}</span>
                      <span className="episode-cover-play">{episode === number ? <span className="playing-bars"><i /><i /><i /></span> : <Play size={17} fill="currentColor" />}</span>
                    </span>
                    <span className="episode-art-info">
                      <strong>{special?.groups?.[number - 1] || episodeTitle(episodeArtwork.get(number)?.title, number)}</strong>
                      <small>{episode === number ? "Selected episode" : `Episode ${number}`}</small>
                      <span className="watch-episode-progress"><i style={{ width: `${(episodeProgress[number] || 0) * 100}%` }} /></span>
                      <span className="watch-visually-hidden" id={`watch-episode-progress-${number}`}>{episodeProgress[number] == null ? "Playback progress unavailable" : `Last reported playback progress ${Math.round(episodeProgress[number] * 100)} percent`}</span>
                    </span>
                    {episode === number && <Check className="episode-selected-check" size={15} />}
                  </button>
                  );
                })}
              </div>
              <EpisodeSources art={extraArt} preferredBanner={titleBannerOnly || userTitleBackdrop(malId, anime.idAniList)} fallbackBanner={titleBannerSources.length > 0} />
            </>
          ) : <p className="muted">Select videos using the embedded player’s playlist controls.</p>)}
          {tab === "Details" && <dl className="detail-list">{[["Format", detail?.format], ["Status", detail?.status], ["Episodes", detail?.episodes], ["Studio", detail?.studios?.nodes?.[0]?.name], ["Year", detail?.seasonYear]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "Not available"}</dd></div>)}</dl>}
          {tab === "Similar" && <div className="mini-list">{similar.length ? similar.slice(0, SIMILAR_LIMIT).map((a) => <MiniAnime key={a.id} anime={a} onWatch={onWatch} />) : <p className="muted">{t("No similar titles available yet.")}</p>}</div>}
        </aside>
      </div>
    </div>
  );

  return (
    <div className="watch-page">
      <WatchTaskbar detail={detail} logo={watchLogo} artwork={watchHeaderArtwork} onBack={onBack} onHome={onHome} onDiscover={onDiscover} onList={onList} accountControl={accountControl} />
      <div className={`watch-layout${theatreOn ? " is-theatre" : ""}`}>
        <section className="watch-main" style={{ "--player-backdrop": `url("${posterUrl || coverOf(detail)}")` }}>
          <div className="watch-player-backdrop" aria-hidden="true" />
          {specialEpisodeWarning(special, episode) && <p role="note" className="provider-note">{specialEpisodeWarning(special, episode)}</p>}
          {theatreOn && <div className="xmas-theatre-placeholder" aria-hidden="true" style={{ height: theatreBase }} />}<div className="player-frame" ref={frameRef}><PlayerLights frameRef={frameRef} enabled={!!(christmasOn && lightsSettings?.ambience)} lights={lightsSettings} /><div className="xmas-pf-layer" aria-hidden="true"><span className="xmas-pf xmas-pf-holly" /><span className="xmas-pf xmas-pf-cane" /><span className="xmas-pf xmas-pf-bow" /><span className="xmas-pf xmas-pf-bell" /></div>
            {detail?.status === "NOT_YET_RELEASED" ? (
              <div className="unreleased"><CalendarDays size={40} /><h2>{t("Good things are worth waiting for.")}</h2><p>This anime hasn’t been released yet. Save it to your list.</p></div>

            ) : specialIsPartPlayer(special) ? (
              <YouTubeParts
                key={`${playerId}-${episode}`}
                animeId={playerId}
                episode={episode}
                ids={specialEpisodeParts(special, episode)}
                title={`${titleOf(anime)} — part player`}
              />

            ) : special?.type === "bilibili" ? (
              <BilibiliFrame special={special} episode={episode} title={`${titleOf(anime)} — Lamborghini player`} />
            ) : !special && p.aniPM ? (
              <AniPM id={playerId} episode={episode} variant={variant} startAt={resumeAt} />

            ) : !special && p.ferrari ? (
              <FerrariFrame key={`${provider}-${anime.id}`} title={titleOf(anime)} episode={episode} iframeTitle={`${titleOf(anime)} player`} startAt={resumeAt} />
            ) : !special && p.bugatti ? (
              <BugattiFrame key={`${provider}-${anime.id}`} title={titleOf(anime)} episode={episode} iframeTitle={`${titleOf(anime)} player`} startAt={resumeAt} />
            ) : provider === "koenigsegg" && !special ? (
              <KoenigseggFrame key={`${playerId}-${episode}-${provider}-${variant}`} title={`${titleOf(anime)} player`} src={src} />
            ) : (
              <div className="player-frame-inner">
                <iframe key={`${playerId}-${episode}-${provider}-${variant}`} title={`${titleOf(anime)} player`} src={src} frameBorder="0" scrolling="no" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen sandbox={special?.type === "megaplay" ? undefined : p.sandbox} referrerPolicy={p.referrerPolicy || "strict-origin-when-cross-origin"} />
              </div>
            )}
          </div>
          <div className="playback-controls">
            {episodeEnabled && (
              <div className="watch-episode-controls" aria-label="Episode navigation">
                <button className="soft-button" disabled={episode <= 1 || detail?.status === "NOT_YET_RELEASED"} onClick={() => onEpisode(episode - 1)}><ChevronLeft size={16} />{t("Previous")}</button>
                <span className="episode-current watch-visually-hidden">Episode <strong>{episode}</strong>{total > 0 && <span> of {total}</span>}</span>
                <button className="soft-button" disabled={episode >= max || detail?.status === "NOT_YET_RELEASED"} onClick={() => onEpisode(episode + 1)}>{t("Next")}<ChevronRight size={16} /></button>
              </div>
            )}
            <div className="watch-control-extras">
              {((!special && (p.ferrari || p.porsche || provider === "koenigsegg")) || isYouTubeSpecial(special)) && canFullscreen() && <button className="soft-button" onClick={() => enterFullscreen(frameRef.current)}><Maximize size={15} />{t("Full screen")}</button>}
              {((!special && p.variant) || special?.type === "megaplay") && <select aria-label="Audio language" value={variant} onChange={(e) => onVariant(e.target.value)}><option value="sub">{t("Subtitled")}</option><option value="dub">{t("Dubbed")}</option></select>}
              {!special && <ServerFolder provider={provider} onProvider={onProvider} />}
              {ambienceOn && <button type="button" className="soft-button xmas-theatre-btn" aria-pressed={theatreOn} onClick={theatreClick}><Maximize size={15} />{theatreOn ? "Exit theatre mode" : "Theatre mode"}</button>}
              <div className="watch-party-mini"><button onClick={onHostParty} aria-label="Host a watch party"><Users size={15} /><span>{t("Watch with friends")}</span></button></div>
            </div>
          </div>
          <p className="provider-note">{special?.note || p.note || "Player unavailable? Try another server."} <span>{t("Playback is supplied by third-party players.")}</span></p>
          {error && <p className="error-text">{error}</p>}
        </section>
        <aside className="episode-panel glass">
          <div className="tabs">{["Episodes", "Details", "Similar"].map((t) => <button key={t} className={tab === t ? "active" : ""} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
          {tab === "Episodes" && (detail?.status === "NOT_YET_RELEASED" ? <p className="muted">{t("Episodes will be available after release.")}</p> : episodeEnabled ? (
            <>
              <div className="episode-section-heading"><p className="muted">{total ? `${total} ${special?.groups ? "groups" : "episodes"}` : "Episode count not confirmed"}</p><span className="artwork-note">Episode artwork</span></div>
              <div className="episode-pagination">
                <button className="soft-button" disabled={episodePage === 0} aria-label="Previous episode group" onClick={() => setEpisodePage((p) => Math.max(0, p - 1))}><ChevronLeft size={15} /></button>
                <select aria-label="Episode range" value={episodePage} onChange={(e) => setEpisodePage(Number(e.target.value))}>{Array.from({ length: pageCount }, (_, i) => <option value={i} key={i}>{i * 24 + 1}–{Math.min((i + 1) * 24, episodeCount)}</option>)}</select>
                <button className="soft-button" disabled={!!total && episodePage >= pageCount - 1} aria-label="Next episode group" onClick={() => setEpisodePage((p) => p + 1)}><ChevronRight size={15} /></button>
              </div>
              <div className="episode-art-list">
                {visibleEpisodes.map((number) => {
                  const isFiller = fillerEnabled && fillerEpisodes.has(number);
                  const isVisited = visitedEpisodes.has(number);
                  const markerTitle = [
                    isFiller ? "Filler episode according to MyAnimeList" : null,
                    isVisited ? "Previously viewed on this device" : null,
                  ].filter(Boolean).join(" · ") || undefined;
                  return (
                  <button key={number} className={`episode-art-card${episode === number ? " active" : ""}${isFiller ? " filler" : ""}${isVisited ? " visited" : ""}`} onClick={() => onEpisode(number)} aria-label={`Select ${special?.groups?.[number - 1] || `episode ${number}`}${isFiller ? ", filler episode" : ""}${isVisited ? ", previously viewed" : ""}`} aria-describedby={`watch-episode-progress-${number}`} aria-pressed={episode === number} data-filler={isFiller ? "true" : undefined} data-visited={isVisited ? "true" : undefined} title={markerTitle}>
                    <span className="episode-cover">
                      <EpisodeThumbnail key={`${anime.id}-${number}-${extraArt.revision}-${episodeArtwork.get(number)?.thumbnail || ""}-${titleBannerSources.join("|")}-${malId}-${anime.idAniList || ""}`} animeId={anime.id} malId={malId} aniListId={anime.idAniList} entry={episodeArtwork.get(number)} number={number} fallback={titleBannerSources} titleBannerOnly={titleBannerOnly} titleBannerSources={titleBannerSources} />
                      <span className="episode-number">{String(number).padStart(2, "0")}</span>
                    </span>
                    <span className="episode-art-info">
                      <strong>{special?.groups?.[number - 1] || episodeTitle(episodeArtwork.get(number)?.title, number)}</strong>
                      <small>{episode === number ? "Selected episode" : `Episode ${number}`}{isFiller ? " · Filler" : ""}</small>
                      <span className="watch-episode-progress"><i style={{ width: `${(episodeProgress[number] || 0) * 100}%` }} /></span>
                      <span className="watch-visually-hidden" id={`watch-episode-progress-${number}`}>{episodeProgress[number] == null ? "Playback progress unavailable" : `Last reported playback progress ${Math.round(episodeProgress[number] * 100)} percent`}</span>
                    </span>
                  </button>
                  );
                })}
              </div>
              <p className="watch-progress-note">Progress appears when supported by the player; empty bars indicate zero or unavailable progress.</p>
              <EpisodeSources art={extraArt} preferredBanner={titleBannerOnly || userTitleBackdrop(malId, anime.idAniList)} fallbackBanner={titleBannerSources.length > 0} />
            </>
          ) : <p className="muted">Select videos using the embedded player’s playlist controls.</p>)}
          {tab === "Details" && <dl className="detail-list">{[["Format", detail?.format], ["Status", detail?.status], ["Episodes", detail?.episodes], ["Studio", detail?.studios?.nodes?.[0]?.name], ["Year", detail?.seasonYear]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "Not available"}</dd></div>)}</dl>}
          {tab === "Similar" && <div className="mini-list">{similar.length ? similar.slice(0, SIMILAR_LIMIT).map((a) => <MiniAnime key={a.id} anime={a} onWatch={onWatch} />) : <p className="muted">{t("No similar titles available yet.")}</p>}</div>}
        </aside>
        <section className="watch-details glass" aria-label="About this anime">
          <Thumb anime={detail} />
          <div className="watch-info-copy">
            <div className="watch-meta">{detail?.format?.replaceAll("_", " ")} · {detail?.seasonYear || "Year unknown"}{detail?.averageScore ? ` · ★ ${(detail.averageScore / 10).toFixed(1)}` : ""}</div>
            <h2>{titleOf(detail)}</h2>
            <div className="tag-row">{detail?.genres?.map((g) => <span key={g}>{g}</span>)}</div>
            <div className="synopsis">
              <p>{expanded ? clean(detail?.description) : clean(detail?.description).slice(0, 420)}{!expanded && clean(detail?.description).length > 420 ? "…" : ""}</p>
              {clean(detail?.description).length > 420 && <button className="text-link" onClick={() => setExpanded(!expanded)}>{expanded ? "Read less" : "Read more"}</button>}
            </div>
          </div>
          <div className="detail-actions">
            <button className="primary" onClick={onSave}>{saved ? <Check size={16} /> : <Heart size={16} />} {saved ? "In My List" : "Add to My List"}</button>
            {detail?.idMal && <a target="_blank" rel="noreferrer" href={`https://myanimelist.net/anime/${detail.idMal}`}>MyAnimeList</a>}
            {(anime.idAniList || getAniListId(anime.idMal || anime.id)) && <a target="_blank" rel="noreferrer" href={`https://anilist.co/anime/${anime.idAniList || getAniListId(anime.idMal || anime.id)}`}>AniList</a>}
          </div>
        </section>
      </div>
    </div>
  );
}
