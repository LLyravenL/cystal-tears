import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, LoaderCircle, LogIn, RefreshCw, Save, Trash2, X } from "lucide-react";
import { apiFetch } from "./network.js";
import AnimeTitleBanner from "./AnimeTitleBanner.jsx";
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
  ["status", "progress", "score", "repeat", "notes"].some((key) => Object.prototype.hasOwnProperty.call(entry, key)));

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
  bannerImage = "",
  titleDataLoading = false,
  localEntry = null,
  onSaveLocal,
  onRemoveLocal,
  initialSyncProvider = "anilist",
  initialSyncNotice = "",
  onClose,
}) {
  const title = anime?.title?.english || anime?.title?.romaji || "Anime";
  const format = anime?.format?.replaceAll?.("_", " ") || "Anime";
  const year = anime?.seasonYear || "";
  const rawAniListId = Number(aniListId);
  const rawMalId = Number(malId);
  const safeAniListId = Number.isSafeInteger(rawAniListId) && rawAniListId > 0 && rawAniListId <= 10_000_000 ? rawAniListId : 0;
  const safeMalId = Number.isSafeInteger(rawMalId) && rawMalId > 0 && rawMalId <= 10_000_000 ? rawMalId : 0;
  const malUrl = safeMalId ? `https://myanimelist.net/anime/${safeMalId}` : "";

  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const formTouched = useRef(false);
  const remoteSeeded = useRef(hasLocalTracking(localEntry));
  const [session, setSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const [malSession, setMalSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const [remoteEntries, setRemoteEntries] = useState({
    anilist: { loading: false, entry: null, episodes: 0, error: "" },
    mal: { loading: false, entry: null, episodes: 0, error: "" },
  });
  const initialLocalForm = normalizeListEntryForm(localEntry || DEFAULT_FORM);
  const [form, setForm] = useState(initialLocalForm);
  const [localSaved, setLocalSaved] = useState(hasLocalTracking(localEntry));
  const [localEntryExists, setLocalEntryExists] = useState(Boolean(localEntry));
  const [localSnapshot, setLocalSnapshot] = useState(hasLocalTracking(localEntry) ? initialLocalForm : null);
  const [busyProvider, setBusyProvider] = useState("");
  const [redirectingProvider, setRedirectingProvider] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [notice, setNotice] = useState(initialSyncNotice);

  const episodes = Number(anime?.episodes) || Number(remoteEntries.anilist.episodes) || Number(remoteEntries.mal.episodes) || 0;
  const changes = useMemo(() => listEntryChanges(localSnapshot, form), [localSnapshot, form]);
  const hasUnsavedLocalChanges = !localSaved || !localSnapshot || Object.keys(changes).length > 0;
  const validLocalForm = validListEntryForm(form, episodes, false);
  const maxProgress = episodes > 0 ? episodes : 100_000;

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

  // The form is always local-first. Updating or removing a local entry never silently writes to a provider.
  useEffect(() => {
    const next = normalizeListEntryForm(localEntry || DEFAULT_FORM);
    formTouched.current = false;
    remoteSeeded.current = hasLocalTracking(localEntry);
    setForm(next);
    const trackingSaved = hasLocalTracking(localEntry);
    setLocalSaved(trackingSaved);
    setLocalEntryExists(Boolean(localEntry));
    setLocalSnapshot(trackingSaved ? next : null);
    setError("");
    setSuccess("");
  }, [localEntry]);

  // Check both independent OAuth sessions once. Read existing provider values only as a starting
  // point when this device has no tracking fields yet; the user still saves locally before syncing.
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
      if (!remoteSeeded.current && !formTouched.current) {
        const preferred = initialSyncProvider === "mal" ? [mal, anilist] : [anilist, mal];
        const source = preferred.find((row) => row.entry);
        if (source?.entry) {
          setForm(normalizeListEntryForm(source.entry));
          remoteSeeded.current = true;
        }
      }
    });
    return () => { live = false; };
  }, [session.loading, session.user?.id, malSession.loading, malSession.user?.id, safeAniListId, safeMalId, anime?.episodes, initialSyncProvider]);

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
    formTouched.current = true;
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
    setSuccess("");
  };

  const saveLocally = (event) => {
    event?.preventDefault?.();
    if (busyProvider || !validLocalForm) return;
    const next = normalizeListEntryForm(form);
    onSaveLocal?.(anime, next);
    setForm(next);
    setLocalSaved(true);
    setLocalEntryExists(true);
    setLocalSnapshot(next);
    formTouched.current = false;
    remoteSeeded.current = true;
    setError("");
    setSuccess("Saved locally on this device.");
  };

  const removeLocal = () => {
    if (!localEntryExists || busyProvider) return;
    onRemoveLocal?.(anime);
    setLocalSaved(false);
    setLocalEntryExists(false);
    setLocalSnapshot(null);
    formTouched.current = false;
    setError("");
    setSuccess("Removed from your local list.");
  };

  const beginLogin = (provider) => {
    const providerSession = provider === "mal" ? malSession : session;
    if (!providerSession.configured || redirectingProvider || busyProvider) return;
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
    if (busyProvider || redirectingProvider) return;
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
    if (!localSaved || hasUnsavedLocalChanges) {
      setError("Save this entry locally before syncing it.");
      return;
    }
    if (!validListEntryForm(form, episodes, isMal)) {
      setError(isMal
        ? "MyAnimeList accepts whole-number scores only; check the score and other fields before syncing."
        : "Check the status, episode progress, score, rewatches, and note before syncing.");
      return;
    }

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
      if (Object.keys(patch).length === 0) {
        setRemoteEntries((current) => ({
          ...current,
          [provider]: { loading: false, entry: currentEntry, episodes: Number(currentData.episodes) || episodes, error: "" },
        }));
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
    if (redirectingProvider === provider) return "Opening login…";
    if (busyProvider === provider) return "Syncing…";
    if (state.loading) return `Checking ${providerShort(provider)}…`;
    return state.user ? `Sync ${providerShort(provider)}` : `Login ${providerShort(provider)}`;
  };
  const providerDisabled = (provider) => {
    const state = providerState(provider);
    if (busyProvider || redirectingProvider || state.loading) return true;
    if (!state.user) return !state.configured;
    const mediaId = provider === "mal" ? safeMalId : safeAniListId;
    return !mediaId || !localSaved || hasUnsavedLocalChanges || !validListEntryForm(form, episodes, provider === "mal");
  };
  const setupHints = [
    !session.loading && !session.user && !session.configured ? "AniList login is not configured on this site yet." : "",
    !malSession.loading && !malSession.user && !malSession.configured ? "MAL login is not configured on this site yet." : "",
    malSession.user && !safeMalId ? "This title has no MAL ID, so it can still be saved locally but cannot be synced there." : "",
    session.user && !safeAniListId && !titleDataLoading ? "An AniList match was not found for this title." : "",
  ].filter(Boolean);

  const content = (
    <div
      className="title-sync-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeRef.current?.();
      }}
    >
      <section
        className="title-sync-dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="title-sync-heading"
        aria-describedby="title-sync-description"
      >
        <header className="title-sync-hero">
          <div className="title-sync-hero-art" aria-hidden="true">
            <AnimeTitleBanner src={bannerImage} alt="" />
          </div>
          <div className="title-sync-hero-shade" aria-hidden="true" />
          <div className="title-sync-hero-top">
            <div className="title-sync-brand">
              <div className="title-sync-heading">
                <small>MY ANIME LIST</small>
                <h2 id="title-sync-heading">{title}</h2>
              </div>
            </div>
            <button className="title-sync-close" type="button" aria-label="Close list editor" onClick={() => closeRef.current?.()}>
              <X size={19} aria-hidden="true" />
            </button>
          </div>
          <div className="title-sync-hero-bottom">
            <div className="title-sync-badges">
              {format && <span>{format}</span>}
              {year && <span>{year}</span>}
              {safeMalId && <a href={malUrl} target="_blank" rel="noreferrer">MAL #{safeMalId}</a>}
            </div>
          </div>
        </header>

        <div className="title-sync-content">
          <p id="title-sync-description" className="title-sync-note">
            Save your rating and progress on this device, then sync it to either service.
          </p>
          {notice && <p className="title-sync-alert" role="status">{notice}</p>}
          {error && <p className="title-sync-alert" role="alert">{error}</p>}
          {success && <p className="title-sync-success" role="status"><Check size={14} aria-hidden="true" />{success}</p>}

          <form className="title-sync-form" onSubmit={saveLocally}>
            <fieldset disabled={Boolean(busyProvider)}>
              <label className="title-sync-field title-sync-field-status">
                Status
                <select value={form.status} onChange={(event) => change("status", event.target.value)} aria-label="List status">
                  {STATUSES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
              <label className="title-sync-field">
                Progress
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
                <small className="title-sync-field-hint">{episodes ? `${episodes} episode${episodes === 1 ? "" : "s"} total` : "Episodes watched"}</small>
              </label>
              <label className="title-sync-field">
                Score / 10
                <input
                  type="text"
                  value={form.score}
                  onChange={(event) => change("score", event.target.value)}
                  aria-label="Score out of 10"
                  inputMode="decimal"
                  placeholder="0–10"
                  autoComplete="off"
                />
                <small className="title-sync-field-hint">AniList supports tenths; MAL uses whole points</small>
              </label>
              <label className="title-sync-field">
                Rewatches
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
                <small className="title-sync-field-hint">Completed rewatches</small>
              </label>
              <label className="title-sync-field title-sync-field-notes">
                Note <span className="title-sync-field-hint">(optional)</span>
                <textarea
                  value={form.notes}
                  maxLength={10_000}
                  onChange={(event) => change("notes", event.target.value)}
                  placeholder="Add a note…"
                  aria-label="List note"
                />
              </label>
            </fieldset>
            {!validLocalForm && (
              <p className="title-sync-validation-hint" role="status">
                Use whole-number episode and rewatch counts, with a score from 0 to 10 in tenths.
              </p>
            )}
            <div className="title-sync-form-actions">
              <button className="title-sync-save-button" type="submit" disabled={Boolean(busyProvider) || !validLocalForm || !hasUnsavedLocalChanges}>
                {busyProvider ? <LoaderCircle className="title-sync-spinner" size={16} /> : <Save size={15} aria-hidden="true" />}
                {localSaved && !hasUnsavedLocalChanges ? "Saved" : "Save"}
              </button>
              <button
                className="title-sync-delete-button"
                type="button"
                aria-label="Remove local entry"
                title="Remove from this device's My List"
                disabled={!localEntryExists || Boolean(busyProvider)}
                onClick={removeLocal}
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
          </form>

          <p className={`title-sync-local-hint ${localSaved && !hasUnsavedLocalChanges ? "saved" : ""}`}>
            {localSaved && !hasUnsavedLocalChanges
              ? "Saved on this device · ready to sync"
              : "Save locally before syncing"}
          </p>

          <div className="title-sync-provider-actions" role="group" aria-label="Sync this local entry">
            {["mal", "anilist"].map((provider) => {
              const state = providerState(provider);
              const configured = state.configured;
              const label = providerAction(provider);
              const isLogin = !state.user && !state.loading;
              return (
                <button
                  key={provider}
                  className={`title-sync-provider-button ${provider}`}
                  type="button"
                  disabled={providerDisabled(provider)}
                  onClick={() => state.user ? syncToProvider(provider) : beginLogin(provider)}
                  title={state.user ? `Sync this saved entry to ${providerName(provider)}` : configured ? `Login to ${providerName(provider)}` : `${providerName(provider)} OAuth is not configured`}
                >
                  {busyProvider === provider || redirectingProvider === provider
                    ? <LoaderCircle className="title-sync-spinner" size={16} aria-hidden="true" />
                    : isLogin ? <LogIn size={16} aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
                  {label}
                </button>
              );
            })}
          </div>
          {setupHints.length > 0 && <p className="title-sync-setup-hint">{setupHints.join(" ")}</p>}
          {hasUnsavedLocalChanges && <p className="title-sync-save-hint">Provider sync stays disabled until these changes are saved locally.</p>}
        </div>
      </section>
    </div>
  );

  return createPortal(content, document.body);
}
