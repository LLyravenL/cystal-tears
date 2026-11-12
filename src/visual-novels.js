// Visual Novels — the shelf behind the diamond stage.
// Cover art lives in public/ (served from the site root). The walkthroughs are
// full YouTube series: a visual novel cannot run in a browser, so the long way
// through each story is watched, not played. Every playlist was checked against
// its live YouTube page so the embedded player opens on part one with the rest
// of the series queued up.

export const VISUAL_NOVELS = [
  {
    id: "air",
    title: "AIR",
    developer: "Key",
    year: 2000,
    cover: "/Air-Cover.png",
    card: "/Air-Mobile.jpg",
    tint: "#7cc9dd",
    playlistId: "PL0aO_eM0bBsGa2c9FpbowvaMniKNB7Ex4",
    firstVideoId: "dietFDsCs4s",
  },
  {
    id: "clannad",
    title: "CLANNAD",
    developer: "Key",
    year: 2004,
    cover: "/Clannad-Cover.jpg",
    card: "/Clannad-Mobile.jpg",
    tint: "#e2a9a9",
    playlistId: "PLTuWymfbXUqAcdXQdOzhhhUXE0VwkN1Lt",
    firstVideoId: "x5CBO39EYQ0",
  },
  {
    id: "kanon",
    title: "Kanon",
    developer: "Key",
    year: 1999,
    cover: "/Kanon-Cover.jpg",
    card: "/Kanon-Mobile.jpg",
    tint: "#9fc9e8",
    playlistId: "PL0aO_eM0bBsHFiaR2uWZ9TU51P7t_kEEF",
    firstVideoId: "eQ8PWvgbkGI",
  },
  {
    id: "little-busters",
    title: "Little Busters!",
    developer: "Key",
    year: 2007,
    cover: "/Little Busters!-Cover.webp",
    card: "/Little Busters!-Mobile.jpg",
    tint: "#e5c88f",
    playlistId: "PLAtDOk90eBWjhykygiEpzGiGE8EYyFqp8",
    firstVideoId: "IsacuO2zcFk",
  },
  {
    id: "higurashi",
    title: "Higurashi When They Cry",
    developer: "07th Expansion",
    year: 2002,
    cover: "/Higurashi-Cover.jpg",
    card: "/Higurashi-Cover.jpg",
    tint: "#d39c96",
    playlistId: "PL4kpsbL_fJySdqvSi72iXM0DuyC4FPmOg",
    firstVideoId: "LQSiXl-ISOM",
  },
  {
    id: "corpse-party",
    title: "Corpse Party",
    developer: "Team GrisGris",
    year: 1995,
    cover: "/Corpse-Party-Cover.jpg",
    card: "/Corpse-Party-Cover.jpg",
    tint: "#a9a3d1",
    playlistId: "PLvKIT7jdIiKy4eJcJI6_22tq-9wYEWkmh",
    firstVideoId: "O1whmREFZZc",
  },
];

export const SHORT_TITLES = {
  air: "AIR",
  clannad: "CLANNAD",
  kanon: "Kanon",
  "little-busters": "Little Busters!",
  higurashi: "Higurashi",
  "corpse-party": "Corpse Party",
};

export function walkthroughEmbed(novel) {
  return `https://www.youtube.com/embed/${novel.firstVideoId}?list=${novel.playlistId}&rel=0&modestbranding=1`;
}

export function walkthroughUrl(novel) {
  return `https://www.youtube.com/watch?v=${novel.firstVideoId}&list=${novel.playlistId}`;
}
