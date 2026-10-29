import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';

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
  
  const [showPlayButton, setShowPlayButton] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  enabledRef.current = enabled;

  function fade() {
    // ADDED "creator: 0" HERE so the main music mutes on the Creator page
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
      setIsPlaying(true);
      setShowPlayButton(false);
      fade();
    } catch (e) {
      console.log("Music autoplay blocked. Manual play required.", e.message);
      setShowPlayButton(true);
    }
  }

  useEffect(() => {
    const sc = (e) => { scene.current = e.detail; fade(); };
    const tr = (e) => { duck.current = e.detail; fade(); };
    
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
      setIsPlaying(false);
      setShowPlayButton(false);
    } else {
      start();
    }
  }, [enabled]);

  const togglePlay = (e) => {
    e.stopPropagation();
    const a = audio.current;
    if (a.paused) {
      enabledRef.current = true;
      start();
    } else {
      a.pause();
      setIsPlaying(false);
      setShowPlayButton(true);
    }
  };

  return (
    <>
      <audio
        data-background-playlist
        ref={audio}
        src={PLAYLIST}
        loop
        preload="auto"
        onError={(e) => {
          console.error("Audio failed to load. The Catbox link may be blocked or broken.");
          setShowPlayButton(true);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
      
      {showPlayButton && (
        <button 
          onClick={togglePlay}
          style={{
            position: 'fixed', bottom: '20px', right: '20px', zIndex: 9999,
            background: 'rgba(0, 168, 206, 0.9)', color: 'white', border: '2px solid white',
            borderRadius: '50%', width: '50px', height: '50px', display: 'flex',
            alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 15px rgba(0,0,0,0.3)',
            cursor: 'pointer', animation: 'btPulse 2s infinite'
          }}
          aria-label="Play Background Music"
        >
          {isPlaying ? <Pause size={24} /> : <Play size={24} fill="currentColor" />}
        </button>
      )}
    </>
  );
}