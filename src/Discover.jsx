import React, { useEffect, useRef, useState } from 'react';
import fallbackTags from './discover-tags.json';
import { GENRES, DEMOGRAPHICS, blank, safeTag, discover, tagIdsByName } from './discover-api.js';
import { fetchJikan } from './catalogue.js';
import { isExcludedAnime } from './excluded-titles.js';
import { exceedsAgeRating } from './age-rating.js';
import './christmas-discover.css';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './discover-polish.css';

// Numbered pages around the current one, like the paging on most websites. The last page comes from
// the catalogue's total when it is known; otherwise Next alone tells us there is more.
const PER_PAGE = 24;
function pageWindow(current, last) {
  const end = Math.min(last, Math.max(current + 2, 5));
  const start = Math.max(1, Math.min(current - 2, end - 4));
  const pages = [];
  for (let n = start; n <= end; n += 1) pages.push(n);
  return pages;
}

const formats = [['TV', 'TV'], ['MOVIE', 'Movie'], ['OVA', 'OVA'], ['ONA', 'ONA'], ['SPECIAL', 'Special'], ['MUSIC', 'Music'], ['TV_SHORT', 'TV Short']];

export default function Discover({
  parentalMax = null, category, initialGenre = 'All', saved, onWatch, onSave, Grid }) {
  const initial = () => ({
    ...blank,
    genres: initialGenre !== 'All' ? [initialGenre] : [],
    ...(category === 'Upcoming' ? { status: 'NOT_YET_RELEASED' } : 
        category === 'This Season' ? { season: ['WINTER', 'SPRING', 'SUMMER', 'FALL'][Math.floor(new Date().getMonth() / 3)], yearFrom: String(new Date().getFullYear()), yearTo: String(new Date().getFullYear()) } : {})
  });

  const [draft, setDraft] = useState(initial);
  const [applied, setApplied] = useState(initial);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [tags] = useState(fallbackTags);
  const [tagIds, setTagIds] = useState(null);
  const [tagSearch, setTagSearch] = useState('');
  const [studioSearch, setStudioSearch] = useState('');
  const [studios, setStudios] = useState([]);
  const [studioError, setStudioError] = useState('');
  const [studioBusy, setStudioBusy] = useState(false);
  const serial = useRef(0);
  const total = Number(data?.pageInfo?.total) || 0;
  const lastPage = total ? Math.max(1, Math.ceil(total / PER_PAGE)) : (data?.pageInfo?.hasNextPage ? page + 1 : page);

  const set = (key, value) => setDraft(f => ({ 
    ...f, 
    [key]: value, 
    ...(key === 'demographic' ? { exclude: f.exclude.filter(t => t !== value) } : {}) 
  }));

  // 🟢 Extracted Submit Logic
  const applyFilters = (e) => {
    if (e) e.preventDefault();
    setPage(1);
    setApplied({ ...draft });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault(); // Stop default form submission
      applyFilters();
    }
  };

  // Tags the catalogue can filter by (Jikan genres and themes with the same name)
  useEffect(() => {
    let live = true;
    tagIdsByName().then(map => { if (live) setTagIds(map); }).catch(() => { if (live) setTagIds(new Map()); });
    return () => { live = false; };
  }, []);

  // Studio Search
  useEffect(() => {
    if (!studioSearch.trim()) { 
      setStudios([]); 
      setStudioBusy(false); 
      setStudioError(''); 
      return; 
    }
    let live = true;
    const t = setTimeout(() => {
      setStudioBusy(true);
      setStudioError('');
      
      fetchJikan(`producers?q=${encodeURIComponent(studioSearch.trim())}&limit=20`, { persist: false })
        .then(d => {
          if (live) {
            const mapped = (d.data || []).map(p => ({ id: p.mal_id, name: p.titles?.[0]?.title || p.name || "Unknown Studio" }));
            setStudios(mapped);
          }
        })
        .catch(e => { if (live) setStudioError(e.message); })
        .finally(() => { if (live) setStudioBusy(false); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [studioSearch]);

  // Main Discover Fetch
  useEffect(() => {
    const id = ++serial.current;
    setBusy(true); 
    setError(''); 
    setData(null);
    
    discover(applied, page, parentalMax)
      .then(d => { if (id === serial.current) setData(d); })
      .catch(e => { if (id === serial.current) setError(e.message); })
      .finally(() => { if (id === serial.current) setBusy(false); });
      
    return () => { serial.current++; };
  }, [applied, page, retry, parentalMax]);

  function tag(name, mode) {
    setDraft(f => ({
      ...f,
      include: mode === 'include' ? [...new Set([...f.include, name])] : f.include.filter(t => t !== name),
      exclude: mode === 'exclude' ? [...new Set([...f.exclude, name])] : f.exclude.filter(t => t !== name),
      demographic: mode === 'exclude' && f.demographic === name ? '' : f.demographic
    }));
  }

  const options = (key, label, values) => (
    <label>{label}
      <select aria-label={label} value={draft[key]} onChange={e => set(key, e.target.value)}>
        <option value="">Any</option>
        {values.map(x => {
          const [v, l] = Array.isArray(x) ? x : [x, x];
          return <option value={v} key={v}>{l}</option>
        })}
      </select>
    </label>
  );

  const numeric = (key, label, min, max, step = '1') => (
    <label>{label}
      <input 
        type="number" 
        min={min} 
        max={max} 
        step={step} 
        value={draft[key]} 
        onChange={e => set(key, e.target.value)} 
        onKeyDown={handleKeyDown}
      />
    </label>
  );

  const chips = Object.entries(applied)
    .filter(([k, v]) => k !== 'sort' && (Array.isArray(v) ? v.length : v !== '' && v !== null))
    .map(([k, v]) => ({ key: k, text: `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? v.name : v}` }));

  return (
    <section className="discover-v7">
      <form className="discover-filters glass" onSubmit={applyFilters}>
        <h2>{category || 'Discover anime'}</h2>
        
        <div className="filter-grid">
          {!category && (
            <label>Search title
              <input 
                aria-label="Search title" 
                placeholder="English, Romaji or Native" 
                value={draft.search} 
                onChange={e => set('search', e.target.value)} 
                onKeyDown={handleKeyDown} // 🟢 Added Enter key listener
              />
            </label>
          )}
          {options('format', 'Format', formats)}
          {options('status', 'Status', [['RELEASING', 'Airing'], ['FINISHED', 'Finished'], ['NOT_YET_RELEASED', 'Not Yet Released'], ['CANCELLED', 'Cancelled']])}
          {options('yearFrom', 'From year', Array.from({ length: new Date().getFullYear() + 6 - 1940 }, (_, i) => String(new Date().getFullYear() + 5 - i)))}
          {options('yearTo', 'To year', Array.from({ length: new Date().getFullYear() + 6 - 1940 }, (_, i) => String(new Date().getFullYear() + 5 - i)))}
          {options('season', 'Season', [['WINTER', 'Winter'], ['SPRING', 'Spring'], ['SUMMER', 'Summer'], ['FALL', 'Fall']])}
          {options('sort', 'Sort', [['POPULARITY_DESC', 'Popularity'], ['SCORE_DESC', 'Score'], ['TRENDING_DESC', 'Trending'], ['START_DATE_DESC', 'Newest'], ['TITLE_ROMAJI', 'Title']])}
        </div>

        <details>
          <summary>Genres &amp; Tags</summary>
          <div className="genre-checks">
            {GENRES.map(g => (
              <label key={g}>
                <input type="checkbox" checked={draft.genres.includes(g)} onChange={e => set('genres', e.target.checked ? [...draft.genres, g] : draft.genres.filter(x => x !== g))} />
                {g}
              </label>
            ))}
          </div>
          {options('demographic', 'Demographic', DEMOGRAPHICS)}
          <label>Find tags
            <input 
              value={tagSearch} 
              onChange={e => setTagSearch(e.target.value)} 
              placeholder="Isekai, Time Travel, School…" 
              onKeyDown={handleKeyDown} // 🟢 Added Enter key listener
            />
          </label>
          
          <div className="tag-results">
            {tagIds && tags.filter(safeTag).filter(t => tagIds.has(t.name.toLowerCase())).filter(t => t.name.toLowerCase().includes(tagSearch.toLowerCase())).slice(0, 30).map(t => (
              <div className="tag-option" key={t.name}>
                <span>{t.name}</span>
                <button type="button" className={draft.include.includes(t.name) ? 'chosen' : ''} aria-pressed={draft.include.includes(t.name)} onClick={() => tag(t.name, 'include')}>Include</button>
                <button type="button" className={draft.exclude.includes(t.name) ? 'chosen' : ''} aria-pressed={draft.exclude.includes(t.name)} onClick={() => tag(t.name, 'exclude')}>Exclude</button>
              </div>
            ))}
          </div>
          <div className="filter-chips">
            {draft.include.map(t => <button type="button" key={'in' + t} onClick={() => tag(t, 'remove')}>Include {t} ×</button>)}
            {draft.exclude.map(t => <button type="button" key={'out' + t} onClick={() => tag(t, 'remove')}>Exclude {t} ×</button>)}
          </div>
        </details>

        <details>
          <summary>Advanced</summary>
          <div className="filter-grid">
            {numeric('score', 'Minimum score / 10', 0, 10, '0.1')}
            
            <label>Main animation studio
              <input 
                value={studioSearch} 
                onChange={e => setStudioSearch(e.target.value)} 
                placeholder="Search studio name" 
                onKeyDown={handleKeyDown} // 🟢 Added Enter key listener
              />
            </label>
          </div>
          
          {studioBusy && <p role="status">Searching studios…</p>}
          {studioError && <p role="alert">{studioError} <button type="button" onClick={() => setStudioSearch(s => s + ' ')}>Retry studio search</button></p>}
          
          <div className="filter-chips">
            {studios.map(s => <button type="button" key={s.id} onClick={() => { set('studio', s); setStudioSearch(''); }}>{s.name}</button>)}
            {draft.studio && <button type="button" onClick={() => set('studio', null)}>Selected: {draft.studio.name} ×</button>}
          </div>
          <p className="muted">Certain deep search filters (episodes, duration, source) are not supported by the current anime database and have been hidden.</p>
        </details>

        <div className="filter-actions">
          <button className="primary" type="submit">Apply filters</button>
          <button type="button" className="soft-button" onClick={() => {
            const cleared = { ...initial(), genres: [] };
            setDraft(cleared); setApplied(cleared); setPage(1); setStudioSearch(''); setTagSearch('');
          }}>Clear filters</button>
          <span className="xmas-filter-row" aria-hidden="true"><span className="xmas-fr xmas-fr-bauble" /><span className="xmas-fr xmas-fr-lantern" /><span className="xmas-fr xmas-fr-star" /></span>
        </div>
        <p className="muted">Year ranges use premiere dates. Non-adult results only.</p>
      </form>

      <div className="filter-chips" aria-label="Active filters">
        {chips.map(c => <span key={c.key}>{c.text}</span>)}
      </div>

      {busy && <p role="status">Loading matching anime…</p>}
      
      {error && (
        <div role="alert" className="community-error">
          <p>{error}</p>
          <button className="soft-button" onClick={() => setRetry(n => n + 1)}>Retry results</button>
        </div>
      )}

      {data && (
        <>
          <Grid items={(data.media || []).filter(a => !isExcludedAnime(a) && !exceedsAgeRating(a.rating, parentalMax))} saved={saved} onWatch={onWatch} onSave={onSave} empty="No matches. Try clearing a filter." />
          <nav className="discover-pager" aria-label="Discover pages">
            <button type="button" disabled={page === 1 || busy} onClick={() => setPage(p => p - 1)}>
              <ChevronLeft size={15} aria-hidden="true" /> Previous
            </button>
            <ol>
              {pageWindow(page, lastPage).map(n => (
                <li key={n}>
                  <button type="button" aria-current={n === page ? 'page' : undefined} aria-label={`Page ${n}`} disabled={busy} onClick={() => setPage(n)}>{n}</button>
                </li>
              ))}
            </ol>
            <button type="button" disabled={!data.pageInfo.hasNextPage || busy} onClick={() => setPage(p => p + 1)}>
              Next <ChevronRight size={15} aria-hidden="true" />
            </button>
          </nav>
        </>
      )}
    </section>
  );
}