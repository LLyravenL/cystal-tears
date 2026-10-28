import React, { useEffect, useRef } from 'react';

// Points to your local .ogg file in the public folder
export const PLAYLIST = '/wake-up-it-s-2000-s-again-frutiger-aero-playlist-lp-5-g-0-t.ogg';

export function announceScene(scene) {
  window.dispatchEvent(new CustomEvent('ct-audio-scene', { detail: scene }));
}

export default function BackgroundMusic({ enabled }) {
  const audio = useRef(null);
  const timer = useRef(null);
  const target = useRef(0.7);
  const enabledRef = useRef(enabled);
  const duck = useRef(false);
  const scene = useRef('entrance');

  // Keep the ref in sync with the prop
  enabledRef.current = enabled;

  function fade() {
    const end = duck.current ? 0 : ({ entrance: 0.7, title: 0.3, watch: 0, together: 0 }[scene.current] ?? 0.5);
    target.current = end;
    
    clearInterval(timer.current);
    const a = audio.current;
    if (!a) return;
    
    // Native volume fade (fixes the left/right ear bug)
    const start = a.volume;
    const time = performance.now();
    timer.current = setInterval(() => {
      const p = Math.min(1, (performance.now() - time) / 5000);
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
      console.log("Music playback blocked by browser. Waiting for click.", e.message);
    }
  }

  useEffect(() => {
    const sc = (e) => { scene.current = e.detail; fade(); };
    const tr = (e) => { duck.current = e.detail; fade(); };
    const interaction = () => { if (audio.current?.paused) start(); };
    
    window.addEventListener('ct-audio-scene', sc);
    window.addEventListener('ct-tribute-audio', tr);
    document.addEventListener('pointerdown', interaction);
    document.addEventListener('keydown', interaction);

    audio.current.volume = 0.7;
    
    // Attempt to start immediately
    if (enabledRef.current) audio.current.play().catch(() => {});

    return () => {
      clearInterval(timer.current);
      window.removeEventListener('ct-audio-scene', sc);
      window.removeEventListener('ct-tribute-audio', tr);
      document.removeEventListener('pointerdown', interaction);
      document.removeEventListener('keydown', interaction);
    };
  }, []);

  // React to the sidebar toggle
  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      audio.current?.pause();
    } else {
      start();
    }
  }, [enabled]);

  return (
    <audio
      data-background-playlist
      ref={audio}
      src={PLAYLIST}
      loop
      preload="auto"
      onError={() => console.log("Audio failed to load. Check if the .ogg file is in the public folder.")}
    />
  );
}