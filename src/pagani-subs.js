// Ani.pm exposes availability per episode and audio language. Never interpret an
// unavailable catalogue, missing episode, or malformed response as proof that a
// hard-sub version does not exist.
export async function paganiHardsub(anime, episode, lang, { fetchImpl = fetch, signal } = {}) {
  try {
    const response = await fetchImpl(`https://ani.pm/api/partner/v1/series/${encodeURIComponent(anime)}`, { signal });
    if (!response.ok) return true;
    const data = await response.json();
    const row = data?.data?.episodeList?.find((item) => Number(item.number) === Number(episode));
    const available = row?.available;
    const hard = lang === "dub" ? "dubHard" : "subHard";
    const soft = lang === "dub" ? "dub" : "sub";
    return !(available?.[hard] === false && available?.[soft] === true);
  } catch {
    return true;
  }
}
