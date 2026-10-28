import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './baseline-tribute.css';

const DESKTOP = [
  'Air-Cover.png',
  'Clannad-Cover.jpg',
  'Kanon-Cover.jpg',
  'Angel Beats!-Cover.webp',
  'Little Busters!-Cover.webp'
];

const MOBILE = [
  'Air-Mobile.jpg',
  'Clannad-Mobile.jpg',
  'Kanon-Mobile.jpg',
  'Angel Beats!-Mobile.jpg',
  'Little Busters!-Mobile.jpg'
];

const MESSAGE = "Jun Maeda-san's Air holds deeply sad and unforgettable moments for me — both in the story and in my own life. I had planned to watch it in summer, and when I finally did, it felt truly special. Hearing today about his pharyngeal cancer made me realise how connected we can feel to someone we've never met. I still have so many of his works to watch and play. I wish him all the best through this difficult time — and no matter what the outcome will be, he'll always be a legend. You're an amazing person, Jun Maeda-san.";

export default function BaselineTribute({ open, onClose }) {
  const [slide, setSlide] = useState(0);
  const [chars, setChars] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [missing, setMissing] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [mobile, setMobile] = useState(() => innerWidth <= 900 || innerHeight > innerWidth);

  const audio = useRef(null);
  const fade = useRef(null);
  const loop = Math.floor(slide / 5);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const resize = () => setMobile(innerWidth <= 900 || innerHeight > innerWidth);
    addEventListener('resize', resize);
    return () => removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    clearInterval(fade.current);
    const a = audio.current;
    if (open) {
      setSlide(0);
      setChars(0);
      setMissing(false);
      setAudioError(false);
      if (a) {
        a.currentTime = 0;
        a.volume = 0.7;
        a.play().catch(() => {});
      }
      window.dispatchEvent(new CustomEvent('ct-tribute-audio', { detail: true }));
    } else if (a && !a.paused) {
      const start = a.volume;
      const begin = performance.now();
      fade.current = setInterval(() => {
        const progress = Math.min(1, (performance.now() - begin) / 5000);
        a.volume = start * (1 - progress);
        if (progress === 1) {
          clearInterval(fade.current);
          a.pause();
          window.dispatchEvent(new CustomEvent('ct-tribute-audio', { detail: false }));
        }
      }, 50);
    } else {
      window.dispatchEvent(new CustomEvent('ct-tribute-audio', { detail: false }));
    }
    return () => clearInterval(fade.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setSlide(s => s + 1), 11000);
    const key = e => { if (e.key === 'Escape') closeRef.current(); };
    addEventListener('keydown', key);
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearInterval(timer);
      removeEventListener('keydown', key);
      document.body.style.overflow = old;
    };
  }, [open]);

  useEffect(() => {
    if (!open || loop % 2) return;
    setChars(0);
    let timer;
    const delay = setTimeout(() => {
      timer = setInterval(() => setChars(c => Math.min(c + 1, MESSAGE.length)), Math.min(65, 50000 / MESSAGE.length));
    }, 800);
    return () => {
      clearTimeout(delay);
      clearInterval(timer);
    };
  }, [open, loop]);

  const toggle = e => {
    e.stopPropagation();
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      a.volume = 0.7;
      a.play().catch(() => setAudioError(true));
    } else {
      a.pause();
    }
  };

  return createPortal(
    <>
      <audio
        ref={audio}
        loop
        preload="none"
        src="/Air (TV), Kanon (2006), Clannad After Story - Key anime piano medley.mp3"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setAudioError(true)}
      />
      {open && (
        <div
          className="baseline-tribute"
          role="dialog"
          aria-modal="true"
          aria-label="Tribute to Jun Maeda"
          onClick={() => closeRef.current()}
        >
          {(mobile ? MOBILE : DESKTOP).map((file, i) => (
            <img
              key={file}
              src={'/' + file}
              alt="Jun Maeda Tribute"
              onError={() => setMissing(true)}
              style={{ opacity: slide % 5 === i ? 1 : 0, zIndex: slide % 5 === i ? 1 : 0 }}
            />
          ))}
          <div className="bt-gradient" />
          <div className="bt-message-wrap" style={{ opacity: loop % 2 === 0 ? 1 : 0 }}>
            <div className="bt-message">
              {MESSAGE.slice(0, chars)}
              {chars < MESSAGE.length && <span className="bt-cursor" />}
            </div>
          </div>
          {(missing || audioError) && (
            <p className="bt-setup" role="status">
              Tribute setup: add the original {missing ? 'images' : ''}
              {missing && audioError ? ' and ' : ''}
              {audioError ? 'piano medley' : ''} to public/. No substitute media is used.
            </p>
          )}

          {/* THE WATER RIPPLE BUTTON */}
          <button
            className={'bt-drop ' + (playing ? '' : 'paused')}
            onClick={toggle}
            aria-label={playing ? 'Pause tribute music' : 'Play tribute music'}
          >
            <span className="bt-ripple" />
            <span className="bt-ripple" />
            <span className="bt-core" />
          </button>

          <div className="bt-dots">
            {DESKTOP.map((_, i) => (
              <div
                key={slide % 5 === i ? 'active-' + slide : 'dot-' + i}
                className={'bt-dot ' + (slide % 5 === i ? 'active' : '')}
              />
            ))}
          </div>
          <p className="bt-enter">Click anywhere to enter Crystal Tears</p>
        </div>
      )}
    </>,
    document.body
  );
}