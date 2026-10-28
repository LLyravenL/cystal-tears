// Public metadata only. Never extracts frames or calls private player APIs.
const normalize = (s) =>
  String(s || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// FIXED: Automatically upgrades TVMaze http:// links to https://
const https = (s) => {
  try {
    const u = new URL(s);
    if (u.protocol === "http:") {
      u.protocol = "https:";
      return u.href;
    }
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
};

async function json(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": "CrystalTears/0.4 episode-metadata" },
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error("Episode metadata unavailable");
  return r.json();
}

export async function episodeArt(id, anilist) {
  const { Media: m } = await anilist(
    "query($id:Int){Media(id:$id,type:ANIME){id title{english romaji} seasonYear startDate{year} episodes streamingEpisodes{title thumbnail site url}}}",
    { id },
  );
  if (!m)
    return { items: [], sources: [], notice: "No episode metadata found." };
  const map = new Map(),
    used = new Set(),
    sources = [];

  for (const e of m.streamingEpisodes || []) {
    const n =
      e.title?.match(/(?:episode|ep\.?|#)\s*(\d+)/i) ||
      e.title?.match(/^(\d+)\s*[-:.]/);
    let image = https(e.thumbnail);
    if (!n) continue;
    if (used.has(image)) image = "";
    const number = Number(n[1]);
    if (number < 1 || (m.episodes && number > m.episodes) || map.has(number)) continue;
    map.set(number, {
      number,
      title: e.title,
      thumbnail: image,
      source: "AniList streaming metadata",
      url: https(e.url),
    });
    if (image) used.add(image);
  }
  
  if (map.size)
    sources.push({ name: "AniList", url: `https://anilist.co/anime/${id}` });
  
  let notice = "";
  if (!m.episodes || [...map.values()].filter(e=>e.thumbnail).length < m.episodes) {
    try {
      const names = [m.title.english, m.title.romaji].filter(Boolean),
        namesSet = new Set(names.map(normalize)),
        year = m.startDate?.year || m.seasonYear;
      let show;
      if (year)
        for (const name of [...new Set(names)].slice(0, 2)) {
          const results = await json(
            "https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(name),
          );
          show = results
            .map((x) => x.show)
            .find(
              (x) =>
                x.type === "Animation" &&
                // FIXED: Relaxed matching so it doesn't have to be 100% identical
                (namesSet.has(normalize(x.name)) || normalize(x.name).includes(normalize(name))) &&
                Number(x.premiered?.slice(0, 4)) === year,
            );
          if (show) break;
        }
      if (show) {
        const episodes = await json(
          `https://api.tvmaze.com/shows/${show.id}/episodes`,
        );
        let added = 0;
        for (const e of episodes) {
          let image = https(e.image?.medium || e.image?.original);
          if (used.has(image)) image = "";
          if (
            e.season !== 1 ||
            !Number.isInteger(e.number) ||
            e.number < 1 ||
            (m.episodes && e.number > m.episodes) ||
            map.get(e.number)?.thumbnail
          )
            continue;
          map.set(e.number, {
            number: e.number,
            title: map.get(e.number)?.title || e.name,
            thumbnail: image,
            source: "TVmaze",
            url: https(e.url),
          });
          if (image) used.add(image);
          added++;
        }
        if (added)
          sources.push({ name: "TVmaze · CC BY-SA", url: https(show.url) });
      }
    } catch {
      notice =
        "Additional episode artwork is temporarily unavailable. Available AniList images are still shown.";
    }
  }
  return {
    items: [...map.values()].sort((a, b) => a.number - b.number),
    sources,
    notice,
  };
}