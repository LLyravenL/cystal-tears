import React, { useEffect, useRef } from 'react';

export const PLAYLIST = 'https://files.catbox.moe/z7e8ku.mp3';

export function announceScene(scene) {
  window.dispatchEvent(new CustomEvent('ct-audio-scene', { detail: scene }));
}

export default function BackgroundMusic({ enabled }) {
  const audio = useRef(null);
  const timer = useRef(null);
  const enabledRef = useRef(enabled);
  const duck = useRef(false);
  const scene = useRef('entrance');

  enabledRef.current = enabled;

  function fade() {
    // Mutes the main music on the Creator page
    const end = duck.current ? 0 : ({ entrance: 0.7, title: 0.3, watch: 0, together: 0, creator: 0 }[scene.current] ?? 0.5);
    
    clearInterval(timer.current);
    const a = audio.current;
    if (!a) return;
    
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
      // Silently fail if mobile blocks it. The sidebar toggle can be used instead.
      console.log("Autoplay blocked by mobile browser.");
    }
  }

  useEffect(() => {
    const sc = (e) => { scene.current = e.detail; fade(); };
    const tr = (e) => { duck.current = e.detail; fade(); };
    
    // Try to start on any click anywhere on the site
    const interaction = () => { 
      if (audio.current?.paused && enabledRef.current) start(); 
    };
    
    window.addEventListener('ct-audio-scene', sc);
    window.addEventListener('ct-tribute-audio', tr);
    document.addEventListener('pointerdown', interaction);
    document.addEventListener('keydown', interaction);

    audio.current.volume = 0.7;
    if (enabledRef.current) start();

    return () => {
      clearInterval(timer.current);
      window.removeEventListener('ct-audio-scene', sc);
      window.removeEventListener('ct-tribute-audio', tr);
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

  return (
    <audio
      data-background-playlist
      ref={audio}
      src={PLAYLIST}
      loop
      preload="auto"
      onError={(e) => console.error("Audio failed to load.")}
    />
  );
}