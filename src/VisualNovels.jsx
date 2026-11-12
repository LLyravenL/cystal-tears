// The visual-novel shelf: games and saves kept on the server, streamed to the device instead of
// downloaded onto it.
//
// The page is deliberately honest about what "cloud" does and does not buy. It shows which backend
// is behind the store and whether that backend survives a restart, it shows how much of a game has
// actually been pulled down, and it says plainly that an engine which loads a whole game into
// memory still needs that memory on the device.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cloud, CloudOff, HardDrive, KeyRound, Play, RefreshCw, Trash2 } from "lucide-react";
import VnCloud from "./visual-novels/cloud-store.js";
import "./visual-novels/vn.css";

const megabytes = (bytes) => {
  const value = Number(bytes || 0) / (1024 * 1024);
  return value >= 1024 ? `${(value / 1024).toFixed(2)} GB` : `${value.toFixed(value < 10 ? 2 : 0)} MB`;
};

function VaultGate({ onUnlock }) {
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState("");
  const valid = VnCloud.validVault(phrase);

  return (
    <form
      className="vn-vault glass"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return setError("Use at least 8 characters. The phrase is what ties your devices together.");
        VnCloud.setVaultKey(phrase.trim());
        setError("");
        onUnlock(phrase.trim());
      }}
    >
      <KeyRound size={18} />
      <div>
        <strong>Your vault key</strong>
        <p className="muted">
          Saves and settings are encrypted on this device with this phrase before they leave it. The
          same phrase on your tablet opens the same saves — the server only ever holds blobs it
          cannot read.
        </p>
      </div>
      <input
        type="password"
        value={phrase}
        onChange={(event) => setPhrase(event.target.value)}
        placeholder="at least 8 characters"
        autoComplete="off"
      />
      <button type="submit" className="primary" disabled={!valid}>Unlock</button>
      {error && <p className="vn-error">{error}</p>}
    </form>
  );
}

function StoragePanel({ info, usage, onRefresh }) {
  if (!info) return null;
  const durable = info.durable !== false;
  const Icon = durable ? Cloud : CloudOff;
  return (
    <section className="vn-storage glass">
      <span className={`vn-storage-icon ${durable ? "ok" : "warn"}`}><Icon size={18} /></span>
      <div>
        <strong>{durable ? "Cloud store connected" : "Temporary store"}</strong>
        <p className="muted">{info.note}</p>
        <p className="vn-storage-facts">
          <span><HardDrive size={12} /> {info.label}</span>
          <span>quota {megabytes(info.quotaBytes)}</span>
          {usage && <span>this browser is using {megabytes(usage.usage)} of {megabytes(usage.quota)}</span>}
        </p>
      </div>
      <button type="button" className="soft-button" onClick={onRefresh} aria-label="Re-read storage"><RefreshCw size={15} /></button>
    </section>
  );
}

function SaveSlots({ game, unlocked, onChanged }) {
  const [slots, setSlots] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!unlocked) return setSlots([]);
    try {
      setError("");
      setSlots(await VnCloud.listSaves(game.id));
    } catch (e) {
      setError(e.message);
    }
  }, [game.id, unlocked]);

  useEffect(() => { refresh(); }, [refresh]);

  const write = async () => {
    setBusy("write");
    try {
      // A placeholder save. A real one comes from the engine's own save file; the shape is the
      // engine's business, the transport is the same either way.
      await VnCloud.putSave(game.id, `slot-${String(slots.length + 1).padStart(2, "0")}`, {
        game: game.id, line: 0, at: new Date().toISOString(),
      });
      await refresh();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const remove = async (slot) => {
    setBusy(slot);
    try {
      await VnCloud.forgetSave(game.id, slot);
      await refresh();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="vn-saves">
      <div className="vn-saves-head">
        <strong>Saves in the cloud</strong>
        {unlocked && <button type="button" className="soft-button" onClick={write} disabled={busy === "write"}>New save</button>}
      </div>
      {!unlocked && <p className="muted">Unlock your vault to keep saves here.</p>}
      {error && <p className="vn-error">{error}</p>}
      {unlocked && !slots.length && !error && <p className="muted">No saves yet.</p>}
      <ul>
        {slots.map((entry) => (
          <li key={entry.slot}>
            <span className="vn-slot">{entry.slot}</span>
            <span className="muted">{megabytes(entry.bytes).replace(" MB", " KB")} · {new Date(entry.updated).toLocaleString()}</span>
            <button type="button" aria-label={`Delete ${entry.slot}`} disabled={busy === entry.slot} onClick={() => remove(entry.slot)}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function VisualNovels() {
  const [info, setInfo] = useState(null);
  const [usage, setUsage] = useState(null);
  const [games, setGames] = useState([]);
  const [error, setError] = useState("");
  const [unlocked, setUnlocked] = useState(() => VnCloud.validVault(VnCloud.vaultKey));
  const [picked, setPicked] = useState(null);
  const [pulled, setPulled] = useState(0);
  const sourceRef = useRef(null);

  const refreshMeta = useCallback(async () => {
    try {
      setError("");
      const [store, shelf, estimate] = await Promise.all([
        VnCloud.storage(),
        VnCloud.catalog().catch(() => []),
        VnCloud.estimateDeviceUsage(),
      ]);
      setInfo(store);
      setGames(shelf);
      setUsage(estimate);
    } catch (e) {
      setError(e.message || "The visual-novel store did not answer.");
    }
  }, []);

  useEffect(() => { refreshMeta(); }, [refreshMeta]);

  const open = async (game) => {
    setPicked(game);
    setPulled(0);
    const source = VnCloud.fileSource(game.id, { onProgress: ({ fetchedBytes }) => setPulled(fetchedBytes) });
    sourceRef.current = source;
    try {
      await source.list();
    } catch (e) {
      setError(`${game.title}: ${e.message}`);
    }
  };

  const totalBytes = useMemo(
    () => (picked?.files || []).reduce((sum, file) => sum + (file.size || 0), 0),
    [picked],
  );

  return (
    <div className="vn-page">
      <header className="vn-head">
        <h2>Visual novels</h2>
        <p className="muted">
          Games live on the server and stream down a slice at a time, so a phone with no room to
          spare can still play. Saves live there too, encrypted before they leave the device.
        </p>
      </header>

      {error && <div className="vn-banner">{error}</div>}
      <StoragePanel info={info} usage={usage} onRefresh={refreshMeta} />
      {!unlocked && <VaultGate onUnlock={() => { setUnlocked(true); refreshMeta(); }} />}

      {picked ? (
        <section className="vn-game glass">
          <button type="button" className="soft-button" onClick={() => setPicked(null)}>Back to the shelf</button>
          <h3>{picked.title}</h3>
          <p className="muted">{picked.engine} · {(picked.files || []).length} files</p>
          <div className="vn-progress">
            <div className="vn-progress-bar">
              <span style={{ width: totalBytes ? `${Math.min(100, (pulled / totalBytes) * 100)}%` : "0%" }} />
            </div>
            <p className="muted">
              Pulled to this device: {megabytes(pulled)}
              {totalBytes ? ` of ${megabytes(totalBytes)}` : ""} — the rest stays on the server.
            </p>
          </div>
          <p className="vn-note">
            An engine that reads its files lazily keeps this number small for the whole game. One
            that loads everything into memory (rlvm, Ren'Py) still needs that memory here, however
            the bytes arrived.
          </p>
          <div className="vn-actions">
            <button type="button" className="primary" disabled={!picked.runtime} title={picked.runtime ? "" : "No runtime is mounted for this engine yet"}>
              <Play size={15} /> {picked.runtime ? "Play" : "Runtime not mounted"}
            </button>
          </div>
          <SaveSlots game={picked} unlocked={unlocked} onChanged={refreshMeta} />
        </section>
      ) : (
        <section className="vn-shelf">
          {!games.length && !error && (
            <p className="muted">
              Nothing on the shelf yet. Add a title to <code>catalog.json</code> in the store — see
              <code>VISUAL-NOVELS.md</code>.
            </p>
          )}
          <div className="vn-grid">
            {games.map((game) => (
              <button key={game.id} type="button" className="vn-card glass" onClick={() => open(game)}>
                <strong>{game.title}</strong>
                <span className="muted">{game.engine}</span>
                {game.language && <span className="vn-tag">{game.language}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
