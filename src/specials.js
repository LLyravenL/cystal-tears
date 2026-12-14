// Handled playback sources for titles whose episodes are not available through the
// ordinary anime servers. List entries are separate, selectable videos in episode order.
export const SPECIAL = {
  // Twins Hinahima is MAL-only; the app uses its MAL id when no AniList mapping exists.
  60521: { type: "megaplay", id: 60521, note: "Jesko" },
  9391: { type: "bilibili", id: "BV11kJH6XEwj", count: 26, note: "Lamborghini (fan sub)" },
  19533: { type: "list", ids: ["IWvuVVU8t5s", "0gwgXPmmFqU", "u4Ljs9caI_U"], note: "3 YouTube episodes" },
  // The existing John Doe playlist, verified by episode title and number (51 videos).
  // Keep explicit IDs: playlist ordering can change or a video may become unavailable.
  2075: {
    type: "list", titleBannerCovers: true, roomEpisodes: true, manualStart: true,
    ids: [
      "8bzH2st5ilA", "xssaQr-rqhw", "D8-H-qPPNs8", "PV6EIVTd-uk", "WoAFVsc8q2M",
      "6CXE3lKXTbk", "5L_tfUYvFtQ", "UG2u2DZaLzM", "gj_wKulDZww", "6fHFZfcgF_U",
      "EARsaIVS1jA", "hFpF2sDOsxU", "zbmZ3jW_Dm0", "0Pzww5M5Hpw", "SH5f-r3gUpI",
      "S2q4bmCmB8c", "Dl4N5MibVNU", "yyl5KCzKsGw", "kZDZNb5xqys", "T9sMd8J-02w",
      "bKvhBM4Uesk", "mG6scR9Pd_I", "bj85hIHYmfc", "gtCV-Bk4qS0", "wj4VODE2Z_w",
      "Xu7tQHgTvNI", "2_1NjzFk6S4", "HPovwXPSfS8", "ciFhCTooagw", "OOJAYksooQw",
      "dtv5NYkX13c", "eqpY-VgB1Mg", "2eG0goRbjQ4", "xB6JWy5xyik", "aWpCSQea9pE",
      "sdNMzZoOa5c", "3cf_Ickz-Mw", "VqPBGTAmnJY", "j_Q1AKal_FA", "AMYcWOfmfXs",
      "W_TQiitwv48", "TyDvm36TJfU", "ZK7izgZHGaM", "b016m_0CLeY", "7q62OS16Mwk",
      "o_jybETH5jA", "5N6LKvTawwY", "oE4sjEmJhTw", "TDRZo2ZweUE", "XboV6HuDIi0",
      "UYy2Nmy3U8E",
    ],
    note: "YouTube (English subtitles)",
    warnings: { 47: "Flashing lights at 03:07 and 03:17 may trigger seizures." },
  },
  126891: { type: "youtube", id: "R_F0p6HTn_s" },
  13517: { type: "youtube", id: "PWViJ1S8J0Q" },
  116054: { type: "youtube", id: "w9D8ORrEtsE" },
  3313: { type: "playlist", id: "PLUHVcfItK_SfynG3c8H3TNr0_KykT9QNf", note: "Full series on YouTube" },
  19899: { type: "bilibili", id: "BV19s411o7Ud", groups: ["EP 1–2", "EP 3–4", "EP 5–6", "EP 7–8", "EP 9–11"] },
  // Hourglass of Summer is on ani.pm but its player refuses the title, so it plays from the only
  // complete upload of it: AcOrNBo1's eight parts on YouTube, two episodes of four parts each.
  // Parts are ordered as that channel numbered them, and every part is named so the player can say
  // which one is playing. Episode 2 is a separate press, never a continuation.
  622: {
    type: "list",
    parts: true,
    // Progress bars are fed by the part player itself, not by a frame we can listen to.
    progress: "parts",
    titleBannerCovers: true,
    episodes: [
      { number: 1, title: "The Truth Buried in Sand", ids: ["TxFeMySt0N8", "XabhF0dIm7E", "sm543LiMfVY", "OQP5q0WvjXs"] },
      { number: 2, title: "In a Single Second of Eternity", ids: ["2NDVLQ4EGfI", "H3UQVZNW1NI", "R7khqrrcMfw", "rWtzMPXmLoo"] },
    ],
  },
};

// YouTube-backed specials (single video, selectable video list, playlist). Along with
// Ferrari these get the player-box fullscreen button because their own button may not work.
export const isYouTubeSpecial = (special) =>
  !!special && ["youtube", "list", "playlist"].includes(special.type);

// A list of videos we can drive is such a selection: each video is an episode, and the room syncs it.
export function specialEpisodesSelectable(special) {
  if (!special) return true;
  if (special.parts) return (special.episodes?.length || 0) > 1;
  return special.type === "bilibili" || special.type === "megaplay" || (special.type === "list" && Array.isArray(special.ids) && special.ids.length > 0);
}

export function specialEpisodeTotal(special, fallback = 0) {
  if (special?.parts) return special.episodes?.length || 0;
  return special?.groups?.length || special?.count || (special?.type === "list" ? special.ids?.length : 0) || fallback;
}

// A part-based list is one episode split into several videos that play in order, so an episode number
// has to be resolved to the first of its parts. Out-of-range numbers stay inside the title.
export function specialEpisodeIndex(special, episode = 1) {
  if (!special?.parts || !special.episodes?.length) return 0;
  const wanted = Math.trunc(Number(episode)) || 1;
  const found = special.episodes.findIndex((entry) => Number(entry.number) === wanted);
  return found >= 0 ? found : Math.min(Math.max(wanted, 1), special.episodes.length) - 1;
}

export function specialEpisodeParts(special, episode = 1) {
  if (special?.parts) return special.episodes?.[specialEpisodeIndex(special, episode)]?.ids || [];
  // A plain video list is one video per episode: the part player plays it as a single part, which is
  // what lets a room sync it the same way it syncs a two-episode title.
  if (special?.type === "list" && Array.isArray(special.ids) && special.ids.length) {
    return [specialYoutubeId(special, episode)];
  }
  return [];
}

// A list only becomes a part player when the room or the page mounts it as one; parts stay the marker
// for episodes made of several videos.
export function specialIsPartPlayer(special) {
  return !!special?.parts || (special?.type === "list" && Array.isArray(special.ids) && special.ids.length > 0);
}

export function specialEpisodeName(special, episode = 1) {
  if (!special?.parts) return "";
  return special.episodes?.[specialEpisodeIndex(special, episode)]?.title || "";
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

export function specialEpisodeWarning(special, episode) {
  return special?.warnings?.[Number(episode)] || "";
}
