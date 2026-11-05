import { apiJson } from "./network.js";
import { xhrRequest } from "./xhr.js";

// Canonical statuses used by the sync modal. The server maps these to MAL's
// watching/completed/on_hold/dropped/plan_to_watch plus is_rewatching.
export const SYNC_STATUSES = [
  ["CURRENT", "Watching"],
  ["COMPLETED", "Completed"],
  ["PAUSED", "Paused"],
  ["PLANNING", "Plan to watch"],
  ["DROPPED", "Dropped"],
  ["REPEATING", "Rewatching"],
];
export const PROVIDER_LABELS = {
  anilist: "AniList",
  mal: "MyAnimeList",
};
export const EMPTY_FORM = {
  status: "",
  progress: 0,
  score: 0,
  repeat: 0,
  notes: "",
};

async function json(url, options = {}) {
  // Same-origin XHR, like the rest of the catalogue calls. It also works in the
  // old Android WebViews this app supports, where fetch can be unreliable.
  const response = await xhrRequest(url, {
    ...options,
    withCredentials: true,
    headers: { "Cache-Control": "no-cache", ...(options.headers || {}) },
  });
  const data = response.data || {};
  if (response.status === 401 && data.code === "SITE_LOCKED")
    window.dispatchEvent(new Event("ct-access-expired"));
  if (!response.ok) {
    const error = Error(data.error || `Request failed (${response.status}).`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  if (response.data === undefined)
    throw Error("The server response was not valid JSON.");
  return data;
}

export function syncStatus() {
  return json("/api/sync/status");
}

export function readEntry(provider, id) {
  return json(`/api/sync/entry/${provider}/${encodeURIComponent(id)}`);
}

export function saveEntry({ provider, id, form, expectedUpdatedAt, csrf }) {
  return json(`/api/sync/entry/${provider}/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf,
    },
    body: JSON.stringify({
      confirmed: true,
      form,
      expectedUpdatedAt: expectedUpdatedAt ?? null,
    }),
  });
}

export function disconnectProvider(provider, csrf) {
  return json(`/api/sync/disconnect/${provider}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf,
    },
    body: "{}",
  });
}

// Some titles arrive with only a MAL id. Resolve the AniList id through the
// public catalogue query when the bundled id map has no entry for them.
export async function resolveAniListId(malId) {
  const id = Number(malId);
  if (!Number.isInteger(id) || id < 1) return null;
  const result = await apiJson("/api/anilist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query:
        "query($idMal:Int){Media(idMal:$idMal,type:ANIME){id idMal episodes isAdult}}",
      variables: { idMal: id },
    }),
    timeout: 20000,
  });
  const media = result.data?.Media;
  if (!media || media.isAdult || !Number.isInteger(media.id)) return null;
  return {
    id: media.id,
    episodes:
      Number.isFinite(Number(media.episodes)) && Number(media.episodes) > 0
        ? Number(media.episodes)
        : null,
  };
}

export function connectUrl(provider) {
  return provider === "mal"
    ? "/api/auth/mal/login?popup=1"
    : "/api/auth/login?popup=1";
}

export function formFromEntry(entry) {
  if (!entry) return { ...EMPTY_FORM };
  const number = (value) =>
    Number.isFinite(Number(value)) ? Number(value) : 0;
  return {
    status: entry.status || "",
    progress: Math.max(0, Math.trunc(number(entry.progress))),
    score: Math.max(0, Math.min(10, number(entry.score))),
    repeat: Math.max(0, Math.trunc(number(entry.repeat))),
    notes: typeof entry.notes === "string" ? entry.notes : "",
  };
}
