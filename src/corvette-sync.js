// Native-video adapter used by Artplayer. Followers never publish playback events.
export function attachCorvetteSync(video, { isHost, getPlayback, publish, identity, onBlocked = () => {}, now = () => performance.now() }) {
  let received = now(), stamp, lastSent = -Infinity;
  function apply() {
    if (isHost || video.readyState < 1) return;
    const p = getPlayback();
    if (!p) return;
    const nextStamp = `${p.updatedAt}:${p.serverTime}`;
    if (stamp !== nextStamp) { stamp = nextStamp; received = now(); }
    const elapsed = p.playing ? Math.max(0, (p.serverTime || p.updatedAt) - p.updatedAt) / 1000 + (now() - received) / 1000 : 0;
    let target = p.time + elapsed;
    if (Number.isFinite(video.duration)) target = Math.min(target, Math.max(0, video.duration - 0.1));
    if (Number.isFinite(target) && Math.abs(video.currentTime - target) > 1.5) video.currentTime = target;
    if (p.playing && video.paused) video.play()?.catch(() => onBlocked(true));
    else if (!p.playing && !video.paused) video.pause();
  }
  function send(force = false) {
    if (!isHost || video.readyState < 1 || !Number.isFinite(video.currentTime)) return;
    if (!force && now() - lastSent < 2000) return;
    lastSent = now();
    publish({ ...identity, playing: !video.paused && !video.ended, time: video.currentTime });
  }
  const immediate = () => send(true);
  const progress = () => send();
  const events = ['play', 'pause', 'seeked', 'ended'];
  events.forEach(e => video.addEventListener(e, immediate));
  video.addEventListener('timeupdate', progress);
  video.addEventListener('loadedmetadata', apply);
  const timer = setInterval(() => isHost ? send() : apply(), 2000);
  apply();
  return { apply, destroy() {
    clearInterval(timer);
    events.forEach(e => video.removeEventListener(e, immediate));
    video.removeEventListener('timeupdate', progress);
    video.removeEventListener('loadedmetadata', apply);
  } };
}
