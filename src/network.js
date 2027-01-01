import { xhrRequest } from "./xhr.js";

// The API server runs on Render's free tier, which spins the instance down when
// idle; booting back up takes about a minute. There are deliberately no
// keep-alive pings — the server sleeps until someone actually needs it. Calls
// through the site proxy can't wake it, because the proxy gives up long before
// the boot finishes. wakeBackend() instead calls the server direct from the
// browser and waits for it to answer (the entrance gate's Retry button uses
// it), and GET requests retry across a wake-up window instead of failing at
// once. Writes are never retried automatically.
export const BACKEND_ORIGIN = (
  (import.meta.env && import.meta.env.VITE_REALTIME_URL) || "https://cystal-tears-1.onrender.com"
).replace(/\/+$/, "");

const WAKE_RETRY_DELAYS = [3000, 8000, 15000, 25000];
const WAKE_RETRY_STATUSES = new Set([502, 503, 504]);
const wakeSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isWakeRetry = (method, attempt) => method === "GET" && attempt < WAKE_RETRY_DELAYS.length;

// Call the server directly (no proxy in between) and wait until it answers its
// health route — i.e. until a cold start has finished. Resolves true when the
// server is awake, false after about 90 seconds. Each attempt itself nudges
// the boot along, so a sleeping server starts waking on the first call.
export async function wakeBackend() {
  const url = `${BACKEND_ORIGIN}/api/health`;
  const deadline = Date.now() + 90000;
  for (;;) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return true;
    } catch (e) {
      // Still booting, or the answer is not readable cross-origin — either way
      // the request reached the server and keeps the wake-up moving.
    }
    if (Date.now() >= deadline) return false;
    await wakeSleep(4000);
  }
}

/**
 * JSON request to this app's own /api routes, sent through the XMLHttpRequest wrapper.
 * Resolves with the parsed body. Rejects with an Error (status, code) for failed responses.
 * A SITE_LOCKED response triggers the same entrance-expired event as apiFetch.
 * GETs retry a few times on proxy/network failures so a waking server can answer.
 */
export function apiJson(url, options) {
  const method = (((options && options.method) || "GET") + "").toUpperCase();
  const attempt = (n) =>
    xhrRequest(url, options).then(
      (res) => {
        if (WAKE_RETRY_STATUSES.has(res.status) && isWakeRetry(method, n)) {
          return wakeSleep(WAKE_RETRY_DELAYS[n]).then(() => attempt(n + 1));
        }
        const d = res.data || {};
        if (res.status === 401 && d.code === "SITE_LOCKED")
          window.dispatchEvent(new Event("ct-access-expired"));
        if (!res.ok) {
          const error = Error(d.error || `Request failed (${res.status}).`);
          error.status = res.status;
          error.code = d.code;
          throw error;
        }
        if (res.data === undefined) throw Error("The server response was not valid JSON.");
        return d;
      },
      (error) => {
        if (isWakeRetry(method, n)) return wakeSleep(WAKE_RETRY_DELAYS[n]).then(() => attempt(n + 1));
        throw error;
      },
    );
  return attempt(0);
}

export async function apiFetch(url, options) {
  const method = (((options && options.method) || "GET") + "").toUpperCase();
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(url, options);
    } catch (error) {
      if (isWakeRetry(method, attempt)) {
        await wakeSleep(WAKE_RETRY_DELAYS[attempt]);
        continue;
      }
      throw error;
    }
    if (WAKE_RETRY_STATUSES.has(r.status) && isWakeRetry(method, attempt)) {
      await wakeSleep(WAKE_RETRY_DELAYS[attempt]);
      continue;
    }
    if (r.status === 401) {
      const d = await r
        .clone()
        .json()
        .catch(() => ({}));
      if (d.code === "SITE_LOCKED")
        window.dispatchEvent(new Event("ct-access-expired"));
    }
    return r;
  }
}
export async function roomTicket() {
  const r = await apiFetch("/api/access", { cache: "no-store" });
  if (!r.ok) throw Error("The room server is waking up or unavailable. Wait a moment and retry.");
  const a = await r.json();
  if (!a.allowed) {
    // Re-open the site-password gate instead of leaving the room page silently stuck.
    window.dispatchEvent(new Event("ct-access-expired"));
    throw Error("Enter the site password first.");
  }
  const response = await apiFetch("/api/rooms/ticket", {
    method: "POST",
    headers: { "X-CSRF-Token": a.csrf },
  });
  const d = await response.json();
  if (!response.ok)
    throw Error(d.error || "Could not open the room connection.");
  return d.ticket;
}
