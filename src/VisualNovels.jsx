import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X, ChevronLeft, ChevronRight, Search, Sparkles, Play, Smartphone, Loader2, Bell, Check,
} from "lucide-react";
import { VISUAL_NOVELS } from "./visual-novels.js";
import { searchNovels } from "./vndb.js";
import {
  claimRequests,
  clearRequest,
  markRequestsSeen,
  refreshRequests,
  requestNotificationPermission,
  useRequestQueue,
} from "./vn-requests.js";
import NovelTitle from "./NovelTitle.jsx";
import "./visual-novels.css";

// Visual Novels — a contact sheet on a light table.
//
// Six prints laid on a glowing surface, each at its own angle, each with a white print
// border and a red grease-pencil number. Pointing at a print straightens it and rings it in
// pencil; pulling one opens it into a title page.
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

const SLOTS = PRINTS.length;
const PULL_MS = 700;

export default function VisualNovels({ onClose, onWatchTogether }) {
  const [screen, setScreen] = useState("sheet"); // sheet | pulling | title
  const [items, setItems] = useState(VISUAL_NOVELS);
  const [origin, setOrigin] = useState("library"); // library | archive
  const [hot, setHot] = useState(0);
  const [heldNovel, setHeldNovel] = useState(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchState, setSearchState] = useState("idle"); // idle | reading | found | empty | failed
  const [found, setFound] = useState(0);
  const bell = useRequestQueue();
  const [bellOpen, setBellOpen] = useState(false);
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

  const showing = items[hot] || items[0];
  const prints = useMemo(() => items.slice(0, SLOTS), [items]);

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
  const remember = (vn, replace = false) => {
    try {
      const base = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
      const next = { ...base, vn };
      if (!next.ctNav) next.ctNav = { view: "visual-novels" };
      const already = window.history.state?.vn === vn;
      if (replace || already) window.history.replaceState(next, "");
      else window.history.pushState(next, "");
    } catch {
      /* a WebView that refuses history still navigates: the screen state below carries it */
    }
  };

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
    if (window.history.state?.vn === "title") setScreen("title");

    const onPop = (e) => {
      window.clearTimeout(timer.current);
      const next = e.state?.vn;
      if (next === "sheet") setScreen("sheet");
      else if (next === "title") setScreen("title");
      else closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setHeldNovel(novel);
    setScreen("pulling");
    remember("title");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setScreen("title"), PULL_MS);
  }, [screen]);

  const step = useCallback((d) => {
    setHot((i) => (i + d + prints.length) % prints.length);
  }, [prints.length]);

  /* ---------------------------------------------------------------- the archive */

  const runSearch = useCallback((text) => {
    const controller = new AbortController();
    setSearchState("reading");
    searchNovels(text, { signal: controller.signal, limit: 24 })
      .then((results) => {
        setFound(results.length);
        if (results.length) {
          setItems(results);
          setOrigin("archive");
          setSearchState("found");
        } else {
          setItems(VISUAL_NOVELS);
          setOrigin("library");
          setSearchState("empty");
        }
        setHot(0);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setItems(VISUAL_NOVELS);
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
      setItems(VISUAL_NOVELS);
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
    setHeldNovel(novel);
    setScreen("title");
    remember("title");
  }, []);

  /* ---------------------------------------------------------------- keys */

  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target instanceof HTMLInputElement;

      if (e.key === "Escape") {
        if (screen !== "sheet") toSheet();
        else if (searchOpen) {
          setSearchOpen(false);
          setQuery("");
        } else leave();
        return;
      }
      if (typing) return;

      if (screen === "sheet" && e.key === "ArrowRight") step(1);
      else if (screen === "sheet" && e.key === "ArrowLeft") step(-1);
      else if (screen === "sheet" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        pull(showing);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave, toSheet, screen, step, pull, showing, searchOpen]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const eyebrow =
    searchState === "reading"
      ? "Reading the archive…"
      : searchState === "failed"
        ? "Archive unreachable · showing the six"
        : searchState === "empty"
          ? "Nothing matched · showing the six"
          : origin === "archive"
            ? `Archive · ${Math.min(found, SLOTS)} of ${found}`
            : "Contact sheet · 06 prints";

  return (
    <div className="vn-room" role="region" aria-label="Visual Novels">
      <div className="vn-table" aria-hidden="true" />
      <div className="vn-glow" aria-hidden="true" />

      <div className="vn-rotate" role="status">
        <span className="vn-rotate-icon"><Smartphone size={30} /></span>
        <strong>Turn your phone sideways</strong>
        <p>The Visual Novels table is laid out for landscape.</p>
      </div>

      {screen === "sheet" && (
        <header className="vn-bar">
          <button type="button" className="vn-round" onClick={leave} aria-label="Back to Crystal Tears">
            <X size={18} />
          </button>
          <div className="vn-brand">
            <img src="/site-icon.jpg" alt="" />
            <span>Crystal<span>Tears</span></span>
            <i aria-hidden="true" />
            <em>Visual Novels</em>
          </div>

          <div className="vn-bar-right">
            <div className={`vn-bell${bellOpen ? " is-open" : ""}`}>
              <button
                type="button"
                className={`vn-round vn-bell-btn${arrival ? " is-fresh" : ""}${
                  bell.owner && bell.count ? " has-count" : ""
                }`}
                onClick={openBell}
                aria-label={`Requests to add${bell.count ? ` (${bell.count})` : ""}`}
                aria-expanded={bellOpen}
                title="Requests to add"
              >
                <Bell size={17} />
                {bell.count > 0 && <i className="vn-bell-dot">{bell.count}</i>}
              </button>

              {bellOpen && (
                <div className="vn-bell-panel">
                  <div className="vn-bell-head">
                    <span>Requests to add</span>
                    <button type="button" onClick={() => setBellOpen(false)} aria-label="Close requests">
                      <X size={12} />
                    </button>
                  </div>

                  {!bell.owner ? (
                    /* Why the queue is shut, in the owner's own words, so a quiet bell explains
                       itself instead of looking broken. No titles are shown either way. */
                    <div className="vn-bell-why">
                      <p>
                        {bell.you
                          ? `This browser is signed in as ${bell.you}, and the request queue belongs to the site’s curator.`
                          : "This browser is not signed in with AniList, so the site cannot tell that it is the curator’s."}
                      </p>
                      {bell.you || bell.signedIn ? (
                        <p className="vn-bell-why-sub">
                          Requests reach the bell for <b>Leloill1</b> — sign in with that account, or set
                          OWNER_ANILIST_NAME on the server to the account you use.
                        </p>
                      ) : (
                        <p className="vn-bell-why-sub">
                          Sign in with AniList as <b>Leloill1</b> and the queue opens here.
                        </p>
                      )}
                      {canClaim && (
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
                            {claim.state === "sending" ? "…" : "Use this device"}
                          </button>
                        </form>
                      )}
                      {claim.note && <p className="vn-bell-why-sub is-bad">{claim.note}</p>}
                    </div>
                  ) : bell.requests.length === 0 ? (
                    <p className="vn-bell-empty">
                      Nothing asked for yet. Requests show up here the moment someone asks.
                    </p>
                  ) : (
                    <ul className="vn-bell-list">
                      {bell.requests.map((r) => (
                        <li key={r.id}>
                          <span className="vn-bell-title">{r.title}</span>
                          <span className="vn-bell-meta">
                            {r.vndbId}
                            {r.from ? ` · ${r.from}` : ""} · {new Date(r.at).toLocaleDateString()}
                          </span>
                          <button type="button" onClick={() => clearOne(r.id)} aria-label={`Clear ${r.title}`}>
                            <Check size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {bell.owner && (
                    <div className="vn-bell-foot">
                      {alerts === "granted" ? (
                        <span className="vn-bell-state">Alerts on while the site is open</span>
                      ) : alerts === "unsupported" ? (
                        <span className="vn-bell-state">This browser can’t show alerts</span>
                      ) : (
                        <button type="button" className="vn-bell-alert" onClick={allowAlerts}>
                          <Bell size={11} />
                          {alerts === "denied" ? "Alerts blocked in the browser" : "Alert me outside the tab"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {arrival && bell.owner && (
              <button type="button" className="vn-arrival" onClick={openBell}>
                <Bell size={12} />
                <b>{arrival.fresh === 1 ? arrival.title : `${arrival.count} novels`}</b>
                <span>asked to be added</span>
              </button>
            )}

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
                className="vn-search-btn"
                onClick={() => {
                  if (searchOpen) {
                    setSearchOpen(false);
                    setQuery("");
                  } else setSearchOpen(true);
                }}
                aria-label={searchOpen ? "Close search" : "Search visual novels"}
                aria-expanded={searchOpen}
              >
                <Search size={15} />
              </button>
            </div>

            <button type="button" className="vn-round" onClick={() => step(-1)} aria-label="Previous print">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="vn-round" onClick={() => step(1)} aria-label="Next print">
              <ChevronRight size={18} />
            </button>
          </div>
        </header>
      )}

      {/* ------------------------------------------------------------ the table */}
      {screen === "sheet" && (
        <div className="vn-sheet">
          <div className="vn-lede">
            <span className="vn-tag">
              {searchState === "reading"
                ? <Loader2 className="tp-spin" size={11} />
                : searchOpen ? <Search size={11} /> : <Sparkles size={11} />}
              {eyebrow}
            </span>
            <h1>Visual<br />Novels</h1>
            <p className="vn-lede-note">
              {origin === "archive"
                  ? "Pulled from the archive. Every cover here is all-ages or suggestive — nothing explicit reaches the table."
                  : "Six stories, printed to the table. Point at a frame to read it; pull one to open it."}
            </p>
            <div className="vn-lede-pick" key={showing?.id}>
              <span className="vn-lede-num">{String(hot + 1).padStart(2, "0")}</span>
              <div className="vn-lede-titles">
                <strong>{showing?.title || "—"}</strong>
                <small>{showing?.developer || "Archive"} · {showing?.year || "—"}</small>
              </div>
              <button
                type="button"
                className="vn-play"
                onClick={() => pull(showing)}
                aria-label={`Open ${showing?.title || "this novel"}`}
              >
                <Play size={13} fill="currentColor" />
              </button>
            </div>
          </div>

          <div className="vn-prints">
            {prints.map((n, i) => (
              <button
                key={`${n.id}-${i}`}
                type="button"
                className={`vn-print${i === hot ? " is-hot" : ""}`}
                style={{
                  "--x": `${PRINTS[i].x}%`,
                  "--y": `${PRINTS[i].y}%`,
                  "--h": `${PRINTS[i].h}vh`,
                  "--r": `${PRINTS[i].r}deg`,
                  "--cover": `url("${n.cover}")`,
                }}
                onMouseEnter={() => setHot(i)}
                onFocus={() => setHot(i)}
                onClick={() => pull(n)}
                aria-label={`Open ${n.title}`}
              >
                <span className="vn-print-img" aria-hidden="true" />
                <span className="vn-print-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="vn-print-name" aria-hidden="true">{n.title}</span>
                <svg className="vn-pencil" viewBox="0 0 100 132" preserveAspectRatio="none" aria-hidden="true">
                  <ellipse cx="50" cy="66" rx="47" ry="64" pathLength="1" />
                </svg>
              </button>
            ))}
          </div>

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
          <div className="vn-pull-art" style={{ "--cover": `url("${heldNovel.cover}")` }} />
          <div className="vn-pull-flash" />
        </div>
      )}

      {/* ------------------------------------------------------------ titlevnpage */}
      {screen === "title" && heldNovel && (
        <NovelTitle
          novel={heldNovel}
          index={hot + 1}
          total={prints.length}
          onBack={toSheet}
          onPick={openNovel}
          onWatchTogether={onWatchTogether}
          onRequested={refreshRequests}
        />
      )}
    </div>
  );
}
