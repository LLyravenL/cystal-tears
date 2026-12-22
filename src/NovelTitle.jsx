import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Snowflake, ChevronLeft, Users, Play, X, Loader2, Layers, Check, Plus, BookOpen, Hourglass, Paperclip, Heart, Feather, GitBranch, Share2,
} from "lucide-react";
import { fetchNovel, fetchNovelScreens, fetchCuratedDetails, similarNovels, relatedSeries } from "./vndb.js";
import { rankRecommendations } from "./vn-recommendations.js";
import { walkthroughEmbed, walkthroughFor, walkthroughDuration, formatWalkthroughDuration, soundtrackFor } from "./visual-novels.js";
import { useNovelAudio, VN_GO_FADE_MS, navigateWithAudioFade } from "./vn-audio.js";
import { XmasStrand, XmasOrnRow } from "./xmas-strand.jsx";
import { prepareVnAudio } from "./vn-youtube-audio.js";
import { vnShareUrl } from "./vn-share.js";
import { usePhoneNotes } from "./vn-responsive.js";
import { cachedHigurashiWalkthrough, loadHigurashiWalkthrough } from "./vn-walkthrough.js";
import { LITTLE_BUSTERS_ROUTES, LITTLE_BUSTERS_TOTAL_SECONDS } from "./little-busters-walkthrough.js";
import { KANON_ROUTES, KANON_TOTAL_SECONDS } from "./kanon-walkthrough.js";
import { AIR_ROUTES, AIR_TOTAL_SECONDS } from "./air-walkthrough.js";
import { CLANNAD_ROUTES, clannadCollectionSeconds } from "./clannad-routes.js";
import { cachedClannadRoutes, loadClannadRoute } from "./clannad-walkthrough.js";
import {CicadaEmblem,DangoEmblem,BaseballEmblem,NarcissusEmblem,CompletionEmblem} from "./VnEmblems.jsx";
import VnRoomLauncher from "./VnRoomLauncher.jsx";
import Cover from "./Cover.jsx";
import { keyOf } from "./vn-shelf.js";
import { askForNovel } from "./vn-requests.js";

// Keep the real text heading available to assistive technology and on image failure.
function NovelWordmark({ title, logo }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [logo]);
  const showLogo = logo && !failed;
  return <h1 className={`tp-title${showLogo ? " has-wordmark" : ""}`}>
    <span className={showLogo ? "tp-title-name" : undefined}>{title}</span>
    {showLogo && <img className="tp-wordmark" src={logo} alt="" onError={() => setFailed(true)} />}
    <svg className="tp-underline" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 7.5C58 3.2 118 2.4 176 4.1c42 1.2 82 3.1 122 5.4" pathLength="1" />
    </svg>
  </h1>;
}

// Keep the player heading readable even if its local wordmark cannot load.
function PlayerWordmark({ title, logo }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [logo]);
  return failed || !logo ? title : <img className="tp-themed-wordmark" src={logo} alt={title} onError={() => setFailed(true)} />;
}

// titlevnpage — the desk the print landed on.
//
// The sheet is a table of prints; opening one drops you at the desk where that print has been
// pinned down. So the page is a physical arrangement, not a layout:
//
//   the cover is taped to the paper, two stills fanned out behind it, a pencil ring drawn
//   round its number, the synopsis typed on a clipped index card leaning against it, the tags
//   torn into strips, the rating pressed on with a stamp, and the name of the novel set large
//   beside it with a red underline drawn under it by hand.
//
// Everything is paper, tape, pencil, ink. Nothing is stretched: the cover is a print at its own
// size, the stills are small, and the page is sharp because of it.
//
// Controls exist only where they do something:
//   GO / Request   play the walkthrough, or ask the owner to add one
//   Watch2Gether   hand it to a room (only when there is a walkthrough)
//   Similar        the archive's neighbours, as a sheet of small prints

const IMG = (url) => (url ? `url("${url}")` : "none");

export default function NovelTitle({
  novel, index, total, onBack, onPick, onWatchTogether, onRequested, queueFull = false,
  requestedIds = [], beloved = [], onBeloved, similarPool = [], entering = false,
}) {
  const page = useRef(null);
  const phoneNotes = usePhoneNotes();
  const playerFrame = useRef(null);
  const watchPosition = useRef(0);
  const [placeNote, setPlaceNote] = useState("");
  const [runtime, setRuntime] = useState(null);
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState(novel.source === "vndb" ? "ready" : "loading");
  const [playing, setPlaying] = useState(false);
  const [partIndex, setPartIndex] = useState(0);
  const [resumeTarget, setResumeTarget] = useState(null);
  const [similarOpen, setSimilarOpen] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [related, setRelated] = useState([]);
  const [relatedState, setRelatedState] = useState("idle");
  const [synopsisOpen, setSynopsisOpen] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [similarState, setSimilarState] = useState("idle");
  const [ask, setAsk] = useState("idle");
  const [askNote, setAskNote] = useState("");
  const [shareNote, setShareNote] = useState("");
  const shareTimer = useRef(null);
  useEffect(() => () => clearTimeout(shareTimer.current), []);

  const soundtrackUrl = soundtrackFor(novel);
  const stopSoundtrack = useNovelAudio(soundtrackUrl, !playing);
  const afterSoundtrack = (action, duration) => navigateWithAudioFade(stopSoundtrack, action, duration);

  useEffect(() => {
    setPlaying(false);
    setPartIndex(0);
    setResumeTarget(null);
    setRuntime(null);
    watchPosition.current = 0;
    setPlaceNote("");
    setSimilarOpen(false);
    setRelatedOpen(false);
    setRelated([]);
    setRelatedState("idle");
    setSynopsisOpen(false);
    setSimilar([]);
    setSimilarState("idle");
    setDetail(null);
    if (novel.source === "vndb" || (novel.vndbId && novel.description)) {
      setDetail(novel);
      setState("ready");
      // Search results can come back on the narrow field list (no description, no stills) when
      // VNDB rejects a wider query. One request by id fills the page in behind the sheet.
      if (!novel.description && novel.id) {
        let live = true;
        fetchNovel(novel.id)
          .then((full) => {
            if (live && full) setDetail((current) => ({ ...current, ...full,
              screens: full.screens?.length ? full.screens : current?.screens || [],
            }));
          })
          .catch(() => {});
        return () => {
          live = false;
        };
      }
      return undefined;
    }
    let live = true;
    const controller = new AbortController();
    setState("loading");
    fetchCuratedDetails(novel, { signal: controller.signal })
      .then((found) => {
        if (!live) return;
        setDetail(found);
        setState(found ? "ready" : "offline");
      })
      .catch((err) => {
        if (!live || err?.name === "AbortError") return;
        setState("offline");
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [novel]);

  const [roomLauncherOpen,setRoomLauncherOpen] = useState(false);
  const isClannad = walkthroughFor(novel)?.id === "clannad";
  const isAir = walkthroughFor(novel)?.id === "air";
  const isKanon = walkthroughFor(novel)?.id === "kanon";
  const isLittleBusters = walkthroughFor(novel)?.id === "little-busters";
  const hasRoutes = isAir || isClannad || isKanon || isLittleBusters;
  const [clannadEntries, setClannadEntries] = useState(cachedClannadRoutes);
  const [clannadErrors, setClannadErrors] = useState({});
  const [routeRetry, setRouteRetry] = useState(0);
  const [clannadScanDone, setClannadScanDone] = useState(false);
  const routeCatalog = isClannad ? CLANNAD_ROUTES.map(route => ({...route, parts:clannadEntries[route.id]?.parts || [], seconds:clannadEntries[route.id]?.seconds || null})) : isLittleBusters ? LITTLE_BUSTERS_ROUTES : isKanon ? KANON_ROUTES : AIR_ROUTES;
  const [airRouteId, setAirRouteId] = useState("misuzu");
  const airRoute = routeCatalog.find(route => route.id === airRouteId) || routeCatalog[0];
  const selectAirRoute = id => {
    setAirRouteId(id); setAirPanel("episodes"); setPartIndex(0); setResumeTarget(null);
    watchPosition.current = 0; setRuntime(null); setPlaceNote("");
  };
  const [airPanel, setAirPanel] = useState("routes");
  useEffect(() => { setAirPanel("routes"); setAirRouteId(isClannad ? "baseball" : isKanon ? "prologue" : isLittleBusters ? "common" : "misuzu"); }, [isClannad, isAir, isKanon, isLittleBusters]);
  useEffect(() => {
    if (!isClannad || clannadEntries[airRoute.id]) return;
    let live = true;
    setClannadErrors(old => ({...old,[airRoute.id]:""}));
    loadClannadRoute(airRoute).then(value => { if(live) setClannadEntries(old=>({...old,[airRoute.id]:value})); })
      .catch(()=>{if(live)setClannadErrors(old=>({...old,[airRoute.id]:"Episode list unavailable. Use the embedded playlist controls or retry."}));});
    return ()=>{live=false;};
  }, [isClannad, airRoute.id, routeRetry]);
  // Three bounded workers populate unique-footage runtime and route progress.
  useEffect(() => {
    if (!isClannad) return;
    let live = true; const queue = [...CLANNAD_ROUTES];
    const worker = async () => { while(live && queue.length) { const route=queue.shift(); try { const value=await loadClannadRoute(route); if(live)setClannadEntries(old=>({...old,[route.id]:value})); } catch {} } };
    setClannadScanDone(false);
    Promise.all([worker(),worker(),worker()]).then(()=>{if(live)setClannadScanDone(true);});
    return ()=>{live=false;};
  }, [isClannad]);
  const isHigurashi = walkthroughFor(novel)?.id === "higurashi";
  const [higurashiPlaylist, setHigurashiPlaylist] = useState(cachedHigurashiWalkthrough);
  const [playlistError, setPlaylistError] = useState("");
  useEffect(() => {
    if (!isHigurashi) return;
    let live = true;
    setPlaylistError("");
    loadHigurashiWalkthrough().then(value => { if (live) setHigurashiPlaylist(value); })
      .catch(() => { if (live) setPlaylistError("Episode list temporarily unavailable. Use the player’s playlist controls; the full runtime will appear once all durations can be loaded."); });
    return () => { live = false; };
  }, [isHigurashi]);

  const data = useMemo(() => {
    const found = detail || novel;
    const walkthrough = walkthroughFor(novel) || walkthroughFor(found);
    const screens = (found?.screens?.length ? found.screens : novel.screens) || [];
    return {
      title: novel._unavailable && found?.title ? found.title : novel.title,
      alttitle: novel.alttitle || found?.alttitle || "",
      cover: found?.cover || novel.cover || "",
      screens: screens.slice(0, 3),
      description: found?.description || novel.description || "",
      tags: found?.tags?.length ? found.tags : novel.tags || [],
      tagIds: found?.tagIds || novel.tagIds || [],
      tagSignals: found?.tagSignals || novel.tagSignals || [],
      rating: novel.rating ?? found?.rating ?? null,
      votecount: novel.votecount ?? found?.votecount ?? 0,
      length: novel.length || found?.length || "",
      released: novel.released || novel.year || found?.released || "",
      developer: novel.developer || found?.developer || "",
      developerId: found?.developerId || novel.developerId || null,
      content: found?.content || "",
      vndbId: found?.vndbId || novel.vndbId || (/^v\d+$/.test(found?.id || "") ? found.id : ""),
      firstVideoId: hasRoutes ? airRoute.parts[0]?.videoId || airRoute.firstVideoId : walkthrough?.firstVideoId || novel.firstVideoId || null,
      playlistId: hasRoutes ? airRoute.playlistId : walkthrough?.playlistId || novel.playlistId || null,
      walkthroughParts: hasRoutes ? airRoute.parts : isHigurashi ? higurashiPlaylist?.parts || [] : walkthrough?.walkthroughParts || [],
      walkthroughSeconds: isLittleBusters ? LITTLE_BUSTERS_TOTAL_SECONDS : isKanon ? KANON_TOTAL_SECONDS : isClannad ? clannadCollectionSeconds(clannadEntries) : isAir ? AIR_TOTAL_SECONDS : isHigurashi ? higurashiPlaylist?.seconds || null : walkthroughDuration(walkthrough),
    };
  }, [novel, detail, isLittleBusters, isKanon, isHigurashi, higurashiPlaylist, isAir, airRouteId, isClannad, clannadEntries]);

  useEffect(() => {
    if (!data.vndbId || data.screens.length >= 3) return undefined;
    const controller = new AbortController();
    fetchNovelScreens(data.vndbId, { signal: controller.signal }).then((screens) => {
      if (!controller.signal.aborted && screens.length) setDetail((current) => ({ ...current, screens }));
    }).catch(() => { /* Keep the cover and synopsis usable if stills are unavailable. */ });
    return () => controller.abort();
  }, [data.vndbId, novel]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (playing) setPlaying(false);
      else if (similarOpen) setSimilarOpen(false);
      else if (relatedOpen) setRelatedOpen(false);
      else if (synopsisOpen) setSynopsisOpen(false);
      else navigateWithAudioFade(stopSoundtrack, onBack);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, similarOpen, relatedOpen, synopsisOpen, onBack, stopSoundtrack]);

  useEffect(() => {
    if (!similarOpen && !relatedOpen && !synopsisOpen) return undefined;
    const opener = document.activeElement;
    const sheet = page.current?.querySelector(similarOpen ? '#vn-similar-drawer' : relatedOpen ? '#vn-related-drawer' : '#vn-synopsis-drawer');
    const focusable = () => [...(sheet?.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]') || [])];
    sheet?.querySelector('.tp-modal-head button')?.focus();
    const trap = event => {
      if (event.key !== 'Tab') return;
      const elements = focusable(), first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === first || !sheet?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !sheet?.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); if (opener?.isConnected) opener.focus(); };
  }, [phoneNotes, similarOpen, relatedOpen, synopsisOpen]);

  // Local and archive results use the same multi-tag story-affinity threshold.
  // A shared studio or a single broad genre must never fill the drawer by itself.
  const localSimilar = useCallback(() => {
    return rankRecommendations(similarPool, [{ ...novel, id: data.vndbId || novel.id,
      tags: data.tags, tagSignals: data.tagSignals, developer: data.developer, developerId: data.developerId }], { limit: 6 });
  }, [similarPool, novel, data.tags, data.tagSignals, data.developer, data.developerId, data.vndbId]);

  const openSimilar = useCallback(() => {
    setSynopsisOpen(false);
    setRelatedOpen(false);
    setSimilarOpen(true);
    if (similarState === "reading" || similarState === "ready") return;
    const shelf = localSimilar();
    setSimilar(shelf.slice(0, 6));
    setSimilarState("reading");
    similarNovels({ ...novel, id: data.vndbId || novel.id, tags: data.tags, tagSignals: data.tagSignals, tagIds: data.tagIds, developer: data.developer, developerId: data.developerId }, { limit: 6 })
      .then((list) => {
        const merged = [...list];
        for (const found of shelf) {
          if (!merged.some((n) => keyOf(n) === keyOf(found))) merged.push(found);
        }
        setSimilar(merged.slice(0, 6));
        setSimilarState(merged.length ? "ready" : "empty");
      })
      .catch(() => {
        // the archive not answering is not the same as there being nothing close
        setSimilar(shelf.slice(0, 6));
        setSimilarState(shelf.length ? "ready" : "failed");
      });
  }, [novel, data.tags, data.tagSignals, data.tagIds, data.developer, data.developerId, data.vndbId, similarState, localSimilar]);

  const openRelated = () => { setSynopsisOpen(false); setSimilarOpen(false); setRelatedOpen(true); };
  useEffect(() => {
    if (!relatedOpen || !data.vndbId) return undefined;
    const controller = new AbortController();
    setRelatedState("reading");
    relatedSeries(data.vndbId, { signal: controller.signal })
      .then((items) => { if (!controller.signal.aborted) { setRelated(items); setRelatedState(items.length > 1 ? "ready" : "empty"); } })
      .catch(() => { if (!controller.signal.aborted) setRelatedState("failed"); });
    return () => controller.abort();
  }, [relatedOpen, data.vndbId]);

  const requested = Boolean(data.vndbId && requestedIds.includes(data.vndbId));
  const sendRequest = () => {
    if (ask === "sending" || requested || full || !data.vndbId) return;
    setAsk("sending");
    askForNovel({ id: data.vndbId, title: data.title })
      .then(() => {
        setAsk("idle");
        onRequested?.();
      })
      .catch((err) => {
        // Five a month for the whole site: when that is used up there is nothing wrong with the
        // page, so say so plainly instead of "couldn't send".
        setAsk(err?.code === "MONTH_FULL" ? "full" : "failed");
        setAskNote(String(err?.message || "couldn’t send that").slice(0, 64));
      });
  };

  // The month's five are the whole site's, so the page knows before the click: if the queue is
  // full the button says so instead of inviting a refusal.
  const full = queueFull || ask === "full";

  const year = String(data.released || "").slice(0, 4);
  const [ratingWhole, ...ratingRest] = data.rating != null ? data.rating.toFixed(2).split(".") : ["—"];
  const hasWalkthrough = Boolean(data.firstVideoId || data.playlistId);
  const watchSeconds = data.walkthroughSeconds || (!data.playlistId ? runtime : null);
  const watchTime = watchSeconds ? (watchSeconds < 3600 ? `≈${Math.max(1, Math.round(watchSeconds / 60))} min` : `≈${Math.round(watchSeconds / 3600)} hours`) : isClannad ? (clannadScanDone ? "Unavailable" : "Calculating…") : isHigurashi && !playlistError ? "Calculating…" : "N/A";
  const exactWatchTime = watchSeconds ? `${Math.floor(watchSeconds / 3600)}h ${Math.floor(watchSeconds % 3600 / 60)}m ${watchSeconds % 60}s${isClannad ? ` · All ${CLANNAD_ROUTES.length} supplied routes; shared videos counted once; includes After Story; excludes Tomoyo After` : isAir ? " · All 6 routes · 136 unique videos; shared footage counted once" : data.walkthroughParts.length ? ` · All ${data.walkthroughParts.length} parts` : ""}` : undefined;
  const isHourglass = walkthroughFor(novel)?.id === "hourglass-of-summer";
  const isCorpseParty = walkthroughFor(novel)?.id === "corpse-party";
  const resolvedWalkthrough = walkthroughFor(novel) || walkthroughFor(detail);
  const isNarcissu = resolvedWalkthrough?.id === "narcissu";
  const shareUrl = hasWalkthrough && resolvedWalkthrough ? vnShareUrl(resolvedWalkthrough.id, window.location.origin) : null;
  const shareNovel = async () => {
    if (!shareUrl) return;
    clearTimeout(shareTimer.current);
    setShareNote("");
    if (navigator.share) {
      try { await navigator.share({ title: data.title, text: `${data.title} on Crystal Tears`, url: shareUrl }); return; }
      catch (error) { if (error?.name === "AbortError") return; }
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(shareUrl);
      setShareNote("Link copied");
      clearTimeout(shareTimer.current);
      shareTimer.current = setTimeout(() => setShareNote(""), 2500);
    } catch { window.prompt("Copy this link", shareUrl); }
  };
  const hasThemedPlayer = isHourglass || isCorpseParty || isHigurashi || isAir || isClannad || isKanon || isLittleBusters || isNarcissu;
  const [higurashiChapterId, setHigurashiChapterId] = useState(null);
  const higurashiChapters = useMemo(() => {
    const chapters = [];
    for (const [index, part] of data.walkthroughParts.entries()) {
      const clean = part.title.replace(/^Higurashi Hou\s*\|\s*/i, '');
      const label = clean.split(/[「『]/)[0].trim() || 'Additional episodes';
      let chapter = chapters.find(c => c.id === label);
      if (!chapter) { chapter = {id:label, title:label, episodes:[]}; chapters.push(chapter); }
      chapter.episodes.push({part,index});
    }
    return chapters;
  }, [data.walkthroughParts]);
  const activeHigurashiChapter = higurashiChapters.find(c => c.episodes.some(e => e.index === partIndex));
  const viewedHigurashiChapter = higurashiChapters.find(c => c.id === higurashiChapterId) || activeHigurashiChapter || higurashiChapters[0];
  useEffect(() => {
    if (isHigurashi && activeHigurashiChapter) setHigurashiChapterId(activeHigurashiChapter.id);
  }, [isHigurashi, activeHigurashiChapter?.id]);


  const activePart = data.walkthroughParts[partIndex];
  const activeVideoId = isClannad && !activePart ? null : activePart?.videoId || data.firstVideoId;
  // Explicit part embeds avoid YouTube silently advancing without updating our list.
  const playerData = activePart ? { firstVideoId: activeVideoId } : data;
  const placeBase = `ct-vn-place:${keyOf(novel)}${isHigurashi ? ":hou-07th" : hasRoutes ? ":routes-v1" : ""}`;
  const placeKey = `${placeBase}${activePart && partIndex > 0 ? `:${activeVideoId}` : ""}`;
  const [completion, setCompletion] = useState({ scope: "", ids: [] });
  const completionKey = `${placeBase}:completed`;
  const completedIds = completion.scope === completionKey ? completion.ids : [];
  const currentCompleted = completedIds.includes(activeVideoId);
  const walkthroughCompleted = data.walkthroughParts.length
    ? data.walkthroughParts.every(part => completedIds.includes(part.videoId))
    : currentCompleted;
  useEffect(() => {
    let ids = [];
    try {
      const stored = JSON.parse(localStorage.getItem(completionKey) || "[]");
      if (Array.isArray(stored)) ids = stored.filter(id => typeof id === "string" && /^[\w-]{11}$/.test(id));
    } catch { /* Corrupt or unavailable storage starts with no completed parts. */ }
    setCompletion({ scope: completionKey, ids });
  }, [completionKey]);
  const markCompleted = useCallback((videoId, done = true) => {
    if (!videoId) return;
    setCompletion(previous => {
      const ids = previous.scope === completionKey ? previous.ids : [];
      if (ids.includes(videoId) === done) return previous;
      const next = done ? [...ids, videoId] : ids.filter(id => id !== videoId);
      try { localStorage.setItem(completionKey, JSON.stringify(next)); } catch { /* Session state still works. */ }
      return { scope: completionKey, ids: next };
    });
  }, [completionKey]);
  const selectPart = (next) => {
    setResumeTarget(null);
    setPartIndex(next);
    watchPosition.current = 0;
    setRuntime(null);
    setPlaceNote("");
  };
  const number = index ? String(index).padStart(2, "0") : "";

  const status =
    requested
      ? "Requested"
      : full
        ? "Queue full"
      : hasWalkthrough
        ? "Walkthrough available"
        : "Archive only";

  useEffect(() => {
    window.dispatchEvent(new window.CustomEvent("ct-vn-player", { detail: playing }));
    return () => window.dispatchEvent(new window.CustomEvent("ct-vn-player", { detail: false }));
  }, [playing]);

  useEffect(() => {
    if (!playing) return undefined;
    const receive = (event) => {
      if (event.origin !== "https://www.youtube-nocookie.com" || event.source !== playerFrame.current?.contentWindow) return;
      try {
        const message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        const position = message?.info?.currentTime;
        if (Number.isFinite(position) && position >= 0) watchPosition.current = position;
        const duration = message?.info?.duration;
        if (Number.isFinite(duration) && duration > 0) setRuntime(Math.round(duration));
        // Mark only the current trusted embed, never merely selecting/skipping a part.
        if (Number.isFinite(position) && Number.isFinite(duration) && duration > 0 && position >= duration * .95) {
          markCompleted(activeVideoId);
        }
        if ((message?.event === "onStateChange" && message.info === 0 || message?.info?.playerState === 0) && watchPosition.current > 0) {
          markCompleted(activeVideoId);
        }

      } catch { /* Ignore unrelated embed events. */ }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [playing, activeVideoId, markCompleted]);

  // Higurashi's playlist loads after the page opens; its buttons are shown at once and wait for the first chapter.
  const toolsReady = !isHigurashi || Boolean(activePart);
  const watchTools = (activeVideoId && <div className="tp-watch-tools" aria-label="Watchthrough tools">
      <XmasOrnRow names={["lantern.png", "wreath.svg", "candle.png"]} className="xmas-vn-tools-row" />
    <button type="button" className="tp-btn" aria-label="Save my place" title="Save my place" disabled={!toolsReady} onClick={() => {
      const seconds = Math.floor(watchPosition.current);
      if (!seconds) { setPlaceNote("Start the video, then save your place."); return; }
      try {
        const bookmark = JSON.stringify({ seconds, videoId: activeVideoId, routeId: hasRoutes ? airRoute.id : undefined, savedAt: Date.now() });
        window.localStorage.setItem(placeKey, bookmark);
        window.localStorage.setItem(`${placeBase}:latest`, bookmark);
        setPlaceNote("Place saved on this device.");
      } catch { setPlaceNote("This browser could not save your place."); }
    }}><BookOpen size={14} /><span>Save my place</span></button>
    <button type="button" className="tp-btn" aria-label="Resume saved place" title="Resume saved place" disabled={!toolsReady} onClick={async () => {
      try {
        // A title-wide pointer remembers the most recent explicit Save across parts.
        // Older installations retain their per-video bookmark as a fallback.
        const saved = JSON.parse(window.localStorage.getItem(`${placeBase}:latest`) || window.localStorage.getItem(placeKey) || window.localStorage.getItem(placeBase) || "null");
        if (!saved || !Number.isFinite(saved.seconds) || saved.seconds < 0) { setPlaceNote("No saved place available."); return; }
        const savedRoute = hasRoutes ? routeCatalog.find(route => route.id === saved.routeId) || routeCatalog.find(route => route.parts.some(part => part.videoId === saved.videoId)) : null;
        if (isClannad && savedRoute && !savedRoute.parts.length) {
          const loaded = await loadClannadRoute(savedRoute);
          savedRoute.parts = loaded.parts;
          setClannadEntries(old => ({...old,[savedRoute.id]:loaded}));
        }
        const savedParts = savedRoute?.parts || data.walkthroughParts;
        const savedIndex = savedParts.findIndex(part => part.videoId === saved.videoId);
        if (savedParts.length ? savedIndex < 0 : saved.videoId !== activeVideoId) {
          setPlaceNote("The saved video is no longer available in this walkthrough."); return;
        }
        if (savedRoute) setAirRouteId(savedRoute.id);
        if (savedIndex >= 0) setPartIndex(savedIndex);
        watchPosition.current = 0;
        setRuntime(null);
        // The embed's start parameter survives its asynchronous ready handshake.
        // Remount even on the same part so Resume also works before the player is ready.
        setResumeTarget(current => ({ videoId: saved.videoId, seconds: Math.floor(saved.seconds), revision: (current?.revision || 0) + 1 }));
        setPlaceNote("Returned to your saved place.");
      } catch { setPlaceNote("No saved place available."); }
    }}><span>Resume saved place</span></button>
    {hasThemedPlayer && <button type="button" className={`tp-btn tp-completion-toggle${currentCompleted ? " is-completed" : ""}`} aria-label={currentCompleted ? "Mark as unwatched" : "Mark as completed"} aria-pressed={currentCompleted} disabled={!toolsReady} onClick={() => markCompleted(activeVideoId, !currentCompleted)}>
      <CompletionEmblem hourglass={isHourglass} higurashi={isHigurashi} corpse={isCorpseParty} air={isAir} clannad={isClannad} kanon={isKanon} littleBusters={isLittleBusters} narcissu={isNarcissu} /><span>{currentCompleted ? "Completed · undo" : "Mark completed"}</span>
    </button>}

  </div>);

  return (
    <div ref={page} onClick={(event) => {
      if (!event.target.closest('.tp-drawer, .tp-id, .tp-synopsis-open, [aria-controls="vn-similar-drawer"], [aria-controls="vn-related-drawer"]')) {
        setSynopsisOpen(false); setSimilarOpen(false); setRelatedOpen(false);
      }
    }} aria-hidden={entering || undefined} className={`tp${shareUrl ? " has-share" : ""}${entering ? " is-entering" : ""}${phoneNotes ? " is-pocket" : ""}${(similarOpen || relatedOpen || synopsisOpen) ? " has-notes" : ""}`} role="region" aria-label={`${data.title} — title page`}>
      {/* paper, a wash of the cover, halftone, the light table */}
      <div className="tp-field" aria-hidden="true">
        <span className="xmas-vn-page-orn" aria-hidden="true" />
        <span className="tp-wash" style={{ backgroundImage: IMG(data.cover) }} />
        <span className="tp-dots" />
        <span className="tp-grid" />
      </div>

      <header className="tp-bar" aria-hidden={(similarOpen || relatedOpen || synopsisOpen) ? true : undefined}>
        <XmasOrnRow names={["star.svg", "bauble.png", "bell.png"]} className="xmas-vn-bar-row" />
        <button type="button" className="tp-back" onClick={() => navigateWithAudioFade(stopSoundtrack, onBack)} aria-label="Back to the story gallery">
          <ChevronLeft size={18} />
        </button>
        <span className="tp-crumb">
          <em>Crystal Tears</em>
          <i aria-hidden="true" />
          <span>Visual Novels</span>
          {number && (
            <>
              <i aria-hidden="true" />
              <b>{number}{total ? ` / ${String(total).padStart(2, "0")}` : ""}</b>
            </>
          )}
        </span>
        <div className="tp-bar-right">
          <button
            type="button"
            className={`tp-heart${beloved.includes(keyOf(novel)) ? " is-on" : ""}`}
            onClick={() => onBeloved?.(novel)}
            aria-pressed={beloved.includes(keyOf(novel))}
            aria-label={beloved.includes(keyOf(novel)) ? "Remove from beloved" : "Add to beloved"}
            title={beloved.includes(keyOf(novel)) ? "On the beloved shelf" : "Put on the beloved shelf"}
          >
            <Heart size={15} fill={beloved.includes(keyOf(novel)) ? "currentColor" : "none"} />
          </button>
          <div className="tp-notes-anchor">
            <button className="tp-id" type="button" onClick={() => { setSimilarOpen(false); setRelatedOpen(false); setSynopsisOpen(!synopsisOpen); }} aria-label="Read story notes" aria-controls="vn-synopsis-drawer"><BookOpen size={14} /> Story notes</button>
            {shareUrl && <div className="tp-notes-share">
              <button type="button" className="tp-share" aria-label="Share visual novel" title="Share visual novel" onClick={shareNovel}>
                {shareNote ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
              </button>
              <span className="tp-share-note" role="status">{shareNote}</span>
            </div>}
          </div>
        </div>
      </header>

      <div className="tp-stage" aria-hidden={(similarOpen || relatedOpen || synopsisOpen) ? true : undefined}>
        {/* ---------------- the desk: prints, tape, pencil, card, stamp ---------------- */}
        <div className="tp-desk">
          <div className="tp-printstack">

          <figure className="tp-print">
            <span className="tp-tape tp-tape-tl" aria-hidden="true" />
            <span className="tp-tape tp-tape-br" aria-hidden="true" />
            <Cover className="tp-print-img" fallbackSrc={novel.fallbackCover} src={data.cover} alt={data.title} eager />
            <svg className="tp-ring" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">
              <path key={keyOf(novel)} d="M80.21 115.03 A47 64 0 1 1 97 66" pathLength="1000" />
            </svg>
            <figcaption>
              {number && <b>{number}</b>}
              <span>{data.developer || "Visual novel"}</span>
            </figcaption>
          </figure>
          {data.screens.length > 0 && (
            <div className="tp-scenes" role="group" aria-label={`Screenshots from ${data.title}`}>
              {data.screens.map((src, i) => <Cover key={src} className={`tp-scene tp-scene-${i + 1}`} src={src}
                alt={`${data.title} screenshot ${i + 1}`} eager={i === 0} />)}
            </div>
          )}

          <article className="tp-card">
            <Paperclip className="tp-clip" size={22} aria-hidden="true" />
            <button type="button" className="tp-synopsis-open" aria-expanded={synopsisOpen} aria-controls="vn-synopsis-drawer"
              onClick={() => { setSimilarOpen(false); setRelatedOpen(false); setSynopsisOpen(true); }}>
            <span className="tp-card-head">Synopsis · Read more</span>
            <span className="tp-card-text">
              {data.description
                ? data.description.length > 180 ? `${data.description.slice(0, 180).trimEnd()}…` : data.description
                : state === "loading"
                  ? "Reading the archive…"
                  : state === "offline"
                    ? "The archive couldn’t be reached, so there’s no synopsis for this one yet."
                    : "No synopsis in the archive for this one."}
            </span>
            </button>
            <span className="tp-stamp" aria-hidden="true">
              <b>{ratingWhole}{ratingRest.length > 0 && <em>.{ratingRest.join("")}</em>}</b>
              <span>VNDB</span>
              <i>{data.votecount ? data.votecount.toLocaleString() : "unrated"}</i>
            </span>
          </article>
          </div>

          {data.tags.length > 0 && (
            <ul className="tp-strips">
              {data.tags.slice(0, 4).map((t, i) => (
                <li key={t} style={{ "--i": i }}>{t}</li>
              ))}
            </ul>
          )}
        </div>

        {/* ---------------- the name and the action ---------------- */}
        <div className="tp-column">
          <div className="tp-info" role="region" tabIndex={0} aria-label="Novel information">
            <span className="xmas-vn-eyebrow-orn" aria-hidden="true" />
          <span className="tp-eyebrow">
            {data.content || "Visual novel"}
            {data.vndbId && <i aria-hidden="true" />}
            {data.vndbId && <span title="VNDB catalogue ID">{data.vndbId}</span>}
          </span>

          <NovelWordmark title={data.title} logo={walkthroughFor(novel)?.logo} />

          <div className="tp-meta-row">
            <span className={`tp-status${hasWalkthrough ? " is-on" : ""}`}>{status}</span>
            {data.alttitle && data.alttitle !== data.title && (
              <p className="tp-alt">{data.alttitle}</p>
            )}
          </div>

          <div className="tp-facts">
            <div><span>Released</span><strong>{year || "—"}{novel.edition && <small className="tp-edition">{novel.edition}</small>}</strong></div>
            <div><span>Watch time</span><strong title={isAir || isClannad ? undefined : exactWatchTime} aria-label={isAir || isClannad ? undefined : exactWatchTime}>{watchTime}</strong></div>
            <div><span>Developer</span><strong>{data.developer || "—"}</strong></div>
          </div>

          {isLittleBusters && <p className="tp-commentary-note">With commentary · A no-commentary version is currently unavailable.</p>}
          <div className="tp-extras" aria-label="Story details">
            <span><b>{data.rating != null ? `${Math.round(data.rating)} / 100` : "Unrated"}</b> VNDB rating</span>
            <span><b>{data.votecount ? data.votecount.toLocaleString() : "—"}</b> reader votes</span>
            <span><b>{hasWalkthrough ? "Watchthrough" : "Archive entry"}</b> {hasWalkthrough ? "Available here" : "Request a walkthrough"}</span>
          </div>
          {data.tags.length > 0 && <p className="tp-story-notes">{data.tags.slice(0, 3).join(" · ")}</p>}

          </div>
          <div className="tp-actions">
              <XmasStrand names={["holly.png", "gingerbread.png", "candle.png", "snowflake.png", "bauble.png"]} className="xmas-vn-actions-strand" />
            {hasWalkthrough ? (
              <button type="button" className="tp-go" onClick={() => afterSoundtrack(() => setPlaying(true), VN_GO_FADE_MS)}>
                <span>GO</span>
                <small>watch</small>
              </button>
            ) : (
              <button
                type="button"
                className={`tp-request${requested ? " is-asked" : ""}`}
                onClick={sendRequest}
                disabled={ask === "sending" || requested || full || !data.vndbId}
              >
                {requested ? <Check size={14} /> : <Plus size={14} />}
                <span>
                  {requested
                    ? "Requested"
                    : full
                      ? "Queue full"
                      : ask === "sending" ? "Sending…" : "Request to add"}
                </span>
                <small>
                  {requested
                    ? "on the list"
                    : full
                      ? askNote || "five asked for this month"
                      : ask === "failed"
                        ? askNote || "couldn’t send"
                        : "ask for a walkthrough"}
                </small>
              </button>
            )}

            {data.firstVideoId && resolvedWalkthrough && (
              <button type="button" className="tp-btn tp-icon-btn" aria-label="Watch2Gether" title="Watch2Gether" onClick={() => setRoomLauncherOpen(true)}>
                <Users size={16} aria-hidden="true" />
              </button>
            )}

            <button type="button" className="tp-btn tp-icon-btn" aria-label="Related series" title="Related series" onClick={openRelated} aria-expanded={relatedOpen} aria-controls="vn-related-drawer">
              <GitBranch size={16} aria-hidden="true" />
            </button>
            <button type="button" className="tp-btn tp-icon-btn" aria-label="Similar stories" title="Similar stories" onClick={openSimilar} aria-expanded={similarOpen} aria-controls="vn-similar-drawer">
              <Layers size={16} aria-hidden="true" />
            </button>


          </div>
        </div>
      </div>

      {data.alttitle && data.alttitle !== data.title && (
        <span className="tp-spine" aria-hidden="true">{data.alttitle}</span>
      )}

      {(similarOpen || relatedOpen || synopsisOpen) && <button className="tp-notes-dismiss" type="button" tabIndex={-1}
        aria-label="Close story notes" onClick={() => { setSynopsisOpen(false); setSimilarOpen(false); setRelatedOpen(false); }} />}
      <aside id="vn-synopsis-drawer" className={`tp-drawer${synopsisOpen ? " is-open" : ""}`} role="dialog" aria-modal={synopsisOpen ? true : undefined} aria-hidden={!synopsisOpen} aria-label={`Synopsis of ${data.title}`}>
        <div className="tp-modal-inner">
          <div className="tp-modal-head">
            <span><small className="tp-wing-label">THE STORY</small>Synopsis</span>
            <button type="button" onClick={() => setSynopsisOpen(false)} aria-label="Close synopsis"><X size={15} /></button>
          </div>
          <div className="tp-pocket-nav" aria-label="Story pages">
            <button type="button" aria-pressed="true">Synopsis</button>
            <button type="button" onClick={openSimilar}>Similar stories</button>
          </div>
          <p className="tp-pocket-context">{data.title}</p>
          <p className="tp-full-synopsis">{data.description || (state === "loading" ? "Reading the archive…" : "No synopsis is available right now.")}</p>
          {data.vndbId && <a className="tp-synopsis-source" href={`https://vndb.org/${data.vndbId}`} target="_blank" rel="noreferrer">Source: VNDB · {data.vndbId}</a>}
        </div>
      </aside>

      {/* ------------------------------------------------------------ similar */}
      <aside id="vn-similar-drawer" className={`tp-drawer${similarOpen ? " is-open" : ""}`} role="dialog" aria-modal={similarOpen ? true : undefined} aria-hidden={!similarOpen} aria-label={`Similar to ${data.title}`}>
          <div className="tp-modal-inner">
            <div className="tp-modal-head">
              <span><small className="tp-wing-label">CONTINUE EXPLORING</small>Similar stories</span>
              <button type="button" onClick={() => setSimilarOpen(false)} aria-label="Close similar">
                <X size={15} />
              </button>
            </div>

            <div className="tp-pocket-nav" aria-label="Story pages">
              <button type="button" onClick={() => { setSimilarOpen(false); setRelatedOpen(false); setSynopsisOpen(true); }}>Synopsis</button>
              <button type="button" aria-pressed="true">Similar stories</button>
            </div>
            <p className="tp-pocket-context">{data.title}</p>

            {similarState === "reading" && (
              <p className="tp-modal-note"><Loader2 className="tp-spin" size={13} /> Reading the archive…</p>
            )}
            {similarState === "empty" && (
              <p className="tp-modal-note">Nothing on the shelf or in the archive is close to this one.</p>
            )}
            {similarState === "failed" && (
              <p className="tp-modal-note">The archive isn’t answering, and nothing on the shelf shares this one’s tags or studio.</p>
            )}

            {(similarState === "ready" || (similarState === "reading" && similar.length > 0)) && (
              <div className="tp-similar-grid">
                {similar.map((n, i) => (
                  <button
                    key={n.id}
                    type="button"
                    className="tp-mini"
                    onPointerDown={() => prepareVnAudio(soundtrackFor(n))}
                    style={{ "--cover": IMG(n.cover) }}
                    onClick={() => {
                      setSimilarOpen(false);
                      afterSoundtrack(() => onPick?.(n));
                    }}
                  >
                    <Cover className="tp-mini-img" src={n.cover} alt="" />
                    <span className="tp-mini-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <strong>{n.title}</strong>
                    <small>{n.recommendationReason || n.developer || n.year || ""}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

      <aside id="vn-related-drawer" className={`tp-drawer${relatedOpen ? " is-open" : ""}`} role="dialog" aria-modal={relatedOpen ? true : undefined} aria-hidden={!relatedOpen} aria-label={`Related series for ${data.title}`}>
        <div className="tp-modal-inner">
          <div className="tp-modal-head"><span><small className="tp-wing-label">FOLLOW THE STORY</small>Related series</span><button type="button" onClick={() => setRelatedOpen(false)} aria-label="Close related"><X size={15} /></button></div>
          <p className="tp-modal-note">Up to 15 official stories. Known prequels and sequels follow story order; other links use release dates. VNDB may not specify a complete chronology.</p>
          {!data.vndbId && <p className="tp-modal-note">No VNDB entry is available for this story yet.</p>}
          {relatedState === "reading" && <p className="tp-modal-note"><Loader2 className="tp-spin" size={13} /> Reading the archive…</p>}
          {relatedState === "empty" && <p className="tp-modal-note">No related stories were found.</p>}
          {relatedState === "failed" && <p className="tp-modal-note">The archive isn't answering. Try again later.</p>}
          {relatedState === "ready" && <div className="tp-similar-grid">{related.map((item, i) => <button key={item.id} type="button" className="tp-mini" aria-current={item.isCurrent ? "true" : undefined} onPointerDown={() => { if (!item.isCurrent) prepareVnAudio(soundtrackFor(item)); }} onClick={() => { if (!item.isCurrent) { setRelatedOpen(false); afterSoundtrack(() => onPick?.(item)); } }}>
            <Cover className="tp-mini-img" src={item.cover} alt="" /><span className="tp-mini-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><strong>{item.title}</strong><small>{item.isCurrent ? "Current story" : item.released || "Date unknown"}</small>
          </button>)}</div>}
        </div>
      </aside>

      {/* ------------------------------------------------------------ the walkthrough */}
      {roomLauncherOpen && resolvedWalkthrough && <VnRoomLauncher vnId={resolvedWalkthrough.id} placeBase={placeBase} onClose={()=>setRoomLauncherOpen(false)} onChoose={selection=>afterSoundtrack(()=>{setRoomLauncherOpen(false);setPlaying(false);onWatchTogether?.(selection);})} />}
      {playing && hasWalkthrough && (
        <div className={`tp-player-wrap${hasThemedPlayer ? " tp-player-responsive" : ""}${isLittleBusters ? " tp-player-little-busters" : isKanon ? " tp-player-kanon" : isClannad ? " tp-player-clannad" : isAir ? " tp-player-air" : isHigurashi ? " tp-player-summer tp-player-higurashi" : isHourglass ? " tp-player-summer" : isCorpseParty ? " tp-player-corpse" : isNarcissu ? " tp-player-narcissu" : ""}`} role="dialog" aria-label="Walkthrough player">
          <div className="tp-player">
            <header className="tp-watch-head" style={isNarcissu ? {"--narcissu-art": IMG(data.cover || resolvedWalkthrough.cover)} : undefined}>
              <XmasOrnRow names={["robin.png", "cane.png", "bow.png"]} className="xmas-vn-watch-row" />
              <button type="button" className="tp-back" onClick={() => setPlaying(false)} aria-label="Back to title"><ChevronLeft size={18} /></button>
              <div className="tp-watch-heading"><small>CRYSTAL TEARS / SCREENING ROOM</small>
                <h2>{isNarcissu ? <PlayerWordmark title={data.title} logo={resolvedWalkthrough.logo} /> : isLittleBusters ? data.title : hasThemedPlayer ? <img className="tp-themed-wordmark" src={isKanon ? "/vn/logos/kanon.webp" : isClannad ? "/vn/logos/clannad.webp" : isAir ? "/featured/logos/101.webp" : isHigurashi ? "/vn/logos/higurashi.webp" : isHourglass ? "/vn/logos/hourglass-of-summer.webp" : "/vn/logos/corpse-party.webp"} alt={data.title} /> : data.title}</h2>
                {hasRoutes || isNarcissu ? null : isHigurashi ? (
                  <span className="tp-watch-meta tp-hinamizawa-mark">
                    <CicadaEmblem />
                    <span>Hinamizawa <i aria-hidden="true">·</i> June 1983</span>
                  </span>
                ) : <span className="tp-watch-meta">{data.playlistId ? "Series walkthrough" : "Video walkthrough"}</span>}
              </div>
              {hasThemedPlayer && (isNarcissu ? <span className="tp-watch-art tp-narcissu-header-art" aria-hidden="true" /> : isLittleBusters ? <span className="tp-watch-art tp-lb-header-art" aria-hidden="true" /> : isKanon ? <span className="tp-watch-art tp-kanon-header-art" aria-hidden="true" /> : isClannad ? <span className="tp-watch-art tp-clannad-header-art" aria-hidden="true" /> : isAir ? <span className="tp-watch-art tp-air-header-art" aria-hidden="true" /> : <span className="tp-watch-art" aria-hidden="true" />)}
              {isCorpseParty && <span className="tp-blood-mark" aria-hidden="true" />}
            </header>
            <div className={`tp-watch-layout${activePart || hasRoutes ? " has-parts" : ""}`}>
            {hasThemedPlayer && watchTools}
            <div className="tp-player-frame">
              <iframe key={`${hasRoutes ? airRoute.id : ""}:${activeVideoId}:${resumeTarget?.revision || 0}`} ref={playerFrame}
                onLoad={() => playerFrame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "vn-player" }), "https://www.youtube-nocookie.com")}
                src={walkthroughEmbed({ ...playerData, ...(isClannad && airRoute.id === "tomoyo" ? { playlistId: null } : {}), startSeconds: resumeTarget?.videoId === activeVideoId ? resumeTarget.seconds : 0 })}
                title={activePart?.title || `${data.title} — full walkthrough`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            {(activePart || hasRoutes) && <aside className="tp-watch-parts" aria-label="Walkthrough parts">
              <span className="xmas-vn-parts-orn" aria-hidden="true" />
              <header>{isHigurashi ? <nav className="tp-air-panel-nav" aria-label="Higurashi chapter browser">
                <button type="button" aria-pressed={airPanel === "routes"} onClick={() => setAirPanel("routes")}>Chapters <span>{higurashiChapters.length}</span></button>
                <button type="button" aria-pressed={airPanel === "episodes"} onClick={() => { setAirPanel("episodes"); }}>Episodes <span>{viewedHigurashiChapter?.episodes.length || 0}</span></button>
              </nav> : hasRoutes ? <>
                <nav className="tp-air-panel-nav" aria-label={`${isLittleBusters ? "Little Busters!" : isKanon ? "Kanon" : isClannad ? "CLANNAD" : "AIR"} walkthrough browser`}>
                  <button type="button" aria-pressed={airPanel === "routes"} onClick={() => setAirPanel("routes")}>Routes <span>{routeCatalog.length}</span></button>
                  <button type="button" aria-pressed={airPanel === "episodes"} onClick={() => setAirPanel("episodes")}>Episodes <span>{airRoute.count || airRoute.parts.length}</span></button>
                </nav>
              </> : <h3>Parts <span>{data.walkthroughParts.length}</span></h3>}</header>
              {isHigurashi && airPanel === "routes" ? <ol className="tp-higurashi-chapters" aria-label="Higurashi chapters">{higurashiChapters.map((chapter,index) => {
                const finished = chapter.episodes.filter(e => completedIds.includes(e.part.videoId)).length;
                return <li key={chapter.id} className={finished === chapter.episodes.length ? "is-completed" : undefined}><button type="button" aria-current={chapter.id === activeHigurashiChapter?.id ? "true" : undefined} onClick={() => { setHigurashiChapterId(chapter.id); setAirPanel("episodes"); }}>
                  <span className="tp-part-number">{String(index+1).padStart(2,"0")}</span><span><strong>{chapter.title}</strong><small>{chapter.episodes.length} episodes · {finished} completed</small></span>
                </button></li>;
              })}</ol> : hasRoutes && airPanel === "routes" ? <ol className="tp-air-routes" aria-label={`${isLittleBusters ? "Little Busters!" : isKanon ? "Kanon" : isClannad ? "CLANNAD" : "AIR"} routes`}>{routeCatalog.map((route, index) => {
                const finished = route.parts.filter(part => completedIds.includes(part.videoId)).length;
                const routeComplete = route.parts.length > 0 && finished === (route.count || route.parts.length);
                return <li key={route.id} className={routeComplete ? "is-completed" : undefined}>
                <button type="button" aria-current={airRoute.id === route.id ? "true" : undefined} onClick={() => selectAirRoute(route.id)}>
                  <span className="tp-part-number">{String(index + 1).padStart(2,"0")}</span><span><strong>{route.title}</strong><small>{route.count || route.parts.length} episodes{route.seconds ? ` · ≈${route.seconds < 3600 ? `${Math.round(route.seconds/60)} min` : `${Math.round(route.seconds/3600)} hours`}` : ""}</small>{isClannad && route.id === "tomoyo" && <small>CLANNAD only · Tomoyo After excluded</small>}{routeComplete ? <span className="tp-completed-label"><CompletionEmblem higurashi={isHigurashi} air={isAir} clannad={isClannad} kanon={isKanon} littleBusters={isLittleBusters} /> Route completed</span> : <small>{route.parts.length ? `${finished} / ${route.count || route.parts.length} completed` : "Episode list pending"}</small>}</span>
                </button>
              </li>; })}</ol> :
              <ol>{isClannad && !activePart && <li className="tp-route-load"><p role="status">{clannadErrors[airRoute.id] || "Loading route episodes…"}</p>{clannadErrors[airRoute.id] && <button type="button" onClick={()=>setRouteRetry(n=>n+1)}>Retry episode list</button>}</li>}{(isHigurashi ? viewedHigurashiChapter?.episodes || [] : data.walkthroughParts.map((part,index)=>({part,index}))).map(({part,index:i}, episodeIndex) => <li key={part.videoId} className={completedIds.includes(part.videoId) ? "is-completed" : undefined}>
                <button type="button" aria-current={i === partIndex ? "true" : undefined} onClick={() => { if (i !== partIndex) selectPart(i); }}>
                  <span className="tp-part-number">{String(episodeIndex + 1).padStart(2, "0")}</span>
                  <span><strong>{part.title}</strong><small>{i === partIndex ? "Now playing · " : ""}{part.duration}</small>{completedIds.includes(part.videoId) && <span className="tp-completed-label"><CompletionEmblem hourglass={isHourglass} higurashi={isHigurashi} corpse={isCorpseParty} air={isAir} clannad={isClannad} kanon={isKanon} littleBusters={isLittleBusters} /> Completed</span>}</span>
                </button>
              </li>)}</ol>}
            </aside>}
            </div>
            <div className={`${hasThemedPlayer ? "tp-screening-footer" : ""}${hasThemedPlayer && !hasRoutes && walkthroughCompleted ? " is-completed" : ""}`}>
            {hasThemedPlayer && !hasRoutes && walkthroughCompleted && <p className="tp-walkthrough-completed" role="status"><CompletionEmblem hourglass={isHourglass} higurashi={isHigurashi} corpse={isCorpseParty} narcissu={isNarcissu} /><span>Walkthrough completed</span></p>}
            {hasRoutes && <p className="tp-air-caption">{isAir && <Feather className="tp-air-feather" size={18} aria-hidden="true" />}{isLittleBusters && <span className="tp-lb-team-mark"><BaseballEmblem /> Little Busters!</span>}{isKanon && <span className="tp-kanon-winter-mark"><Snowflake size={18} aria-hidden="true" /> Winter memories</span>}{isClannad && <span className="tp-clannad-family-mark"><DangoEmblem family /><span>Dango Daikazoku</span></span>}<span>{airRoute.title}</span><span>Episode {partIndex + 1} / {airRoute.count || airRoute.parts.length} · {activePart?.duration || "Playlist playback"}</span></p>}
            {isNarcissu && <p className="tp-narcissu-caption"><NarcissusEmblem /><span>Narcissu 1st</span><span>{formatWalkthroughDuration(data.walkthroughSeconds)}</span></p>}
            {(isHourglass || isHigurashi) && activePart && <p className="tp-summer-caption" aria-live="polite">{isHigurashi ? <BookOpen size={16} aria-hidden="true" /> : <Hourglass size={16} aria-hidden="true" />}<span>{isHigurashi ? "HINAMIZAWA" : "NOW SHOWING"}</span> Part {String(partIndex + 1).padStart(2, "0")} <i>/ {String(data.walkthroughParts.length).padStart(2, "0")}</i><span>{activePart.duration}</span></p>}
            {isHigurashi && !activePart && <p role="status">{playlistError || "Loading all playlist episodes and total runtime…"}</p>}
            {!hasThemedPlayer && watchTools}
            {(hasThemedPlayer || placeNote) && <p className="tp-watch-place" role="status">{placeNote}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
