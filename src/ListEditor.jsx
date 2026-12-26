import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, LogIn, RefreshCw, Save, Trash2, X } from "lucide-react";
import { apiFetch, apiJson } from "./network.js";
import AnimeTitleBanner from "./AnimeTitleBanner.jsx";
import { editorBannerSources } from "./editor-banner-sources.js";
import { loadKitsuBanner, readKitsuBannerCache } from "./kitsu-banner-client.js";
import { userTitleBackdrop, userTitleBackdropCandidates } from "./title-banners.js";
import { trackingWithHistory } from "./local-tracking.js";
import { findProfileEntry, profileEntryFields, useProfileStatus, useProfileProgress, useProfileScore, useProfileRepeat, sameProfileAccount } from "./profile-local.js";
import "./title-sync.css";

const DEFAULT_FORM = Object.freeze({
  status: "PLANNING",
  progress: 0,
  score: 0,
  repeat: 0,
  notes: "",
});

const STATUSES = [
  ["CURRENT", "Watching"],
  ["PAUSED", "Paused"],
  ["COMPLETED", "Completed"],
  ["PLANNING", "Plan to watch"],
  ["DROPPED", "Dropped"],
  ["REPEATING", "Rewatching"],
];

const numberOrZero = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export function normalizeListEntryForm(form = {}) {
  return {
    status: String(form.status || DEFAULT_FORM.status),
    progress: numberOrZero(form.progress),
    score: numberOrZero(form.score),
    repeat: numberOrZero(form.repeat),
    notes: String(form.notes || ""),
  };
}

// The score box starts blank whenever there is no rating to show. A visible 0 reads as a
// deliberate choice and used to sync silently; blank makes "not rated yet" obvious, and
// completing an entry with a blank score redirects to the box instead of registering one.
export function scoreForForm(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : "";
}

export function listEntryChanges(entry, form) {
  const next = normalizeListEntryForm(form);
  if (!entry) return { ...next };
  const previous = normalizeListEntryForm(entry);
  return Object.fromEntries(
    Object.keys(DEFAULT_FORM)
      .filter((key) => next[key] !== previous[key])
      .map((key) => [key, next[key]]),
  );
}

export function validListEntryForm(form, episodes = 0, wholeNumberScore = false) {
  const progress = Number(form?.progress);
  const score = Number(form?.score);
  const repeat = Number(form?.repeat);
  const maxEpisodes = Number(episodes) > 0 ? Number(episodes) : 100_000;
  return (
    STATUSES.some(([value]) => value === form?.status) &&
    Number.isInteger(progress) && progress >= 0 && progress <= maxEpisodes &&
    Number.isFinite(score) && score >= 0 && score <= 10 &&
    (wholeNumberScore ? Number.isInteger(score) : Math.abs(score * 10 - Math.round(score * 10)) < 1e-7) &&
    Number.isInteger(repeat) && repeat >= 0 && repeat <= 10_000 &&
    typeof form?.notes === "string" && form.notes.length <= 10_000
  );
}

const hasLocalTracking = (entry) => Boolean(entry &&
  // Imported My List favorites carry progress as display metadata, not a saved editor form.
  !(entry.isImported && !entry.status) &&
  ["status", "progress", "score", "repeat", "notes"].some((key) => Object.prototype.hasOwnProperty.call(entry, key)));

function unknownTrackingFields(entry) {
  if (!hasLocalTracking(entry)) return new Set(Object.keys(DEFAULT_FORM));
  const result = new Set(Array.isArray(entry.unknownFields) ? entry.unknownFields : []);
  for (const key of Object.keys(DEFAULT_FORM)) {
    if (!Object.prototype.hasOwnProperty.call(entry, key) || entry[key] == null) result.add(key);
  }
  // Legacy saves did not record whether Planning or zero progress were deliberate.
  if (!entry.statusSource) result.add("status");
  if (!entry.progressSource && !(Number(entry.progress) > 0)) result.add("progress");
  if (!entry.scoreSource && !(Number(entry.score) > 0)) result.add("score");
  if (!entry.repeatSource && !(Number(entry.repeat) > 0)) result.add("repeat");
  return result;
}

async function jsonResponse(response, fallback) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

export default function ListEditor({
  anime,
  account,
  aniListId,
  malId,
  titleDataLoading = false,
  localEntry = null,
  historyEntry = null,
  onSaveLocal,
  onRemoveLocal,
  initialSyncProvider = "anilist",
  initialSyncNotice = "",
  titleLogo = "",
  kitsuBannerUrl = "",
  onClose,
}) {
  const historyEpisode = Number(historyEntry?.episode) || 0;
  const historyUpdatedAt = historyEpisode ? Number(historyEntry?.updatedAt) || 1 : 0;
  const title = anime?.title?.english || anime?.title?.romaji || "Anime";
  const rawAniListId = Number(aniListId);
  const rawMalId = Number(malId);
  const safeAniListId = Number.isSafeInteger(rawAniListId) && rawAniListId > 0 && rawAniListId <= 10_000_000 ? rawAniListId : 0;
  const safeMalId = Number.isSafeInteger(rawMalId) && rawMalId > 0 && rawMalId <= 10_000_000 ? rawMalId : 0;
  const kitsuKey = safeMalId ? `malId=${safeMalId}` : safeAniListId ? `aniListId=${safeAniListId}` : "";
  const [kitsuBanner, setKitsuBanner] = useState(() => {
    const cached = kitsuBannerUrl || readKitsuBannerCache(kitsuKey);
    // `settled` means Kitsu has answered for this title (an empty answer counts), so the default may show.
    return { key: kitsuKey, url: cached, settled: Boolean(cached) };
  });
  const [bannerRatio, setBannerRatio] = useState(16 / 9);
  const [syncLogoState, setSyncLogoState] = useState({ url: "", status: "" });
  const showSyncLogo = Boolean(titleLogo && syncLogoState.url === titleLogo && syncLogoState.status === "loaded");
  const logoFailed = Boolean(titleLogo && syncLogoState.url === titleLogo && syncLogoState.status === "error");
  useEffect(() => {
    if (!kitsuKey || kitsuBannerUrl) return undefined;
    const cached = readKitsuBannerCache(kitsuKey);
    if (cached) {
      setKitsuBanner({ key: kitsuKey, url: cached, settled: true });
      return undefined;
    }
    let cancelled = false;
    loadKitsuBanner(kitsuKey)
      .then((url) => { if (!cancelled) setKitsuBanner({ key: kitsuKey, url, settled: true }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [kitsuKey, kitsuBannerUrl]);
  const syncBanner = kitsuBannerUrl || (kitsuBanner.key === kitsuKey ? kitsuBanner.url : "");
  const kitsuPending = Boolean(kitsuKey) && !kitsuBannerUrl && !(kitsuBanner.key === kitsuKey && kitsuBanner.settled);
  const customBanner = userTitleBackdrop(safeMalId, safeAniListId);
  const artSources = editorBannerSources({ customBanner, syncBanner, kitsuPending });

  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const touchedFields = useRef(new Set());
  const statusSource = useRef(localEntry?.statusSource || "");
  const progressSource = useRef(localEntry?.progressSource || "");
  const scoreSource = useRef(localEntry?.scoreSource || "");
  const repeatSource = useRef(localEntry?.repeatSource || "");
  const noteRef = useRef(null);
  const scoreInputRef = useRef(null);
  const [editingNote, setEditingNote] = useState(false);
  // A public profile does not expose every field. Never send guessed defaults to a provider.
  const unknownFields = useRef(unknownTrackingFields(localEntry));
  const remoteSeeded = useRef(hasLocalTracking(localEntry));
  const profileProvider = account?.auth?.user?.provider;
  const profileEntry = useMemo(() => findProfileEntry(account?.entries, profileProvider, safeMalId, safeAniListId), [account?.entries, profileProvider, safeMalId, safeAniListId]);
  const profileEntryRef = useRef(profileEntry);
  profileEntryRef.current = profileEntry;
  const accountRef = useRef(account);
  accountRef.current = account;
  const [session, setSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const [malSession, setMalSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const [remoteEntries, setRemoteEntries] = useState({
    anilist: { loading: false, entry: null, episodes: 0, error: "" },
    mal: { loading: false, entry: null, episodes: 0, error: "" },
  });
  const initialLocalForm = normalizeListEntryForm(localEntry || DEFAULT_FORM);
  const [form, setForm] = useState(() => {
    const next = normalizeListEntryForm(trackingWithHistory(localEntry, historyEpisode, anime?.episodes, historyUpdatedAt));
    if (hasLocalTracking(localEntry) && localEntry.status) next.status = localEntry.status;
    next.score = scoreForForm(next.score);
    return next;
  });
  const [localSaved, setLocalSaved] = useState(hasLocalTracking(localEntry));
  const [localEntryExists, setLocalEntryExists] = useState(hasLocalTracking(localEntry));
  const [localSnapshot, setLocalSnapshot] = useState(hasLocalTracking(localEntry) ? initialLocalForm : null);
  const [busyProvider, setBusyProvider] = useState("");
  const [redirectingProvider, setRedirectingProvider] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [notice, setNotice] = useState(initialSyncNotice);

  const episodes = Number(anime?.episodes) || Number(remoteEntries.anilist.episodes) || Number(remoteEntries.mal.episodes) || 0;
  const changes = useMemo(() => listEntryChanges(localSnapshot, form), [localSnapshot, form]);
  const hasUnsavedLocalChanges = !localSaved || !localSnapshot || Object.keys(changes).length > 0 ||
    (touchedFields.current.has("status") && localEntry?.statusSource !== "local") ||
    (touchedFields.current.has("progress") && localEntry?.progressSource !== "local") ||
    (touchedFields.current.has("score") && localEntry?.scoreSource !== "local") ||
    (touchedFields.current.has("repeat") && localEntry?.repeatSource !== "local");
  const validLocalForm = validListEntryForm(form, episodes, false);
  const profileLoading = Boolean(account?.auth?.loading || account?.listLoading);
  const needsRemoteStatus = localEntry?.statusSource !== "local";
  const entryLoading = !profileEntry && (!hasLocalTracking(localEntry) || needsRemoteStatus) &&
    Boolean(session.loading || malSession.loading || remoteEntries.anilist.loading || remoteEntries.mal.loading);
  const prefillLoading = profileLoading || entryLoading;
  // OAuth sync sessions can be absent even when the read-only profile is connected.
  // Only surface those errors when no profile connection can supply the list entry.
  const existingEntryLoadError = Boolean(account?.auth?.user
    ? account?.listError && !account?.listUpdated
    : account?.listError || session.error || malSession.error || remoteEntries.anilist.error || remoteEntries.mal.error);
  const maxProgress = episodes > 0 ? episodes : 100_000;
  // Completing an entry asks for a rating first: blank score + Completed redirects to the
  // score box (focus + scroll, no red error) instead of registering a silent 0.
  const needsRatingRedirect = () => form.status === "COMPLETED" && (form.score === "" || form.score == null || String(form.score).trim() === "");
  const focusScoreBox = () => {
    const el = scoreInputRef.current;
    if (!el) return;
    el.scrollIntoView?.({ behavior: "smooth", block: "center" });
    el.focus?.({ preventScroll: true });
  };

  closeRef.current = onClose;

  // Keep the editor modal, restore focus on dismissal, and contain keyboard focus while open.
  useEffect(() => {
    const previousActive = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.querySelector("button:not([disabled]), select:not([disabled])")?.focus();
    }, 0);
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        closeRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href]',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousActive?.isConnected) previousActive.focus({ preventScroll: true });
    };
  }, []);

  // Local tracking and notes are saved on this device; nothing writes to a provider until sync.
  useEffect(() => {
    const stored = normalizeListEntryForm(localEntry || DEFAULT_FORM);
    const next = normalizeListEntryForm(trackingWithHistory(localEntry, historyEpisode, anime?.episodes, historyUpdatedAt));
    if (hasLocalTracking(localEntry) && localEntry.status) next.status = localEntry.status;
    next.score = scoreForForm(next.score);
    if (touchedFields.current.size) return;
    statusSource.current = localEntry?.statusSource || "";
    progressSource.current = localEntry?.progressSource || "";
    scoreSource.current = localEntry?.scoreSource || "";
    repeatSource.current = localEntry?.repeatSource || "";
    unknownFields.current = unknownTrackingFields(localEntry);
    remoteSeeded.current = hasLocalTracking(localEntry);
    setForm(next);
    const trackingSaved = hasLocalTracking(localEntry);
    setLocalSaved(trackingSaved);
    setLocalEntryExists(hasLocalTracking(localEntry));
    setLocalSnapshot(trackingSaved ? stored : null);
    setError("");
  }, [localEntry, historyEpisode, historyUpdatedAt]);

  // Profile connections are read-only and do not require an OAuth sync session. Legacy
  // default statuses yield to the matching profile; explicitly saved local edits remain local.
  useEffect(() => {
    if (profileLoading || !profileEntry) return;
    if (hasLocalTracking(localEntry)) {
      if (useProfileStatus(localEntry, profileEntry) && !touchedFields.current.has("status")) {
        statusSource.current = "profile";
        unknownFields.current.delete("status");
        setForm((current) => ({ ...current, status: profileEntry.status }));
      }
      if (useProfileProgress(localEntry, profileEntry) && !touchedFields.current.has("progress")) {
        progressSource.current = "profile";
        unknownFields.current.delete("progress");
        setForm((current) => ({ ...current, progress: Number(profileEntry.progress) }));
      }
      if (useProfileScore(localEntry, profileEntry) && !touchedFields.current.has("score")) {
        scoreSource.current = "profile";
        unknownFields.current.delete("score");
        setForm((current) => ({ ...current, score: scoreForForm(profileEntry.score) }));
      }
      if (profileProvider === "anilist" && useProfileRepeat(localEntry, profileEntry) && !touchedFields.current.has("repeat")) {
        repeatSource.current = "profile";
        unknownFields.current.delete("repeat");
        setForm((current) => ({ ...current, repeat: Number(profileEntry.repeat) }));
      }
      return;
    }
    const fields = profileEntryFields(profileEntry, profileProvider);
    if (Object.hasOwn(fields, "status") && !touchedFields.current.has("status")) statusSource.current = "profile";
    if (Object.hasOwn(fields, "progress") && !touchedFields.current.has("progress")) progressSource.current = "profile";
    if (Object.hasOwn(fields, "score") && !touchedFields.current.has("score")) scoreSource.current = "profile";
    if (Object.hasOwn(fields, "repeat") && !touchedFields.current.has("repeat")) repeatSource.current = "profile";
    for (const key of Object.keys(DEFAULT_FORM)) {
      if (touchedFields.current.has(key)) continue;
      if (Object.hasOwn(fields, key)) unknownFields.current.delete(key);
      else unknownFields.current.add(key);
    }
    setForm((current) => {
      const next = { ...current };
      for (const key of Object.keys(DEFAULT_FORM)) {
        if (!touchedFields.current.has(key)) next[key] = Object.hasOwn(fields, key) ? fields[key] : DEFAULT_FORM[key];
      }
      const out = normalizeListEntryForm(next);
      out.score = scoreForForm(out.score);
      return out;
    });
    remoteSeeded.current = true;
  }, [profileEntry, profileProvider, profileLoading, localEntry]);

  // Check both independent OAuth sessions once. Read existing provider values only as a starting
  // point when this device has no tracking fields yet.
  useEffect(() => {
    if (session.loading || malSession.loading) return undefined;
    let live = true;
    const initial = {
      anilist: { loading: Boolean(session.user && safeAniListId), entry: null, episodes: Number(anime?.episodes) || 0, error: "" },
      mal: { loading: Boolean(malSession.user && safeMalId), entry: null, episodes: Number(anime?.episodes) || 0, error: "" },
    };
    setRemoteEntries(initial);

    const loadEntry = async (provider, user, id) => {
      if (!user || !id) return initial[provider];
      const url = provider === "mal"
        ? `/api/mal/list-entry/${id}?episodes=${encodeURIComponent(Number(anime?.episodes) || 0)}`
        : `/api/list-entry/${id}`;
      try {
        const response = await apiFetch(url, { cache: "no-store" });
        const data = await jsonResponse(response, `Could not load your ${provider === "mal" ? "MyAnimeList" : "AniList"} entry.`);
        return { loading: false, entry: data.entry || null, episodes: Number(data.episodes) || Number(anime?.episodes) || 0, error: "" };
      } catch (cause) {
        return { loading: false, entry: null, episodes: Number(anime?.episodes) || 0, error: cause.message || "Could not load the remote entry." };
      }
    };

    Promise.all([
      loadEntry("anilist", session.user, safeAniListId),
      loadEntry("mal", malSession.user, safeMalId),
    ]).then(([anilist, mal]) => {
      if (!live) return;
      const next = { anilist, mal };
      setRemoteEntries(next);
      const preferred = initialSyncProvider === "mal" ? [mal, anilist] : [anilist, mal];
      const connectedProfile = accountRef.current?.auth?.user;
      const profileIsLoading = accountRef.current?.auth?.loading || accountRef.current?.listLoading;
      const matchingSession = connectedProfile?.provider === "mal" ? malSession.user : session.user;
      const source = profileIsLoading ? null : connectedProfile
        ? (sameProfileAccount(connectedProfile.provider, connectedProfile, matchingSession) ? next[connectedProfile.provider] : null)
        : preferred.find((row) => row.entry);
      if (!profileEntryRef.current && hasLocalTracking(localEntry) && source?.entry &&
          useProfileScore(localEntry, source.entry) && !touchedFields.current.has("score")) {
        scoreSource.current = "profile";
        unknownFields.current.delete("score");
        setForm((current) => ({ ...current, score: scoreForForm(source.entry.score) }));
      }
      if (!remoteSeeded.current && !profileEntryRef.current) {
        if (source?.entry) {
          if (!touchedFields.current.has("status")) statusSource.current = "profile";
          if (!touchedFields.current.has("progress")) progressSource.current = "profile";
          if (!touchedFields.current.has("score")) scoreSource.current = "profile";
          if (!touchedFields.current.has("repeat")) repeatSource.current = "profile";
          const fields = normalizeListEntryForm(source.entry);
          fields.score = scoreForForm(fields.score);
          for (const key of Object.keys(fields)) if (!touchedFields.current.has(key)) unknownFields.current.delete(key);
          setForm((current) => {
            const next = { ...current };
            for (const [key, value] of Object.entries(fields)) if (!touchedFields.current.has(key)) next[key] = value;
            return next;
          });
          remoteSeeded.current = true;
        }
      }
    });
    return () => { live = false; };
  }, [session.loading, session.user?.id, malSession.loading, malSession.user?.id, safeAniListId, safeMalId, anime?.episodes, initialSyncProvider, historyEpisode, historyUpdatedAt]);

  // A matching authenticated entry also fills a legacy/default local status when a public
  // profile row is unavailable. Never take a status from a different connected account.
  useEffect(() => {
    if (profileLoading || profileEntry) return;
    const profileUser = account?.auth?.user;
    let source;
    if (profileUser) {
      const providerSession = profileProvider === "mal" ? malSession.user : session.user;
      if (!sameProfileAccount(profileProvider, profileUser, providerSession)) return;
      source = remoteEntries[profileProvider]?.entry;
    } else {
      const preferred = initialSyncProvider === "mal" ? [remoteEntries.mal, remoteEntries.anilist] : [remoteEntries.anilist, remoteEntries.mal];
      source = preferred.find((row) => row.entry)?.entry;
    }
    if (!hasLocalTracking(localEntry) && source && !remoteSeeded.current) {
      const fields = normalizeListEntryForm(source);
      fields.score = scoreForForm(fields.score);
      for (const key of Object.keys(fields)) if (!touchedFields.current.has(key)) unknownFields.current.delete(key);
      if (!touchedFields.current.has("status")) statusSource.current = "profile";
      if (!touchedFields.current.has("progress")) progressSource.current = "profile";
      if (!touchedFields.current.has("score")) scoreSource.current = "profile";
      if (!touchedFields.current.has("repeat")) repeatSource.current = "profile";
      setForm((current) => {
        const next = { ...current };
        for (const [key, value] of Object.entries(fields)) if (!touchedFields.current.has(key)) next[key] = value;
        return next;
      });
      remoteSeeded.current = true;
      return;
    }
    if (useProfileStatus(localEntry, source) && !touchedFields.current.has("status")) {
      statusSource.current = "profile";
      unknownFields.current.delete("status");
      setForm((current) => ({ ...current, status: source.status }));
    }
    if (useProfileProgress(localEntry, source) && !touchedFields.current.has("progress")) {
      progressSource.current = "profile";
      unknownFields.current.delete("progress");
      setForm((current) => ({ ...current, progress: Number(source.progress) }));
    }
  }, [account?.auth?.user, profileProvider, profileEntry, profileLoading, localEntry, session.user, malSession.user, remoteEntries, initialSyncProvider]);

  // MAL public list rows contain no rewatch count. Use the authenticated entry only when
  // it belongs to the profile being viewed, or when there is no profile connection at all.
  useEffect(() => {
    if (profileLoading || touchedFields.current.has("repeat")) return;
    const profileUser = account?.auth?.user;
    let source;
    if (profileUser) {
      if (profileProvider === "anilist" && profileEntry) return; // the public row already supplied it
      const providerSession = profileProvider === "mal" ? malSession.user : session.user;
      if (!sameProfileAccount(profileProvider, profileUser, providerSession)) return;
      source = remoteEntries[profileProvider]?.entry;
    } else {
      const preferred = initialSyncProvider === "mal" ? [remoteEntries.mal, remoteEntries.anilist] : [remoteEntries.anilist, remoteEntries.mal];
      source = preferred.find((row) => row.entry)?.entry;
    }
    if (!useProfileRepeat(localEntry, source)) return;
    repeatSource.current = "profile";
    unknownFields.current.delete("repeat");
    setForm((current) => ({ ...current, repeat: Number(source.repeat) }));
  }, [account?.auth?.user, profileProvider, profileEntry, profileLoading, localEntry, session.user, malSession.user, remoteEntries, initialSyncProvider]);

  useEffect(() => {
    let live = true;
    const loadSession = async (url, setter, label) => {
      try {
        const response = await apiFetch(url, { cache: "no-store" });
        const data = await jsonResponse(response, `Could not check your ${label} connection.`);
        if (live) setter({ loading: false, user: data.user || null, configured: data.configured === true, error: "" });
      } catch (cause) {
        if (live) setter({ loading: false, user: null, configured: false, error: cause.message || `Could not check your ${label} connection.` });
      }
    };
    loadSession("/api/auth/me", setSession, "AniList");
    loadSession("/api/mal-auth/me", setMalSession, "MyAnimeList");
    return () => { live = false; };
  }, []);

  const change = (key, value) => {
    touchedFields.current.add(key);
    if (key === "status") statusSource.current = "local";
    if (key === "progress") progressSource.current = "local";
    if (key === "score") scoreSource.current = "local";
    if (key === "repeat") repeatSource.current = "local";
    unknownFields.current.delete(key);
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
    setSuccess("");
  };

  const rememberLocalForm = (values = form) => {
    const next = normalizeListEntryForm(values);
    onSaveLocal?.(anime, next, { historyUpdatedAt, unknownFields: [...unknownFields.current], statusSource: statusSource.current, progressSource: progressSource.current, scoreSource: scoreSource.current, repeatSource: repeatSource.current });
    setForm(next);
    setLocalSaved(true);
    setLocalEntryExists(true);
    setLocalSnapshot(next);
    touchedFields.current.clear();
    remoteSeeded.current = true;
  };

  const saveLocally = (event) => {
    event?.preventDefault?.();
    if (busyProvider || prefillLoading || !validLocalForm) return;
    if (needsRatingRedirect()) { focusScoreBox(); return; }
    rememberLocalForm();
    noteRef.current?.blur();
    setEditingNote(false);
    setError("");
    setSuccess("Saved locally.");
  };

  const removeLocal = () => {
    if (!localEntryExists || busyProvider) return;
    onRemoveLocal?.(anime);
    setLocalSaved(false);
    setLocalEntryExists(false);
    setLocalSnapshot(null);
    touchedFields.current.clear();
    setError("");
    setSuccess("Removed.");
  };

  const beginLogin = (provider) => {
    const providerSession = provider === "mal" ? malSession : session;
    if (redirectingProvider || busyProvider) return;
    if (!providerSession.configured) {
      const name = provider === "mal" ? "MAL" : "AniList";
      setError(providerSession.error || `${name} OAuth isn't configured on this site.`);
      return;
    }
    setRedirectingProvider(provider);
    setError("");
    setSuccess("");
    const params = new URLSearchParams();
    if (safeMalId) params.set("animeId", String(safeMalId));
    const query = params.toString();
    const endpoint = provider === "mal" ? "/api/mal-auth/login" : "/api/auth/login";
    window.location.assign(`${endpoint}${query ? `?${query}` : ""}`);
  };

  const csrfForProvider = async (provider) => {
    const isMal = provider === "mal";
    const expectedUser = isMal ? malSession.user : session.user;
    const response = await apiFetch(isMal ? "/api/mal-auth/me" : "/api/auth/me", { cache: "no-store" });
    const current = await jsonResponse(response, `Your ${isMal ? "MyAnimeList" : "AniList"} session expired. Sign in again.`);
    if (!current.user || String(current.user.id) !== String(expectedUser?.id)) {
      throw new Error(`Your ${isMal ? "MyAnimeList" : "AniList"} session changed. Sign in again before syncing.`);
    }
    if (!current.csrf) throw new Error("Security check expired. Reload the page and try again.");
    return current.csrf;
  };

  const refreshConnectedProfile = (provider) => {
    const profile = account?.auth?.user;
    if (provider === "anilist" && profile?.provider === "anilist" &&
      String(profile.id) === String(session.user?.id)) account.reloadList?.();
    if (provider === "mal" && profile?.provider === "mal" &&
      String(profile.siteUrl || "").toLowerCase() === String(malSession.user?.siteUrl || "").toLowerCase()) account.reloadList?.();
  };

  const syncToProvider = async (provider) => {
    if (busyProvider || redirectingProvider || prefillLoading) return;
    const isMal = provider === "mal";
    const providerSession = isMal ? malSession : session;
    const mediaId = isMal ? safeMalId : safeAniListId;
    const providerName = isMal ? "MyAnimeList" : "AniList";
    if (!providerSession.user) return beginLogin(provider);
    if (!mediaId) {
      setError(isMal
        ? "This title has no matching MyAnimeList ID, so it cannot be synced to MAL."
        : titleDataLoading ? "Still finding this title on AniList. Try again in a moment." : "This title has no matching AniList ID.");
      return;
    }
    if (needsRatingRedirect()) { focusScoreBox(); return; }
    if (!validListEntryForm(form, episodes, isMal)) {
      setError(isMal
        ? "MyAnimeList accepts whole-number scores only; check the score and other fields before syncing."
        : "Check the status, episode progress, score, rewatches, and note before syncing.");
      return;
    }

    // Freeze unknown fields when sync starts. A late profile response must not make
    // an already-captured default look like an intentional edit during the GET below.
    const unresolvedFields = new Set(unknownFields.current);
    setBusyProvider(provider);
    setError("");
    setSuccess("");
    try {
      const csrf = await csrfForProvider(provider);
      const getUrl = isMal
        ? `/api/mal/list-entry/${mediaId}?episodes=${encodeURIComponent(episodes)}`
        : `/api/list-entry/${mediaId}`;
      const currentResponse = await apiFetch(getUrl, { cache: "no-store" });
      const currentData = await jsonResponse(currentResponse, `Could not refresh your ${providerName} entry before syncing.`);
      const currentEntry = currentData.entry || null;
      const patch = listEntryChanges(currentEntry, form);
      // Existing provider values win for fields a public profile could not supply and the user
      // did not edit. On a new entry the normal defaults still apply.
      const remembered = { ...form };
      if (currentEntry) {
        const providerForm = normalizeListEntryForm(currentEntry);
        for (const key of unresolvedFields) {
          delete patch[key];
          remembered[key] = providerForm[key];
          if (key === "status") statusSource.current = "profile";
          if (key === "progress") progressSource.current = "profile";
          if (key === "score") scoreSource.current = "profile";
          if (key === "repeat") repeatSource.current = "profile";
        }
      }
      if (Object.keys(patch).length === 0) {
        setRemoteEntries((current) => ({
          ...current,
          [provider]: { loading: false, entry: currentEntry, episodes: Number(currentData.episodes) || episodes, error: "" },
        }));
        unknownFields.current.clear();
        rememberLocalForm(remembered);
        setSuccess(`Already in sync with ${providerName}.`);
        return;
      }

      const writeUrl = isMal ? `/api/mal/list-entry/${mediaId}` : `/api/list-entry/${mediaId}`;
      const response = await apiFetch(writeUrl, {
        method: isMal ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          confirmed: true,
          changes: patch,
          expectedUpdatedAt: currentEntry?.updatedAt ?? null,
        }),
      });
      const data = await jsonResponse(response, `Could not sync this entry to ${providerName}.`);
      setRemoteEntries((current) => ({
        ...current,
        [provider]: { loading: false, entry: data.entry || null, episodes: Number(currentData.episodes) || episodes, error: "" },
      }));
      unknownFields.current.clear();
      rememberLocalForm(remembered);
      setSuccess(`Synced to ${providerName}.`);
      refreshConnectedProfile(provider);
    } catch (cause) {
      setError(cause.message || `Could not sync this entry to ${providerName}.`);
    } finally {
      setBusyProvider("");
    }
  };

  const providerState = (provider) => provider === "mal" ? malSession : session;
  const providerName = (provider) => provider === "mal" ? "MyAnimeList" : "AniList";
  const providerShort = (provider) => provider === "mal" ? "MAL" : "AniList";
  const providerAction = (provider) => {
    const state = providerState(provider);
    if (redirectingProvider === provider) return `${providerShort(provider)}…`;
    if (busyProvider === provider) return `Syncing ${providerShort(provider)}…`;
    if (state.loading) return `${providerShort(provider)}…`;
    return state.user ? `Sync ${providerShort(provider)}` : `Login ${providerShort(provider)}`;
  };
  // Each provider's action remains available independently. Sync validation is reported inline
  // on click rather than leaving a grey button that hides why it cannot run yet.
  const providerDisabled = (provider) => {
    const state = providerState(provider);
    return Boolean(busyProvider || redirectingProvider || state.loading || (state.user && prefillLoading));
  };

  const content = (
    <div
      className="title-sync-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeRef.current?.();
      }}
    >
      <section
        className={`title-sync-dialog${editingNote ? " is-editing-note" : ""}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="title-sync-heading"
      >
        <header className="title-sync-hero" style={{ "--sync-banner-ratio": bannerRatio }}>
          <div className="title-sync-hero-art" aria-hidden="true">
            <AnimeTitleBanner prioritySrcs={userTitleBackdropCandidates(safeMalId, safeAniListId)} src={artSources.src} fallbackSrc={artSources.fallbackSrc} secondFallbackSrc={artSources.secondFallbackSrc} finalFallbackSrc={artSources.finalFallbackSrc} alt="" className="title-sync-hero-image" onLoad={(event) => { const { naturalWidth, naturalHeight } = event.currentTarget; if (naturalWidth && naturalHeight) setBannerRatio(naturalWidth / naturalHeight); }} />
          </div>
          <div className="title-sync-hero-shade" aria-hidden="true" />
          <div className="title-sync-hero-top">
            <div className={`title-sync-heading${showSyncLogo ? " has-logo" : ""}`}>
              {!showSyncLogo && <small>MY LIST</small>}
              <h2 id="title-sync-heading" className={showSyncLogo ? "title-sync-accessible-title" : "title-sync-name"}>{title}</h2>
              {titleLogo && !logoFailed && (
                <img
                  className={`title-sync-logo${showSyncLogo ? " is-loaded" : ""}`}
                  src={titleLogo}
                  alt=""
                  aria-hidden="true"
                  onLoad={() => setSyncLogoState({ url: titleLogo, status: "loaded" })}
                  onError={() => setSyncLogoState({ url: titleLogo, status: "error" })}
                />
              )}
            </div>
            <button className="title-sync-close" type="button" aria-label="Close list editor" onClick={() => closeRef.current?.()}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="title-sync-content">
          {(error || success || notice) && (
            <p className={`title-sync-feedback ${error ? "error" : "success"}`} role={error ? "alert" : "status"}>
              {error || success || notice}
            </p>
          )}

          {prefillLoading && <p className="title-sync-feedback" role="status">Loading your list entry…</p>}
          {!prefillLoading && !profileEntry && (!hasLocalTracking(localEntry) || needsRemoteStatus) && existingEntryLoadError && (
            <p className="title-sync-feedback error" role="status">
              {account?.auth?.user
                ? "Could not refresh your connected profile list just now. Your local editor is still available."
                : "Could not load an existing list entry. Check your profile connection and review the fields before saving."}
            </p>
          )}
          <div className="title-sync-control-dock">
            <form className="title-sync-form" onSubmit={saveLocally}>
              <fieldset disabled={Boolean(busyProvider)}>
                <div className="title-sync-data-fields">
                  <label className="title-sync-field title-sync-field-status">
                    Status
                    <select value={form.status} onChange={(event) => change("status", event.target.value)} aria-label="List status">
                      {STATUSES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                    </select>
                  </label>
                  <div className="title-sync-tracking-fields">
                    <label className="title-sync-field">
                      <span className="title-sync-label-row">Progress {historyEpisode > 0 && <small title="This episode was opened, not necessarily finished. Adjust if needed.">(last opened: {historyEpisode})</small>}</span>
                      <input
                        type="number"
                        min="0"
                        max={maxProgress}
                        step="1"
                        value={form.progress}
                        onChange={(event) => change("progress", event.target.value === "" ? "" : Number(event.target.value))}
                        aria-label="Watched episodes"
                        inputMode="numeric"
                      />
                    </label>
                    <label className="title-sync-field">
                      Score
                      <input
                        ref={scoreInputRef}
                        type="text"
                        value={form.score}
                        onChange={(event) => change("score", event.target.value)}
                        aria-label="Score out of 10"
                        inputMode="decimal"
                        placeholder="0–10"
                        autoComplete="off"
                      />
                    </label>
                    <label className="title-sync-field">
                      <span className="title-sync-label-row">Rewatches {profileProvider === "mal" && profileEntry && !sameProfileAccount("mal", account?.auth?.user, malSession.user) && <small title="Log into this MyAnimeList account to load its rewatch count; the public profile does not expose it.">(login)</small>}</span>
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        step="1"
                        value={form.repeat}
                        onChange={(event) => change("repeat", event.target.value === "" ? "" : Number(event.target.value))}
                        aria-label="Rewatch count"
                        inputMode="numeric"
                      />
                    </label>
                  </div>
                </div>
                <label className="title-sync-field title-sync-field-notes">
                  <span className="title-sync-label-row">Note <small>(optional)</small></span>
                  <textarea
                    ref={noteRef}
                    onFocus={() => setEditingNote(true)}
                    value={form.notes}
                    maxLength={10_000}
                    onChange={(event) => change("notes", event.target.value)}
                    placeholder="Add a note…"
                    aria-label="List note"
                  />
                </label>
                <button className="title-sync-note-done" type="button" onClick={() => { noteRef.current?.blur(); setEditingNote(false); }}>Done editing</button>
              </fieldset>
              {!validLocalForm && <p className="title-sync-validation-hint" role="status">Check progress, score or rewatches.</p>}
              <div className="title-sync-form-actions">
                <button className="title-sync-save-button" type="submit" disabled={Boolean(busyProvider) || prefillLoading || !validLocalForm || !hasUnsavedLocalChanges}>
                  {busyProvider ? <LoaderCircle className="title-sync-spinner" size={15} /> : <Save size={14} aria-hidden="true" />}
                  {localSaved && !hasUnsavedLocalChanges ? "Saved" : "Save"}
                </button>
                <button
                  className="title-sync-delete-button"
                  type="button"
                  aria-label="Remove local entry"
                  title="Remove local tracking"
                  disabled={!localEntryExists || Boolean(busyProvider)}
                  onClick={removeLocal}
                >
                  <Trash2 size={17} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </form>

            <div className="title-sync-provider-actions" role="group" aria-label="Provider login and sync">
              {["mal", "anilist"].map((provider) => {
                const state = providerState(provider);
                const label = providerAction(provider);
                const isLogin = !state.user && !state.loading;
                return (
                  <button
                    key={provider}
                    className={`title-sync-provider-button ${provider}`}
                    type="button"
                    disabled={providerDisabled(provider)}
                    onClick={() => state.user ? syncToProvider(provider) : beginLogin(provider)}
                    title={state.user ? `Sync to ${providerName(provider)}` : `Login to ${providerName(provider)}`}
                  >
                    {busyProvider === provider || redirectingProvider === provider
                      ? <LoaderCircle className="title-sync-spinner" size={15} aria-hidden="true" />
                      : isLogin ? <LogIn size={15} aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );

  return createPortal(content, document.body);
}
