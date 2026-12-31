import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiFetch, apiJson, roomTicket } from "./network.js";
import {
  ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Check, Clock3,
  Copy, ExternalLink, Heart, KeyRound, Leaf, Link, LoaderCircle, LogIn, LogOut,
  MessageCircle, Monitor, MonitorOff, Newspaper, Pause, Play, RefreshCw, Search, Settings2,
  ShieldCheck, Sparkles, Users, Video, Volume2, X, User, Maximize, Pencil, ImagePlus
} from "lucide-react";
import "./community.css";
import { mergeProfileEntries } from "./profile-local.js";
import VnRoomBrowser from "./VnRoomBrowser.jsx";
import { fetchJikan, mapJikanAnime, excludeDonghuaAndHentai } from "./catalogue.js";
import { getAniListId } from "./id-mapper.js";
import { specialEpisodeTotal, specialEpisodeWarning } from "./specials.js";
import { announceEpisodeProgress } from "./watch-progress.js";
import { loadYouTubeApi } from "./youtube-api.js";
import { GIF_PROVIDER, gifEnabled, gifKey, gifNeedsKey, gifUrl, searchGifs, setGifKey } from "./gifs.js";
import {
  accountProviderName, readSavedAccount, saveSavedAccount, clearSavedAccount, saveDisplayName, withDisplayName,
  saveAvatarOverride, clearAvatarOverride, withAvatarOverride,
} from "./account-provider.js";

// Who someone is in a room. A connected AniList/MyAnimeList profile gets its own picture
// and label; everyone else is a guest known by name, shown as a single capital letter.
const memberTitle = (m) =>
  m.provider === "mal" ? "MyAnimeList profile"
    : m.provider === "anilist" ? "AniList profile"
      : m.authenticated ? "Connected member" : "Guest";
const initialOf = (value) => ((String(value || "").trim())[0] || "?").toUpperCase();

const title = (a) => a?.title?.english || a?.title?.romaji || "Anime";
const cover = (a) => a?.coverImage?.large || a?.coverImage?.medium || "";
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

async function compressAvatarPhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG, or WebP photo from your gallery.");
  }
  if (file.size > 12 * 1024 * 1024) throw new Error("Choose a photo smaller than 12 MB.");
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that photo. Please try another one."));
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const preview = new Image();
    preview.onload = () => resolve(preview);
    preview.onerror = () => reject(new Error("That photo could not be opened."));
    preview.src = source;
  });
  const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Photo editing is unavailable in this browser.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  let compressed = canvas.toDataURL("image/webp", 0.84);
  if (!compressed.startsWith("data:image/webp;")) compressed = canvas.toDataURL("image/jpeg", 0.84);
  if (compressed.length > 1_500_000) throw new Error("That photo is still too large after resizing. Choose another one.");
  return compressed;
}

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

function Heading({ eyebrow, title: label, children, inline, side }) {
  return (
    <div className="page-title community-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{label}<span>.</span>{inline && <span className="xmas-hd-orn xmas-hd-inline" aria-hidden="true" />}</h1>
      {children && <p>{children}</p>}
      {side && <span className={`xmas-hd-orn xmas-hd-side xmas-hd-side-${side}`} aria-hidden="true" />}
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

const PROFILE_CACHE_PREFIX = "ct-profile-snapshot-v1:";
const profileCacheKey = (saved) => `${PROFILE_CACHE_PREFIX}${saved.provider}:${encodeURIComponent(saved.username.toLowerCase())}`;
const sameSavedProfile = (user, saved) => Boolean(user && saved && user.provider === saved.provider
  && String(user.sourceName || user.name || "").trim().toLowerCase() === saved.username.trim().toLowerCase());
function readProfileSnapshot(saved) {
  if (!saved) return null;
  try {
    const snapshot = JSON.parse(sessionStorage.getItem(profileCacheKey(saved)) || "null");
    if (!snapshot || snapshot.provider !== saved.provider || snapshot.username !== saved.username.toLowerCase()
        || !snapshot.user || !Array.isArray(snapshot.entries)) return null;
    return snapshot;
  } catch { return null; }
}
function writeProfileSnapshot(saved, result, updatedAt = Date.now()) {
  if (!saved || !result?.user || !Array.isArray(result.entries)) return;
  try {
    sessionStorage.setItem(profileCacheKey(saved), JSON.stringify({
      provider: saved.provider,
      username: saved.username.toLowerCase(),
      user: result.user,
      entries: result.entries,
      listError: result.listError || "",
      updatedAt,
    }));
  } catch { /* This fast path is optional when session storage is full or disabled. */ }
}

async function loadAniListAccount(username, { fresh = false } = {}) {
  // One AniList request for the profile and the list together. Every request counts
  // against the shared server budget, so login sends one instead of two.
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
              coverImage { extraLarge large medium }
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
  // Automatic sign-in reads the server's copy (three minutes old at most) instead of forcing a
  // new AniList request on every page load — that pile-up is what made logging in fail with
  // "AniList is busy". Only an explicit Refresh (or a new login) forces a fresh read.
  const accountJson = await apiJson('/api/anilist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(fresh ? { 'X-Fresh': '1' } : {}) },
    body: JSON.stringify({ query: accountQuery, variables: { name: username } }),
    timeout: 30000,
  });
  if (!accountJson.data?.User) {
    const missing = Error(`No AniList profile named "${username}".`);
    missing.status = 404;
    throw missing;
  }
  const lists = accountJson.data.MediaListCollection?.lists;
  const rawEntries = (lists || []).flatMap((list) => list.entries || []);
  return {
    user: { ...accountJson.data.User, provider: "anilist" },
    entries: Array.from(new Map(rawEntries.map((item) => [item.id, item])).values()),
    listError: accountJson.data.MediaListCollection ? "" : "Your AniList list is private or unavailable.",
  };
}

async function loadMalAccount(username) {
  const account = await apiJson(`/api/mal/account/${encodeURIComponent(username)}`, { timeout: 45000 });
  if (!account.user || !Array.isArray(account.entries)) throw Error("MyAnimeList returned an unreadable profile. Please try again.");
  // The Vercel egress lookup is optional and can take several seconds; never make the
  // profile and imported list wait on a missing picture. The caller retries it in background.
  return {
    user: account.user,
    entries: account.entries,
    listError: "",
    avatarFallback: account.user.avatar?.large ? "" : username,
  };
}

export function useAnimeAccount() {
  const [initialSnapshot] = useState(() => {
    try {
      const saved = readSavedAccount(localStorage);
      return { saved, snapshot: readProfileSnapshot(saved) };
    } catch { return { saved: null, snapshot: null }; }
  });
  const [auth, setAuth] = useState(() => {
    const { saved, snapshot } = initialSnapshot;
    const user = snapshot ? withAvatarOverride(localStorage, saved, withDisplayName(localStorage, saved, snapshot.user)) : null;
    return { user, loading: Boolean(saved && !snapshot), error: "" };
  });
  const [entries, setEntries] = useState(() => initialSnapshot.snapshot?.entries || []);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(() => initialSnapshot.snapshot?.listError || "");
  const [listUpdated, setListUpdated] = useState(() => initialSnapshot.snapshot?.updatedAt || null);
  const retryTimer = useRef(null);
  const retryDelay = useRef(LOGIN_RETRY_FIRST);
  const loadedAt = useRef(initialSnapshot.snapshot?.updatedAt || 0);
  const requestSerial = useRef(0);

  const clearRetry = () => {
    clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  const refresh = async (fresh = false) => {
    const serial = ++requestSerial.current;
    const saved = readSavedAccount(localStorage);
    if (!saved) {
      clearRetry();
      retryDelay.current = LOGIN_RETRY_FIRST;
      loadedAt.current = 0;
      setAuth({ user: null, loading: false, error: "" });
      setEntries([]);
      setListError("");
      setListUpdated(null);
      setListLoading(false);
      return;
    }

    setAuth((prev) => ({ ...prev, loading: !sameSavedProfile(prev.user, saved), error: "" }));
    setListLoading(true);
    setListError("");

    try {
      const result = saved.provider === "mal"
        ? await loadMalAccount(saved.username)
        : await loadAniListAccount(saved.username, { fresh });
      // A slower request for a previous provider/account must never replace a
      // newer login, logout, or refresh.
      if (serial !== requestSerial.current) return;
      clearRetry();
      retryDelay.current = LOGIN_RETRY_FIRST;
      const namedUser = withDisplayName(localStorage, saved, result.user);
      const updatedAt = Date.now();
      writeProfileSnapshot(saved, result, updatedAt);
      setAuth({ user: withAvatarOverride(localStorage, saved, namedUser), loading: false, error: "" });
      setEntries(result.entries);
      setListError(result.listError);
      setListUpdated(result.listError ? null : updatedAt);
      loadedAt.current = result.listError ? 0 : updatedAt;

      if (result.avatarFallback && !namedUser.avatarIsCustom) {
        const fallbackUsername = result.avatarFallback;
        apiJson(`/api/mal-avatar?username=${encodeURIComponent(fallbackUsername)}`, { timeout: 10000 })
          .then((fallback) => {
            if (!fallback.avatar || serial !== requestSerial.current) return;
            const fallbackUser = { ...result.user, avatar: { large: fallback.avatar, medium: fallback.avatar } };
            writeProfileSnapshot(saved, { ...result, user: fallbackUser }, updatedAt);
            setAuth((previous) => sameSavedProfile(previous.user, saved) && !previous.user.avatarIsCustom
              ? { ...previous, user: withAvatarOverride(localStorage, saved, withDisplayName(localStorage, saved, fallbackUser)) }
              : previous);
          })
          .catch(() => {});
      }
    } catch (e) {
      if (serial !== requestSerial.current) return;
      const stillSaved = !!readSavedAccount(localStorage);
      const retrying = stillSaved && isRetryableLoginError(e);
      const confirmedMissingAniListUser = e.status === 404 && /^No AniList profile named/.test(e.message);
      setAuth((previous) => ({
        user: !confirmedMissingAniListUser && sameSavedProfile(previous.user, saved) ? previous.user : null,
        loading: false,
        error: retrying ? `${e.message} Trying again automatically.` : e.message,
      }));
      setListError(e.message);
      // Only forget the saved account when AniList says the profile does not exist. A 404 that
      // comes from a partial/upstream hiccup must not silently sign anyone out.
      if (e.status === 404 && /^No AniList profile named/.test(e.message)) clearSavedAccount(localStorage);
      if (retrying) {
        clearRetry();
        const wait = retryDelay.current;
        retryDelay.current = Math.min(wait * 2, LOGIN_RETRY_MAX);
        retryTimer.current = setTimeout(() => { retryTimer.current = null; refresh(false); }, wait);
      }
    } finally {
      if (serial === requestSerial.current) setListLoading(false);
    }
  };

  useEffect(() => {
    refresh(false);
    // Retry right away when the tab comes back, if a retry is waiting.
    // Coming back to the tab reloads the profile if the copy is over five minutes old, so changes
    // made on either provider show up without a full page reload — and not every glance at the
    // tab costs an AniList request.
    const onVisible = () => {
      if (document.hidden) return;
      if (retryTimer.current) { clearRetry(); refresh(false); return; }
      if (loadedAt.current && Date.now() - loadedAt.current > 300000 && readSavedAccount(localStorage)) refresh(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); clearRetry(); };
  }, []);

  const login = (provider, username) => {
    clearRetry();
    retryDelay.current = LOGIN_RETRY_FIRST;
    const saved = saveSavedAccount(localStorage, provider, username);
    const snapshot = readProfileSnapshot(saved);
    if (snapshot) {
      setAuth({ user: withAvatarOverride(localStorage, saved, withDisplayName(localStorage, saved, snapshot.user)), loading: false, error: "" });
      setEntries(snapshot.entries);
      setListError(snapshot.listError || "");
      setListUpdated(snapshot.updatedAt || null);
      loadedAt.current = snapshot.updatedAt || 0;
    } else {
      setAuth({ user: null, loading: true, error: "" });
      setEntries([]);
      setListError("");
      setListUpdated(null);
      loadedAt.current = 0;
    }
    refresh(true);
  };

  const logout = () => {
    const saved = readSavedAccount(localStorage);
    if (saved) {
      try { sessionStorage.removeItem(profileCacheKey(saved)); } catch { /* Optional cache cleanup. */ }
    }
    requestSerial.current++;
    clearRetry();
    retryDelay.current = LOGIN_RETRY_FIRST;
    loadedAt.current = 0;
    clearSavedAccount(localStorage);
    setAuth({ user: null, loading: false, error: "" });
    setEntries([]);
    setListError("");
    setListUpdated(null);
    setListLoading(false);
  };

  const changeName = (value) => {
    const saved = readSavedAccount(localStorage);
    if (!saved || !auth.user) throw new Error("Connect a profile first.");
    const name = saveDisplayName(localStorage, saved, value);
    setAuth(prev => ({ ...prev, user: { ...prev.user, name } }));
  };

  const changeAvatar = (value) => {
    const saved = readSavedAccount(localStorage);
    if (!saved || !auth.user) throw new Error("Connect a profile first.");
    if (value) {
      saveAvatarOverride(localStorage, saved, value);
      setAuth(prev => ({
        ...prev,
        user: withAvatarOverride(localStorage, saved, {
          ...prev.user,
          avatar: prev.user.avatarOriginal || prev.user.avatar,
        }),
      }));
      return;
    }
    clearAvatarOverride(localStorage, saved);
    setAuth(prev => {
      const { avatarOriginal, avatarIsCustom, ...user } = prev.user;
      return { ...prev, user: { ...user, avatar: avatarOriginal || user.avatar } };
    });
  };

  return {
    auth, entries, listLoading, listError, listUpdated, changeName, changeAvatar,
    busy: false, imports: () => {}, logout, login, refresh, reloadList: () => refresh(true)
  };
}

// 🟢 UPDATED: Aesthetic Aero Visual Login Page
export function AccountPage({ account, localEntries = [], onWatch }) {
  const {
    auth, entries, listLoading, listError, listUpdated,
    logout, login, refresh, reloadList, changeName, changeAvatar
  } = account;
  
  const [usernameInput, setUsernameInput] = useState("");
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [showAvatarUrlHelp, setShowAvatarUrlHelp] = useState(false);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const [avatarSaving, setAvatarSaving] = useState(false);
  const avatarFileRef = useRef(null);
  const avatarEditorRef = useRef(null);
  const avatarUrlHelpRef = useRef(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState("");
  const [loginProvider, setLoginProvider] = useState("anilist");

  useEffect(() => {
    if (!editingAvatar && !showAvatarUrlHelp) return;
    const onPointerDown = (event) => {
      const target = event.target;
      const avatarToggle = target.closest?.("[data-avatar-editor-toggle]");
      if (editingAvatar && avatarEditorRef.current && !avatarEditorRef.current.contains(target) && !avatarToggle) {
        setEditingAvatar(false);
        setShowAvatarUrlHelp(false);
      } else if (showAvatarUrlHelp && avatarUrlHelpRef.current && !avatarUrlHelpRef.current.contains(target)) {
        setShowAvatarUrlHelp(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setEditingAvatar(false);
        setShowAvatarUrlHelp(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [editingAvatar, showAvatarUrlHelp]);

  const submitAvatarUrl = (event) => {
    event.preventDefault();
    try {
      changeAvatar(avatarUrlDraft);
      setAvatarError("");
      setEditingAvatar(false);
      setShowAvatarUrlHelp(false);
    } catch (error) {
      setAvatarError(error.message);
    }
  };

  const chooseAvatarFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarSaving(true);
    setAvatarError("");
    try {
      changeAvatar(await compressAvatarPhoto(file));
      setEditingAvatar(false);
    } catch (error) {
      setAvatarError(error.message);
    } finally {
      setAvatarSaving(false);
    }
  };

  const resetAvatar = () => {
    try {
      changeAvatar("");
      setAvatarError("");
      setAvatarUrlDraft("");
    } catch (error) {
      setAvatarError(error.message);
    }
  };

  if (auth.loading) return <Loading text="Checking your profile connection…" />;
  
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

        <ProfileLibrary entries={[]} localEntries={localEntries} providerName="" onWatch={onWatch} />
        <Heading eyebrow="ONE PROFILE. ALL YOUR STORIES." title="A place of your own">
          Connect your AniList or MyAnimeList profile via username.
        </Heading>
        
        <div className="premium-login-layout">
          <section className="login-card glass">
            <div className="login-provider-picker" role="group" aria-label="Profile provider">
              <button type="button" aria-pressed={loginProvider === "anilist"} onClick={() => setLoginProvider("anilist")}>AniList</button>
              <button type="button" aria-pressed={loginProvider === "mal"} onClick={() => setLoginProvider("mal")}>MyAnimeList</button>
            </div>
            <span className={`anilist-logo${loginProvider === "mal" ? " myanimelist-logo" : ""}`}>{loginProvider === "mal" ? "M" : "A"}<span>{loginProvider === "mal" ? "AL" : "L"}</span></span>
            <h2>Your {accountProviderName(loginProvider)}.<br />Your Crystal Tears.</h2>
            <p>Enter your {accountProviderName(loginProvider)} username to pull in your profile stats and public anime list.</p>

            <form onSubmit={(e) => { e.preventDefault(); if (usernameInput.trim()) login(loginProvider, usernameInput); }} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px' }}>
              <label className="field-label" style={{ textAlign: 'left' }}>
                {accountProviderName(loginProvider)} Username
                <input
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder={loginProvider === "mal" ? "Your MAL username" : "e.g. Lenoirmystere"}
                  autoComplete="username"
                  required
                />
              </label>
              <button type="submit" className="primary login-action">
                <LogIn size={17} /> Continue with {accountProviderName(loginProvider)}
              </button>
            </form>
            <small>Read-only username connection. No password is requested, and only one provider stays connected at a time.</small>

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
  const providerName = accountProviderName(u.provider);

  return (
    <>
      <section className="profile-banner glass" style={u.bannerImage ? { backgroundImage: `linear-gradient(90deg,rgba(224,249,252,.98),rgba(224,249,252,.72)),url(${u.bannerImage})` } : {}}>
        <span className="xmas-pb xmas-pb-tl" aria-hidden="true" /><span className="xmas-pb xmas-pb-right" aria-hidden="true" />
        <div className="profile-identity"><span className="xmas-pb xmas-pb-av" aria-hidden="true" />
          {u.avatar?.large ? <img src={u.avatar.large} alt={`${u.name}'s avatar`} /> : <span className="profile-fallback"><Leaf /></span>}
          <div>
            <span className="eyebrow">YOUR OWN LITTLE WORLD</span>
            <div className="profile-name-row">
              <h1>{u.name}</h1>
              <button type="button" className="profile-name-edit" aria-label="Change display name" title="Change display name" onClick={() => { setNameDraft(u.name); setNameError(""); setEditingName(true); }}><Pencil size={14} aria-hidden="true" /></button>
              {u.provider === "mal" && <button type="button" className="profile-name-edit" data-avatar-editor-toggle aria-label="Change profile picture" title="Change profile picture" onClick={() => { setAvatarUrlDraft(""); setAvatarError(""); setShowAvatarUrlHelp(false); setEditingAvatar((open) => !open); }}><ImagePlus size={16} aria-hidden="true" /></button>}
            </div>
            {editingName ? (
              <form className="profile-name-form" onSubmit={e => {
                e.preventDefault();
                try { changeName(nameDraft); setEditingName(false); setNameError(""); }
                catch (error) { setNameError(error.message); }
              }}>
                <label htmlFor="profile-display-name">Display name</label>
                <input id="profile-display-name" value={nameDraft} onChange={e => setNameDraft(e.target.value)} maxLength={32} required autoFocus />
                <div className="profile-name-actions"><button type="submit" className="profile-name-action" aria-label="Save display name" title="Save name"><Check size={17} aria-hidden="true" /></button><button type="button" className="profile-name-action" aria-label="Cancel name edit" title="Cancel" onClick={() => { setEditingName(false); setNameError(""); }}><X size={17} aria-hidden="true" /></button></div>
                {nameError && <p role="alert">{nameError}</p>}
              </form>
            ) : null}

            {editingAvatar && u.provider === "mal" && (
              <section ref={avatarEditorRef} className="profile-avatar-editor" aria-label="MyAnimeList profile picture">
                <form onSubmit={submitAvatarUrl}>
                  <div className="profile-avatar-url-label-row">
                    <label htmlFor="profile-avatar-url">Paste a MyAnimeList image URL</label>
                    <span className="profile-avatar-help-wrap" ref={avatarUrlHelpRef}>
                      <button
                        type="button"
                        className="profile-avatar-info"
                        aria-label="How to get a MyAnimeList image URL"
                        aria-expanded={showAvatarUrlHelp}
                        aria-controls="profile-avatar-url-help"
                        onClick={() => setShowAvatarUrlHelp((open) => !open)}
                      >i</button>
                      {showAvatarUrlHelp && (
                        <span id="profile-avatar-url-help" className="profile-avatar-url-help" role="note">
                          On your MyAnimeList profile, right-click your picture (or long-press it on mobile) and choose “Open image in new tab.” Copy the URL from that tab’s address bar, then paste it below.
                        </span>
                      )}
                    </span>
                  </div>
                  <input
                    id="profile-avatar-url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    value={avatarUrlDraft}
                    onChange={(event) => setAvatarUrlDraft(event.target.value)}
                    placeholder="https://cdn.myanimelist.net/.../userimages/..."
                    required
                  />
                  <button type="submit" className="profile-avatar-button" disabled={!avatarUrlDraft.trim()}>Use image link</button>
                </form>
                <div className="profile-avatar-or">or</div>
                <input
                  ref={avatarFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={chooseAvatarFile}
                />
                <button type="button" className="profile-avatar-button" onClick={() => avatarFileRef.current?.click()} disabled={avatarSaving}>
                  <ImagePlus size={15} /> {avatarSaving ? "Preparing photo…" : "Choose photo from gallery"}
                </button>
                <p className="profile-avatar-note">Your choice is saved only in this browser for this MAL account.</p>
                {u.avatarIsCustom && <button type="button" className="profile-avatar-reset" onClick={resetAvatar}>Use imported picture instead</button>}
                {avatarError && <p className="profile-avatar-error" role="alert">{avatarError}</p>}
                <button type="button" className="profile-avatar-cancel" onClick={() => { setEditingAvatar(false); setShowAvatarUrlHelp(false); setAvatarError(""); }}>Close</button>
              </section>
            )}

            <a href={u.siteUrl || (u.provider === "mal" ? `https://myanimelist.net/profile/${encodeURIComponent(u.sourceName || u.name)}` : `https://anilist.co/user/${encodeURIComponent(u.sourceName || u.name)}`)} target="_blank" rel="noreferrer">View {providerName} profile</a>
          </div>
        </div>
        <button className="soft-button" onClick={logout}><LogOut size={15} /> Sign out</button>
        
        <div className="profile-stats">
          <span><strong>{stats?.count ?? "—"}</strong>Anime on {providerName}</span>
          <span><strong>{stats?.episodesWatched ?? "—"}</strong>Episodes watched</span>
          <span><strong>{stats?.minutesWatched != null ? Math.round(stats.minutesWatched / 60) : "—"}</strong>{stats?.minutesWatchedApproximate ? "Approx. hours watched" : "Hours watched"}{stats?.minutesWatchedApproximate && <small className="profile-hours-note">at 24 min per episode</small>}</span>
        </div>
      </section>

      <ProfileLibrary entries={entries} localEntries={localEntries} providerName={providerName} provider={u.provider} listLoading={listLoading} listError={listError} listUpdated={listUpdated} reloadList={reloadList} onWatch={onWatch} />
    </>
  );
}

// A row of three Christmas ornaments (file names from /christmas/deco), set on a heading row.
function xmasRow(names) {
  return <span className="xmas-head-row" aria-hidden="true">{names.map((n) => <span key={n} className="xmas-hr" style={{ backgroundImage: `url(/christmas/deco/${n})` }} />)}</span>;
}

function ProfileLibrary({ entries, localEntries, providerName, provider, listLoading = false, listError = "", listUpdated, reloadList, onWatch }) {
  const [status, setStatus] = useState("CURRENT");
  const [filter, setFilter] = useState("");
  const combined = useMemo(() => mergeProfileEntries(entries, localEntries, provider), [entries, localEntries, provider]);
  const countsByStatus = useMemo(() => {
    const counts = new Map();
    for (const entry of combined) counts.set(entry.status, (counts.get(entry.status) || 0) + 1);
    return counts;
  }, [combined]);
  const currentList = useMemo(() => {
    const needle = filter.toLowerCase();
    return combined.filter((entry) => entry.status === status && title(entry.media).toLowerCase().includes(needle));
  }, [combined, status, filter]);
  return (<>
      <div className="profile-status-grid">
        {STATUS.map(([key, label]) => (
          <button
            key={key}
            className={status === key ? "active" : ""}
            onClick={() => setStatus(key)}
          >
            <span>{label}</span>
            <strong>{!listLoading ? countsByStatus.get(key) || 0 : "—"}</strong>
          </button>
        ))}
      </div>

      <div className="profile-library-tools">
        <h2>{STATUS.find(([key]) => key === status)?.[1]}</h2>
        {xmasRow(["bell.png", "gingerbread.png", "bow.png"])}
        <div className="library-search">
          <Search size={15} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter this list…"
            aria-label="Filter imported library"
          />
        </div>
        {providerName && <button className="soft-button" onClick={reloadList} disabled={listLoading}>
          <RefreshCw size={14} /> Refresh
        </button>}
      </div>

      {listLoading && <Loading text={`Bringing your ${providerName} library into view…`} />}
      {listError && <ErrorBox error={listError} retry={reloadList} />}
      {currentList.length ? (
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
                    {e.localOverlay ? " · Saved on this device" : ""}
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
          <p>{providerName ? `No entries in this view. Your ${providerName} library may be empty or private.` : "Use Save in an anime’s list editor to add it here."}</p>
        </div>
      )}
      {localEntries.length > 0 && <p className="sync-time">Device-saved values are shown in this browser; sync updates your provider separately.</p>}
      {listUpdated && <p className="sync-time">Provider list read from {providerName} · {new Date(listUpdated).toLocaleString()}</p>}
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
export function SchedulePage({ onWatch, parentalMax = null }) {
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

    const processScheduleData = async (d) => {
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
      const keepMedia = new Set(await excludeDonghuaAndHentai(mapped.map((item) => item.media), undefined, parentalMax));
      if (!cancel) setItems(mapped.filter((item) => keepMedia.has(item.media)));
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

  const airingCounts = useMemo(() => {
    const counts = new Map();
    for (const item of items) {
      const key = dateKey(new Date(item.airingAt * 1000));
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [items]);
  const visible = useMemo(() => {
    const needle = filter.toLowerCase();
    return items.filter((item) => dateKey(new Date(item.airingAt * 1000)) === chosen
      && title(item.media).toLowerCase().includes(needle))
      .sort((a, b) => a.airingAt - b.airingAt);
  }, [items, chosen, filter]);

  return (
    <>
      <Heading eyebrow="MAKE ROOM FOR YOUR FAVOURITES" title="The week ahead" inline side="schedule">
        Airing times from MyAnimeList, shown in your timezone. Broadcast schedules can change.
      </Heading>
      <div className="schedule-toolbar glass">
        <span className="xmas-sched-row" aria-hidden="true"><span className="xmas-sched-orn xmas-sched-bauble" /><span className="xmas-sched-orn xmas-sched-star" /><span className="xmas-sched-orn xmas-sched-candle" /></span>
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
            <span>{loading ? "…" : `${airingCounts.get(dateKey(d)) || 0} airing`}</span>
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
export function NewsPage({ upcoming, onWatch, parentalMax = null }) {
  const [tab, setTab] = useState("articles");
  const [feed, setFeed] = useState(null);
  const [airing, setAiring] = useState([]);
  const [loading, setLoading] = useState(true);
  const [airLoading, setAirLoading] = useState(false);
  const [error, setError] = useState("");
  const [airError, setAirError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setError("");
    request("/api/news")
      .then((data) => { if (!cancel) setFeed(data); })
      .catch((e) => { if (!cancel) setError(e.message); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [revision]);

  // The first visit to News only needs the article feed. Fetch the airing catalogue
  // when that tab is opened, then keep it mounted in state for quick tab switches.
  useEffect(() => {
    if (tab !== "anilist") return undefined;
    let cancel = false;
    setAirLoading(true);
    setAirError("");
    fetchJikan("top/anime?filter=airing&limit=12")
      .then(async (data) => {
        if (!cancel && data.data) {
          const mapped = data.data.map((item) => ({ id: item.mal_id, media: mapJikanAnime(item), episode: "TBA", airingAt: Date.now() / 1000 })).filter((item) => item.media);
          const keepMedia = new Set(await excludeDonghuaAndHentai(mapped.map((item) => item.media), undefined, parentalMax));
          if (!cancel) setAiring(mapped.filter((item) => keepMedia.has(item.media)));
        }
      })
      .catch((e) => { if (!cancel) setAirError(e.message); })
      .finally(() => { if (!cancel) setAirLoading(false); });
    return () => { cancel = true; };
  }, [revision, tab]);

  return (
    <>
      <Heading eyebrow="A LITTLE CLOSER TO THE ANIME WORLD" title="News & updates" inline side="news">Editorial headlines and airing updates, clearly separated.</Heading>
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
          {airError ? <ErrorBox error={airError} retry={() => setRevision((x) => x + 1)} /> : airLoading && !airing.length ? <Loading text="Checking what is airing…" /> : (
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


export function SyncedYouTube({ videoId, isHost, playback, onPublish }) {
  const container = useRef(null), player = useRef(null), latest = useRef(playback), publish = useRef(onPublish);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [blocked, setBlocked] = useState(false);
  const received = useRef(performance.now());
  const blockedRef = useRef(false);
  blockedRef.current = blocked;
  
  publish.current = onPublish;
  useEffect(() => { latest.current = playback; received.current = performance.now(); }, [playback.updatedAt, playback.serverTime]);
  
  const apply = () => {
    const p = player.current, s = latest.current;
    if (!p || !s) return;
    const elapsed = s.playing ? Math.max(0, (s.serverTime || s.updatedAt) - s.updatedAt) / 1000 + (performance.now() - received.current) / 1000 : 0;
    const target = s.time + elapsed;
    try {
      if (Math.abs(p.getCurrentTime() - target) > 1.5) p.seekTo(target, true);
      if (s.playing && !blockedRef.current && p.getPlayerState() !== 1) p.playVideo();
      if (!s.playing && p.getPlayerState() !== 2) p.pauseVideo();
    } catch {}
  };
  
  useEffect(() => {
    let cancel = false, poll;
    setReady(false); setError("");
    loadYouTubeApi().then((YT) => {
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
                try { publish.current({ playing: p.getPlayerState() === 1, ended: p.getPlayerState() === 0, time: p.getCurrentTime() }); } catch {}
              } else if (!blockedRef.current) apply();
            }, 5000);
          },
          onStateChange: (e) => {
            if (cancel) return;
            if (isHost && [1, 2, 0].includes(e.data)) publish.current({ playing: e.data === 1, ended: e.data === 0, time: e.target.getCurrentTime() });
            if (e.data === 1) setBlocked(false);
          },
          onAutoplayBlocked: () => { if(!cancel) setBlocked(true); },
          onError: () => setError("This YouTube video cannot be embedded or is unavailable. Ask the host to choose another video."),
        },
      });
    }).catch((e) => { if (!cancel) setError(e.message); });
    return () => { cancel = true; clearInterval(poll); try { player.current?.destroy(); } catch {} player.current = null; };
  }, [videoId, isHost]);

  useEffect(() => { if (ready && !isHost && !blocked) apply(); }, [playback, ready, isHost, blocked]);

  return (
    <div className="synced-youtube">
      <div ref={container} />
      {error && <div className="party-player-overlay"><Video size={30} /><p>{error}</p></div>}
      {blocked && !error && <button className="join-playback primary" onClick={() => { blockedRef.current=false; setBlocked(false); if(isHost)player.current?.playVideo();else apply(); }}>Click to join playback <Play size={15} /></button>}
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
const RTC_ICE_SERVERS = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

function ScreenSharePlayer({ stream, status, animeId, episode }) {
  const videoRef = useRef(null);
  const [mutedPrompt, setMutedPrompt] = useState(false);
  // A shared screen is a live stream of somebody else's tab, so it has no clock and no duration: the
  // one thing that can be measured is how long the guest has actually been watching it. That is what
  // the bar shows — real minutes on this episode in this room, never an estimate of the host's video.
  const watched = useRef(0);
  useEffect(() => {
    if (!stream || !animeId) return undefined;
    watched.current = 0;
    const timer = setInterval(() => {
      const video = videoRef.current;
      const playing = video && !video.paused && !video.ended && video.readyState >= 2;
      if (!playing) return;
      watched.current += 1;
      // Against the episode's own length when the room knows it, so a finished episode shows a full bar.
      const runtime = Number(episode?.runtimeSeconds) || Number(episode?.duration) || 0;
      if (runtime > 0) announceEpisodeProgress(animeId, episode?.number || 1, Math.min(1, watched.current / runtime));
    }, 1000);
    return () => clearInterval(timer);
  }, [stream, animeId, episode]);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return undefined;
    el.srcObject = stream || null;
    setMutedPrompt(false);
    if (!stream) return undefined;
    el.muted = false;
    el.play().catch(() => {
      el.muted = true;
      setMutedPrompt(true);
      el.play().catch(() => {});
    });
    return () => { el.srcObject = null; };
  }, [stream]);
  return (
    <div className="screen-share-player">
      <video ref={videoRef} autoPlay playsInline controls />
      {!stream && (
        <div className="party-player-overlay">
          <Monitor size={34} />
          <p>{status === "failed" ? "Could not connect to the host’s screen stream. Ask them to stop and share again." : "Connecting to the host’s Porsche screen…"}</p>
        </div>
      )}
      {stream && mutedPrompt && (
        <button className="join-playback primary" onClick={() => { if (videoRef.current) { videoRef.current.muted = false; videoRef.current.play().catch(() => {}); } setMutedPrompt(false); }}>
          <Volume2 size={15} />Click to unmute host audio
        </button>
      )}
    </div>
  );
}

// 🟢 WATCH TOGETHER PAGE
// What pressing a search result in a room should select. Kept outside the component so the rule is
// exercised directly: a title that plays as parts has no single video id, and reading `ids[0]` for it
// used to throw, which is why pressing Hourglass of Summer in a room did nothing at all.
export function roomSelectionFor(special, a) {
  const aid = a?.idAniList || getAniListId(a?.id) || a?.id;
  const sp = special?.[aid];
  const singleVideo = sp && sp.type !== "list" && sp.type !== "playlist" && sp.type !== "parts" ? sp.id : "";
  if (sp?.type === "youtube" || sp?.type === "playlist") {
    const videoId = singleVideo;
    if (videoId) return { type: "youtube", videoId };
  }
  // A list of separate videos is a title we play ourselves, one video per episode: it falls through to
  // an anime selection whose player is the synced YouTube one, so the host drives it like any other.
  const episodes = sp?.parts || sp?.roomEpisodes ? specialEpisodeTotal(sp) : sp?.type === "list" ? specialEpisodeTotal(sp) : a?.episodes || null;
  // A title with its own player is not a McLaren title: the room must select the server that can play it.
  const provider = sp?.parts || sp?.type === "list" ? "pagani" : sp?.aniPM ? "pagani" : "mclaren";
  const videoList = !!sp && (sp.parts === true || sp.type === "list");
  return { type: "anime", animeId: aid, episode: 1, episodes, variant: "sub", provider, ...(videoList ? { videoList: true } : {}) };
}

export function WatchTogetherPage({ user, currentAnime, currentEpisode, initialSelection, onSeedUsed, providers, renderAnime, searchAnime, special }) {
  const [name, setName] = useState(() => user?.name || sessionStorage.getItem("ct-room-name") || "");
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("room") || "");
  const [room, setRoom] = useState(null), [connected, setConnected] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [text, setText] = useState(""), [video, setVideo] = useState(""), [query, setQuery] = useState(""), [results, setResults] = useState([]), [searchBusy, setSearchBusy] = useState(false), [copied, setCopied] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false), [remoteStream, setRemoteStream] = useState(null), [rtcStatus, setRtcStatus] = useState("");
  // KLIPY GIFs for the chat. The button is always offered; without a key the panel asks for one,
  // so the feature can be switched on without a redeploy.
  const [gifOpen, setGifOpen] = useState(false), [gifQuery, setGifQuery] = useState("");
  const [gifResults, setGifResults] = useState([]), [gifBusy, setGifBusy] = useState(false), [gifError, setGifError] = useState("");
  const [gifKeyDraft, setGifKeyDraft] = useState(""), [gifKeyVersion, setGifKeyVersion] = useState(0);
  const socket = useRef(null), roomCode = useRef(""), chatEnd = useRef(null), nameField = useRef(null);
  const localStreamRef = useRef(null), peersRef = useRef(new Map()), guestPeerRef = useRef(null), roomRef = useRef(null), isHostRef = useRef(false);
  roomRef.current = room;
  isHostRef.current = room?.hostId === socket.current?.id;
  // The connected profile travels with the join so the room can show a face instead of a
  // letter. Without one, the typed name is the whole identity.
  const profile = useMemo(() => {
    const saved = readSavedAccount(localStorage);
    return {
      avatar: user?.avatar?.medium || user?.avatar?.large || "",
      account: user ? (saved?.provider || "") : "",
    };
  }, [user]);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  // The name the field actually shows: the signed-in profile name wins over the guest input.
  const displayName = (user?.name || name).trim();
  const nameRef = useRef(displayName);
  nameRef.current = displayName;
  
  const normalizeRoom = (r) => ({
    ...r,
    playback: { ...r.playback, serverTime: r.serverTime },
    // A guest that joins late gets the host's last published clock, which was taken at that publish,
    // not now. Keeping its own timestamp lets the player work out how far the host has moved since.
    telemetry: r.telemetry ? { ...r.telemetry, serverTime: r.telemetry.serverTime || r.serverTime } : null,
  });
  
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
    s.on("connect", () => { setConnected(true); setError(""); if (roomCode.current) s.emit("room:join", { code: roomCode.current, name: nameRef.current, avatar: profileRef.current.avatar, account: profileRef.current.account }, (d) => { if (d.error) { setError(d.error); setRoom(null); roomCode.current = ""; } else setRoom(normalizeRoom(d.room)); }); });
    s.on("disconnect", () => setConnected(false));
    s.on("connect_error", (err) => {
      if (originProblem) return setError(originProblem);
      const detail = err?.message ? ` (${err.message})` : "";
      setError(`Room connection failed${detail}. If the backend was asleep, wait about a minute and retry. Also check that the site is unlocked.`);
    });
    s.on("room:state", (r) => { setRoom(normalizeRoom(r)); roomCode.current = r.code; });
    s.on("room:playback", (p) => setRoom((r) => (r && (!p.videoId || p.videoId===r.selection?.videoId && p.revision===r.selection?.revision) ? { ...r, playback: p } : r)));
    s.on("room:telemetry", (telemetry) => setRoom((r) => (r ? { ...r, telemetry } : r)));
    s.on("room:chat", (m) => setRoom((r) => r ? { ...r, messages: [...r.messages, m].slice(-80) } : r));
    s.on("room:expired", () => { setError("This room expired. Create a new room to keep watching."); setRoom(null); roomCode.current = ""; });
    s.on("rtc:signal", async ({ from, signal }) => {
      if (!from || !signal) return;
      if (isHostRef.current) {
        const entry = peersRef.current.get(from);
        if (!entry) return;
        try {
          if (signal.sdp) {
            await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            while (entry.pending.length) {
              await entry.pc.addIceCandidate(new RTCIceCandidate(entry.pending.shift())).catch(() => {});
            }
          } else if (signal.candidate) {
            if (entry.pc.remoteDescription) await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            else entry.pending.push(signal.candidate);
          }
        } catch {}
        return;
      }
      if (from !== roomRef.current?.hostId) return;
      try {
        if (signal.sdp?.type === "offer") {
          guestPeerRef.current?.pc?.close();
          const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
          const entry = { pc, hostId: from, pending: [] };
          guestPeerRef.current = entry;
          const fallbackStream = new MediaStream();
          pc.ontrack = (e) => {
            if (guestPeerRef.current !== entry) return;
            if (e.streams?.[0]) {
              setRemoteStream(e.streams[0]);
            } else {
              fallbackStream.addTrack(e.track);
              setRemoteStream(new MediaStream(fallbackStream.getTracks()));
            }
            setRtcStatus("live");
          };
          pc.onicecandidate = (e) => {
            if (e.candidate) s.emit("rtc:signal", { to: from, signal: { candidate: e.candidate } });
          };
          pc.onconnectionstatechange = () => {
            if (guestPeerRef.current !== entry) return;
            if (pc.connectionState === "connected") setRtcStatus("live");
            else if (pc.connectionState === "failed") setRtcStatus("failed");
          };
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          while (entry.pending.length) {
            await pc.addIceCandidate(new RTCIceCandidate(entry.pending.shift())).catch(() => {});
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          s.emit("rtc:signal", { to: from, signal: { sdp: pc.localDescription } });
        } else if (signal.candidate) {
          const entry = guestPeerRef.current;
          if (!entry || entry.hostId !== from) return;
          if (entry.pc.remoteDescription) await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          else entry.pending.push(signal.candidate);
        }
      } catch {
        setRtcStatus("failed");
      }
    });
    return () => {
      for (const entry of peersRef.current.values()) entry.pc.close();
      peersRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      guestPeerRef.current?.pc?.close();
      guestPeerRef.current = null;
      s.disconnect();
    };
  }, [user?.id]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [room?.messages?.length]);

  // Loads trending GIFs when the panel opens, and searches as you type (debounced).
  // `gifKeyVersion` re-runs this the moment a key is saved in the panel.
  useEffect(() => {
    if (!gifOpen || !gifEnabled()) return;
    let cancel = false;
    setGifBusy(true);
    setGifError("");
    const timer = setTimeout(() => {
      searchGifs(gifQuery)
        .then((gifs) => { if (!cancel) setGifResults(gifs); })
        .catch((e) => { if (!cancel) setGifError(e?.message || "Could not reach the GIF service right now."); })
        .finally(() => { if (!cancel) setGifBusy(false); });
    }, gifQuery.trim() ? 320 : 0);
    return () => { cancel = true; clearTimeout(timer); };
  }, [gifOpen, gifQuery, gifKeyVersion]);

  const send = (event, data) => new Promise((resolve, reject) => {
    if (!socket.current?.connected) return reject(new Error("Reconnect to the room server first."));
    socket.current.timeout(event === "room:select" && data?.vn ? 90000 : 8000).emit(event, data, (err, d) => { if (err) reject(new Error("The room server did not respond. Please retry.")); else if (d?.error) reject(new Error(d.error)); else resolve(d); });
  });

  async function enter(create) {
    // No room without a name: send the caret to the field instead of printing a message.
    if (!displayName) {
      nameField.current?.focus();
      return;
    }
    setBusy(true); setError("");
    try {
      sessionStorage.setItem("ct-room-name", displayName);
      // A signed-in profile name is sent too, so a room can never fall back to "Guest"
      // just because the guest input was empty on the render that opened the room.
      const d = await send(create ? "room:create" : "room:join", {
        code, name: displayName, avatar: profile.avatar, account: profile.account,
      });
      setRoom(normalizeRoom(d.room)); roomCode.current = d.room.code; setCode(d.room.code);
      const u = new URL(location.href); u.search = ""; u.searchParams.set("room", d.room.code); history.replaceState(null, "", u);
      if (create && initialSelection) { await send("room:select", initialSelection); onSeedUsed?.(); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function leave() {
    stopScreenShare(false);
    guestPeerRef.current?.pc?.close();
    guestPeerRef.current = null;
    setRemoteStream(null);
    setRtcStatus("");
    try { await send("room:leave", {}); } catch {}
    setRoom(null); roomCode.current = ""; history.replaceState(null, "", location.pathname);
  }
  async function choose(data) {
    try { await send("room:select", data); setError(""); setResults([]); }
    catch (e) { setError(e.message); }
  }
  function selectAnime(a) {
    const next = roomSelectionFor(special, a);
    choose(next.type === "youtube" ? next : { ...next, title: title(a), cover: cover(a) });
  }

  async function find(e) { e.preventDefault(); if (!query.trim()) return; setSearchBusy(true); setError(""); try { setResults(await searchAnime(query.trim())); } catch (e) { setError(e.message); } finally { setSearchBusy(false); } }
  async function chat(e) { e.preventDefault(); if (!text.trim()) return; try { await send("room:chat", { text }); setText(""); } catch (e) { setError(e.message); } }
  // Stores a pasted KLIPY key for this browser and loads the panel with it straight away.
  function saveGifKey(event) {
    event.preventDefault();
    const key = gifKeyDraft.trim();
    if (!key) return;
    if (!setGifKey(key)) {
      setGifError("This browser blocked storage, so the key could not be saved here.");
      return;
    }
    setGifKeyDraft("");
    setGifError("");
    setGifResults([]);
    setGifKeyVersion((n) => n + 1);
  }
  // A GIF is sent as its own message holding just the URL; the room protocol stays unchanged.
  async function sendGif(gif) {
    try {
      await send("room:chat", { text: gif.gif });
      setGifOpen(false);
      setGifError("");
    } catch (e) { setGifError(e.message); }
  }

  const isHost = room?.hostId === socket.current?.id;
  const invite = room ? `${location.origin}${location.pathname}?room=${room.code}` : "";
  const selection = room?.selection;
  const playerRef = useRef(null);
  const canDisplayShare = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && typeof RTCPeerConnection !== "undefined";
  const roomSpecial = selection?.type === "anime" ? special?.[selection.animeId] || special?.[getAniListId(selection.animeId)] : null;
  const isPorsche = selection?.type === "anime" && selection.provider === "porsche" && roomSpecial?.type !== "megaplay" && !roomSpecial?.roomEpisodes;
  const isAniLink = selection?.type === "anime" && selection.provider === "mclaren" && !roomSpecial;
  const isKoenigsegg = selection?.type === "anime" && selection.provider === "koenigsegg" && !roomSpecial;
  // Pagani's player has a two-way API, so its room is host-synchronized too.
  // A part-based title is a YouTube player we own, so the host drives it exactly as it drives the other
  // synced servers.
  const isParts = selection?.type === "anime" && !!roomSpecial && (!!roomSpecial.parts || roomSpecial.type === "list");
  const isAniEmbed = selection?.type === "anime" && selection.provider === "porsche" && !roomSpecial;
  const isSynced = isAniLink || isKoenigsegg || isAniEmbed || isParts || (selection?.type === "anime" && selection.provider === "pagani" && !roomSpecial);
  const guestReceivingShare = !isHost && isPorsche && !!room?.screenShare?.active && room.screenShare.hostId === room.hostId;
  // Aston Martin, Ferrari and Porsche get the room-only fullscreen control; ordinary watch pages keep their existing controls.
  const roomFullscreenable = !!selection && (selection.type === "youtube" || guestReceivingShare || (selection.type === "anime" && (selection.provider === "astonmartin" || providers?.[selection.provider]?.ferrari || selection.provider === "porsche" || isYouTubeSpecial(roomSpecial))));

  function stopScreenShare(notify = true) {
    for (const entry of peersRef.current.values()) entry.pc.close();
    peersRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setSharingScreen(false);
    if (notify && socket.current?.connected && roomRef.current?.hostId === socket.current?.id) {
      send("room:screenshare", { active: false }).catch(() => {});
    }
  }

  async function startScreenShare() {
    if (!canDisplayShare) {
      setError("Screen sharing requires a desktop browser (Chrome, Edge, or Firefox). Mobile browsers do not allow capturing tabs or screens, though phones and tablets can still watch as guests.");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: true,
        selfBrowserSurface: "include",
      });
    } catch (e) {
      if (e?.name === "AbortError" || e?.name === "NotAllowedError") return;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } catch (e2) {
        if (e2?.name !== "AbortError" && e2?.name !== "NotAllowedError") {
          setError(e2?.message || "Could not start screen sharing.");
        }
        return;
      }
    }
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      setError("No video track was shared.");
      return;
    }
    if ("contentHint" in videoTrack) videoTrack.contentHint = "motion";
    if (window.CropTarget?.fromElement && playerRef.current && videoTrack.cropTo) {
      try {
        const target = await window.CropTarget.fromElement(playerRef.current);
        await videoTrack.cropTo(target);
      } catch {}
    }
    videoTrack.addEventListener("ended", () => stopScreenShare(true), { once: true });
    stopScreenShare(false);
    localStreamRef.current = stream;
    setSharingScreen(true);
    try {
      await send("room:screenshare", { active: true });
    } catch (e) {
      stopScreenShare(false);
      setError(e.message);
    }
  }

  useEffect(() => {
    if (!sharingScreen) return;
    if (!isHost || !isPorsche || !localStreamRef.current) {
      stopScreenShare(false);
      return;
    }
    const memberIds = new Set((room?.members || []).map((m) => m.id));
    for (const [peerId, entry] of peersRef.current.entries()) {
      if (!memberIds.has(peerId)) {
        entry.pc.close();
        peersRef.current.delete(peerId);
      }
    }
    const stream = localStreamRef.current;
    const myId = socket.current?.id;
    for (const m of room?.members || []) {
      if (m.id === myId || peersRef.current.has(m.id)) continue;
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
      const entry = { pc, pending: [] };
      peersRef.current.set(m.id, entry);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.onicecandidate = (e) => {
        if (e.candidate) socket.current?.emit("rtc:signal", { to: m.id, signal: { candidate: e.candidate } });
      };
      pc.onconnectionstatechange = () => {
        if ((pc.connectionState === "failed" || pc.connectionState === "closed") && peersRef.current.get(m.id) === entry) {
          pc.close();
          peersRef.current.delete(m.id);
        }
      };
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => socket.current?.emit("rtc:signal", { to: m.id, signal: { sdp: pc.localDescription } }))
        .catch(() => {});
    }
  }, [sharingScreen, isHost, isPorsche, room?.members]);

  useEffect(() => {
    if (!guestReceivingShare) {
      guestPeerRef.current?.pc?.close();
      guestPeerRef.current = null;
      setRemoteStream(null);
      setRtcStatus("");
      return;
    }
    if (!guestPeerRef.current) setRtcStatus((s) => s || "connecting");
  }, [guestReceivingShare, room?.hostId]);

  return (
    <>
      <Heading eyebrow="GOOD STORIES. BETTER COMPANY." title="Watch2Gether" side="together">A shared little escape with your favourite people.</Heading>
      {!room ? (
        <div className="party-lobby">
          <section className="party-lobby-card glass">
            <span className="xmas-w2g-orn xmas-w2g-tl" aria-hidden="true" /><span className="xmas-w2g-orn xmas-w2g-tr" aria-hidden="true" />
            <span className="party-orb"><Users size={37} /></span>
            <h2>Save a seat for your friends.</h2>
            {initialSelection && <div className="party-seed"><strong>{initialSelection.title || (initialSelection.vn ? "Visual novel screening" : "YouTube video")}</strong><span>{initialSelection.type === "anime" ? `Episode ${initialSelection.episode} · ${providers[initialSelection.provider]?.label}${providers[initialSelection.provider]?.variant ? ` · ${(initialSelection.variant || "sub").toUpperCase()}` : ""}` : "Synchronized YouTube"}</span><small>Your room will start with this selection.</small></div>}
            <p>Private-by-link rooms, live chat, and host-controlled YouTube synchronization. No account required to join.</p>
            <label className="field-label"><span className="xmas-w2g-orn xmas-w2g-name" aria-hidden="true" />Your display name<input
              ref={nameField}
              value={user?.name || name}
              disabled={!!user}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              placeholder="What should we call you?"
            /></label>
            <button className="primary" disabled={!connected || busy} onClick={() => enter(true)}><Users size={17} /> Create a room</button>
            <div className="join-divider"><span>or join a friend</span></div>
            <form className="join-room" onSubmit={(e) => { e.preventDefault(); enter(false); }}><input value={code} maxLength={24} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Room code" aria-label="Room code" /><button className="soft-button" disabled={!connected || busy || !code}>Join <ChevronRight size={16} /></button></form>
            <small className="connection-status"><i className={connected ? "online" : ""} />{connected ? "Room server connected" : "Connecting to room server…"}</small>
          </section>
          <section className="party-explainer">
            <span className="eyebrow">WATCH TOGETHER, HONESTLY</span>
            <h2>One room.<br />Three ways to watch.</h2>
            <div><Video size={22} /><span><h3>YouTube · synchronized</h3><p>The host controls play, pause and seeking. Guests follow with periodic drift correction. Each browser may require a click to start playback.</p></span></div>
            <div><Play size={22} /><span><h3>McLaren, Porsche, Pagani or Koenigsegg · synchronized</h3><p>On McLaren and Koenigsegg the host’s playback position is shared live and guests can catch up with one click. On Porsche and Pagani the host’s player drives the room directly: guests follow play, pause and seeking. Other anime servers share the selection, but each person’s play and pause stay their own.</p></span></div>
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
              {!selection && initialSelection?.vn && isHost && <button className="soft-button" onClick={()=>choose(initialSelection)}>Retry shared walkthrough</button>}
              <div className={selection?.vn ? "vn-room-screening" : undefined}>
              {specialEpisodeWarning(roomSpecial, selection?.episode) && <p role="note" className="provider-note">{specialEpisodeWarning(roomSpecial, selection.episode)}</p>}
              <div className="room-player" ref={playerRef}>
                {selection?.type === "youtube" ? (
                  <SyncedYouTube key={`${selection.videoId}-${selection.revision || 0}-${isHost}`} videoId={selection.videoId} isHost={isHost} playback={room.playback} onPublish={(data) => { send("room:playback", {...data,videoId:selection.videoId,revision:selection.revision}).catch(() => {}); }} />
                ) : guestReceivingShare ? (
                  <ScreenSharePlayer stream={remoteStream} status={rtcStatus} animeId={selection.animeId} episode={{ number: selection.episode, runtimeSeconds: roomSpecial?.runtimeSeconds }} />
                ) : selection?.type === "anime" ? (
                  renderAnime(selection, {
                    isHost,
                    telemetry: room.telemetry,
                    onTelemetry: (data) => send("room:telemetry", data).catch(() => {}),
                  })
                ) : (
                  <div className="party-player-overlay"><Users size={43} /><h2>{isHost ? "What are we watching?" : "Your host is choosing a story."}</h2><p>{isHost ? "Add a YouTube video or select an anime below." : "Stay here. The selection will appear for everyone."}</p></div>
                )}
              </div>
              {selection?.vn && <VnRoomBrowser collapsible key={selection.vn.vnId} vnId={selection.vn.vnId} current={selection.vn} ended={room.playback?.ended} isHost={isHost} onChoose={async data=>{await send("room:select",data);setError("");}} />}
              </div>
              <div className="room-mode">
                <span>
                  {selection?.type === "youtube" ? (
                    <><span className="synced-badge">SYNCHRONIZED YOUTUBE</span>{isHost ? "You control playback." : "Following the host’s playback."}</>
                  ) : guestReceivingShare ? (
                    <><span className="synced-badge">LIVE SCREEN SHARE</span>Following the host’s Porsche screen.</>
                  ) : isHost && isPorsche && sharingScreen ? (
                    <><span className="synced-badge">SHARING PORSCHE SCREEN</span>Guests see your shared Porsche tab or window.</>
                  ) : isSynced ? (
                    <><span className="synced-badge">{isParts ? "SYNCHRONIZED YOUTUBE" : isAniLink ? "SYNCHRONIZED MCLAREN" : isAniEmbed ? "SYNCHRONIZED PORSCHE" : selection.provider === "pagani" ? "SYNCHRONIZED PAGANI" : selection.provider === "koenigsegg" ? "SYNCHRONIZED KOENIGSEGG" : "FOLLOWING THE HOST"}</span>{isParts ? (isHost ? "Your play, pause, seeking and part drive the room." : "Following the host’s part, play and position.") : isHost ? "Your player controls the room." : (isAniLink || isKoenigsegg) ? "Host position is shared live - catch up with one click." : selection.provider === "astonmartin" ? "Your player catches up to the host’s position." : "Following the host’s play, pause and seeking."}</>
                  ) : selection?.type === "anime" ? (
                    <><span className="independent-badge">INDEPENDENT PLAYBACK</span>Only the anime, episode and server selection is shared.</>
                  ) : (
                    <>Waiting for a selection</>
                  )}
                  <span className="room-mode-actions">
                    {isHost && isPorsche && (
                      <button
                        className={`soft-button${sharingScreen ? " active-share" : ""}`}
                        onClick={sharingScreen ? () => stopScreenShare(true) : startScreenShare}
                        title={!canDisplayShare ? "Requires a desktop browser to share" : undefined}
                      >
                        {sharingScreen ? <><MonitorOff size={14} />Stop sharing screen</> : <><Monitor size={14} />Share screen</>}
                      </button>
                    )}
                    {roomFullscreenable && canFullscreen() && <button className="soft-button room-fullscreen" onClick={() => enterFullscreen(playerRef.current)}><Maximize size={14} />Full screen</button>}
                  </span>
                </span>
                {selection?.type === "anime" && <strong>{selection.title} · EP {selection.episode}</strong>}
              </div>
              {isHost && (
                <section className="host-controls glass">
                  <div className="section-heading"><h2>Host controls</h2><span>Only you can change the selection</span></div>
                  <form className="youtube-form" onSubmit={(e) => { e.preventDefault(); const id = youtubeId(video); if (!/^[\w-]{11}$/.test(id)) { setError("Enter a valid YouTube video link or 11-character ID."); return; } choose({ type: "youtube", videoId: id }); }}>
                    <Video size={18} /><input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="Paste a YouTube video link…" aria-label="YouTube video link" /><button className="soft-button">Watch</button>
                  </form>
                  {/* Episode stepping stays on the left; the server and audio pickers sit on the right. */}
                  {selection?.type === "anime" && (
                    <div className="room-anime-controls">
                      <div className="ep-stepper">
                        <button className="soft-button" disabled={selection.episode <= 1} onClick={() => choose({ ...selection, episode: selection.episode - 1 })}><ChevronLeft size={15} />Previous</button>
                        <span className="ep-count">Episode {selection.episode}</span>
                        <button
                          className="soft-button"
                          disabled={!!selection.episodes && selection.episode >= selection.episodes}
                          onClick={() => {
                            // For a part-based title the next episode is a new selection, not a next
                            // part: the parts of one episode finish before the next one begins.
                            const next = { ...selection, episode: selection.episode + 1 };
                            choose(roomSpecial?.parts ? { ...next, start: undefined, playbackTime: 0 } : next);
                          }}
                        >Next<ChevronRight size={15} /></button>
                      </div>
                      <div className="server-picker">
                        {roomSpecial?.type !== "megaplay" && !roomSpecial?.roomEpisodes && !roomSpecial?.parts && <select aria-label="Room server" value={selection.provider} onChange={(e) => choose({ ...selection, provider: e.target.value })}>{Object.entries(providers).map(([id, p]) => (<option key={id} value={id}>{p.label}</option>))}</select>}
                        {((!roomSpecial && providers[selection.provider]?.variant) || roomSpecial?.type === "megaplay") && <select aria-label="Room audio" value={selection.variant} onChange={(e) => choose({ ...selection, variant: e.target.value })}><option value="sub">Sub</option><option value="dub">Dub</option></select>}
                      </div>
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
                <div>{room.members.map((m) => (<span key={m.id} title={memberTitle(m)}>{m.avatar ? <img src={m.avatar} alt="" /> : <i aria-hidden="true">{initialOf(m.name)}</i>}<strong>{m.name}</strong>{m.id === room.hostId && <span className="host-dot" role="img" aria-label="Room host" />}</span>))}</div>
              </div>
              <div className="chat-heading"><MessageCircle size={15} />Room chat</div>
              <div className="chat-messages" aria-live="polite" aria-relevant="additions">
                {room.messages.length ? (room.messages.map((m) => { const isHost = !!m.from && m.from === room.hostId; return (<article key={m.id}><header><span className="chat-author">{m.avatar ? <img className="chat-avatar" src={m.avatar} alt="" title={memberTitle(m)} /> : <i className="chat-avatar" aria-hidden="true" title={memberTitle(m)}>{initialOf(m.name)}</i>}<strong>{m.name}</strong>{isHost && <span className="host-dot" role="img" aria-label="Room host" />}</span><time>{new Date(m.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time></header>{gifUrl(m.text) ? <p className="chat-gif"><img src={gifUrl(m.text)} alt={`GIF from ${m.name}`} loading="lazy" /></p> : <p>{m.text}</p>}</article>); })) : (<p className="chat-empty">Say hello. A good story is even better with company.</p>)}
                <div ref={chatEnd} />
              </div>
              {gifOpen && (
                <div className="gif-panel" role="dialog" aria-label="GIF search">
                  {gifNeedsKey() ? (
                    <form className="gif-setup" onSubmit={saveGifKey}>
                      <p className="gif-setup-lead"><KeyRound size={13} />Add a KLIPY key to send GIFs</p>
                      <div className="gif-search">
                        <KeyRound size={13} />
                        <input
                          value={gifKeyDraft}
                          onChange={(e) => setGifKeyDraft(e.target.value)}
                          placeholder="Paste your KLIPY API key…"
                          aria-label="KLIPY API key"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <button type="submit" disabled={!gifKeyDraft.trim()}>Use it</button>
                        <button type="button" onClick={() => setGifOpen(false)} aria-label="Close GIF search"><X size={14} /></button>
                      </div>
                      {gifError && <p className="gif-note" role="alert">{gifError}</p>}
                      <p className="gif-note">
                        Free key from <a href={GIF_PROVIDER.keyPage} target="_blank" rel="noreferrer">KLIPY</a>. It is kept in this browser only.
                      </p>
                    </form>
                  ) : (
                    <>
                      <div className="gif-search">
                        <Search size={14} />
                        <input value={gifQuery} onChange={(e) => setGifQuery(e.target.value)} maxLength={60} placeholder="Search KLIPY GIFs…" aria-label="Search GIFs" />
                        <button type="button" onClick={() => setGifOpen(false)} aria-label="Close GIF search"><X size={14} /></button>
                      </div>
                      {/* Attribution sits above the grid so it never crowds the grid's bottom edge. */}
                      <small className="gif-credit">{GIF_PROVIDER.credit}</small>
                      {gifError && <p className="gif-note" role="alert">{gifError}</p>}
                      {!gifError && gifBusy && gifResults.length === 0 && <p className="gif-note"><LoaderCircle className="gentle-spin" size={13} />Looking for GIFs…</p>}
                      {!gifError && !gifBusy && gifResults.length === 0 && <p className="gif-note">No GIFs found. Try another word.</p>}
                      <div className="gif-grid">
                        {gifResults.map((gif) => (
                          <button key={gif.id} type="button" onClick={() => sendGif(gif)} title={gif.title} aria-label={gif.title}>
                            <img src={gif.preview} alt="" loading="lazy" />
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              <form className="chat-compose" onSubmit={chat}>
                <button
                  type="button"
                  className={`gif-toggle${gifOpen ? " active" : ""}`}
                  aria-label="GIF search"
                  aria-expanded={gifOpen}
                  title={gifEnabled() ? "Send a GIF" : "Send a GIF — add a GIF key first"}
                  onClick={() => setGifOpen((open) => !open)}
                >GIF</button>
                <input maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Send a message…" aria-label="Chat message" />
                <button disabled={!connected || !text.trim()} aria-label="Send message"><ChevronRight size={20} /></button>
              </form>
            </aside>
          </div>
        </>
      )}
      {error && <ErrorBox error={error} retry={() => socket.current?.connect()} />}
    </>
  );
}