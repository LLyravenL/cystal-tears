// Keep the chosen preference, but recover from Gotaku's empty results using AniKoto.
// Do not retry network/configuration/auth failures or silently change other sources.
export async function resolveCorvette({ provider, id, episode, variant, title, request, onFallback = () => {} }) {
  const lookup = source => request(`/api/corvette/${source}/${id}/${episode}?type=${variant}&title=${encodeURIComponent(title || '')}`, { timeout: 100000 });
  const primary = await lookup(provider);
  if (provider !== 'gotaku' || !Array.isArray(primary.servers) || primary.servers.length) return { ...primary, source: provider };
  onFallback();
  const fallback = await lookup('anikoto');
  return { ...fallback, source: 'anikoto', fallback: true,
    message: fallback.servers?.length ? '' : 'Gotaku and AniKoto returned no compatible streams for this episode/audio. Try another source. Gotaku requires FlareSolverr on WhoAPI.' };
}
