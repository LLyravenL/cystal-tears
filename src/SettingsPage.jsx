import React, { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, AudioWaveform, Check, ChevronDown, ChevronUp, Eye, Move, Settings2, Volume2, VolumeX, X } from "lucide-react";
import "./settings.css";

const PANELS = [
  { id: "sound", title: "Sound", subtitle: "The soundtrack to your little world.", accent: "#eb586e", number: "01", icon: AudioWaveform },
  { id: "motion", title: "Motion", subtitle: "A little speed, never too much.", accent: "#8b5cf6", number: "02", icon: Move },
  { id: "visuals", title: "Visuals", subtitle: "Shape the atmosphere around you.", accent: "#23a873", number: "03", icon: Eye },
];

function SettingToggle({ label, description, checked, onChange, icon: Icon, accent }) {
  return (
    <div className="aero-setting-row">
      <span className="aero-setting-icon" style={{ "--row-accent": accent }} aria-hidden="true"><Icon size={19} /></span>
      <span className="aero-setting-copy"><strong>{label}</strong><small>{description}</small></span>
      <button
        className={`aero-toggle${checked ? " is-on" : ""}`}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      ><span className="aero-toggle-knob" /></button>
      <span className={`aero-toggle-label${checked ? " is-on" : ""}`}>{checked ? "ON" : "OFF"}</span>
    </div>
  );
}

export default function SettingsPage({
  onClose,
  musicEnabled,
  setMusicEnabled,
  interfaceSounds,
  setInterfaceSounds,
  reducedMotion,
  setReducedMotion,
  ambientVisuals,
  setAmbientVisuals,
}) {
  const [active, setActive] = useState(0);
  const [wavePulse, setWavePulse] = useState(0);
  const audioRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const roomRef = useRef(null);
  const closeRef = useRef(null);
  const lastTouchY = useRef(null);
  const wheelLocked = useRef(false);
  const current = PANELS[active];

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    const onEscape = (event) => { if (event.key === "Escape") onCloseRef.current?.(); };
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("keydown", onEscape);
      try { audioRef.current?.close?.(); } catch {}
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  const tick = useCallback(() => {
    if (!interfaceSounds) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = audioRef.current || (audioRef.current = new AudioContext());
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(710, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(430, context.currentTime + 0.075);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, context.currentTime + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.09);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.095);
    } catch { /* Optional UI audio never blocks navigation. */ }
  }, [interfaceSounds]);

  const selectPanel = useCallback((index) => {
    const next = (index + PANELS.length) % PANELS.length;
    if (next === active) return;
    setActive(next);
    setWavePulse((pulse) => pulse + 1);
    tick();
  }, [active, tick]);

  const moveBy = useCallback((delta) => selectPanel(active + delta), [active, selectPanel]);
  const onWheel = (event) => {
    if (Math.abs(event.deltaY) < 18 || wheelLocked.current) return;
    event.preventDefault();
    wheelLocked.current = true;
    moveBy(event.deltaY > 0 ? 1 : -1);
    window.setTimeout(() => { wheelLocked.current = false; }, 560);
  };
  const onKeyDown = (event) => {
    if (event.key === "ArrowDown" || event.key === "PageDown") { event.preventDefault(); moveBy(1); }
    else if (event.key === "ArrowUp" || event.key === "PageUp") { event.preventDefault(); moveBy(-1); }
    else if (event.key === "Home") { event.preventDefault(); selectPanel(0); }
    else if (event.key === "End") { event.preventDefault(); selectPanel(PANELS.length - 1); }
    else if (event.key === "Tab" && roomRef.current) {
      const focusable = [...roomRef.current.querySelectorAll('button:not([disabled]), [tabindex="0"]')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };
  const onTouchStart = (event) => { lastTouchY.current = event.touches[0]?.clientY ?? null; };
  const onTouchEnd = (event) => {
    const endY = event.changedTouches[0]?.clientY;
    if (lastTouchY.current == null || endY == null) return;
    const delta = lastTouchY.current - endY;
    if (Math.abs(delta) > 44) moveBy(delta > 0 ? 1 : -1);
    lastTouchY.current = null;
  };

  return (
    <section
      ref={roomRef}
      className="aero-settings-room"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aero-settings-title"
      tabIndex={-1}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{ "--panel-accent": current.accent, "--panel-index": active }}
    >
      <div className="aero-sky" aria-hidden="true" />
      <div className="aero-cloud aero-cloud-one" aria-hidden="true" />
      <div className="aero-cloud aero-cloud-two" aria-hidden="true" />
      <div className="aero-sun-glow" aria-hidden="true" />
      <svg className={`aero-wave-field phase-${active}`} viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="aero-wave-blue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#72e5ff" stopOpacity=".67" /><stop offset=".55" stopColor="#25a9ff" stopOpacity=".27" /><stop offset="1" stopColor="#ffffff" stopOpacity=".12" /></linearGradient>
          <linearGradient id="aero-wave-white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".82" /><stop offset="1" stopColor="#a9f2ff" stopOpacity=".09" /></linearGradient>
          <linearGradient id="aero-wave-lime" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#e6ffaf" stopOpacity=".1" /><stop offset=".55" stopColor="#baff70" stopOpacity=".35" /><stop offset="1" stopColor="#ffffff" stopOpacity=".12" /></linearGradient>
        </defs>
        <path className="aero-wave aero-wave-back" fill="url(#aero-wave-white)" d="M-80 595 C175 470 272 707 520 608 C770 507 832 433 1092 542 C1318 637 1442 563 1680 459 L1680 1050 L-80 1050Z" />
        <path className="aero-wave aero-wave-mid" fill="url(#aero-wave-blue)" d="M-80 684 C168 594 302 767 536 684 C810 586 886 501 1092 610 C1322 731 1476 676 1680 574 L1680 1050 L-80 1050Z" />
        <path className="aero-wave aero-wave-front" fill="url(#aero-wave-lime)" d="M-80 747 C179 657 315 855 582 751 C817 659 969 641 1165 728 C1363 816 1501 779 1680 716 L1680 1050 L-80 1050Z" />
        <path className="aero-wave-highlight" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="3" d="M-40 618 C175 498 274 727 527 630 C770 538 851 468 1090 568 C1314 661 1463 589 1640 493" />
      </svg>
      <div className="aero-bubble-field" aria-hidden="true">
        {Array.from({ length: 16 }, (_, index) => <i key={index} style={{ "--bubble-index": index, "--bubble-size": `${14 + (index % 4) * 7}px`, "--bubble-left": `${(index * 6.7) % 100}%`, "--bubble-duration": `${10 + index * 0.8}s`, "--bubble-delay": `${-index * 0.79}s` }} />)}
      </div>
      <div className="aero-wave-ripple" key={wavePulse} aria-hidden="true" />

      <div className="aero-settings-shell">
        <aside className="aero-settings-rail" aria-label="Settings navigation">
          <button ref={closeRef} className="aero-settings-mark" type="button" onClick={onClose} aria-label="Close settings and return to the site">
            <img src="/site-icon.jpg" alt="" /><span className="aero-mark-glint" />
          </button>
          <div className="aero-rail-caption">EXPERIENCE</div>
          <nav className="aero-category-list" aria-label="Settings categories">
            {PANELS.map((panel, index) => {
              const Icon = panel.icon;
              return <button
                key={panel.id}
                type="button"
                className={`aero-category${active === index ? " is-active" : ""}`}
                aria-current={active === index ? "page" : undefined}
                aria-label={`${panel.title} settings`}
                onClick={() => selectPanel(index)}
                style={{ "--category-accent": panel.accent }}
              >
                <span className="aero-category-number">{panel.number}</span>
                <span className="aero-category-icon"><Icon size={19} /></span>
                <span className="aero-category-name">{panel.title}</span>
                <span className="aero-category-gloss" />
              </button>;
            })}
          </nav>
          <div className="aero-rail-bottom"><span className="aero-online-dot" />LOCAL SETTINGS</div>
        </aside>

        <main className="aero-settings-main">
          <header className="aero-settings-topbar">
            <div className="aero-brand-lockup"><span className="aero-brand-orb"><Settings2 size={18} /></span><span>CRYSTAL TEARS <i>·</i> SYSTEM SETUP</span></div>
            <div className="aero-speed-readout"><span>PROFILE</span><b>{current.number}</b><span>/ 03</span></div>
            <button className="aero-close-button" type="button" onClick={onClose}><span>BACK TO SITE</span><X size={17} /></button>
          </header>

          <div className="aero-settings-content">
            <div className="aero-copy-column">
              <div className="aero-page-kicker"><span className="aero-kicker-line" />GLOBAL PREFERENCES / {current.number}</div>
              <h1 id="aero-settings-title">SITE<br /><span>EXPERIENCE</span><b>✦</b></h1>
              <p className="aero-page-description">Tune the feel of your little world.<br />Changes are saved on this device.</p>
              <div className="aero-scroll-cue"><span className="aero-scroll-ring"><ChevronDown size={14} /></span><span>SCROLL OR SWIPE<br /><b>TO CHANGE CATEGORY</b></span></div>
            </div>

            <section className="aero-control-card" aria-label={`${current.title} settings`} aria-live="polite">
              <div className="aero-card-gloss" aria-hidden="true" />
              <div className="aero-card-topline"><span className="aero-card-status"><i /> SETTINGS ACTIVE</span><span className="aero-card-index">{current.number}<small> / 03</small></span></div>
              <div className="aero-card-heading">
                <span className="aero-large-icon" style={{ "--category-accent": current.accent }}><current.icon size={28} /></span>
                <div><span className="aero-card-eyebrow">CATEGORY / {current.number}</span><h2 key={`heading-${active}`}>{current.title}</h2><p>{current.subtitle}</p></div>
              </div>
              <div className="aero-control-list" key={`list-${active}`}>
                {current.id === "sound" && <>
                  <SettingToggle label="Background music" description="Let the site soundtrack play between pages." checked={musicEnabled} onChange={setMusicEnabled} icon={musicEnabled ? Volume2 : VolumeX} accent={current.accent} />
                  <SettingToggle label="Navigation sound" description="A soft sonic tick as you move through settings." checked={interfaceSounds} onChange={setInterfaceSounds} icon={AudioLines} accent={current.accent} />
                </>}
                {current.id === "motion" && <>
                  <SettingToggle label="Reduce motion" description="Soften transitions and animated details across the site." checked={reducedMotion} onChange={setReducedMotion} icon={Move} accent={current.accent} />
                  <div className="aero-info-pill"><Check size={15} /> Your device’s accessibility preference is respected too.</div>
                </>}
                {current.id === "visuals" && <>
                  <SettingToggle label="Ambient bubbles" description="Show the soft floating details around your pages." checked={ambientVisuals} onChange={setAmbientVisuals} icon={Eye} accent={current.accent} />
                  <div className="aero-info-pill"><Check size={15} /> Artwork and page backgrounds are unchanged.</div>
                </>}
              </div>
              <div className="aero-card-bottom"><span>CRYSTAL TEARS OS</span><span>PERSONALIZED FOR YOU <i>✦</i></span></div>
            </section>

            <div className="aero-orbit-art" aria-hidden="true">
              <span className="aero-orbit orbit-one" /><span className="aero-orbit orbit-two" /><span className="aero-orbit orbit-three" />
              <span className="aero-glass-sphere"><i /><b /></span><span className="aero-orbit-caption">FEEL THE FLOW</span>
            </div>
          </div>

          <footer className="aero-settings-footer"><span>01 — SOUND</span><span className="aero-footer-track"><i style={{ transform: `translateX(${active * 100}%)` }} /></span><span>03 — VISUALS</span><span className="aero-footer-note">A LITTLE ESCAPE, EVERY DAY</span></footer>
        </main>
      </div>
    </section>
  );
}
