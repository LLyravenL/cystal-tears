// Handled playback sources for titles whose episodes are not available through the
// ordinary anime servers. List entries are separate, selectable videos in episode order.
export const SPECIAL = {
  // Twins Hinahima is MAL-only; the app uses its MAL id when no AniList mapping exists.
  60521: { type: "megaplay", id: 60521, note: "Jesko" },
  9391: { type: "bilibili", id: "BV11kJH6XEwj", count: 26, note: "Bilibili (fan sub)" },
  19533: { type: "list", ids: ["IWvuVVU8t5s", "0gwgXPmmFqU", "u4Ljs9caI_U"], note: "3 YouTube episodes" },
  2075: { type: "playlist", id: "PL5RvzGDGVr-tHCjje6DVG6u37Dnl6aVGe", note: "Full series on YouTube" },
  126891: { type: "youtube", id: "R_F0p6HTn_s" },
  13517: { type: "youtube", id: "PWViJ1S8J0Q" },
  116054: { type: "youtube", id: "w9D8ORrEtsE" },
  3313: { type: "playlist", id: "PLUHVcfItK_SfynG3c8H3TNr0_KykT9QNf", note: "Full series on YouTube" },
  19899: { type: "bilibili", id: "BV19s411o7Ud", groups: ["EP 1–2", "EP 3–4", "EP 5–6", "EP 7–8", "EP 9–11"] },
};

// YouTube-backed specials (single video, selectable video list, playlist). Along with
// Ferrari these get the player-box fullscreen button because their own button may not work.
export const isYouTubeSpecial = (special) =>
  !!special && ["youtube", "list", "playlist"].includes(special.type);

export function specialEpisodesSelectable(special) {
  if (!special) return true;
  return special.type === "bilibili" || special.type === "megaplay" || (special.type === "list" && Array.isArray(special.ids) && special.ids.length > 0);
}

export function specialEpisodeTotal(special, fallback = 0) {
  return special?.groups?.length || special?.count || (special?.type === "list" ? special.ids?.length : 0) || fallback;
}

// Keep stale/out-of-range history inside the available list instead of producing an
// empty iframe. Normal episode selection still passes only 1, 2, or 3 for Mumako.
export function specialYoutubeId(special, episode = 1) {
  if (special?.type !== "list" || !Array.isArray(special.ids) || !special.ids.length) return "";
  const requested = Number.isFinite(Number(episode)) ? Math.trunc(Number(episode)) : 1;
  const index = Math.min(Math.max(requested, 1), special.ids.length) - 1;
  return special.ids[index];
}

export function megaplayUrl(special, episode, variant) {
  if (special?.type !== "megaplay" || special.id !== 60521) return "";
  const number = Math.max(1, Math.floor(Number(episode) || 1));
  const language = variant === "dub" ? "dub" : "sub";
  return `https://megaplay.buzz/stream/mal/60521/${number}/${language}`;
}

export function bilibiliUrls(special, number) {
  if (special?.type !== "bilibili" || !/^BV[a-zA-Z0-9]+$/.test(special.id || "")) return null;
  const total = specialEpisodeTotal(special, 1);
  const page = Math.max(1, Math.min(total, Math.floor(Number(number) || 1)));
  return {
    embed: `https://player.bilibili.com/player.html?bvid=${special.id}&page=${page}&autoplay=0`,
    watch: `https://www.bilibili.com/video/${special.id}/?p=${page}`,
  };
}
