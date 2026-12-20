import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { apiJson } from './network.js';
import { sproutListFingerprint } from './sprout.js';

const fixed = value => Number.isFinite(value) ? value.toFixed(1) : '—';

function AnalysisList({ title, hint, rows, showDifference, onOpen }) {
  return <section className="for-you-analysis-list">
    <div className="for-you-analysis-list-heading"><h3>{title}</h3><p>{hint}</p></div>
    {showDifference && <span className="xmas-fy-orn xmas-fy-surprise" aria-hidden="true" />}
    {rows.length ? <>
      <div className={`for-you-analysis-table ${showDifference ? 'with-difference' : ''}`} role="table" aria-label={title}>
        <div className="for-you-analysis-row for-you-analysis-labels" role="row">
          <span role="columnheader">Title</span><span role="columnheader">You</span><span role="columnheader">Predicted</span>{showDifference && <span role="columnheader">Diff</span>}
        </div>
        {rows.map((row, i) => {
          const difference = row.score === null ? null : row.score - row.predicted;
          return <div className="for-you-analysis-row" role="row" key={`${row.id}-${i}`}>
            <span className="analysis-title-cell" role="cell"><button type="button" className="analysis-title" onClick={() => onOpen(row)}><span>{String(i + 1).padStart(2, '0')}</span>{row.title}</button></span>
            <span role="cell">{row.score ?? '—'}</span><span role="cell" className="analysis-predicted">{fixed(row.predicted)}</span>
            {showDifference && <span role="cell" className="analysis-difference">{difference === null ? '—' : `${difference > 0 ? '+' : ''}${fixed(difference)}`}</span>}
          </div>;
        })}
      </div>
    </> : <p className="stats-empty">No rated titles are available for this analysis yet.</p>}
  </section>;
}

export default function ForYouAnalytics({ user, entries, onWatch }) {
  const username = user?.sourceName || user?.name || '';
  const provider = user?.provider;
  const fingerprint = useMemo(() => sproutListFingerprint(entries, {}), [entries]);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setResult(null); setError(''); setLoading(true);
    apiJson('/api/sprout-analytics', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, provider }), timeout: 34000,
    }).then(data => { if (!cancelled) setResult(data); })
      .catch(() => { if (!cancelled) setError('Your For You analytics are unavailable right now. Please try again.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [username, provider, fingerprint, retry]);
  const open = row => {
    const media = (entries || []).find(entry => Number(entry?.media?.idMal) === row.id)?.media;
    onWatch?.({ ...media, id: row.id, idMal: row.id, idAniList: provider === 'anilist' ? media?.id : undefined, title: media?.title || { english: row.title } });
  };
  return <section className="for-you-analytics" aria-label="For You analytics">
    <header className="for-you-analytics-header">
      <span className="for-you-analytics-icon"><Sparkles size={19} /></span>
      <div><span className="for-you-analytics-eyebrow">A closer look</span><h2>For You analytics</h2><p>How your ratings shape your recommendations</p></div>
      <span className="xmas-fy-orn xmas-fy-header" aria-hidden="true" />
    </header>
    {loading ? <div className="stats-state" role="status">Finding the details in your list…</div> : error ? <div className="stats-state" role="alert"><p>{error}</p><button className="soft-button" onClick={() => setRetry(x => x + 1)}>Try again</button></div> : result && <>
      {result.rated && result.rated.total > 0 && <div className="for-you-rated"><strong>{Math.round(result.rated.count / result.rated.total * 100)}%</strong><span>of your list is rated <small>{result.rated.count} of {result.rated.total} non-planning entries</small></span></div>}
      {result.rated?.presenceOnly && <p className="for-you-presence">With fewer ratings, the model relies more on what is in your list than on scores.</p>}
      <div className="for-you-analysis-grid">
        <AnalysisList title="Most impactful ratings" hint="The ratings that make the biggest difference to your recommendations." rows={result.impactful} onOpen={open} />
        <AnalysisList title="Most surprising ratings" hint="Where your own score differs most from the prediction." rows={result.surprising} showDifference onOpen={open} />
      </div>
    </>}
    <p className="for-you-analysis-credit">Recommendations and analysis by <a href="https://anime.ameo.dev/" target="_blank" rel="noreferrer">Sprout</a> · your public profile username is shared with this service.</p>
  </section>;
}
