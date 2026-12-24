import React, { useEffect, useRef, useState } from 'react';
import { readChristmas } from './site-theme.js';

export const PLAYLIST = '/catbox/z7e8ku.mp3';
// Played instead of PLAYLIST while Christmas mode is on. Same fades and transitions as the normal track.
export const CHRISTMAS_PLAYLIST = 'https://file.garden/ayz3SQiHMic8z9lL/Christmas%20Music%20Playlist%20%F0%9F%8E%84%20Christmas%20Songs%20to%20Enjoy%20All%20Season.mp3';

export function announceScene(scene) {
  window.dispatchEvent(new CustomEvent('ct-audio-scene', { detail: scene }));
}

export default function BackgroundMusic({ enabled, volume = 70 }) {
  const audio = useRef(null);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const timer = useRef(null);
  const enabledRef = useRef(enabled);
  const duck = useRef(false);
  const scene = useRef('entrance');
  // Held down while the sound room fades its own audio out on the way home: the two must never be
  // heard together, and this one comes back up only once the room has gone quiet.
  const hold = useRef(false);
  const vnHold = useRef(false);
  const vnPlayer = useRef(false);
  const [christmas, setChristmas] = useState(() => readChristmas());
  const firstRun = useRef(true);

  enabledRef.current = enabled;

  function fade(ms = 5000) {
    // Mutes the main music on the Creator page
    const sceneVolume = (hold.current || vnHold.current || vnPlayer.current) ? 0 : duck.current ? 0 : ({ entrance: 0.7, title: 0.3, watch: 0, together: 0, creator: 0, music: 0 }[scene.current] ?? 0.5);
    const end = sceneVolume * Math.max(0, Math.min(1, Number(volumeRef.current) / 100));

    clearInterval(timer.current);
    const a = audio.current;
    if (!a) return;

    const start = a.volume;
    const time = performance.now();
    timer.current = setInterval(() => {
      const p = Math.min(1, (performance.now() - time) / ms);
      a.volume = start + (end - start) * p;
      if (p === 1) clearInterval(timer.current);
    }, 50);
  }

  async function start() {
    if (!enabledRef.current) return;
    const a = audio.current;
    if (!a) return;
    
    try {
      await a.play();
      fade();
    } catch (e) {
      // Silently fail if mobile blocks it. The sidebar toggle can be used instead.
      console.log("Autoplay blocked by mobile browser.");
    }
  }

  useEffect(() => {
    const sc = (e) => { scene.current = e.detail; fade(); };
    const tr = (e) => { duck.current = e.detail; fade(); };
    // The sound room has gone (or has come back): stand down, or come back up after its fade.
    const room = (e) => {
      hold.current = !!e.detail;
      if (hold.current) fade(400);
      else if (enabledRef.current && audio.current?.paused) start();
      else fade(1500);
    };
    
    // Try to start on any click anywhere on the site
    const interaction = () => { 
      if (audio.current?.paused && enabledRef.current) start(); 
    };
    
    const vn = (e) => { vnHold.current = !!e.detail; fade(vnHold.current ? 400 : 1000); };
    const vp = (e) => { vnPlayer.current = !!e.detail; fade(vnPlayer.current ? 150 : 1000); };
    const xmas = (e) => setChristmas(!!e.detail);
    window.addEventListener('ct-christmas', xmas);
    window.addEventListener('ct-vn-player', vp);
    window.addEventListener('ct-vn-audio', vn);
    window.addEventListener('ct-audio-scene', sc);
    window.addEventListener('ct-tribute-audio', tr);
    window.addEventListener('ct-audio-room', room);
    document.addEventListener('pointerdown', interaction);
    document.addEventListener('keydown', interaction);

    audio.current.volume = 0.7 * Math.max(0, Math.min(1, Number(volumeRef.current) / 100));
    if (enabledRef.current) start();

    return () => {
      clearInterval(timer.current);
      window.removeEventListener('ct-christmas', xmas);
      window.removeEventListener('ct-vn-player', vp);
      window.removeEventListener('ct-vn-audio', vn);
      window.removeEventListener('ct-audio-scene', sc);
      window.removeEventListener('ct-tribute-audio', tr);
      window.removeEventListener('ct-audio-room', room);
      document.removeEventListener('pointerdown', interaction);
      document.removeEventListener('keydown', interaction);
    };
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      audio.current?.pause();
    } else {
      start();
    }
  }, [enabled]);

  useEffect(() => { fade(300); }, [volume]);

  // Christmas mode changed: the new track starts quiet and fades in with the same fade as every other change.
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const a = audio.current;
    if (!a) return;
    a.pause();
    a.volume = 0;
    if (enabledRef.current) start();
  }, [christmas]);

  return (
    <audio
      data-background-playlist
      ref={audio}
      src={christmas ? CHRISTMAS_PLAYLIST : PLAYLIST}
      loop
      preload="auto"
      onError={(e) => console.error("Audio failed to load.")}
    />
  );
}