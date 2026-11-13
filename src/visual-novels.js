// Visual Novels — the six prints on the table.
// Cover art lives in public/ (served from the site root). The walkthroughs are
// User-selected walkthroughs. Playlist-only entries open at the start of the list;
// runtime and edition are not inferred from the original game catalogue.

export const VISUAL_NOVELS = [
  {
    id: "air",
    soundtrack: { videoId: "Zmkm70Bk-YE", name: "Natsukage" },
    title: "AIR",
    developer: "Key",
    year: 2000,
    cover: "/vn-air-2k.jpg",
    card: "/vn-air-2k.jpg",
    tint: "#7cc9dd",
    playlistId: "",
    firstVideoId: "qfR9BuVRcwA",
  },
  {
    id: "clannad",
    soundtrack: { videoId: "UNs0NYEggTk", name: "Nagisa" },
    title: "CLANNAD",
    developer: "Key",
    year: 2004,
    cover: "/vn-clannad-2k.jpg",
    card: "/vn-clannad-2k.jpg",
    tint: "#e2a9a9",
    playlistId: "PLgnytL3WtfyfU_U9q7PhmNvRimvwJd-tB",
    firstVideoId: "",
  },
  {
    id: "kanon",
    soundtrack: { videoId: "E7ZQYYSTQlQ", name: "Yume no Ato" },
    title: "Kanon",
    developer: "Key",
    year: 1999,
    cover: "/vn-kanon-2k.jpg",
    card: "/vn-kanon-2k.jpg",
    tint: "#9fc9e8",
    playlistId: "PLgnytL3WtfyfMNJ6UxQBpQbpT9tYfVBfa",
    firstVideoId: "",
  },
  {
    id: "hourglass-of-summer",
    soundtrack: { videoId: "PVEyov_w4vM", name: "Hourglass of Summer" },
    title: "Hourglass of Summer",
    archiveTitle: "Natsuiro no Sunadokei",
    developer: "Princess Soft",
    year: 2002,
    cover: "/vn-hourglass.svg",
    card: "/vn-hourglass.svg",
    tint: "#e5c88f",
    firstVideoId: "sa-bNRlXH1M",
    playlistId: "",
  },
  {
    id: "higurashi",
    soundtrack: { videoId: "h2SK27kE77U", name: "Higurashi · Game soundtrack" },
    title: "Higurashi When They Cry",
    archiveTitle: "Higurashi no Naku Koro ni",
    developer: "07th Expansion",
    year: 2002,
    cover: "/vn-higurashi-2k.jpg",
    card: "/vn-higurashi-2k.jpg",
    tint: "#d39c96",
    playlistId: "",
    firstVideoId: "Fl31W5EkXqs",
  },
  {
    id: "corpse-party",
    soundtrack: { videoId: "L3DNiFlqW-o", name: "Chapter 1 · PSP soundtrack" },
    title: "Corpse Party",
    developer: "Team GrisGris",
    year: 2010,
    edition: "PSP · Blood Covered: Repeated Fear",
    cover: "/vn-corpse-party-2k.jpg",
    card: "/vn-corpse-party-2k.jpg",
    tint: "#a9a3d1",
    playlistId: "",
    firstVideoId: "xpG2VhgTYpg",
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

// Retained for saved entries, but no longer one of the six home prints.
export const EXTRA_WALKTHROUGHS = [{ id: "little-busters", title: "Little Busters!", developer: "Key", year: 2007,
  cover: "/vn-little-busters-2k.jpg", playlistId: "PLDhu-FAjc0t437h9yLFZMXP4Dvt5TcRjm", firstVideoId: "" }];

export function walkthroughEmbed(novel) {
  const path = novel.firstVideoId || "videoseries";
  const params = new URLSearchParams({ rel: "0", autoplay: "1", enablejsapi: "1" });
  if (novel.playlistId) params.set("list", novel.playlistId);
  return `https://www.youtube-nocookie.com/embed/${path}?${params}`;
}

export function walkthroughUrl(novel) {
  return novel.firstVideoId ? `https://www.youtube.com/watch?v=${novel.firstVideoId}` : `https://www.youtube.com/playlist?list=${novel.playlistId}`;
}
