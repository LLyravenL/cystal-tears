import React, { useEffect, useRef, useState } from "react";
import { AudioLines, AudioWaveform, Check, ChevronDown, ChevronUp, Eye, Move, Settings2, Volume2, VolumeX } from "lucide-react";
import "./settings.css";

const PANELS = [
  { id: "sound", title: "Sound", kicker: "AUDIO", description: "Set the soundtrack and quiet interface cues.", accent: "#E60012", number: "01", icon: AudioWaveform },
  { id: "motion", title: "Motion", kicker: "MOVEMENT", description: "Choose how much motion the interface uses.", accent: "#0096FF", number: "02", icon: Move },
  { id: "visuals", title: "Visuals", kicker: "ATMOSPHERE", description: "Tune the ambient details around the site.", accent: "#8B00FF", number: "03", icon: Eye },
];

function SwitchRow({ label, description, checked, onChange, icon: Icon, color }) {
  return (
    <div className="experience-setting-row">
      <span className="experience-setting-icon" style={{ "--setting-accent": color }} aria-hidden="true"><Icon size={17} /></span>
      <span className="experience-setting-copy">
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <button
        className={`experience-switch${checked ? " is-on" : ""}`}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      ><i /></button>
      <span className="experience-switch-state">{checked ? "ON" : "OFF"}</span>
    </div>
  );
}

export default function SettingsPage({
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
  const audioRef = useRef(null);
  const current = PANELS[active];

  useEffect(() => () => {
    try { audioRef.current?.close?.(); } catch {}
  }, []);

  const tick = () => {
    if (!interfaceSounds) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = audioRef.current || (audioRef.current = new AudioContext());
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(720, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(500, context.currentTime + 0.045);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.035, context.currentTime + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.055);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.06);
    } catch { /* Audio is optional; blocked contexts should not affect settings. */ }
  };

  const selectPanel = (index) => {
    if (index === active) return;
    setActive((index + PANELS.length) % PANELS.length);
    tick();
  };
  const onMenuKeyDown = (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); selectPanel(active + 1); }
    if (event.key === "ArrowUp") { event.preventDefault(); selectPanel(active - 1); }
    if (event.key === "Home") { event.preventDefault(); selectPanel(0); }
    if (event.key === "End") { event.preventDefault(); selectPanel(PANELS.length - 1); }
  };

  return (
    <section className="experience-settings" aria-labelledby="experience-title" style={{ "--settings-accent": current.accent, "--settings-index": active }}>
      <div className="experience-drift" aria-hidden="true" />
      <header className="experience-header">
        <div>
          <span className="experience-eyebrow">SETTINGS / SITE-WIDE</span>
          <h1 id="experience-title">Site <em>experience</em><b>.</b></h1>
          <p>Sound, motion and atmosphere. Set once, used everywhere.</p>
        </div>
        <span className="experience-counter" aria-live="polite">{current.number}<i> / 03</i></span>
      </header>

      <div className="experience-stage">
        <aside className="experience-wheel" aria-label="Settings categories">
          <span className="experience-ghost-number" aria-hidden="true">{current.number}</span>
          <div className="experience-ribbon" aria-hidden="true"><span>CRYSTAL TEARS · GLOBAL PREFERENCES ·</span></div>
          <div className="experience-dotfield" aria-hidden="true" />
          <div className="experience-menu-window" onKeyDown={onMenuKeyDown}>
            <div className="experience-menu-track" style={{ "--settings-index": active, "--settings-offset": `${-active * 86}px`, "--settings-offset-mobile": `${-active * 64}px` }}>
              {PANELS.map((panel, index) => (
                <button
                  className={`experience-menu-item${active === index ? " is-current" : ""}`}
                  type="button"
                  key={panel.id}
                  aria-current={active === index ? "page" : undefined}
                  aria-label={`${panel.title} settings`}
                  tabIndex={active === index ? 0 : -1}
                  onClick={() => selectPanel(index)}
                >
                  <span className="experience-menu-bar" style={{ "--item-accent": panel.accent }} />
                  <span className="experience-menu-index">{panel.number}</span>
                  <span className="experience-menu-title">{panel.kicker}</span>
                  <span className="experience-menu-icon" style={{ "--item-accent": panel.accent }}><panel.icon size={20} /></span>
                </button>
              ))}
            </div>
          </div>
          <div className="experience-wheel-hint"><ChevronUp size={14} /> ARROW KEYS <ChevronDown size={14} /></div>
        </aside>

        <section className="experience-detail" aria-live="polite" aria-label={`${current.title} settings`}>
          <div className="experience-wipe" key={`wipe-${active}`} style={{ "--settings-accent": current.accent }} aria-hidden="true" />
          <div className="experience-detail-top">
            <span className="experience-detail-icon" style={{ "--settings-accent": current.accent }}><current.icon size={23} /></span>
            <span className="experience-detail-label">{current.kicker} / GLOBAL</span>
            <span className="experience-detail-number">{current.number}</span>
          </div>
          <h2 key={`title-${active}`}>{current.title}</h2>
          <p className="experience-detail-description">{current.description}</p>
          <div className="experience-options" key={`options-${active}`}>
            {current.id === "sound" && <>
              <SwitchRow label="Background music" description="Keep the site soundtrack playing between pages." checked={musicEnabled} onChange={setMusicEnabled} icon={musicEnabled ? Volume2 : VolumeX} color={current.accent} />
              <SwitchRow label="Navigation tick" description="A quiet cue when you switch settings categories." checked={interfaceSounds} onChange={setInterfaceSounds} icon={AudioLines} color={current.accent} />
            </>}
            {current.id === "motion" && <>
              <SwitchRow label="Reduce motion" description="Tones down page transitions and animated interface details." checked={reducedMotion} onChange={setReducedMotion} icon={Move} color={current.accent} />
              <p className="experience-note">Your device’s reduced-motion preference is always respected too.</p>
            </>}
            {current.id === "visuals" && <>
              <SwitchRow label="Ambient particles" description="Show the floating background details around the site." checked={ambientVisuals} onChange={setAmbientVisuals} icon={Eye} color={current.accent} />
              <p className="experience-note">The artwork and page backgrounds stay unchanged.</p>
            </>}
          </div>
          <div className="experience-footnote"><Settings2 size={13} /> SAVED ON THIS DEVICE</div>
        </section>
      </div>

      <footer className="experience-ticker" aria-hidden="true">
        <div><span>SOUND · MOTION · VISUALS · YOUR SITE, YOUR SETUP · </span><span>SOUND · MOTION · VISUALS · YOUR SITE, YOUR SETUP · </span></div>
      </footer>
    </section>
  );
}
