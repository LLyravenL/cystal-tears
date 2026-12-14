// ani.pm's own default is `hardsub=0`, and its catalogue says per episode which versions exist. The
// old rule asked for burned-in subtitles whenever it could not prove they were missing, which is the
// wrong way round: a title whose episodes report no hard version was asked for one anyway, and the
// player answered with silence instead of falling back. Asking only when a hard version is known to
// exist keeps every other title on the path a plain player on ani.pm takes.
export async function paganiHardsub(anime, episode, lang, { fetchImpl = fetch, signal } = {}) {
  try {
    const response = await fetchImpl(`https://ani.pm/api/partner/v1/series/${encodeURIComponent(anime)}`, { signal });
    if (!response.ok) return false;
    const data = await response.json();
    const list = data?.data?.episodeList;
    if (!Array.isArray(list) || !list.length) return false;
    const row = list.find((item) => Number(item.number) === Number(episode));
    const available = row?.available;
    if (!available || typeof available !== "object") return false;
    return (lang === "dub" ? available.dubHard : available.subHard) === true;
  } catch {
    return false;
  }
}
