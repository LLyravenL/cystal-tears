import { XmasStrand } from "./xmas-strand.jsx";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Search, Sparkles, Play, Smartphone, Loader2, Check,
  ListPlus, BellOff, Bell, Flame, Star, Home, Heart,
} from "lucide-react";
import { VISUAL_NOVELS, EXTRA_WALKTHROUGHS, soundtrackFor } from "./visual-novels.js";
import { fetchNovel, hydrateHomeNovel, findNovelByTitle, popularNovels, resolveRecommendationSeed, similarNovels, searchNovels } from "./vndb.js";
import {
  claimRequests,
  clearRequest,
  markRequestsSeen,
  refreshRequests,
  requestNotificationPermission,
  useRequestQueue,
} from "./vn-requests.js";
import { mapConcurrent } from "./vn-loading.js";
import { rankRecommendations, excludeNovels } from "./vn-recommendations.js";
import { prepareVnAudio, discardPreparedVnAudio } from "./vn-youtube-audio.js";
import NovelTitle from "./NovelTitle.jsx";
import { readVnNavigation } from "./navigation-state.js";
import Cover from "./Cover.jsx";
import { keyOf, noteSeen, readBeloved, readBelovedNovel, rememberBelovedNovel, unavailableBeloved, toggleBeloved } from "./vn-shelf.js";
import "./visual-novels.css";

// Visual Novels — a contact sheet on a light table.
//
// Six prints laid on a glowing surface, each at its own angle, each with a white print
// border and a red grease-pencil number. Pointing at a print previews it; the first
// activation circles it in pencil, and a second activation opens its title page.
//
// The table itself is ours — six novels with 2K covers and a walkthrough each. The search
// field in the corner opens the VNDB archive instead, and whatever you pull from there gets
// the same table and the same title page.
//
// The section owns its own history entries (sheet, then title page), so the browser's back
// gesture steps back through the section — title → sheet → the site — instead of throwing
// you straight out of it.

// x / y are percentages of the stage, h is print height in vh, r the resting angle.
const PRINTS = [
  { x: 46, y: 30, h: 34, r: -4 },
  { x: 72, y: 27.5, h: 27, r: 5 },
  { x: 88, y: 40, h: 23, r: -3 },
  { x: 40, y: 71, h: 33, r: 3 },
  { x: 61, y: 75, h: 27, r: -6 },
  { x: 82, y: 69, h: 24, r: 4 },
];

// the four sections, in the order they are drawn
const LENSES = [
  { id: "home", label: "Home", Icon: Home },
  { id: "foryou", label: "For you", Icon: Sparkles },
  { id: "popular", label: "Most popular", Icon: Flame },
  { id: "beloved", label: "Beloved", Icon: Heart },
];

const SLOTS = PRINTS.length;
const PULL_MS = 700;

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [initialNavigation] = useState(() => readVnNavigation(window.history.state, window.location.search));
  const [screen, setScreen] = useState(initialNavigation.screen); // sheet | pulling | title
  const [items, setItems] = useState(VISUAL_NOVELS);
  const [homeNovels, setHomeNovels] = useState(VISUAL_NOVELS);
  const homeNovelsRef = useRef(homeNovels);
  homeNovelsRef.current = homeNovels;
  const shelfCache = useRef(new Map());
  const [origin, setOrigin] = useState("library"); // library | archive
  const [hot, setHot] = useState(initialNavigation.hot);
  const [selectedPrint, setSelectedPrint] = useState(null);
  const [heldNovel, setHeldNovel] = useState(initialNavigation.novel);
  const [query, setQuery] = useState(initialNavigation.query);
  const [searchOpen, setSearchOpen] = useState(initialNavigation.searchOpen);
  const [searchState, setSearchState] = useState("idle"); // idle | reading | found | empty | failed
  const bell = useRequestQueue();
  const [bellOpen, setBellOpen] = useState(false);
  const [lens, setLens] = useState(initialNavigation.lens); // home | foryou | popular | beloved
  const [beloved, setBeloved] = useState(() => readBeloved());
  const [arrival, setArrival] = useState(null);
  const [alerts, setAlerts] = useState(() =>
    typeof Notification === "function" ? Notification.permission : "unsupported",
  );
  const [claim, setClaim] = useState({ state: "idle", note: "" });
  const claimPassword = useRef("");
  // The claim form only exists behind ?vnowner=1: nothing in the interface points at it, so a
  // visitor never sees a way to ask for the owner's queue.
  const [canClaim] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).has("vnowner");
    } catch {
      return false;
    }
  });
  const timer = useRef(null);
  const inputRef = useRef(null);

  const [page, setPage] = useState(initialNavigation.page);
  const [remoteShelf, setRemoteShelf] = useState([]);
  const [shelfState, setShelfState] = useState("idle");
  const [shelfAttempt, setShelfAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    mapConcurrent(VISUAL_NOVELS, 2, async novel => {
      try {
        const hydrated = await hydrateHomeNovel(novel, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (hydrated === novel) return;
        const update = list => list.some(n => n.id === novel.id) ? list.map(n => n.id === novel.id ? hydrated : n) : list;
        setHomeNovels(update);
        setItems(update);
      } catch { /* Bundled artwork and walkthroughs still work offline. */ }
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  const firstShelf = useRef(true);
  useEffect(() => {
    if (firstShelf.current) { firstShelf.current = false; return; }
    setPage(0);
    setHot(0);
  }, [lens, beloved]);

  useEffect(() => {
    if (lens === "home") return;
    const controller = new AbortController();
    const { signal } = controller;
    const cacheKey = `${lens}:${JSON.stringify(beloved)}`;
    const cached = shelfCache.current.get(cacheKey);
    if (cached && Date.now() - cached.at < 300000 && shelfAttempt === cached.attempt) {
      setRemoteShelf(cached.results); setShelfState("ready");
      return () => controller.abort();
    }
    const instant = lens === "beloved" ? beloved.map(key =>
      [...homeNovels, ...EXTRA_WALKTHROUGHS].find(n => keyOf(n) === key) || unavailableBeloved(key)) : [];
    setRemoteShelf(instant);
    setShelfState(instant.length ? "ready" : "loading");
    async function load() {
      if (lens === "popular") return popularNovels({ signal });
      // Resolve every saved key, not just favourites present in the current search.
      let failures = 0;
      const refreshed = new Map();
      const seeds = (await mapConcurrent(beloved, 4, async key => {
        const local = [...homeNovels, ...EXTRA_WALKTHROUGHS].find(n => keyOf(n) === key);
        if (lens === "beloved" && local) return local;
        try {
          if (lens === "foryou") {
            const snapshot = readBelovedNovel(key);
            // Analyse every favourite, but reuse complete saved story metadata instead of
            // refetching it before every visit. Missing profiles are still resolved first.
            if (snapshot?.tags?.length && snapshot.tagSignals?.length
              && (snapshot.tagIds?.length || snapshot.developerId)) return snapshot;
            const resolved = await resolveRecommendationSeed(snapshot?.vndbId || snapshot?.id?.match(/^v\d+$/)?.[0] || local?.title || key, { signal });
            if (resolved) {
              const seed = { ...local, ...snapshot, ...resolved, _savedKey: key };
              rememberBelovedNovel(seed);
              return seed;
            }
            if (snapshot?.tags?.length) return snapshot;
            failures++;
            return null;
          }
          const novel = /^v\d+$/.test(key) ? await fetchNovel(key, { signal }) : await findNovelByTitle(key, { signal });
          const saved = novel ? (keyOf(novel) === key ? novel : { ...novel, _savedKey: key }) : unavailableBeloved(key);
          if (novel) rememberBelovedNovel(saved);
          refreshed.set(key, saved);
          if (!signal.aborted) setRemoteShelf(instant.map(n => refreshed.get(keyOf(n)) || n));
          return saved;
        } catch (error) {
          if (signal.aborted) throw error;
          if (lens === "foryou") {
            const snapshot = readBelovedNovel(key);
            if (snapshot?.tags?.length) return snapshot;
          }
          failures++;
          return lens === "beloved" ? unavailableBeloved(key) : null;
        }
      })).filter(Boolean);
      if (lens === "beloved") {
        if (failures && !seeds.length) throw new Error("Favourites could not be loaded");
        return seeds;
      }
      if (failures) throw new Error("The full beloved profile could not be analysed");
      const excludedNovels = [...seeds, ...beloved.map(key => readBelovedNovel(key) || { _savedKey: key, title: key })];
      const candidates = new Map();
      const excluded = new Set([...beloved, ...seeds.map(keyOf)]);
      const titles = new Set(seeds.map((n) => n.title.toLowerCase()));
      // Every beloved title contributes; repeated neighbours rank higher.
      await mapConcurrent(seeds, 2, async seed => {
        let neighbours;
        try {
          neighbours = await similarNovels(seed, { limit: 24, signal });
        } catch (error) {
          if (signal.aborted) throw error;
          failures++;
          return;
        }
        for (const novel of neighbours) {
          if (excluded.has(keyOf(novel)) || titles.has(novel.title.toLowerCase())) continue;
          candidates.set(keyOf(novel), novel);
        }
      });
      if (failures) throw new Error("Favourites unavailable");
      return rankRecommendations([...candidates.values()], seeds, { excluded: excludedNovels });
    }
    load().then((results) => {
      if (signal.aborted) return;
      shelfCache.current.set(cacheKey, { results, at: Date.now(), attempt: shelfAttempt });
      setRemoteShelf(results);
      setShelfState("ready");
    }).catch(() => {
      if (!signal.aborted) setShelfState("failed");
    });
    return () => controller.abort();
  }, [lens, beloved, shelfAttempt]);

  const shelf = lens === "home" ? items : lens === "foryou"
    ? excludeNovels(remoteShelf, beloved.map(key => readBelovedNovel(key) || { _savedKey: key, title: key }))
    : remoteShelf;
  const pages = Math.max(1, Math.ceil(shelf.length / SLOTS));
  const currentPage = Math.min(page, pages - 1);
  const prints = shelf.slice(currentPage * SLOTS, (currentPage + 1) * SLOTS);
  const showing = prints[hot] || prints[0];
  const printKeys = prints.map(keyOf).join(",");
  useEffect(() => { setSelectedPrint(null); }, [lens, currentPage, printKeys, screen]);

  useEffect(() => {
    if (screen === "sheet") prepareVnAudio(soundtrackFor(showing));
  }, [screen, showing]);
  useEffect(() => () => discardPreparedVnAudio(), []);

  /* ---------------------------------------------------------------- requests

     The queue for "request to add" is the owner's alone, so the server decides whether there
     is a bell at all and this just renders what it says. */

  // The poller itself belongs to the whole site (App starts it), so a request that lands while
  // you are on Home still reaches you. Here we only listen for the arrival and keep the bar
  // tidy: a strip when something is new, and the queue when the bell is open.
  useEffect(() => {
    const heard = (event) => setArrival(event.detail);
    window.addEventListener("ct-vn-requests-fresh", heard);
    return () => window.removeEventListener("ct-vn-requests-fresh", heard);
  }, []);

  useEffect(() => {
    if (!arrival) return undefined;
    const t = setTimeout(() => setArrival(null), 7000);
    return () => clearTimeout(t);
  }, [arrival]);

  useEffect(() => {
    if (screen === "sheet") refreshRequests();
  }, [screen]);

  useEffect(() => {
    setHot(0);
  }, [lens, items]);

  const openBell = useCallback(() => {
    setBellOpen((open) => {
      if (!open) markRequestsSeen();
      return !open;
    });
    setArrival(null);
    refreshRequests();
  }, []);

  const clearOne = useCallback((id) => {
    clearRequest(id)
      .then(() => refreshRequests())
      .catch(() => {});
  }, []);

  const allowAlerts = useCallback(() => {
    requestNotificationPermission().then((result) => setAlerts(result));
  }, []);

  const submitClaim = useCallback(() => {
    if (claim.state === "sending") return;
    setClaim({ state: "sending", note: "" });
    claimRequests(claimPassword.current || "")
      .then(() => {
        claimPassword.current = "";
        setClaim({ state: "idle", note: "" });
      })
      .catch((err) => setClaim({ state: "error", note: String(err?.message || "no").slice(0, 70) }));
  }, [claim.state]);

  /* ---------------------------------------------------------------- history

     One entry for the sheet, one for the title page. Back steps through them; only the
     step off the sheet leaves the section. */

  /* App keeps one history entry per screen ({ ctNav }) and, since this section is a screen with
     two views, App also writes the section's marker into the entry it creates ({ vn }).

     The section must never write that marker onto the entry it happens to be standing on when
     it mounts: child effects run before the parent's, so on the render that opens Visual Novels
     the entry underneath is still the previous screen's. That stamp used to land one entry too
     low, and Back then walked out of the section instead of back to the sheet - the exact
     complaint. So: read the marker, never invent one, and only ever push a marker for a title
     page on top of an entry that is already the sheet. */
  const remember = (vn, replace = false, novel = heldNovel) => {
    try {
      const base = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
      const next = { ...base, vn, vnLens: lens, vnState: { novel, query, searchOpen, page, hot } };
      if (!next.ctNav) next.ctNav = { view: "visual-novels" };
      const already = window.history.state?.vn === vn;
      if (replace || already) window.history.replaceState(next, "");
      else window.history.pushState(next, "");
    } catch {
      /* a WebView that refuses history still navigates: the screen state below carries it */
    }
  };

  // A shared link starts with a real sheet entry beneath the title so Back is
  // useful even in a fresh tab. Consume only our parameter, preserving others.
  useEffect(() => {
    if (!initialNavigation.shared) return;
    try {
      const base = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
      const url = new URL(window.location.href);
      url.searchParams.delete("vn");
      const ctNav = { ...(base.ctNav || {}), view: "visual-novels" };
      const sheet = { ...base, ctNav, vn: "sheet", vnLens: "home", vnState: { novel: null } };
      const title = { ...sheet, vn: "title", vnState: { novel: initialNavigation.novel } };
      window.history.replaceState(sheet, "", url.pathname + url.search + url.hash);
      window.history.pushState(title, "");
    } catch { /* The in-memory shared title remains usable without history. */ }
  }, []);

  useEffect(() => {
    const base = window.history.state;
    if (base?.ctNav?.view !== "visual-novels" || base.vn !== (screen === "sheet" ? "sheet" : "title")) return;
    try {
      window.history.replaceState({ ...base, vnLens: lens,
        vnState: { novel: heldNovel, query, searchOpen, page, hot } }, "");
    } catch { /* In-memory navigation still works when history storage is unavailable. */ }
  }, [screen, lens, heldNovel, query, searchOpen, page, hot]);

  const stepBack = (fallback) => {
    try {
      if (window.history.state?.vn) {
        window.history.back();
        return;
      }
    } catch {
      /* nothing to pop */
    }
    fallback();
  };

  /* the close callback is held in a ref so this effect can run exactly once: re-running it
     would re-stamp "sheet" over a "title" entry and break Back all over again */
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    /* the entry App created already says "sheet"; read it, do not restamp it */
    // Older entries may have a title marker but no novel to restore.
    if (window.history.state?.vn === "title" && !initialNavigation.novel) {
      try { window.history.replaceState({ ...window.history.state, vn: "sheet" }, ""); } catch { /* no history */ }
    }

    const onPop = (e) => {
      window.clearTimeout(timer.current);
      const next = e.state?.vn;
      if (next === "sheet") {
        setScreen("sheet");
        setLens(e.state?.vnLens || "home");
      }
      else if (next === "title") {
        const restored = readVnNavigation(e.state);
        setHeldNovel(restored.novel);
        setScreen(restored.screen);
      }
      else closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectLens = (id) => {
    setLens(id);
    setSearchOpen(false);
    setQuery("");
    if (id === "home") {
      setItems(homeNovelsRef.current);
      setOrigin("library");
      setSearchState("idle");
    }
    try {
      const base = window.history.state || {};
      if (id === "home") {
        if (base.vnLens && base.vnLens !== "home") window.history.back();
      } else {
        window.history.pushState({ ...base, vn: "sheet", vnLens: id }, "");
      }
    } catch { /* state navigation still works on older WebViews */ }
  };

  const leave = useCallback(() => {
    stepBack(onClose);
  }, [onClose]);

  /* Back from a title page: move first, let history follow, so a popped entry can never
     strand the section on the wrong screen. */
  const toSheet = useCallback(() => {
    window.clearTimeout(timer.current);
    setScreen("sheet");
    try {
      if (window.history.state?.vn === "title") {
        window.history.back();
        return;
      }
      const base = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
      window.history.replaceState({ ...base, vn: "sheet" }, "");
    } catch {
      /* no history: the screen still moved */
    }
  }, []);

  const pull = useCallback((novel) => {
    if (!novel || screen === "pulling") return;
    prepareVnAudio(soundtrackFor(novel));
    noteSeen(keyOf(novel));
    rememberBelovedNovel(novel);
    setHeldNovel(novel);
    setScreen("pulling");
    remember("title", false, novel);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setScreen("title"), PULL_MS);
  }, [screen]);

  // Focus/hover may preview a print, but only activation arms its second tap.
  const previewPrint = (i) => {
    prepareVnAudio(soundtrackFor(prints[i]));
    setHot(i);
    if (i !== hot) setSelectedPrint(null);
  };
  const activatePrint = useCallback((novel, i) => {
    if (!novel || screen !== "sheet") return;
    const key = keyOf(novel);
    prepareVnAudio(soundtrackFor(novel));
    if (selectedPrint === key) pull(novel);
    else {
      setHot(i);
      setSelectedPrint(key);
    }
  }, [screen, selectedPrint, pull]);

  const openRequestTitle = request => {
    if (!/^v\d+$/.test(request?.vndbId || "")) return;
    const novel = [...items, ...homeNovels, ...remoteShelf].find(n => n.id === request.vndbId || n.vndbId === request.vndbId);
    setBellOpen(false);
    setArrival(null);
    // Navigate immediately; the standard title page hydrates missing details by ID.
    pull(novel || { id: request.vndbId, source: "vndb", title: request.title || "Requested visual novel", cover: null });
  };

  const step = useCallback((d) => {
    if (!prints.length) return;
    const next = (hot + d + prints.length) % prints.length;
    setHot(next);
    // Arrows select, not merely preview: move the pencil ring with the title.
    setSelectedPrint(keyOf(prints[next]));
  }, [hot, prints]);

  /* ---------------------------------------------------------------- the archive */

  const runSearch = useCallback((text) => {
    const controller = new AbortController();
    setLens("home");
    setSearchState("reading");
    searchNovels(text, { signal: controller.signal, limit: 24 })
      .then((results) => {
        if (results.length) {
          setItems(results);
          setOrigin("archive");
          setSearchState("found");
        } else {
          setItems(homeNovelsRef.current);
          setOrigin("library");
          setSearchState("empty");
        }
        setHot(0);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setItems(homeNovelsRef.current);
        setOrigin("library");
        setSearchState("failed");
        setHot(0);
      });
    return controller;
  }, []);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const text = query.trim();
    if (text.length < 2) {
      setItems(homeNovelsRef.current);
      setOrigin("library");
      setSearchState("idle");
      setHot(0);
      return undefined;
    }
    let controller = null;
    const id = window.setTimeout(() => {
      controller = runSearch(text);
    }, 340);
    return () => {
      controller?.abort();
      window.clearTimeout(id);
    };
  }, [query, searchOpen, runSearch]);

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  /* A novel picked out of the similar panel opens like any other print. */
  const openNovel = useCallback((novel) => {
    if (!novel) return;
    prepareVnAudio(soundtrackFor(novel));
    noteSeen(keyOf(novel));
    rememberBelovedNovel(novel);
    setHeldNovel(novel);
    setScreen("title");
    remember("title", false, novel);
  }, []);

  /* ---------------------------------------------------------------- keys */

  useEffect(() => {
    const onKey = (e) => {
      // The title owns Escape (player → drawer → gallery). Do not also pop
      // its history entry when the user is only closing an inline panel.
      if (screen === "title" || screen === "pulling") return;
      const typing = e.target instanceof HTMLInputElement;

      if (e.key === "Escape") {
        if (screen !== "sheet") toSheet();
        else if (searchOpen) {
          setSearchOpen(false);
          setQuery("");
        } else leave();
        return;
      }
      if (typing || e.target.closest?.("button, a, select, textarea, [contenteditable]")) return;

      if (screen === "sheet" && e.key === "ArrowRight") step(1);
      else if (screen === "sheet" && e.key === "ArrowLeft") step(-1);
      else if (screen === "sheet" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        activatePrint(showing, hot);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave, toSheet, screen, step, activatePrint, showing, hot, searchOpen]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const eyebrow =
    searchState === "reading"
      ? (lens === "foryou" ? "Analysing your beloved stories…" : "Reading the archive…")
      : searchState === "failed"
        ? "Archive unavailable · showing the gallery"
        : searchState === "empty"
          ? "Nothing matched · showing the gallery"
          : origin === "archive"
            ? "Archive results"
            : "Story gallery";

  return (
    <div className={`vn-room${lens !== "home" ? " vn-section-room" : ""}`} role="region" aria-label="Visual Novels">
      <XmasStrand names={["holly.png", "bell.png", "star.svg", "gingerbread.png", "bauble.png"]} className="xmas-vn-top-strand" />
      <span className="xmas-vn-side-orn" aria-hidden="true" />
      <div className="vn-table" aria-hidden="true" />
      <div className="vn-glow" aria-hidden="true" />

      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>The Visual Novels table is laid out for landscape.</p>
      </div>

      {screen === "sheet" && (
        <>
        <header className="vn-bar">
          <button type="button" className="vn-brand" onClick={() => { if (screen === "title") toSheet(); else if (lens !== "home") selectLens("home"); else onClose(); }} aria-label="Back to Crystal Tears" title="Back to Crystal Tears">
            <img src="/site-icon.jpg" alt="" />
            <span>Crystal<span>Tears</span></span>
            <i aria-hidden="true" />
            <em>Visual Novels</em>
          </button>

          {/* the queue sits beside the logo, where a shelf's own list belongs */}
          <div className={`vn-bell${bellOpen ? " is-open" : ""}`}>
            <button
              type="button"
              className={`vn-round vn-queue${arrival ? " is-fresh" : ""}`}
              onClick={openBell}
              aria-label={`Requests to add${bell.count ? ` (${bell.count})` : ""}`}
              aria-expanded={bellOpen}
              title="Requests to add"
            >
              <ListPlus size={17} />
              {bell.count > 0 && <i className="vn-bell-dot">{bell.count}</i>}
            </button>

            {bellOpen && (
              <div className="vn-bell-panel" role="dialog" aria-label="Requests to add">
                <div className="vn-bell-head">
                  <span>Requests</span>
                  <div className="vn-bell-head-right">
                    {alerts !== "unsupported" && (
                      <button
                        type="button"
                        className={`vn-bell-alert${alerts === "granted" ? " is-on" : ""}`}
                        onClick={allowAlerts}
                        title={
                          alerts === "granted"
                            ? "Alerts on while the site is open"
                            : alerts === "denied"
                              ? "Alerts blocked in the browser"
                              : "Alert me outside the tab"
                        }
                        aria-label="Desktop alerts"
                      >
                        {alerts === "granted" ? <Bell size={12} /> : <BellOff size={12} />}
                      </button>
                    )}
                  </div>
                </div>

                {bell.full ? (
                  <p className="vn-bell-note is-full">
                    <b>Full</b>
                    <span>Five this month · opens {bell.opensOn || "the 1st"}</span>
                  </p>
                ) : (
                  <p className="vn-bell-note">
                    <b>{bell.used ?? 0}</b>
                    <span>of {bell.limit ?? 5} this month · {bell.left ?? 5} left</span>
                  </p>
                )}

                {bell.requests.length === 0 ? (
                  <p className="vn-bell-empty">Nothing asked for yet.</p>
                ) : (
                  <ul className="vn-bell-list">
                    {bell.requests.map((r) => (
                      <li key={r.id}>
                        <button type="button" className="vn-request-open" onClick={() => openRequestTitle(r)}
                          disabled={!/^v\d+$/.test(r.vndbId || "")} aria-label={`Open ${r.title}`}>
                          <span className="vn-bell-title">{r.title}</span>
                          <span className="vn-bell-meta">{r.vndbId}</span>
                        </button>
                        {bell.owner && (
                          <button type="button" onClick={() => clearOne(r.id)} aria-label={`Clear ${r.title}`}>
                            <Check size={11} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {canClaim && !bell.owner && (
                  <form
                    className="vn-bell-claim"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitClaim();
                    }}
                  >
                    <input
                      type="password"
                      placeholder="Site password"
                      aria-label="Site password"
                      onChange={(e) => {
                        claimPassword.current = e.target.value;
                      }}
                    />
                    <button type="submit" disabled={claim.state === "sending"}>
                      {claim.state === "sending" ? "…" : "Owner"}
                    </button>
                  </form>
                )}
                {claim.note && <p className="vn-bell-why-sub is-bad">{claim.note}</p>}
              </div>
            )}
          </div>
        </header>

        {/* search, top right, the same size as every other control */}
        <div className="vn-tools" hidden={lens !== "home"}>
          <div className={`vn-search${searchOpen ? " is-open" : ""}`}>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the archive…"
              aria-label="Search visual novels on VNDB"
              className="vn-search-input"
            />
            {searchOpen && query && (
              <button type="button" className="vn-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={12} />
              </button>
            )}
            <button
              type="button"
              className="vn-round vn-search-btn"
              onClick={() => {
                if (searchOpen) {
                  setSearchOpen(false);
                  setQuery("");
                } else setSearchOpen(true);
              }}
              aria-label={searchOpen ? "Close search" : "Search visual novels"}
              aria-expanded={searchOpen}
            >
              <Search size={16} />
            </button>
          </div>
        </div>

        {/* the arrows live at the bottom right, out of the reading */}
        <div className="vn-arrows">
          <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous novel">
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next novel">
            <ChevronRight size={18} />
          </button>
        </div>
        </>
      )}

      {/* ------------------------------------------------------------ the table */}
      {screen === "sheet" && (
        <div className={`vn-sheet${lens !== "home" ? " vn-section-sheet" : ""}`}>
          {lens === "home" && <a className="vn-own-copy" href="https://noberu.kitaaura.com/" target="_blank" rel="noreferrer">
            Have a visual novel of your own?<span>Read your copy</span>
          </a>}
          <div className="vn-lede">
            {lens !== "home" && (
              <button type="button" className="vn-section-back" onClick={() => selectLens("home")}>
                <ChevronLeft size={14} /> All sections
              </button>
            )}
            <span className="vn-tag">
              {searchState === "reading"
                ? <Loader2 className="tp-spin" size={11} />
                : searchOpen ? <Search size={11} /> : <Sparkles size={11} />}
              {lens === "home" ? eyebrow : "Visual novels · " + (lens === "foryou" ? "From your beloved" : lens === "popular" ? "By readership" : "Your favourites")}
            </span>
            <h1>{lens === "home" ? <>Visual<br />Novels</> : LENSES.find((section) => section.id === lens)?.label}</h1>
            <p className="vn-lede-note">
              {lens === "foryou" ? "Stories that share tags and creators with your beloved novels."
                : lens === "popular" ? "The archive’s most-read stories, ranked by vote count."
                : lens === "beloved" ? "All the stories you have kept close to your heart."
                : origin === "archive"
                  ? "Pulled from the archive. Explicit-rated artwork is filtered out; story content may still be mature."
                  : "A quiet place for stories."}
            </p>
            <div className="vn-lede-pick" key={showing?.id}>
              <span className="vn-lede-num">{String(hot + 1).padStart(2, "0")}</span>
              <div className="vn-lede-titles">
                <strong>{showing?.title || "—"}</strong>
                <small>{(showing?._unavailable || showing?._stale) ? "Saved · archive unavailable" : `${showing?.developer || "Archive"} · ${showing?.year || "—"}`}</small>
              </div>
              <button
                type="button"
                className="vn-play"
                onClick={() => pull(showing)}
                aria-label={`Open ${showing?.title || "this novel"}`}
              >
                <ChevronRight size={17} />
              </button>
            </div>

          {pages > 1 && (
            <nav className="vn-pagination" aria-label="Novel pages">
              <button type="button" disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); setHot(0); }} aria-label="Previous page"><ChevronLeft size={14} /></button>
              <span aria-live="polite">{currentPage + 1} <i>/ {pages}</i></span>
              <button type="button" disabled={currentPage + 1 >= pages} onClick={() => { setPage(currentPage + 1); setHot(0); }} aria-label="Next page"><ChevronRight size={14} /></button>
            </nav>
          )}
            {lens === "beloved" && shelf.some((n) => n._unavailable || n._stale) && (
              <p className="vn-affinity" role="status">Some entries could not be refreshed. Your saved list is intact.
                <button type="button" className="vn-retry" onClick={() => setShelfAttempt((n) => n + 1)}>Retry</button>
              </p>
            )}
            {lens === "foryou" && showing?.recommendationReason && (
              <p className="vn-affinity" role="status">{showing.recommendationReason}</p>
            )}
            {lens === "home" && <nav className="vn-lenses" aria-label="Sections">
              {LENSES.filter(({ id }) => id !== "home").map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`vn-lens${lens === id ? " is-on" : ""}`} data-lens={id}
                  onClick={() => selectLens(id)}
                  aria-pressed={lens === id}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                  {id === "beloved" && beloved.length > 0 && <i>{beloved.length}</i>}
                </button>
              ))}
            </nav>}
          </div>

          <div className="vn-prints" aria-busy={lens !== "home" && shelfState === "loading"}>
            {prints.map((n, i) => (
              <button
                key={`${n.id}-${i}`}
                type="button"
                className={`vn-print${i === hot ? " is-hot" : ""}${selectedPrint === keyOf(n) ? " is-selected" : ""}`}
                style={{
                  "--x": `${PRINTS[i].x}%`,
                  "--y": `${PRINTS[i].y}%`,
                  "--h": `${PRINTS[i].h}vh`,
                  "--r": `${PRINTS[i].r}deg`,
                  "--cover": `url("${n.cover}")`,
                }}
                onMouseEnter={() => previewPrint(i)}
                onFocus={() => previewPrint(i)}
                onPointerDown={() => prepareVnAudio(soundtrackFor(n))}
                onClick={() => activatePrint(n, i)}
                title={n.recommendationReason || n.title}
                aria-pressed={selectedPrint === keyOf(n)}
                aria-label={`${selectedPrint === keyOf(n) ? "Open" : "Select"} ${n.title}${n.recommendationReason ? `. ${n.recommendationReason}` : ""}`}
              >
                <Cover className="vn-print-img" fallbackSrc={n.fallbackCover} src={n.cover} alt="" eager={i < 2} />
                <span className="vn-print-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="vn-print-name" aria-hidden="true">{n.title}</span>
                <svg className="vn-pencil" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">
                  <ellipse cx="50" cy="66" rx="47" ry="64" pathLength="1" />
                </svg>
              </button>
            ))}
          </div>

          {lens !== "home" && prints.length === 0 && (
            <p className="vn-empty" role="status">
              {shelfState === "loading" ? (lens === "foryou" ? "Analysing your beloved stories…" : "Reading the archive…")
                : shelfState === "failed" ? "The archive isn’t answering. Please try again."
                : lens === "beloved" ? "Nothing beloved yet. Open a novel and press the heart on its page."
                : lens === "foryou" ? (beloved.length ? "No similar novels found for your beloved titles yet." : "Heart a novel to discover stories like your beloved titles.")
                : "No popular novels available right now."}
              {shelfState === "failed" && <button type="button" className="vn-retry" onClick={() => setShelfAttempt((n) => n + 1)}>Try again</button>}
            </p>
          )}

          {searchState === "failed" && (
            <p className="vn-empty">The archive isn’t answering. The six on the table still work.</p>
          )}
          {searchState === "empty" && (
            <p className="vn-empty">Nothing on the archive matched that — try a title, a developer, or part of a name.</p>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------ pulling a print */}
      {screen === "pulling" && heldNovel && (
        <div className="vn-pull" aria-hidden="true">
          <Cover className="vn-pull-art" fallbackSrc={heldNovel.fallbackCover} src={heldNovel.cover} alt="" eager />
          <div className="vn-pull-flash" />
        </div>
      )}

      {/* ------------------------------------------------------------ titlevnpage */}
      {(screen === "title" || screen === "pulling") && heldNovel && (
        <NovelTitle
          key={keyOf(heldNovel)}
          novel={heldNovel}
          entering={screen === "pulling"}
          index={hot + 1}
          total={prints.length}
          onBack={toSheet}
          onPick={openNovel}
          onWatchTogether={onWatchTogether}
          onRequested={refreshRequests}
          requestedIds={bell.requestedIds}
          queueFull={bell.full}
          beloved={beloved}
          onBeloved={(novel) => setBeloved(toggleBeloved(keyOf(novel), novel))}
          similarPool={items}
        />
      )}
    </div>
  );
}
