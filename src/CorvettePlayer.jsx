import { useEffect, useRef, useState } from 'react';
import { apiJson } from './network.js';
import './corvette.css';

const sources = ['animeparadise', 'anikoto', 'aniwaves', 'anizone'];
export default function CorvettePlayer({ id, episode, variant = 'sub', title }) {
  const [provider, setProvider] = useState(sources[0]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const video = useRef(null);
  const key = `${provider}/${id}/${episode}?type=${variant}`;
  useEffect(() => {
    let active = true;
    setResult(null); setIndex(0); setError('');
    apiJson(`/api/corvette/${key}`).then(data => {
      if (active) setResult({ ...data, key });
    }).catch(e => { if (active) setResult({ key, servers: [], message: e.message }); });
    return () => { active = false; };
  }, [key, attempt]);
  const stream = result?.key === key ? result.servers?.[index] : null;
  useEffect(() => {
    const el = video.current;
    if (!el || !stream) return;
    let active = true, hls;
    setError('');
    const fail = () => { if (active) setError('This stream could not play. Try another stream or source. The CDN may block browser playback.'); };
    el.addEventListener('error', fail);
    if (el.canPlayType('application/vnd.apple.mpegurl')) el.src = stream.url;
    else if (/\.m3u8(?:[?#]|$)/i.test(stream.url)) {
      import('hls.js').then(({ default: Hls }) => {
        if (!active) return;
        if (!Hls.isSupported()) { fail(); return; }
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
        hls.loadSource(stream.url); hls.attachMedia(el);
      }).catch(fail);
    } else el.src = stream.url;
    return () => {
      active = false; hls?.destroy(); el.removeEventListener('error', fail);
      el.pause(); el.removeAttribute('src'); el.load();
    };
  }, [stream]);
  return <div className="corvette-player">
    <div className="corvette-toolbar">
      <strong>Corvette</strong>
      <select aria-label="Corvette source" value={provider} onChange={e => setProvider(e.target.value)}>
        {sources.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      {!!result?.servers?.length && result.key === key && <select aria-label="Corvette stream" value={index} onChange={e => setIndex(Number(e.target.value))}>
        {result.servers.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
      </select>}
      <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button>
    </div>
    {stream ? <video ref={video} controls playsInline crossOrigin="anonymous" preload="metadata" aria-label={`${title || 'Anime'} — Corvette player`}>
      {stream.subtitles.map((t, i) => <track key={`${stream.url}-${i}`} kind="subtitles" src={t.url} srcLang={t.lang} label={t.label} />)}
    </video> : <p role="status">{result?.key === key ? result.message || 'No streams available.' : 'Loading Corvette…'}</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
