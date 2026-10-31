import { xhrRequest } from "./xhr.js";

/**
 * JSON request to this app's own /api routes, sent through the XMLHttpRequest wrapper.
 * Resolves with the parsed body. Rejects with an Error (status, code) for failed responses.
 * A SITE_LOCKED response triggers the same entrance-expired event as apiFetch.
 */
export function apiJson(url, options) {
  return xhrRequest(url, options).then(function (res) {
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
  });
}

export async function apiFetch(url, options) {
  const r = await fetch(url, options);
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
