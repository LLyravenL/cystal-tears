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
import { serializeTree } from "./visual-novels/save-sync.js";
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

// Which engines this build can actually run, and the page that runs them. A title whose engine is
// not here is shown but cannot be played, and says so rather than failing on click.
const RUNTIMES = {
  rlvm: "/vn/rlvm/index.html",
};

const ENGINE_NAMES = {
  rlvm: "RealLive (Key's Kanon, Air, Clannad, Little Busters, Planetarian)",
};

function Player({ game, unlocked, onExit }) {
  const frame = useRef(null);
  const [status, setStatus] = useState("starting");
  const [detail, setDetail] = useState("");
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState("");
  const [saveNote, setSaveNote] = useState("");

  // The engine keeps its own saves in its own filesystem and cannot encrypt or upload them — the
  // vault passphrase lives here and never crosses into the iframe. So the engine reports its save
  // files upward and this page does the sealing. "engine" is an ordinary save slot: the same
  // encrypted blob the manual slots use, just written by the game rather than by a button.
  const ENGINE_SLOT = "engine";

  useEffect(() => {
    let stopped = false;
    const onMessage = (event) => {
      const data = event.data || {};
      if (data.source !== "ct-rlvm-runtime") return;
      if (data.type === "status") { setStatus("loading"); setDetail(data.text || ""); }
      if (data.type === "booting") { setStatus("booting"); setDetail("reading the first files…"); }
      if (data.type === "running") { setStatus("running"); setDetail(""); }
      if (data.type === "stats") setStats(data);
      if (data.type === "exited") { setStatus("exited"); setDetail("The game quit."); }
      if (data.type === "error") { setStatus("error"); setFailed(data.message || "Unknown error."); }
      if (data.type === "saves" && !stopped) uploadSaves(data.files || []);
    };
    window.addEventListener("message", onMessage);
    return () => { stopped = true; window.removeEventListener("message", onMessage); };
  }, [game.id, unlocked]);

  async function uploadSaves(files) {
    if (!unlocked) {
      setSaveNote("Your vault is locked, so these saves stayed on this device.");
      return;
    }
    if (!files.length) return;
    // The payload comes from an iframe, and it is about to be written into a real filesystem on
    // another device. Re-validating it here means a broken or hostile runtime cannot smuggle a
    // `../../` path into someone else's save directory, whatever the engine reported.
    const tree = serializeTree(files);
    if (tree.rejected.length) {
      setSaveNote(`Skipped ${tree.rejected.length} save file(s) with an unsafe path.`);
    }
    if (!tree.files.length) return;
    try {
      await VnCloud.putSave(game.id, ENGINE_SLOT, tree);
      setSaveNote(`Progress backed up — ${tree.files.length} file(s).`);
    } catch (error) {
      // The one worth naming out loud: a save set past the server's 512 KB blob limit will keep
      // failing every tick, and "backup failed" with no reason is not an answer.
      setSaveNote(error.status === 413
        ? "Progress is too large to back up (over 512 KB). It is safe on this device."
        : `Could not back up progress: ${error.message || "unknown error"}`);
    }
  }

  // The runtime waits for an explicit boot so it can be shown in a known state first, and so the
  // cloud saves can ride along. They have to arrive before the engine starts — rlvm reads its save
  // list at startup and will not see a save written later.
  const start = async () => {
    let saves = [];
    if (unlocked) {
      try {
        const stored = await VnCloud.getSave(game.id, ENGINE_SLOT);
        saves = stored && Array.isArray(stored.files) ? stored.files : [];
      } catch {
        saves = [];  // a save from another vault key, or a damaged one: play without it
      }
    }
    frame.current?.contentWindow?.postMessage({ source: "ct-vn-host", type: "boot", saves }, "*");
  };

  // Ask the engine for a final backup before tearing the frame down — the next 5-second tick
  // would never come, and a `beforeunload` inside the iframe is not something to rely on.
  const stop = () => {
    frame.current?.contentWindow?.postMessage({ source: "ct-vn-host", type: "sync" }, "*");
    setTimeout(onExit, 250);
  };

  useEffect(() => {
    const id = setTimeout(start, 400);
    return () => clearTimeout(id);
  }, [game.id]);

  return (
    <div className="vn-player">
      <iframe
        ref={frame}
        className="vn-canvas"
        src={`/vn/rlvm/index.html?game=${encodeURIComponent(game.id)}`}
        title={`${game.title} — playing`}
        allow="autoplay; fullscreen; gamepad"
      />
      {status !== "running" && (
        <div className={`vn-player-overlay ${status === "error" ? "error" : ""}`}>
          <strong>{status === "error" ? "The game stopped" : status === "exited" ? "Finished" : "Loading"}</strong>
          <p>{failed || detail || "…"}</p>
          {status === "error" && <button type="button" className="soft-button" onClick={start}>Try again</button>}
        </div>
      )}
      <div className="vn-player-bar">
        <button type="button" className="soft-button" onClick={stop}>Stop</button>
        {stats && (
          <span className="muted">
            {/* The two numbers that matter on a small device: what was downloaded this session, and
                what is being held in memory right now. Evictions are normal — it means the budget
                is working, not that something broke. */}
            downloaded {megabytes(stats.fetched)} · holding {megabytes(stats.bytes)} of {megabytes(stats.budget)}
            {stats.evictions > 0 && ` · ${stats.evictions} released and reread`}
          </span>
        )}
        {saveNote && <span className="muted vn-save-note">{saveNote}</span>}
      </div>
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
  const [playing, setPlaying] = useState(false);
  const [manifest, setManifest] = useState(null);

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

  // The shelf entry names the game; the manifest is what says which files exist and how big they
  // are. Reading it is cheap (one small JSON document) and it is the same document the runtime
  // stages from, so the size shown here is the size the engine will actually work with.
  const open = async (game) => {
    setPicked(game);
    setPlaying(false);
    setManifest(null);
    try {
      setManifest(await VnCloud.manifest(game.id));
    } catch (e) {
      setError(`${game.title}: ${e.message}`);
    }
  };

  const files = manifest?.files || picked?.files || [];
  const totalBytes = useMemo(
    () => files.reduce((sum, file) => sum + (file.size || 0), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manifest, picked],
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
          <button type="button" className="soft-button" onClick={() => { setPlaying(false); setPicked(null); }}>Back to the shelf</button>
          <h3>{picked.title}</h3>
          <p className="muted">{ENGINE_NAMES[picked.engine] || picked.engine} · {(picked.files || []).length} files{totalBytes ? ` · ${megabytes(totalBytes)} on the server` : ""}</p>

          {playing ? (
            <Player game={picked} unlocked={unlocked} onExit={() => setPlaying(false)} />
          ) : (
            <>
              <p className="vn-note">
                Nothing is downloaded until the game asks for it. A file is fetched the first time
                the engine opens it and released again once the memory budget is full, so a
                multi-gigabyte game stays inside a few hundred MB on a phone — the engine measures
                about 10 MB for a title screen and 40 MB for a prologue.
              </p>
              <div className="vn-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={!RUNTIMES[picked.engine]}
                  title={RUNTIMES[picked.engine] ? "" : "No runtime is built for this engine yet"}
                  onClick={() => setPlaying(true)}
                >
                  <Play size={15} /> {RUNTIMES[picked.engine] ? "Play" : "Runtime not built yet"}
                </button>
              </div>
            </>
          )}
          <SaveSlots game={picked} unlocked={unlocked} onChanged={refreshMeta} />
        </section>
      ) : (
        <section className="vn-shelf">
          {!games.length && !error && (
            <p className="muted">
              Nothing on the shelf yet. Add a title with{" "}
              <code>npm run vn:add-game -- /path/to/KINETICDATA --id kanon --title "Kanon" --engine rlvm</code>{" "}
              — it uploads the files, writes the manifest and lists the game here. See{" "}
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
