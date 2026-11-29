import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, LoaderCircle, LogIn, RefreshCw, Save, Trash2, X } from "lucide-react";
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
  initialSyncProvider = "anilist",
  initialSyncNotice = "",
  onSyncProviderChange,
  onClose,
}) {
  const title = anime?.title?.english || anime?.title?.romaji || "Anime";
  const format = anime?.format?.replaceAll?.("_", " ") || "Anime";
  const year = anime?.seasonYear || "";
  const rawAniListId = Number(aniListId);
  const rawMalId = Number(malId);
  const safeAniListId = Number.isSafeInteger(rawAniListId) && rawAniListId > 0 && rawAniListId <= 10_000_000 ? rawAniListId : 0;
  const safeMalId = Number.isSafeInteger(rawMalId) && rawMalId > 0 && rawMalId <= 10_000_000 ? rawMalId : 0;
  const [syncProvider, setSyncProvider] = useState(initialSyncProvider === "mal" ? "mal" : "anilist");
  const waitingForMediaId = syncProvider === "anilist" && !safeAniListId && titleDataLoading;
  const activeMediaId = syncProvider === "mal" ? safeMalId : safeAniListId;
  const malUrl = safeMalId ? `https://myanimelist.net/anime/${safeMalId}` : "";
  const anilistUrl = safeAniListId ? `https://anilist.co/anime/${safeAniListId}` : "";

  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const [session, setSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const [malSession, setMalSession] = useState({ loading: true, user: null, configured: false, error: "" });
  const activeSession = syncProvider === "mal" ? malSession : session;
  const [entry, setEntry] = useState(null);
  const [episodes, setEpisodes] = useState(0);
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const [entryLoading, setEntryLoading] = useState(false);
  const [entryLoaded, setEntryLoaded] = useState(false);
  const [entryProvider, setEntryProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [notice, setNotice] = useState(initialSyncNotice);
  const [revision, setRevision] = useState(0);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  const changes = useMemo(() => listEntryChanges(entry, form), [entry, form]);
  const entryReady = entryLoaded && entryProvider === syncProvider;
  const entryPending = entryLoading || Boolean(activeSession.user && activeMediaId && entryProvider !== syncProvider);
  const validForm = validListEntryForm(form, episodes, syncProvider === "mal");
  const hasChanges = Object.keys(changes).length > 0;
  const maxProgress = episodes > 0 ? episodes : 100_000;

  closeRef.current = onClose;

  // Keep the sheet modal, return focus on dismissal, and let Escape/Tab stay inside it.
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

  // The profile-page username connections are read-only. Only the provider's OAuth token below
  // grants permission to update a list, and each provider keeps an independent session.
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

  // Load from the selected provider only; an imported public username is never a write credential.
  useEffect(() => {
    let live = true;
    if (!activeSession.user) {
      setEntryLoading(false);
      setEntryLoaded(false);
      setEntry(null);
      setForm({ ...DEFAULT_FORM });
      setEpisodes(0);
      setError("");
      return () => { live = false; };
    }
    if (!activeMediaId) {
      setEntryLoaded(false);
      setEntryLoading(waitingForMediaId);
      setEntryProvider(syncProvider);
      if (!waitingForMediaId) setError(syncProvider === "mal"
        ? "MyAnimeList could not find a matching anime record for this title."
        : "AniList could not find a matching anime record for this title.");
      return () => { live = false; };
    }

    setEntryLoading(true);
    setEntryLoaded(false);
    setError("");
    setSuccess("");
    setConfirmRemove(false);
    const endpoint = syncProvider === "mal"
      ? `/api/mal/list-entry/${activeMediaId}?episodes=${encodeURIComponent(Number(anime?.episodes) || 0)}`
      : `/api/list-entry/${activeMediaId}`;
    const providerName = syncProvider === "mal" ? "MyAnimeList" : "AniList";
    apiFetch(endpoint, { cache: "no-store" })
      .then((response) => jsonResponse(response, `Could not load your ${providerName} entry.`))
      .then((data) => {
        if (!live) return;
        const nextEntry = data.entry || null;
        setEntry(nextEntry);
        setForm(normalizeListEntryForm(nextEntry || DEFAULT_FORM));
        setEpisodes(Number(data.episodes) || 0);
        setEntryProvider(syncProvider);
        setEntryLoaded(true);
      })
      .catch((cause) => {
        if (live) {
          setEntryLoaded(false);
          setEntryProvider(syncProvider);
          setError(cause.message || `Could not load your ${providerName} entry.`);
        }
      })
      .finally(() => {
        if (live) setEntryLoading(false);
      });
    return () => { live = false; };
  }, [activeMediaId, activeSession.user?.id, waitingForMediaId, revision, syncProvider, anime?.episodes]);

  const change = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
    setSuccess("");
    setConfirmRemove(false);
  };

  const selectProvider = (next) => {
    if (next === syncProvider || busy) return;
    setSyncProvider(next);
    onSyncProviderChange?.(next);
    setError("");
    setSuccess("");
    setNotice("");
    setConfirmRemove(false);
  };

  const beginLogin = (targetProvider = syncProvider) => {
    const targetSession = targetProvider === "mal" ? malSession : session;
    if (!targetSession.configured || redirecting) return;
    if (targetProvider === "mal" && !safeMalId) {
      if (targetProvider !== syncProvider) selectProvider(targetProvider);
      setError("MyAnimeList needs a matching MAL anime ID for this title.");
      return;
    }
    if (targetProvider !== syncProvider) selectProvider(targetProvider);
    setRedirecting(true);
    setNotice("");
    const params = new URLSearchParams();
    // Both OAuth flows return to this title and reopen the selected provider's editor.
    if (safeMalId) params.set("animeId", String(safeMalId));
    const query = params.toString();
    const endpoint = targetProvider === "mal" ? "/api/mal-auth/login" : "/api/auth/login";
    window.location.assign(`${endpoint}${query ? `?${query}` : ""}`);
  };

  const refreshConnectedProfile = () => {
    const profile = account?.auth?.user;
    if (syncProvider === "anilist" && profile?.provider === "anilist" &&
      String(profile.id) === String(session.user?.id)) account.reloadList?.();
    if (syncProvider === "mal" && profile?.provider === "mal" &&
      String(profile.siteUrl || "").toLowerCase() === String(malSession.user?.siteUrl || "").toLowerCase()) account.reloadList?.();
  };

  const csrfForCurrentViewer = async () => {
    const isMal = syncProvider === "mal";
    const response = await apiFetch(isMal ? "/api/mal-auth/me" : "/api/auth/me", { cache: "no-store" });
    const providerName = isMal ? "MyAnimeList" : "AniList";
    const current = await jsonResponse(response, `Your ${providerName} session expired. Sign in again.`);
    if (!current.user || String(current.user.id) !== String(activeSession.user?.id)) {
      throw new Error(`Your ${providerName} session changed. Sign in again before saving.`);
    }
    if (!current.csrf) throw new Error("Security check expired. Reload the page and try again.");
    return current.csrf;
  };

  const disconnect = async () => {
    if (!activeSession.user || busy) return;
    const isMal = syncProvider === "mal";
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const csrf = await csrfForCurrentViewer();
      const response = await apiFetch(isMal ? "/api/mal-auth/logout" : "/api/auth/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": csrf },
        body: "{}",
      });
      await jsonResponse(response, `Could not disconnect ${isMal ? "MyAnimeList" : "AniList"}.`);
      const setProviderSession = isMal ? setMalSession : setSession;
      setProviderSession((current) => ({ ...current, user: null, loading: false }));
      setEntry(null);
      setEntryLoaded(false);
      setForm({ ...DEFAULT_FORM });
      setConfirmRemove(false);
      setSuccess(`Disconnected ${isMal ? "MyAnimeList" : "AniList"}.`);
    } catch (cause) {
      setError(cause.message || `Could not disconnect ${isMal ? "MyAnimeList" : "AniList"}.`);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event) => {
    event?.preventDefault?.();
    if (!activeMediaId || busy || entryLoading || !entryReady || !validForm || !hasChanges) return;
    setBusy(true);
    setError("");
    setSuccess("");
    const isMal = syncProvider === "mal";
    const providerName = isMal ? "MyAnimeList" : "AniList";
    const endpoint = isMal ? `/api/mal/list-entry/${activeMediaId}` : `/api/list-entry/${activeMediaId}`;
    try {
      const csrf = await csrfForCurrentViewer();
      const response = await apiFetch(endpoint, {
        method: isMal ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          confirmed: true,
          changes,
          expectedUpdatedAt: entry?.updatedAt ?? null,
        }),
      });
      const data = await jsonResponse(response, `Could not save your ${providerName} entry.`);
      setEntry(data.entry || null);
      setForm(normalizeListEntryForm(data.entry || DEFAULT_FORM));
      setSuccess(`Synced to ${providerName}.`);
      setConfirmRemove(false);
      refreshConnectedProfile();
    } catch (cause) {
      setError(cause.message || `Could not save your ${providerName} entry.`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!activeMediaId || !entry?.id || busy || !entryReady) return;
    setBusy(true);
    setError("");
    setSuccess("");
    const isMal = syncProvider === "mal";
    const providerName = isMal ? "MyAnimeList" : "AniList";
    const endpoint = isMal ? `/api/mal/list-entry/${activeMediaId}` : `/api/list-entry/${activeMediaId}`;
    try {
      const csrf = await csrfForCurrentViewer();
      const response = await apiFetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ confirmed: true, expectedUpdatedAt: entry.updatedAt ?? null }),
      });
      await jsonResponse(response, `Could not remove your ${providerName} entry.`);
      setEntry(null);
      setForm({ ...DEFAULT_FORM });
      setSuccess(`Removed from ${providerName}.`);
      setConfirmRemove(false);
      refreshConnectedProfile();
    } catch (cause) {
      setError(cause.message || `Could not remove your ${providerName} entry.`);
    } finally {
      setBusy(false);
    }
  };

  const refreshEntry = () => {
    setError("");
    setSuccess("");
    setRevision((current) => current + 1);
  };

  const providerName = syncProvider === "mal" ? "MyAnimeList" : "AniList";
  const providerShortName = syncProvider === "mal" ? "MAL" : "AniList";
  const providerLink = syncProvider === "mal" ? anilistUrl : malUrl;
  const providerLinkLabel = syncProvider === "mal" ? "Open AniList" : "Open MyAnimeList";
  const otherProvider = syncProvider === "mal" ? "anilist" : "mal";
  const otherProviderName = otherProvider === "mal" ? "MyAnimeList" : "AniList";
  const otherSession = otherProvider === "mal" ? malSession : session;
  const otherProviderAction = otherSession.loading
    ? `Checking ${otherProvider === "mal" ? "MAL" : "AniList"}…`
    : otherSession.user
      ? `Switch to ${otherProviderName}`
      : otherProvider === "mal" ? "Login MAL" : "Login AniList";
  const otherProviderDisabled = busy || redirecting || otherSession.loading ||
    (!otherSession.user && (!otherSession.configured || (otherProvider === "mal" && !safeMalId)));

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
              <span className="title-sync-brand-mark" aria-hidden="true">CT</span>
              <div className="title-sync-heading">
                <small>ANIME LIST · TITLE SYNC</small>
                <h2 id="title-sync-heading">{title}</h2>
              </div>
            </div>
            <button className="title-sync-close" type="button" aria-label="Close list editor" onClick={() => closeRef.current?.()}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="title-sync-hero-bottom">
            <div className="title-sync-badges">
              <span>{format}</span>
              {year && <span>{year}</span>}
              <span>{providerShortName}</span>
            </div>
          </div>
        </header>

        <div className="title-sync-content">
          <p id="title-sync-description" className="title-sync-note">
            Edit this title's list entry here. Changes are sent only to the account shown below.
          </p>

          <div className="title-sync-provider-bar" role="group" aria-label="List account">
            <div className="title-sync-provider-current">
              <small>Editing on</small>
              <strong>{providerName}</strong>
            </div>
            <button
              className="title-sync-provider-action"
              type="button"
              onClick={() => otherSession.user ? selectProvider(otherProvider) : beginLogin(otherProvider)}
              disabled={otherProviderDisabled}
              title={!otherSession.configured && !otherSession.loading ? `${otherProviderName} sync is not configured for this site.` : otherProvider === "mal" && !safeMalId ? "This title has no MAL ID." : undefined}
            >
              {otherProviderAction}
            </button>
          </div>
          {notice && <p className="title-sync-alert" role="status">{notice}</p>}

          {activeSession.loading ? (
            <div className="title-sync-status" role="status">
              <p><LoaderCircle className="title-sync-spinner" size={18} /> Checking your {providerName} connection…</p>
            </div>
          ) : activeSession.user ? (
            <>
              <div className="title-sync-account">
                <div className="title-sync-account-name">
                  <span className="title-sync-account-dot" aria-hidden="true" />
                  <span>Connected to {providerName} as <strong>{activeSession.user.name}</strong></span>
                </div>
                <div className="title-sync-account-actions">
                  <button className="title-sync-refresh" type="button" onClick={refreshEntry} disabled={busy || entryPending}>
                    <RefreshCw size={13} className={entryPending ? "title-sync-spinner" : ""} aria-hidden="true" />
                    Refresh
                  </button>
                  <button className="title-sync-disconnect" type="button" onClick={disconnect} disabled={busy}>
                    Disconnect
                  </button>
                </div>
              </div>

              {error && <p className="title-sync-alert" role="alert">{error}</p>}
              {success && <p className="title-sync-success" role="status">{success}</p>}

              {entryPending ? (
                <div className="title-sync-status" role="status">
                  <p><LoaderCircle className="title-sync-spinner" size={18} /> {waitingForMediaId ? "Finding this title on AniList…" : `Loading your ${providerName} entry…`}</p>
                </div>
              ) : !activeMediaId ? (
                <div className="title-sync-status" role="status">
                  <p>{waitingForMediaId ? "Finding this title on AniList…" : `${providerName} could not find a matching anime record for this title.`}</p>
                </div>
              ) : !entryReady ? (
                <div className="title-sync-status" role="status">
                  <p>Your {providerName} entry could not be loaded, so editing is paused.</p>
                  <button className="title-sync-refresh" type="button" onClick={refreshEntry}>Retry</button>
                </div>
              ) : (
                <>
                  <form className="title-sync-form" onSubmit={save}>
                    <fieldset disabled={busy || entryLoading}>
                      <label className="title-sync-field title-sync-field-status">
                        Status
                        <select value={form.status} onChange={(event) => change("status", event.target.value)} aria-label={`${providerName} status`}>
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
                          type="number"
                          min="0"
                          max="10"
                          step={syncProvider === "mal" ? "1" : "0.1"}
                          value={form.score}
                          onChange={(event) => change("score", event.target.value === "" ? "" : Number(event.target.value))}
                          aria-label="Score out of 10"
                          inputMode="decimal"
                        />
                        <small className="title-sync-field-hint">{syncProvider === "mal" ? "MyAnimeList uses whole points" : "0 means not rated; AniList allows tenths"}</small>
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
                          placeholder="Add a note for future you…"
                          aria-label={`${providerName} note`}
                        />
                      </label>
                    </fieldset>
                    <div className="title-sync-form-actions">
                      <button className="title-sync-save-button" type="submit" disabled={busy || entryLoading || !entryReady || !validForm || !hasChanges}>
                        {busy ? <LoaderCircle className="title-sync-spinner" size={16} /> : <Save size={15} aria-hidden="true" />}
                        {busy ? "Saving…" : entry ? `Save to ${providerName}` : `Add to ${providerName}`}
                      </button>
                      <button
                        className="title-sync-delete-button"
                        type="button"
                        aria-label={`Remove anime from ${providerName}`}
                        title={entry ? `Remove from ${providerName}` : `No ${providerName} entry to remove`}
                        disabled={!entry?.id || busy}
                        onClick={() => setConfirmRemove(true)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </form>

                  {confirmRemove && entry?.id && (
                    <div className="title-sync-confirm-remove" role="group" aria-label="Confirm removal">
                      <p>Remove <strong>{title}</strong> from your {providerName} list?</p>
                      <div className="title-sync-confirm-actions">
                        <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)}>Keep it</button>
                        <button type="button" disabled={busy} onClick={remove}>{busy ? "Removing…" : "Remove"}</button>
                      </div>
                    </div>
                  )}
                </>
              )}

              <p className="title-sync-footer-note">
                This writes to {providerName} only. {providerLink ? <a href={providerLink} target="_blank" rel="noreferrer">{providerLinkLabel} <ExternalLink size={10} aria-hidden="true" /></a> : `${otherProviderName} remains a separate list.`}
              </p>
            </>
          ) : (
            <>
              {activeSession.error && <p className="title-sync-alert" role="alert">{activeSession.error}</p>}
              {error && <p className="title-sync-alert" role="alert">{error}</p>}
              <section className="title-sync-connect" aria-label={`Connect ${providerName}`}>
                <div className="title-sync-connect-top">
                  <span className="title-sync-connect-icon"><LogIn size={19} aria-hidden="true" /></span>
                  <div>
                    <h3>Connect {providerName} to edit your list</h3>
                    <p>Sign in securely with {providerName}. A public profile username is read-only; only this OAuth connection can save changes to your list.</p>
                  </div>
                </div>
                <div className="title-sync-connect-actions">
                  <button className="title-sync-connect-button" type="button" onClick={beginLogin} disabled={!activeSession.configured || redirecting || (syncProvider === "mal" && !safeMalId)}>
                    {redirecting ? <LoaderCircle className="title-sync-spinner" size={15} /> : <LogIn size={15} aria-hidden="true" />}
                    {redirecting ? "Connecting…" : !activeSession.configured ? `${providerName} sync unavailable` : syncProvider === "mal" && !safeMalId ? "MAL title ID unavailable" : syncProvider === "mal" ? "Login MAL" : "Connect AniList"}
                  </button>
                  {providerLink ? (
                    <a className="title-sync-connect-link" href={providerLink} target="_blank" rel="noreferrer">
                      {providerLinkLabel} <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  ) : (
                    <button className="title-sync-connect-link" type="button" disabled>{otherProviderName} title link unavailable</button>
                  )}
                </div>
                {!activeSession.configured && !activeSession.error && (
                  <p className="title-sync-footer-note">{providerName} OAuth is not configured for this site yet. Add its client ID and register the callback shown in the setup guide.</p>
                )}
                {syncProvider === "mal" && safeMalId === 0 && (
                  <p className="title-sync-footer-note">This title has no MyAnimeList ID, so it cannot be edited on MAL.</p>
                )}
              </section>
            </>
          )}
        </div>
      </section>
    </div>
  );

  return createPortal(content, document.body);
}
