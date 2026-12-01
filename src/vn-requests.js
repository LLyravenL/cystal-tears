// The "request to add" channel, from the browser's side.
//
// Two things live here.
//
// The calls: ask for a novel, read the queue, clear an entry. Nothing is required for the
// page to work — if the route is missing (an older deploy, or the site served statically)
// the button reports that it couldn't send and the rest of the title page carries on.
//
// The watch: the list only updates for anyone if something keeps asking the server. So one
// poller lives here for the whole site, started by App and shared by the sheet's bell. It polls every 45 seconds, keeps the last answer in module state, and when
// the count goes up it announces the new titles three ways: a toast (App listens for
// `ct-catalogue-notice`), a strip in the Visual Novels bar (`ct-vn-requests-fresh`), and a
// desktop notification if the owner has allowed them.
//
// Requests still arrive while the tab is in the background — browsers slow the timer down
// to about once a minute, which is fine for this.

import { useEffect, useState } from "react";

const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };
const KEY_STORE = "ct-vn-owner";
const EMPTY_HEADERS = { Accept: "application/json" };

// An owner key, when this device has one, is what lets the queue open without an AniList
// login. It is a bearer token for the request list and nothing else.
export function ownerKey() {
  try {
    return window.localStorage.getItem(KEY_STORE) || "";
  } catch {
    return "";
  }
}

function withKey(headers = EMPTY_HEADERS) {
  const key = ownerKey();
  return key ? { ...headers, "X-VN-Owner": key } : headers;
}
const SEEN_KEY = "ct-vn-requests-seen";
const POLL_MS = 45000;

export async function readRequests() {
  const res = await fetch("/api/vn/requests", { headers: withKey() });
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
  if (!res.ok) {
    const error = new Error(data?.error || `requests ${res.status}`);
    error.code = data?.code;
    throw error;
  }
  rememberRequested(id);
  return data;
}

export async function clearRequest(id) {
  const res = await fetch(`/api/vn/requests/${encodeURIComponent(id)}/done`, {
    method: "POST",
    headers: withKey(),
  });
  if (!res.ok) throw new Error(`requests ${res.status}`);
  return res.json();
}

/* ---------------------------------------------------------------- the watch */

const EMPTY = {
  owner: false,
  signedIn: false,
  you: null,
  via: null,
  limit: 5,
  used: 0,
  left: 5,
  full: false,
  opensOn: "",
  count: 0,
  requests: [],
  requestedIds: [],
  ready: false,
};

let state = EMPTY;
const listeners = new Set();
let poller = null;
let inFlight = null;
let requestRevision = 0;
const confirmedPending = new Set();

const snapshot = () => state;

// Publish successful submissions immediately, including if the title was closed
// while the POST was in flight. A fresh server read later remains authoritative.
function rememberRequested(id) {
  if (!/^v\d+$/.test(id || "")) return;
  confirmedPending.add(id);
  requestRevision++;
  state = { ...state, requestedIds: [...new Set([...state.requestedIds, id])] };
  for (const listener of listeners) listener(state);
}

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
  if (next.count <= previous) return;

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
      : `${next.count} visual novels are waiting to be added`;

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
  const startedRevision = requestRevision;
  let followUp = false;
  inFlight = readRequests()
    .then((data) => {
      const ids = Array.isArray(data.requestedIds) ? data.requestedIds : [
        ...(Array.isArray(data.requests) ? data.requests.map((entry) => entry?.vndbId) : []),
        ...(Array.isArray(data.mine) ? data.mine : []),
      ];
      // A poll started before a successful POST can return an older queue.
      // Keep confirmed IDs until another poll started after that POST completes.
      followUp = startedRevision !== requestRevision;
      if (!followUp) confirmedPending.clear();
      const requestedIds = [...new Set([...ids, ...confirmedPending].filter((id) => typeof id === "string" && /^v\d+$/.test(id)))];
      const next = {
        owner: !!data.owner,
        signedIn: !!data.signedIn,
        you: data.you || null,
        via: data.via || null,
        limit: Number.isFinite(data.limit) ? data.limit : 5,
        used: Number.isFinite(data.used) ? data.used : 0,
        left: Number.isFinite(data.left) ? data.left : Math.max(0, 5 - (data.used || 0)),
        full: data.full === true,
        opensOn: typeof data.opensOn === "string" ? data.opensOn : "",
        count: data.count || 0,
        requests: Array.isArray(data.requests) ? data.requests : [],
        requestedIds,
        ready: true,
      };
      announce(next);
      state = next;
      for (const listener of listeners) listener(state);
      return state;
    })
    .catch(() => {
      // Keep the last good answer; a dropped poll is not "no requests".
      if (!state.ready && !confirmedPending.size) {
        state = EMPTY;
        for (const listener of listeners) listener(state);
      }
      return state;
    })
    .finally(() => {
      inFlight = null;
      if (followUp) refreshRequests();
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

/* Claim this device with the site password, so the queue opens without an AniList login. */
export async function claimRequests(password) {
  // The route is CSRF-checked like the rest of the site's writes, so ask for a fresh token first.
  const { csrf } = await fetch("/api/access").then((r) => r.json());
  const res = await fetch("/api/vn/requests/key", {
    method: "POST",
    headers: { ...JSON_HEADERS, "X-CSRF-Token": csrf || "" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `requests ${res.status}`);
  try {
    window.localStorage.setItem(KEY_STORE, data.key);
  } catch {
    /* no storage: the key lasts for this page only */
  }
  state = EMPTY;
  return refreshRequests();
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
