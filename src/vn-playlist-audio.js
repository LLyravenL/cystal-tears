// A single native audio element preserves autoplay permission and volume between
// tracks. Loop the album, not each track. No eager 38-file download.
export function createVnPlaylistAudio(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) throw new Error('Empty soundtrack');
  // EventTarget was not constructible on Android 6. DOM elements are event targets.
  const events = document.createElement("span");
  const player = new Audio(tracks[0]);
  player.preload = 'metadata';
  let index = 0, wanted = false, destroyed = false;
  const ended = () => {
    if (!wanted || destroyed) return;
    index = (index + 1) % tracks.length;
    player.src = tracks[index];
    try {
      const attempt = player.play();
      if (attempt?.catch) attempt.catch(() => { if (wanted && !destroyed) events.dispatchEvent(new window.Event('error')); });
    } catch { events.dispatchEvent(new window.Event('error')); }
  };
  const error = () => { if (!destroyed) events.dispatchEvent(new window.Event('error')); };
  const playing = () => { if (!destroyed) events.dispatchEvent(new window.Event('playing')); };
  player.addEventListener('ended', ended);
  player.addEventListener('error', error);
  player.addEventListener('playing', playing);
  return {
    get volume() { return player.volume; },
    set volume(value) { player.volume = value; },
    // The containing hook requests looping; ended handles the whole playlist.
    loop: true,
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    play() { wanted = true; return player.play(); },
    reload() { player.load(); },
    pause() { wanted = false; player.pause(); },
    destroy() {
      if (destroyed) return;
      destroyed = true; wanted = false;
      player.removeEventListener('ended', ended);
      player.removeEventListener('error', error);
      player.removeEventListener('playing', playing);
      player.pause();
      player.removeAttribute?.('src');
      player.load?.();
    },
  };
}
