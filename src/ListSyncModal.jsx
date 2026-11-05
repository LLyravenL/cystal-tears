import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, LoaderCircle, LogIn, RefreshCw, X } from "lucide-react";
import {
  EMPTY_FORM,
  PROVIDER_LABELS,
  SYNC_STATUSES,
  connectUrl,
  disconnectProvider,
  formFromEntry,
  readEntry,
  resolveAniListId,
  saveEntry,
  syncStatus,
} from "./list-sync-api.js";
import "./list-sync.css";

// A write-capable sync dialog. Every value here comes from, or is written to,
// AniList / MyAnimeList through the server's OAuth session. No list entry,
// form draft or token is put in localStorage or sessionStorage.
const PROVIDERS = ["anilist", "mal"];
const SHORT_LABELS = { anilist: "AniList", mal: "MAL" };
const blankResults = { anilist: "", mal: "" };

export default function ListSyncModal({
  open,
  onClose,
  anime,
  anilistId,
  malId,
  episodes,
}) {
  const [status, setStatus] = useState({
    csrf: "",
    connections: { anilist: null, mal: null },
    oauth: { anilist: false, mal: false },
    redirectUris: { anilist: "", mal: "" },
  });
  const [ids, setIds] = useState({ anilist: null, mal: null });
  const [remote, setRemote] = useState({ anilist: null, mal: null });
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [edited, setEdited] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState(blankResults);
  const [fallbackUrl, setFallbackUrl] = useState("");
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const title =
    anime?.title?.english || anime?.title?.romaji || anime?.title || "this anime";

  const loadEntries = useCallback(async (currentStatus, currentIds) => {
    const next = { anilist: null, mal: null };
    await Promise.all(
      PROVIDERS.map(async (provider) => {
        if (!currentStatus.connections?.[provider]) return;
        if (!currentIds[provider]) {
          next[provider] = {
            entry: null,
            episodes: null,
            error: `No ${PROVIDER_LABELS[provider]} ID is mapped for this title.`,
          };
          return;
        }
        try {
          const data = await readEntry(provider, currentIds[provider]);
          next[provider] = {
            entry: data.entry,
            episodes: data.episodes,
            error: "",
          };
        } catch (e) {
          next[provider] = {
            entry: null,
            episodes: null,
            error: e.message,
          };
        }
      }),
    );
    return next;
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    setMessage("");
    setResults(blankResults);
    (async () => {
      try {
        const fresh = await syncStatus();
        if (!live) return;
        setStatus(fresh);
        let alId = Number(anilistId) || null;
        const mId = Number(malId) || null;
        if (!alId && mId) {
          const resolved = await resolveAniListId(mId).catch(() => null);
          if (!live) return;
          alId = resolved?.id || null;
        }
        const currentIds = { anilist: alId, mal: mId };
        setIds(currentIds);
        const entries = await loadEntries(fresh, currentIds);
        if (!live) return;
        setRemote(entries);
        const existing = PROVIDERS.map((p) => entries[p]?.entry).find(Boolean);
        setForm(formFromEntry(existing));
        setEdited(false);
      } catch (e) {
        if (live) setError(e.message);
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [anilistId, malId, loadEntries]);

  const refreshAfterConnect = useCallback(
    async (provider) => {
      try {
        const fresh = await syncStatus();
        setStatus(fresh);
        if (ids[provider]) {
          try {
            const data = await readEntry(provider, ids[provider]);
            setRemote((prev) => ({
              ...prev,
              [provider]: { entry: data.entry, episodes: data.episodes, error: "" },
            }));
          } catch (e) {
            setRemote((prev) => ({
              ...prev,
              [provider]: { ...(prev[provider] || {}), error: e.message },
            }));
          }
        }
        setFallbackUrl("");
        setMessage(
          `${PROVIDER_LABELS[provider]} connected. Your next save will update it.`,
        );
      } catch (e) {
        setError(e.message);
      }
    },
    [ids.anilist, ids.mal],
  );

  const handleAuthMessage = useCallback(
    (data) => {
      if (
        !data ||
        data.source !== "crystal-tears-sync" ||
        !PROVIDERS.includes(data.provider)
      )
        return;
      if (data.status === "success") {
        refreshAfterConnect(data.provider);
      } else {
        setFallbackUrl("");
        setMessage(`${PROVIDER_LABELS[data.provider]} sign-in was cancelled.`);
      }
    },
    [refreshAfterConnect],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onMessage = (event) => {
      if (event.origin !== location.origin) return;
      handleAuthMessage(event.data);
    };
    window.addEventListener("message", onMessage);
    let channel = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("crystal-tears-sync");
        channel.onmessage = (event) => handleAuthMessage(event.data);
      }
    } catch {
      channel = null;
    }
    return () => {
      window.removeEventListener("message", onMessage);
      if (channel) channel.close();
    };
  }, [open, handleAuthMessage]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const nodes = panelRef.current.querySelectorAll(
        'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary',
      );
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, [open]);

  const targets = useMemo(
    () =>
      PROVIDERS.filter(
        (provider) => status.connections?.[provider] && ids[provider],
      ),
    [status.connections, ids],
  );
  const episodeTotal = useMemo(() => {
    const fromRemote = PROVIDERS.map((p) => remote[p]?.episodes).find(
      (value) => Number.isFinite(Number(value)) && Number(value) > 0,
    );
    if (fromRemote) return Number(fromRemote);
    const fromAnime = Number(episodes);
    return Number.isFinite(fromAnime) && fromAnime > 0 ? fromAnime : null;
  }, [remote, episodes]);
  const scoreRounded = Math.round(form.score);
  const missingOauth = PROVIDERS.filter((p) => !status.oauth?.[p]);

  const change = (key, value) => {
    setEdited(true);
    setMessage("");
    setError("");
    setResults(blankResults);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const connect = (provider) => {
    setError("");
    setMessage("");
    setResults(blankResults);
    if (!status.oauth?.[provider]) {
      setError(
        `${PROVIDER_LABELS[provider]} OAuth is not configured on this server. Add the client credentials described in SETUP.md.`,
      );
      return;
    }
    const url = connectUrl(provider);
    setFallbackUrl(url);
    const popup = window.open(
      url,
      `ct-sync-${provider}`,
      "width=560,height=760,scrollbars=yes,resizable=yes",
    );
    if (popup) {
      popup.focus();
      setMessage(`Finish ${PROVIDER_LABELS[provider]} sign-in in the new window.`);
    } else {
      setMessage("The sign-in window was blocked. Use the link below.");
    }
  };

  const pull = async (provider) => {
    if (!status.connections?.[provider]) return connect(provider);
    const id = ids[provider];
    if (!id) {
      setError(`No ${PROVIDER_LABELS[provider]} ID is available for this title.`);
      return undefined;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setResults(blankResults);
    try {
      const data = await readEntry(provider, id);
      setRemote((prev) => ({
        ...prev,
        [provider]: { entry: data.entry, episodes: data.episodes, error: "" },
      }));
      setForm(formFromEntry(data.entry));
      setEdited(false);
      setMessage(
        `Loaded your ${PROVIDER_LABELS[provider]} entry. Review it, then save.`,
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const refreshAll = async () => {
    if (
      edited &&
      !window.confirm("Discard unsaved edits and reload your remote entries?")
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    setResults(blankResults);
    try {
      const fresh = await syncStatus();
      setStatus(fresh);
      const entries = await loadEntries(fresh, ids);
      setRemote(entries);
      const existing = PROVIDERS.map((p) => entries[p]?.entry).find(Boolean);
      setForm(formFromEntry(existing));
      setEdited(false);
      setMessage("Entries refreshed from your connected accounts.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!form.status) {
      setError("Choose a status before saving.");
      return;
    }
    if (!targets.length) {
      setError("Connect AniList or MyAnimeList first.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setResults(blankResults);
    try {
      // OAuth rotates the CSRF token; always use the newest one.
      const fresh = await syncStatus();
      setStatus(fresh);
      const active = targets.filter(
        (provider) => fresh.connections?.[provider] && ids[provider],
      );
      if (!active.length)
        throw Error("Those connections expired. Reconnect and try again.");
      const outcomes = await Promise.all(
        active.map(async (provider) => {
          try {
            const data = await saveEntry({
              provider,
              id: ids[provider],
              form,
              expectedUpdatedAt: remote[provider]?.entry?.updatedAt ?? null,
              csrf: fresh.csrf,
            });
            return { provider, ok: true, data };
          } catch (e) {
            return { provider, ok: false, message: e.message };
          }
        }),
      );
      const updates = {};
      const nextResults = { ...blankResults };
      let failures = 0;
      for (const outcome of outcomes) {
        if (outcome.ok) {
          updates[outcome.provider] = {
            entry: outcome.data.entry,
            episodes: outcome.data.episodes,
            error: "",
          };
          nextResults[outcome.provider] = `Saved to ${PROVIDER_LABELS[outcome.provider]}.`;
        } else {
          failures++;
          updates[outcome.provider] = {
            ...(remote[outcome.provider] || {}),
            error: outcome.message,
          };
          nextResults[outcome.provider] = `Could not save: ${outcome.message}`;
        }
      }
      setRemote((prev) => ({ ...prev, ...updates }));
      setResults(nextResults);
      if (!failures) {
        setEdited(false);
        setMessage(
          `Saved to ${active.map((p) => PROVIDER_LABELS[p]).join(" and ")}.`,
        );
      } else {
        setError("Some services could not be updated. Review the messages and retry.");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (provider) => {
    if (
      !window.confirm(
        `Disconnect ${PROVIDER_LABELS[provider]} from list sync? Your ${PROVIDER_LABELS[provider]} list itself is not changed.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    setResults(blankResults);
    try {
      const data = await disconnectProvider(provider, status.csrf);
      setStatus((prev) => ({ ...prev, connections: data.connections }));
      setRemote((prev) => ({ ...prev, [provider]: null }));
      setMessage(`${PROVIDER_LABELS[provider]} disconnected.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="ct-sync-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current?.();
      }}
    >
      <section
        className="ct-sync-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ct-sync-title"
        ref={panelRef}
      >
        <header className="ct-sync-header">
          <div>
            <span className="ct-sync-eyebrow">LIST SYNC</span>
            <h2 id="ct-sync-title">{String(title)}</h2>
            <p>
              Updates go straight to your accounts. Nothing is saved locally.
            </p>
          </div>
          <button
            type="button"
            className="ct-sync-close"
            onClick={() => onCloseRef.current?.()}
            aria-label="Close list sync"
            ref={closeRef}
          >
            <X size={18} />
          </button>
        </header>

        <div className="ct-sync-body">
          <div className="ct-sync-connections">
            {PROVIDERS.map((provider) => {
              const connection = status.connections?.[provider];
              const configured = status.oauth?.[provider];
              const providerError = remote[provider]?.error;
              return (
                <div className="ct-sync-provider" key={provider}>
                  <span className={`ct-sync-dot${connection ? " on" : ""}`} />
                  <div className="ct-sync-provider-text">
                    <strong>{PROVIDER_LABELS[provider]}</strong>
                    <small>
                      {connection
                        ? `Connected as ${connection.name}`
                        : configured
                          ? "Not connected"
                          : "OAuth not configured on server"}
                    </small>
                  </div>
                  {connection && (
                    <button
                      type="button"
                      className="ct-sync-mini"
                      onClick={() => disconnect(provider)}
                      disabled={busy || loading}
                    >
                      Disconnect
                    </button>
                  )}
                  {providerError && (
                    <p className="ct-sync-provider-error" role="alert">
                      {providerError}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {loading && (
            <p className="ct-sync-loading" role="status">
              <LoaderCircle size={16} className="ct-sync-spin" />
              Checking your connections…
            </p>
          )}

          <div className="ct-sync-toolbar">
            <span>Entry details</span>
            <button
              type="button"
              className="ct-sync-refresh"
              onClick={refreshAll}
              disabled={busy || loading}
            >
              <RefreshCw size={13} /> Refresh entries
            </button>
          </div>

          <fieldset className="ct-sync-form" disabled={busy || loading}>
            <label className="ct-sync-field">
              <span>Status</span>
              <select
                aria-label="Sync status"
                value={form.status}
                onChange={(event) => change("status", event.target.value)}
              >
                <option value="" disabled>
                  Select status
                </option>
                {SYNC_STATUSES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <div className="ct-sync-numbers">
              <label className="ct-sync-field">
                <span>Progress</span>
                <input
                  aria-label="Progress"
                  type="number"
                  min="0"
                  max={episodeTotal || 100000}
                  step="1"
                  value={form.progress}
                  onChange={(event) =>
                    change("progress", Math.max(0, Number(event.target.value) || 0))
                  }
                />
                <small>
                  {form.progress} / {episodeTotal || "?"}
                </small>
              </label>
              <label className="ct-sync-field">
                <span>Score</span>
                <input
                  aria-label="Score"
                  type="number"
                  min="0"
                  max="10"
                  step="0.1"
                  value={form.score}
                  onChange={(event) =>
                    change("score", Math.min(10, Math.max(0, Number(event.target.value) || 0)))
                  }
                />
                <small>
                  Max 10
                  {Math.abs(form.score - scoreRounded) > 1e-7
                    ? ` · MAL rounds to ${scoreRounded}`
                    : ""}
                </small>
              </label>
              <label className="ct-sync-field">
                <span>Rewatches</span>
                <input
                  aria-label="Rewatches"
                  type="number"
                  min="0"
                  max="10000"
                  step="1"
                  value={form.repeat}
                  onChange={(event) =>
                    change("repeat", Math.max(0, Number(event.target.value) || 0))
                  }
                />
                <small>Times rewatched</small>
              </label>
            </div>

            <label className="ct-sync-field">
              <span>Note (Optional)</span>
              <textarea
                aria-label="Note"
                maxLength={10000}
                placeholder="Add a note…"
                value={form.notes}
                onChange={(event) => change("notes", event.target.value)}
              />
            </label>
          </fieldset>

          {error && (
            <p className="ct-sync-alert" role="alert">
              <AlertCircle size={15} /> {error}
            </p>
          )}
          {message && (
            <p className="ct-sync-message" role="status">
              <Check size={15} /> {message}
            </p>
          )}
          {(results.anilist || results.mal) && (
            <div className="ct-sync-results" aria-live="polite">
              {PROVIDERS.filter((p) => results[p]).map((provider) => (
                <p key={provider} className={results[provider].startsWith("Saved") ? "ok" : "bad"}>
                  <strong>{PROVIDER_LABELS[provider]}:</strong> {results[provider]}
                </p>
              ))}
            </div>
          )}

          <button
            type="button"
            className="ct-sync-save"
            onClick={save}
            disabled={busy || loading || !form.status || !targets.length}
          >
            {busy ? "Saving…" : "Save to connected lists"}
          </button>
          <p className="ct-sync-hint">
            {targets.length
              ? `Writes to ${targets.map((p) => PROVIDER_LABELS[p]).join(" + ")}.`
              : "Connect a provider to enable saving."}{" "}
            No local copy is kept.
          </p>

          <div className="ct-sync-provider-actions">
            {PROVIDERS.map((provider) => {
              const connected = !!status.connections?.[provider];
              return (
                <button
                  type="button"
                  key={provider}
                  className={connected ? "connected" : ""}
                  onClick={() => (connected ? pull(provider) : connect(provider))}
                  disabled={busy || loading}
                  title={
                    connected
                      ? `Load your ${PROVIDER_LABELS[provider]} entry into this form`
                      : `Sign in with ${PROVIDER_LABELS[provider]}`
                  }
                >
                  {connected ? (
                    <RefreshCw size={15} />
                  ) : (
                    <LogIn size={15} />
                  )}
                  {connected
                    ? `Sync ${SHORT_LABELS[provider]}`
                    : `Login ${SHORT_LABELS[provider]}`}
                </button>
              );
            })}
          </div>

          {fallbackUrl && (
            <p className="ct-sync-fallback">
              Sign-in window blocked?{" "}
              <a href={fallbackUrl} target="_blank" rel="noopener noreferrer">
                Open it in a new tab
              </a>
              . After signing in, use <strong>Refresh entries</strong> if this
              dialog does not update by itself.
            </p>
          )}

          {missingOauth.length > 0 && (
            <details className="ct-sync-setup">
              <summary>
                Server setup needed for {missingOauth.map((p) => PROVIDER_LABELS[p]).join(" and ")}
              </summary>
              <p>
                Add the OAuth client credentials to the server environment and
                register these exact callback URLs. See SETUP.md.
              </p>
              {PROVIDERS.map((provider) => (
                <code key={provider}>
                  {SHORT_LABELS[provider]}: {status.redirectUris?.[provider] || "—"}
                </code>
              ))}
            </details>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
