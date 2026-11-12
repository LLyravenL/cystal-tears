// Visual Novels — the shelf behind the diamond stage.
// Cover art lives in public/ (served from the site root). Walkthroughs are full
// YouTube series: these games cannot run in a browser, so the long way through
// each story is watched, not played. Every playlist below was checked against
// the live YouTube playlist page, including its first video, so the embedded
// player always opens on part one with the rest of the series queued up.

export const VISUAL_NOVELS = [
  {
    id: "air",
    title: "AIR",
    jp: "エアー",
    developer: "Key",
    year: 2000,
    tagline: "A thousand years of waiting. One summer of wings.",
    synopsis:
      "Yukito, a travelling performer, arrives in a small seaside town and meets Misuzu — a girl who has never had a dream of her own. Behind her stands a thousand-year curse: a winged girl who must fly, and a sky that has never once answered. AIR is Key's quietest masterpiece, a story about promises, mothers, and the summer that changes everything.",
    routes: "Misuzu · Kano · Minagi · Summer · AIR",
    cover: "/Air-Cover.png",
    card: "/Air-Mobile.jpg",
    accent: "#38bdf8",
    walkthrough: {
      label: "Full Gameplay Walkthrough (25 parts)",
      channel: "Melody Lenheim",
      playlistId: "PL0aO_eM0bBsGa2c9FpbowvaMniKNB7Ex4",
      firstVideoId: "dietFDsCs4s",
      note: "25 parts · every route, start to finish",
    },
  },
  {
    id: "clannad",
    title: "CLANNAD",
    jp: "クラナド",
    developer: "Key",
    year: 2004,
    tagline: "The most beautiful lie of all.",
    synopsis:
      "Tomoya Okazaki has given up on life — until a girl named Nagisa Furukawa, a broken drama club, and a town full of people who refuse to let him stay numb. CLANNAD begins as a story about finding a reason to live, and becomes one of the most beloved stories ever told about family, loss, and the light at the end of the After Story.",
    routes: "Nagisa · Kyou · Kotomi · Tomoyo · Yukine · Misae · After Story",
    cover: "/Clannad-Cover.jpg",
    card: "/Clannad-Mobile.jpg",
    accent: "#fb7185",
    walkthrough: {
      label: "Clannad Walkthrough (66 parts)",
      channel: "Detailed Games",
      playlistId: "PLTuWymfbXUqAcdXQdOzhhhUXE0VwkN1Lt",
      firstVideoId: "x5CBO39EYQ0",
      note: "66 parts · the complete story, route by route",
    },
  },
  {
    id: "kanon",
    title: "Kanon",
    jp: "カノン",
    developer: "Key",
    year: 1999,
    tagline: "A promise kept across seven winters.",
    synopsis:
      "Yuuichi returns to a snowy city after seven years, carrying a promise he has forgotten. Five girls are waiting for him — each one holding a piece of the winter he left behind. Kanon is Key's first great tearjerker: a story of miracles, first love, and the girl who waits under the tree every single day.",
    routes: "Ayu · Nayuki · Kaori · Makoto · Shiori · Sayuri",
    cover: "/Kanon-Cover.jpg",
    card: "/Kanon-Mobile.jpg",
    accent: "#67e8f9",
    walkthrough: {
      label: "Full Gameplay Walkthrough (56 parts)",
      channel: "Melody Lenheim",
      playlistId: "PL0aO_eM0bBsHFiaR2uWZ9TU51P7t_kEEF",
      firstVideoId: "eQ8PWvgbkGI",
      note: "56 parts · every route, start to finish",
    },
  },
  {
    id: "little-busters",
    title: "Little Busters!",
    jp: "リトルバスターズ!",
    developer: "Key",
    year: 2007,
    tagline: "Friendship is the strongest magic of all.",
    synopsis:
      "Riki Naoe and his friends — the Little Busters — play baseball to protect their childhood secret. But when a mysterious girl named Kudryavka arrives and the final Refrain route begins, Riki must face the truth the whole team has been hiding. A story about friendship, dreams, and growing up without letting go.",
    routes: "Komari · Rin · Haruka · Kud · Kurugaya · Mio · Refrain",
    cover: "/Little Busters!-Cover.webp",
    card: "/Little Busters!-Mobile.jpg",
    accent: "#fbbf24",
    walkthrough: {
      label: "Kurugaya's Route — Full Let's Play (38 parts)",
      channel: "BlueSkullDragonVN",
      playlistId: "PLAtDOk90eBWjhykygiEpzGiGE8EYyFqp8",
      firstVideoId: "IsacuO2zcFk",
      note: "38 parts · one complete route, roughly thirty hours",
      extra: {
        label: "Little Busters! English Edition — Gameplay (PC)",
        videoId: "YInDiVIWyvk",
      },
    },
  },
  {
    id: "higurashi",
    title: "Higurashi When They Cry",
    jp: "ひぐらしのなく頃に",
    developer: "07th Expansion",
    year: 2002,
    tagline: "The curse of Hinamizawa begins again.",
    synopsis:
      "Keiichi Maebara moves to the quiet village of Hinamizawa, where every year on the night of the Watanagashi festival, one person dies and one disappears. Higurashi is a murder mystery told in question arcs and answer arcs — eight chapters that slowly reveal why the village, and the people he loves, keep breaking. Trust no one. Not even yourself.",
    routes: "Onikakushi · Watanagashi · Tatarigoroshi · Himatsubushi · Meakashi · Tsumihoroboshi · Minagoroshi · Matsuribayashi",
    cover: "/Higurashi-Cover.jpg",
    card: "/Higurashi-Cover.jpg",
    accent: "#ef4444",
    walkthrough: {
      label: "Full Series — All 8 Chapters (66 videos)",
      channel: "Wyxan",
      playlistId: "PL4kpsbL_fJySdqvSi72iXM0DuyC4FPmOg",
      firstVideoId: "LQSiXl-ISOM",
      note: "66 videos · every chapter of the main story plus the extras, on Steam with 07th-Mod",
      extra: {
        label: "Alternative full VN playthrough",
        playlistId: "PLzV7MKlvrU5B_i2ckAv3Vm8f-RZhgn48B",
      },
    },
  },
  {
    id: "corpse-party",
    title: "Corpse Party",
    jp: "コープスパーティー",
    developer: "Team GrisGris",
    year: 1995,
    tagline: "Don't let go of each other's hands.",
    synopsis:
      "A school charm ritual goes wrong, and five students wake inside Heavenly Host Elementary — a haunted school that twists time and space, where the dead never stay dead. Corpse Party is survival horror at its rawest: multiple endings, wrong answers everywhere, and a warning that echoes through every chapter. Hold on tight. The school is hungry.",
    routes: "5 chapters · 16 extra chapters · every ending",
    cover: "/Corpse-Party-Cover.jpg",
    card: "/Corpse-Party-Cover.jpg",
    accent: "#a78bfa",
    walkthrough: {
      label: "Complete Playthrough — All Chapters & Endings (20 videos)",
      channel: "Ringtail",
      playlistId: "PLvKIT7jdIiKy4eJcJI6_22tq-9wYEWkmh",
      firstVideoId: "O1whmREFZZc",
      note: "20 videos · all 5 chapters, all 16 extras, all endings, and a name-tag guide",
      extra: {
        label: "Corpse Party [PSP] Walkthrough — Good Endings",
        playlistId: "PLE3FEB29F7CE83B49",
      },
    },
  },
];

export function walkthroughEmbed(walkthrough) {
  if (!walkthrough) return "";
  if (walkthrough.firstVideoId) {
    return `https://www.youtube.com/embed/${walkthrough.firstVideoId}?list=${walkthrough.playlistId}&rel=0`;
  }
  return `https://www.youtube.com/embed/videoseries?list=${walkthrough.playlistId}`;
}

export function walkthroughUrl(walkthrough) {
  if (!walkthrough) return "";
  if (walkthrough.firstVideoId) {
    return `https://www.youtube.com/watch?v=${walkthrough.firstVideoId}&list=${walkthrough.playlistId}`;
  }
  return `https://www.youtube.com/playlist?list=${walkthrough.playlistId}`;
}

export function extraUrl(extra) {
  if (!extra) return "";
  if (extra.videoId) return `https://www.youtube.com/watch?v=${extra.videoId}`;
  return `https://www.youtube.com/playlist?list=${extra.playlistId}`;
}
