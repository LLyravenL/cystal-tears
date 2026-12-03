import { HOURGLASS_SOUNDTRACK } from "./vn-hourglass-soundtrack.js";
import { AIR_ROUTES, AIR_TOTAL_SECONDS } from "./air-walkthrough.js";
// Visual Novels — the six prints on the table.
// Cover art lives in public/ (served from the site root). The walkthroughs are
// User-selected walkthroughs. Playlist-only entries open at the start of the list;
// runtime and edition are not inferred from the original game catalogue.

export const VISUAL_NOVELS = [
  {
    id: "air",
    logo: "/featured/logos/101.webp",
    aliases: ["エアー"],
    title: "AIR",
    developer: "Key",
    year: 2000,
    cover: "/vn-air-2k.jpg",
    card: "/vn-air-2k.jpg",
    tint: "#7cc9dd",
    playlistId: AIR_ROUTES[0].playlistId,
    firstVideoId: AIR_ROUTES[0].parts[0].videoId,
    walkthroughRoutes: AIR_ROUTES,
    walkthroughSeconds: AIR_TOTAL_SECONDS,
  },
  {
    id: "clannad",
    logo: "/vn/logos/clannad.webp",
    aliases: ["クラナド"],
    title: "CLANNAD",
    developer: "Key",
    year: 2004,
    cover: "/vn-clannad-2k.jpg",
    card: "/vn-clannad-2k.jpg",
    tint: "#e2a9a9",
    playlistId: "PL7xO0C2OoVxsQ7VjJirfmsAWBXkYfwoNh",
    firstVideoId: "9OU4UhuNUA8",
  },
  {
    id: "kanon",
    logo: "/vn/logos/kanon.webp",
    aliases: ["カノン"],
    title: "Kanon",
    developer: "Key",
    year: 1999,
    cover: "/vn-kanon-2k.jpg",
    card: "/vn-kanon-2k.jpg",
    tint: "#9fc9e8",
    playlistId: "PLgnytL3WtfyfMNJ6UxQBpQbpT9tYfVBfa",
    firstVideoId: "zx9h5hZyjt4",
  },
  {
    id: "hourglass-of-summer",
    logo: "/vn/logos/hourglass-of-summer.webp",
    aliases: ["Natsu-iro no Sunadokei", "夏色の砂時計"],
    title: "Hourglass of Summer",
    archiveTitle: "Natsuiro no Sunadokei",
    developer: "Princess Soft",
    year: 2002,
    cover: "/vn-hourglass.jpg",
    card: "/vn-hourglass.jpg",
    tint: "#e5c88f",
    firstVideoId: "sa-bNRlXH1M",
    playlistId: "PL7qRFNN9zl_68LTnD-GOmF8DFrK7EQjS2",
    // Verified against the creator's complete seven-video playlist, 2026-11-18.
    // https://www.youtube.com/playlist?list=PL7qRFNN9zl_68LTnD-GOmF8DFrK7EQjS2
    walkthroughParts: [
      { videoId: "sa-bNRlXH1M", title: "Hourglass of Summer (1)", duration: "4:26:46" },
      { videoId: "ERjBPcOOu64", title: "Hourglass of Summer (2)", duration: "4:22:03" },
      { videoId: "cagcrusJ4zU", title: "Hourglass of Summer (3)", duration: "3:00:35" },
      { videoId: "nU0Kyt_YOSE", title: "Hourglass of Summer (4)", duration: "3:15:05" },
      { videoId: "omKjc9q6l5M", title: "Hourglass of Summer (5)", duration: "2:00:18" },
      { videoId: "8Mu84sr4PYs", title: "Hourglass of Summer (6)", duration: "2:31:47" },
      { videoId: "tNkM1sQh9RE", title: "Hourglass of Summer (7)", duration: "3:03:59" },
    ],
  },
  {
    id: "higurashi",
    logo: "/vn/logos/higurashi.webp",
    aliases: ["When They Cry - Higurashi", "ひぐらしのなく頃に"],
    title: "Higurashi When They Cry",
    archiveTitle: "Higurashi no Naku Koro ni",
    developer: "07th Expansion",
    year: 2002,
    cover: "/vn-higurashi-2k.jpg",
    card: "/vn-higurashi-2k.jpg",
    tint: "#d39c96",
    playlistId: "PLOxBDkucq83n_EfBEXF4vCD6DdX-wocH-",
    firstVideoId: "ESyo1VOCIJ8",
  },
  {
    id: "corpse-party",
    logo: "/vn/logos/corpse-party.webp",
    aliases: ["Corpse Party Blood covered", "Corpse Party BloodCovered: ...Repeated Fear", "コープスパーティー ブラッドカバー"],
    title: "Corpse Party",
    developer: "Team GrisGris",
    year: 2010,
    edition: "PSP · Blood Covered: Repeated Fear",
    cover: "/vn-corpse-party-2k.jpg",
    card: "/vn-corpse-party-2k.jpg",
    tint: "#a9a3d1",
    playlistId: "",
    firstVideoId: "xpG2VhgTYpg",
    // Verified from https://www.youtube.com/watch?v=xpG2VhgTYpg on 2026-11-18.
    walkthroughSeconds: 10 * 3600 + 21 * 60 + 39,
  },
];

export const SHORT_TITLES = {
  air: "AIR",
  clannad: "CLANNAD",
  kanon: "Kanon",
  "hourglass-of-summer": "Hourglass of Summer",
  higurashi: "Higurashi",
  "corpse-party": "Corpse Party",
};

// Additional walkthroughs available through the archive without changing the six home prints.
export const EXTRA_WALKTHROUGHS = [{ id: "little-busters", title: "Little Busters!", developer: "Key", year: 2007,
  cover: "/vn-little-busters-2k.jpg", playlistId: "PLDhu-FAjc0t437h9yLFZMXP4Dvt5TcRjm", firstVideoId: "4iaplz-w0U8" },
  // Wordmark cropped from the original Narcissu title screen:
  // https://github.com/YuanlinLi/Project-Narcissu/blob/main/title_off_2.png
  { id: "narcissu", vndbId: "v10", logo: "/vn/logos/narcissu.webp", title: "narcissu", aliases: ["ナルキッソス"], developer: "Stage-nana", year: 2005,
    cover: "/api/vndb/img?u=https%3A%2F%2Ft.vndb.org%2Fcv%2F13%2F93313.jpg", firstVideoId: "DejEb0dVYkE",
    // Verified against the user-selected upload, 2026-11-29.
    walkthroughSeconds: 3 * 3600 + 8 * 60 + 47 }];

// Total the actual uploaded parts, not the VN's estimated gameplay length.
// Incomplete/malformed part metadata must not produce a misleading partial total.
export function walkthroughDuration(novel) {
  if (!novel) return null;
  if (novel.walkthroughParts?.length) {
    let total = 0;
    for (const part of novel.walkthroughParts) {
      if (!/^\d+:([0-5]\d):([0-5]\d)$/.test(part.duration || "")) return null;
      total += part.duration.split(":").reduce((seconds, value) => seconds * 60 + Number(value), 0);
    }
    return total > 0 ? total : null;
  }
  return Number.isSafeInteger(novel.walkthroughSeconds) && novel.walkthroughSeconds > 0 ? novel.walkthroughSeconds : null;
}

// Format verified uploaded runtime consistently in the player and shared room.
export function formatWalkthroughDuration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function walkthroughEmbed(novel) {
  const path = novel.firstVideoId || "videoseries";
  const params = new URLSearchParams({ rel: "0", autoplay: "1", enablejsapi: "1" });
  if (novel.playlistId) params.set("list", novel.playlistId);
  if (Number.isSafeInteger(novel.startSeconds) && novel.startSeconds > 0) params.set("start", String(novel.startSeconds));
  return `https://www.youtube-nocookie.com/embed/${path}?${params}`;
}

export function walkthroughUrl(novel) {
  return novel.firstVideoId ? `https://www.youtube.com/watch?v=${novel.firstVideoId}` : `https://www.youtube.com/playlist?list=${novel.playlistId}`;
}

const titleKey = title => String(title || "").toLowerCase().replace(/[\s\-_:!.,~…・]/g, "");
// Exact title/alias matching only: never attach a walkthrough to a sequel or remake
// merely because it contains a familiar name.
export function walkthroughFor(novel) {
  const names = [novel?.title, novel?.alttitle, ...(novel?.aliases || []), ...(novel?.titles || []).map(t => t.title)].filter(Boolean).map(titleKey);
  const catalogueId = novel?.vndbId || (/^v\d+$/.test(novel?.id || "") ? novel.id : "");
  const entries = [...VISUAL_NOVELS, ...EXTRA_WALKTHROUGHS];
  const identified = catalogueId && entries.find(entry => entry.vndbId === catalogueId);
  if (identified) return identified;
  return entries.find(entry => {
    // An explicit VNDB identity takes precedence over names for specifically mapped works.
    if (entry.vndbId && catalogueId) return entry.vndbId === catalogueId;
    return [entry.title, entry.archiveTitle, ...(entry.aliases || [])].filter(Boolean).some(name => names.includes(titleKey(name)));
  }) || null;
}

// User-selected soundtracks. YouTube URLs use the isolated VN iframe transport,
// never HTMLAudioElement or audio extraction.
export const VN_SOUNDTRACK_REFERENCES = {
  air: "https://youtu.be/X9diLclWJVg",
  kanon: "https://youtu.be/HrD-Ue318v0",
  "little-busters": "https://youtu.be/UppbLQI562s",
  clannad: "https://youtu.be/uSp52w0y3Xg",
  higurashi: "https://youtu.be/xtVg3QlNZuE",
  "corpse-party": "https://youtu.be/XOzJ56yihVQ",
  narcissu: "https://youtu.be/zaRRIhLAcy4",
};

export function soundtrackFor(novel) {
  const id = walkthroughFor(novel)?.id;
  return novel?.soundtrackUrl || (id === "hourglass-of-summer" ? HOURGLASS_SOUNDTRACK : VN_SOUNDTRACK_REFERENCES[id]) || null;
}
