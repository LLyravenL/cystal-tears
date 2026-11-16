import { useEffect, useRef, useState } from 'react';
import { apiJson } from './network.js';
import { resolveCorvette } from './corvette-resolve.js';
import { attachCorvetteSync } from './corvette-sync.js';
import './corvette.css';

const sources = ['gotaku', 'anikoto', 'animeparadise', 'aniwaves', 'anizone'];
export default function CorvettePlayer({ id, episode, variant = 'sub', title, isHost, playback, onPublish }) {
  const [provider, setProvider] = useState(sources[0]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [loadingMessage, setLoadingMessage] = useState('');
  const [embedded, setEmbedded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const mount = useRef(null), art = useRef(null), sync = useRef(null);
  const latest = useRef({ playback, onPublish });
  latest.current = { playback, onPublish };
  const key = `${provider}/${id}/${episode}?type=${variant}&title=${encodeURIComponent(title || '')}`;
  useEffect(() => {
    let active = true;
    setResult(null); setIndex(0); setError(''); setEmbedded(false); setBlocked(false);
    setLoadingMessage('Loading Corvette… WhoAPI may be waking up.');
    resolveCorvette({ provider, id, episode, variant, title, request: apiJson, onFallback: () => {
      if (active) setLoadingMessage('Gotaku returned no streams. Trying AniKoto…');
    } }).then(data => {
      if (active) setResult({ ...data, key });
    }).catch(e => { if (active) setResult({ key, servers: [], message: e.message }); });
    return () => { active = false; };
  }, [key, attempt]);
  const stream = result?.key === key ? result.servers?.[index] : null;
  const useEmbed = embedded || (stream && !stream.url);
  useEffect(() => {
    if (!mount.current || !stream?.url || useEmbed) return;
    let active = true, instance, hls;
    setError(''); setBlocked(false);
    const fail = () => { if (active) setError('The CDN blocked playback or the stream failed. Try another source, or use the embed fallback below. Protected streams may need WHOAPI_MEDIA_PROXY_URL configured on the backend.'); };
    Promise.all([import('artplayer'), import('hls.js')]).then(([{ default: Artplayer }, { default: Hls }]) => {
      if (!active) return;
      instance = new Artplayer({
        container: mount.current, url: stream.url, type: /\.m3u8(?:[?#]|$)/i.test(stream.url) || stream.proxied ? 'm3u8' : '',
        autoplay: false, playsInline: true, fullscreen: true, fullscreenWeb: true, pip: true,
        setting: true, playbackRate: true, autoSize: false,
        subtitle: { url: stream.subtitles[0]?.url || '', type: 'vtt' },
        customType: { m3u8(video, url) {
          if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = url;
          else if (Hls.isSupported()) {
            hls = new Hls();
            hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
            hls.loadSource(url); hls.attachMedia(video);
          } else fail();
        } },
      });
      art.current = instance;
      instance.video.setAttribute('aria-label', `${title || 'Anime'} — Corvette player`);
      instance.on('video:error', fail);
      if (isHost !== undefined) sync.current = attachCorvetteSync(instance.video, {
        isHost, getPlayback: () => latest.current.playback,
        publish: data => latest.current.onPublish?.(data),
        identity: { animeId: id, episode, variant }, onBlocked: value => { if (active) setBlocked(value); },
      });
    }).catch(fail);
    return () => {
      active = false; sync.current?.destroy(); sync.current = null;
      hls?.destroy(); instance?.destroy(false); art.current = null;
    };
  }, [stream, useEmbed, isHost, id, episode, variant, title]);
  useEffect(() => { sync.current?.apply(); }, [playback]);
  return <div className="corvette-player">
    <div className="corvette-toolbar">
      <strong>Corvette</strong>
      <select aria-label="Corvette source" value={provider} onChange={e => setProvider(e.target.value)}>
        {sources.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      {!!result?.servers?.length && result.key === key && <select aria-label="Corvette stream" value={index} onChange={e => { setIndex(Number(e.target.value)); setEmbedded(false); setError(''); }}>
        {result.servers.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
      </select>}
      <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button>
      {stream?.embed && stream.url && <button type="button" onClick={() => { setEmbedded(v => !v); setError(''); }}>{useEmbed ? 'Use Artplayer' : 'Use embed fallback'}</button>}
      {result?.key === key && result.fallback && stream && <span role="status">Gotaku returned no streams · using AniKoto</span>}
      {isHost !== undefined && <span>{useEmbed ? 'Embed fallback · not synchronized' : isHost ? 'Host controls playback' : 'Following host · periodic sync'}</span>}
    </div>
    {stream ? useEmbed ? <iframe className="corvette-embed" title={`${title || 'Anime'} — independent fallback`} src={stream.embed} sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="no-referrer" /> : <div className="corvette-art" ref={mount} /> : <p role="status">{result?.key === key ? result.message || 'No streams available.' : loadingMessage}</p>}
    {blocked && !useEmbed && <button type="button" onClick={() => { art.current?.video.play().then(() => { setBlocked(false); sync.current?.apply(); }).catch(() => setBlocked(true)); }}>Click to join playback</button>}
    {stream?.subtitles?.length > 1 && !useEmbed && <select aria-label="Corvette subtitles" onChange={e => { if (art.current) art.current.subtitle.switch(e.target.value); }}>
      {stream.subtitles.map((t, i) => <option key={i} value={t.url}>{t.label}</option>)}
    </select>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
