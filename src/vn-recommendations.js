// Weighted story affinity: tag strength and relative specificity matter, while
// format/demographic labels cannot qualify a match. No popularity filler.
const GENERIC = /^(drama|romance|comedy|adv|visual novel|male protagonist|female protagonist|single protagonist|japanese protagonist|school|high school|modern day|present day|multiple endings|multiple routes|branching plot|first person narration|japanese voice acting|voiced|unvoiced|windows|2d graphics)$/i;
const clean = value => String(value || '').trim().toLowerCase();
const titleKey = n => clean(n.title).replace(/[^a-z0-9]/g, '');
export const isStoryTag = name => Boolean(clean(name) && !GENERIC.test(clean(name)));
function profile(novel) {
  const signals = new Map((novel.tagSignals || []).map(t => [clean(t.name), Math.max(0.1, Math.min(3, t.rating || 2)) / 3]));
  return new Map((novel.tags || []).filter(isStoryTag).map(name => [clean(name), signals.get(clean(name)) || 0.67]));
}
export function storyMatch(candidate, seed, specificity = new Map()) {
  const a = profile(candidate), b = profile(seed);
  const shared = [...a.keys()].filter(tag => b.has(tag));
  const studio = Boolean(candidate.developerId && candidate.developerId === seed.developerId)
    || Boolean(candidate.developer && seed.developer && clean(candidate.developer) === clean(seed.developer));
  if (shared.length < 2 && !(studio && shared.length)) return null;
  const weight = tag => specificity.get(tag) || 1;
  const total = map => [...map].reduce((sum, [tag, strength]) => sum + strength * weight(tag), 0);
  const overlap = shared.reduce((sum, tag) => sum + Math.min(a.get(tag), b.get(tag)) * weight(tag), 0);
  const dice = 2 * overlap / Math.max(0.01, total(a) + total(b));
  const coverage = overlap / Math.max(0.01, total(b));
  shared.sort((x, y) => weight(y) * b.get(y) - weight(x) * b.get(x) || x.localeCompare(y));
  return { score: 100 * (dice * 0.75 + coverage * 0.2 + (studio ? 0.05 : 0)), shared, seed };
}
// Compare canonical IDs, legacy saved keys and localized/alternate names together.
export function novelIdentities(novel) {
  const names = [novel.title, novel.alttitle, novel.archiveTitle, ...(novel.aliases || []),
    ...(novel.titles || []).map(t => typeof t === 'string' ? t : t.title)];
  const keys = [novel.id, novel.vndbId, novel._savedKey].filter(Boolean);
  return new Set([...keys.map(String), ...names.filter(Boolean)].flatMap(value => {
    const canonical = /^v\d+$/.test(value) ? value : '';
    const name = clean(value).normalize('NFKC').replace(/[\s\-_:.,!?‘’'"〜～・（）()！：]/g, '');
    return [canonical, name && `title:${name}`].filter(Boolean);
  }));
}
export function excludeNovels(candidates, excluded) {
  const identities = new Set(excluded.flatMap(n => [...novelIdentities(n)]));
  return candidates.filter(n => ![...novelIdentities(n)].some(key => identities.has(key)));
}
export function rankRecommendations(candidates, seeds, { limit = Infinity, excluded = [] } = {}) {
  seeds = [...new Map(seeds.map(seed => [seed.vndbId || seed.id || titleKey(seed), seed])).values()];
  const corpus = [...new Map([...candidates, ...seeds].map(n => [n.id || titleKey(n), n])).values()];
  const counts = new Map();
  for (const novel of corpus) for (const tag of profile(novel).keys()) counts.set(tag, (counts.get(tag) || 0) + 1);
  const specificity = new Map([...counts].map(([tag, count]) => [tag, 1 + Math.log((corpus.length + 1) / (count + 1))]));
  // Build a collection-wide taste profile: recurring, strong, specific themes matter
  // more than a single broad genre. Popularity is deliberately not a ranking signal.
  const taste = new Map();
  for (const seed of seeds) for (const [tag, strength] of profile(seed)) {
    taste.set(tag, (taste.get(tag) || 0) + strength / Math.max(1, seeds.length));
  }
  const tasteTotal = [...taste].reduce((sum, [tag, strength]) => sum + strength * (specificity.get(tag) || 1), 0);
  const unique = new Map();
  for (const candidate of excludeNovels(candidates, [...seeds, ...excluded])) {
    const matches = seeds.map(seed => storyMatch(candidate, seed, specificity)).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!matches.length) continue;
    const best = matches[0];
    const overlap = [...profile(candidate)].reduce((sum, [tag, strength]) =>
      sum + Math.min(strength, taste.get(tag) || 0) * (specificity.get(tag) || 1), 0);
    const consistency = matches.slice(1).reduce((sum, match) => sum + match.score, 0) / Math.max(1, seeds.length - 1);
    const affinity = best.score + consistency * 0.15 + 12 * overlap / Math.max(0.01, tasteTotal);
    unique.set(candidate.vndbId || candidate.id || titleKey(candidate), { ...candidate, affinity,
      recommendationReason: `Because you love ${matches.slice(0, 2).map(m => m.seed.title).join(' and ')} · ${best.shared.slice(0, 3).join(', ')}`,
    });
  }
  return [...unique.values()].sort((a, b) => b.affinity - a.affinity || String(a.id).localeCompare(String(b.id))).slice(0, limit);
}
