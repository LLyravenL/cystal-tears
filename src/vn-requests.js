// The "request to add" channel, from the browser's side.
//
// Two things live here.
//
// The calls: ask for a novel, read the queue, clear an entry. Nothing is required for the
// page to work — if the route is missing (an older deploy, or the site served statically)
// the button reports that it couldn't send and the rest of the title page carries on.
//
// The watch: the owner only finds out that someone asked if something keeps asking the
// server. So one poller lives here for the whole site, started by App and shared by the
// sheet's bell. It polls every 45 seconds, keeps the last answer in module state, and when
// the count goes up it announces the new titles three ways: a toast (App listens for
// `ct-catalogue-notice`), a strip in the Visual Novels bar (`ct-vn-requests-fresh`), and a
// desktop notification if the owner has allowed them.
//
// Requests still arrive while the tab is in the background — browsers slow the timer down
// to about once a minute, which is fine for this.

import { useEffect, useState } from "react";

const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };
const SEEN_KEY = "ct-vn-requests-seen";
const POLL_MS = 45000;

export async function readRequests() {
  const res = await fetch("/api/vn/requests", { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`requests ${res.status}`);
  return res.json();
}

export async function askForNovel({ id, title }) {
  const res = await fetch("/api/vn/requests", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ vndbId: id, title }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `requests ${res.status}`);
  return data;
}

export async function clearRequest(id) {
  const res = await fetch(`/api/vn/requests/${encodeURIComponent(id)}/done`, { method: "POST" });
  if (!res.ok) throw new Error(`requests ${res.status}`);
  return res.json();
}

/* ---------------------------------------------------------------- the watch */

const EMPTY = { owner: false, signedIn: false, count: 0, requests: [], ready: false };

let state = EMPTY;
const listeners = new Set();
let poller = null;
let inFlight = null;

const snapshot = () => state;

export function subscribeRequests(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function rememberCount(count) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(count));
  } catch {
    /* private mode, quota: the count is only a memory aid */
  }
}

function rememberedCount() {
  try {
    const value = Number(window.localStorage.getItem(SEEN_KEY));
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

/* The owner opening the bell has seen everything in it. */
export function markRequestsSeen() {
  rememberCount(state.count);
}

function announce(next) {
  // A brand new browser has no memory of the queue: treat that as "nothing seen yet", so the
  // first poll reports what is already waiting instead of swallowing it.
  const previous = state.ready ? state.count : rememberedCount() || 0;
  rememberCount(next.count);
  if (!next.owner || next.count <= previous) return;

  const known = new Set(state.requests.map((r) => r.id));
  const fresh = next.requests.filter((r) => !known.has(r.id));
  const detail = {
    count: next.count,
    fresh: fresh.length,
    title: fresh.length === 1 ? fresh[0].title : "",
    newest: fresh[0] || null,
  };
  const text =
    fresh.length === 1
      ? `Someone asked for ${fresh[0].title}`
      : `${next.count} visual novels asked to be added`;

  try {
    window.dispatchEvent(new CustomEvent("ct-vn-requests-fresh", { detail }));
    window.dispatchEvent(new CustomEvent("ct-catalogue-notice", { detail: text }));
  } catch {
    /* an old browser without CustomEvent just misses the nudge */
  }

  if (typeof Notification === "function" && Notification.permission === "granted") {
    try {
      const note = new Notification("Crystal Tears · request to add", {
        body: text,
        tag: "ct-vn-requests",
        icon: "/site-icon.jpg",
      });
      note.onclick = () => {
        window.focus();
        note.close();
      };
    } catch {
      /* some browsers only allow notifications from a service worker */
    }
  }
}

export function refreshRequests() {
  if (inFlight) return inFlight;
  inFlight = readRequests()
    .then((data) => {
      const next = {
        owner: !!data.owner,
        signedIn: !!data.signedIn,
        count: data.count || 0,
        requests: data.requests || [],
        ready: true,
      };
      announce(next);
      state = next;
      for (const listener of listeners) listener(state);
      return state;
    })
    .catch(() => {
      // Keep the last good answer; a dropped poll is not "no requests".
      if (!state.ready) {
        state = EMPTY;
        for (const listener of listeners) listener(state);
      }
      return state;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/* Started once by App. Returns a stop function; calling it twice is harmless. */
export function startRequestWatch(interval = POLL_MS) {
  if (poller) return () => {};
  refreshRequests();
  poller = window.setInterval(refreshRequests, interval);
  const onVisible = () => {
    if (document.visibilityState === "visible") refreshRequests();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  return () => {
    window.clearInterval(poller);
    poller = null;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}

/* Desktop notifications need a click to ask for permission. */
export function requestNotificationPermission() {
  if (typeof Notification !== "function") return Promise.resolve("unsupported");
  if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
  try {
    return Notification.requestPermission();
  } catch {
    return Promise.resolve("unsupported");
  }
}

/* What a component needs: the last answer, and a way to ask again now. */
export function useRequestQueue() {
  const [queue, setQueue] = useState(snapshot());
  useEffect(() => {
    const stop = subscribeRequests(setQueue);
    refreshRequests();
    return stop;
  }, []);
  return queue;
}
