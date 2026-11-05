import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiJson } from './network.js';
import './list-editor.css';

const defaults = { status: 'PLANNING', progress: 0, score: 0, repeat: 0, notes: '' };
const statuses = [['CURRENT','Watching'],['PAUSED','Paused'],['COMPLETED','Completed'],['PLANNING','Plan to watch'],['DROPPED','Dropped'],['REPEATING','Rewatching']];
const entryForm = entry => Object.fromEntries(Object.keys(defaults).map(k => [k, entry?.[k] ?? defaults[k]]));

export default function ListEditor({ mediaId, title, account, onClose }) {
  const [auth, setAuth] = useState(null), [entry, setEntry] = useState(null), [form, setForm] = useState(defaults);
  const [episodes, setEpisodes] = useState(null), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [success, setSuccess] = useState(''), [review, setReview] = useState(false), [revision, setRevision] = useState(0);
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    const key = e => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && dialog.current) {
        const items = [...dialog.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
        if (!items.length) { e.preventDefault(); return; }
        if (e.shiftKey && (document.activeElement === items[0] || document.activeElement === dialog.current)) { e.preventDefault(); items.at(-1).focus(); }
        else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); previous?.focus(); };
  }, [onClose]);
  useEffect(() => {
    let live = true;
    setLoaded(false); setError(''); setSuccess(''); setReview(false); setBusy(true);
    (async () => {
      const a = await apiJson('/api/auth/me', { cache: 'no-store' });
      if (!live) return;
      setAuth(a);
      if (!a.user || !mediaId) return;
      const d = await apiJson('/api/list-entry/' + mediaId, { cache: 'no-store' });
      if (live) { setEntry(d.entry); setForm(entryForm(d.entry)); setEpisodes(d.episodes); setLoaded(true); }
    })().catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [mediaId, revision]);
  const original = entryForm(entry);
  const changes = Object.fromEntries(Object.keys(defaults).filter(k => form[k] !== original[k]).map(k => [k, form[k]]));
  if (!entry && loaded) changes.status = form.status;
  const change = (key, value) => { setReview(false); setSuccess(''); setForm(f => ({ ...f, [key]: value })); };
  const valid = Number.isInteger(form.progress) && form.progress >= 0 && (!episodes || form.progress <= episodes) && Number.isFinite(form.score) && form.score >= 0 && form.score <= 10 && Math.abs(form.score * 10 - Math.round(form.score * 10)) < 1e-7 && Number.isInteger(form.repeat) && form.repeat >= 0 && form.repeat <= 10000;
  async function save() {
    if (!loaded || !review || busy || !valid) return;
    setBusy(true); setError('');
    try {
      const a = await apiJson('/api/auth/me', { cache: 'no-store' });
      if (a.user?.id !== auth.user.id) throw Error('Session expired. Sign in again.');
      const d = await apiJson('/api/list-entry/' + mediaId, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': a.csrf }, body: JSON.stringify({ confirmed: true, changes, expectedUpdatedAt: entry?.updatedAt ?? null }) });
      setEntry(d.entry); setForm(entryForm(d.entry)); setReview(false); setSuccess('Saved to AniList.');
      if (account.auth.user?.provider === 'anilist' && account.auth.user.id === a.user.id) account.reloadList();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="progress-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="progress-dialog list-editor" role="dialog" aria-modal="true" aria-labelledby="progress-title" tabIndex="-1" ref={dialog}>
      <header className="progress-header"><div><span className="progress-eyebrow">YOUR ANIME JOURNAL</span><h2 id="progress-title">{title}</h2><p>Sync your progress</p></div><button className="progress-close" aria-label="Close progress menu" onClick={onClose}><X size={20}/></button></header>
      {busy && !loaded && <p role="status">Loading your progress…</p>}
      {error && <p className="progress-message" role="alert">{error} <button className="text-link" onClick={() => setRevision(v => v + 1)}>Reload</button></p>}
      {success && <p className="progress-message" role="status">{success}</p>}
      {!busy && auth && !auth.user && <div className="progress-connect"><p>Connect with AniList to update your list. A username-only profile connection cannot make changes.</p>{auth.configured ? <a className="primary progress-login" href="/api/auth/login">Connect AniList</a> : <p>AniList authorization is not configured on this server.</p>}<p>MyAnimeList connections are currently read-only.</p></div>}
      {!busy && auth?.user && !mediaId && <p className="progress-message">No AniList match is available for this title, so it cannot be synced.</p>}
      {loaded && <><p className="progress-caption">Connected to AniList as {auth.user.name}. Changes are only sent after confirmation.</p><fieldset disabled={busy}>
        <label>Status<select value={form.status} onChange={e => change('status', e.target.value)}>{statuses.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <div className="progress-fields"><label>Progress<input type="number" min="0" max={episodes || 100000} step="1" value={form.progress} onChange={e => change('progress', e.target.value === '' ? NaN : Number(e.target.value))}/><small>{episodes ? `${form.progress || 0} / ${episodes} episodes` : 'Episodes watched'}</small></label><label>Score<input type="number" min="0" max="10" step="0.1" value={form.score} onChange={e => change('score', e.target.value === '' ? NaN : Number(e.target.value))}/><small>Out of 10</small></label><label>Rewatches<input type="number" min="0" max="10000" step="1" value={form.repeat} onChange={e => change('repeat', e.target.value === '' ? NaN : Number(e.target.value))}/></label></div>
        <label>Note <span className="progress-optional">(optional)</span><textarea maxLength={10000} placeholder="Add a note…" value={form.notes} onChange={e => change('notes', e.target.value)}/></label>
      </fieldset>{!valid && <p role="alert" className="progress-message">Check episode progress, score (0–10, one decimal) and rewatch count.</p>}
      {!review ? <button className="primary progress-save" disabled={busy || !valid || !Object.keys(changes).length} onClick={() => setReview(true)}>Review update</button> : <div className="list-review" role="region" aria-label="Review AniList update"><h3>Confirm changes</h3><dl>{Object.entries(changes).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{k === 'status' ? statuses.find(s => s[0] === v)?.[1] : String(v) || '(empty)'}</dd></div>)}</dl><p>Only these fields will be sent to AniList.</p><button className="primary" disabled={busy} onClick={save}>Confirm &amp; save</button><button className="text-link" disabled={busy} onClick={() => setReview(false)}>Back to editing</button></div>}
      <p className="progress-footnote">This updates your list, not your playback position. MyAnimeList sync is not available.</p></>}
    </section></div>;
}
