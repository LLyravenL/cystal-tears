// Deterministic story affinity, not a popularity fallback. Broad format/demographic
// labels cannot make two stories relevant on their own.
const GENERIC = /^(drama|romance|comedy|adv|visual novel|male protagonist|female protagonist|single protagonist|japanese protagonist|school|high school|modern day|present day|multiple endings|multiple routes|branching plot|first person narration)$/i;
const clean = (s) => String(s || "").trim().toLowerCase();
const titleKey = (n) => clean(n.title).replace(/[^a-z0-9]/g, "");

export const isStoryTag = (name) => Boolean(clean(name) && !GENERIC.test(clean(name)));

export function storyMatch(candidate, seed) {
  const seedTags = new Set((seed.tags || []).map(clean).filter((tag) => tag && !GENERIC.test(tag)));
  const candidateTags = [...new Set((candidate.tags || []).map(clean).filter((tag) => tag && !GENERIC.test(tag)))];
  const shared = candidateTags.filter((tag) => seedTags.has(tag));
  const studio = Boolean(candidate.developerId && candidate.developerId === seed.developerId)
    || Boolean(candidate.developer && seed.developer && clean(candidate.developer) === clean(seed.developer));
  // Require two meaningful story connections, or one plus the same creator.
  if (shared.length < 2 && !(studio && shared.length)) return null;
  const union = new Set([...seedTags, ...candidateTags]).size;
  return { score: shared.length * 2 + shared.length / Math.max(1, union) * 4 + (studio ? 1 : 0), shared, seed };
}

export function rankRecommendations(candidates, seeds, { limit = Infinity } = {}) {
  seeds = [...new Map(seeds.map((seed) => [seed.id || titleKey(seed), seed])).values()];
  const ids = new Set(seeds.map((n) => n.id));
  const titles = new Set(seeds.map(titleKey));
  const unique = new Map();
  for (const candidate of candidates) {
    if (ids.has(candidate.id) || titles.has(titleKey(candidate))) continue;
    const matches = seeds.map((seed) => {
      const story = storyMatch(candidate, seed);
      const validSignals = (candidate.recommendationSignals || []).filter((signal) => signal.source === "vnclub"
        && signal.seedId === seed.id && ["readers", "content"].includes(signal.type)
        && Number.isInteger(signal.rank) && signal.rank >= 0 && signal.rank < 12);
      const byType = new Map();
      for (const signal of validSignals) {
        if (!byType.has(signal.type) || signal.rank < byType.get(signal.type).rank) byType.set(signal.type, signal);
      }
      const signals = [...byType.values()];
      // Reciprocal ranks combine content and reader evidence on comparable scales.
      const providerScore = signals.reduce((sum, signal) => sum + 12 / (signal.rank + 2), 0);
      if (!story && !providerScore) return null;
      return { seed, score: providerScore + (story?.score || 0), shared: story?.shared || [], signals };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!matches.length) continue;
    const best = matches[0];
    const fromReaders = best.signals.some((signal) => signal.type === "readers");
    const reason = best.signals.length
      ? `${fromReaders ? "Readers who liked" : "Similar to"} ${best.seed.title} · VNClub`
      : `Because you love ${best.seed.title} · ${best.shared.slice(0, 3).join(", ")}`;
    unique.set(candidate.id || titleKey(candidate), {
      ...candidate,
      affinity: best.score + matches.slice(1).reduce((sum, match) => sum + match.score * 0.25, 0),
      recommendationReason: reason,
    });
  }
  return [...unique.values()].sort((a, b) => b.affinity - a.affinity || String(a.id).localeCompare(String(b.id))).slice(0, limit);
}
