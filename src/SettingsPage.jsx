import React, { useEffect, useMemo, useRef, useState } from "react";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import {
  AudioLines, AudioWaveform, BadgeCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CircleHelp, Clapperboard, Compass, Database, Eye, Gamepad2, Gauge, History, Keyboard, Languages,
  Link2, LockKeyhole, MonitorCog, Move, Palette, Search, Settings2, Sparkles, UserRound, Volume2,
  VolumeX, Waves, X,
} from "lucide-react";
import { GRAPHICS_DEFAULTS, GRAPHICS_PRESETS, SOUND_DEFAULTS, WATCH_DEFAULTS } from "./site-preferences.js";
import "./settings.css";

const GROUPS = [
  { title: "Your account", items: [
    { id: "profile", label: "Profile & privacy", icon: UserRound, description: "Your corner of Crystal Tears.", search: "account profile privacy sign in" },
    { id: "connected", label: "Connected accounts", icon: Link2, search: "anilist myanimelist connect accounts" },
    { id: "data", label: "Data management", icon: Database, search: "export backup reset preferences" },
  ] },
  { title: "Preferences", items: [
    { id: "browsing", label: "Browsing", icon: Compass, search: "browsing bubbles ambient effects" },
    { id: "graphics", label: "Graphics", icon: MonitorCog, search: "graphics quality low medium high ultra visuals waves glass" },
    { id: "language", label: "Language", icon: Languages, search: "language locale interface english" },
    { id: "watching", label: "Watching", icon: Clapperboard, search: "watching provider subtitles dub playback" },
    { id: "history", label: "History & progress", icon: History, search: "watch history progress clear local" },
    { id: "sounds", label: "Sounds", icon: AudioWaveform, search: "sounds audio music volume tick" },
    { id: "motion", label: "Motion", icon: Move, search: "motion animation accessibility reduced" },
  ] },
  { title: "Shortcuts", items: [
    { id: "shortcuts-general", label: "General", icon: Keyboard, search: "keyboard shortcuts general navigation arrows home end" },
    { id: "shortcuts-watching", label: "Watching", icon: Clapperboard, search: "keyboard shortcuts watching episode" },
    { id: "shortcuts-player", label: "Player", icon: Gamepad2, search: "keyboard shortcuts player controls" },
  ] },
];
const PANELS = Object.fromEntries(GROUPS.flatMap((group) => group.items.map((item) => [item.id, item])));
const DESCRIPTIONS = {
  profile: "Your little corner of Crystal Tears.", connected: "Keep your anime accounts in sync.", data: "Your settings, exports and device-only history.",
  browsing: "Make the world around your pages feel just right.", graphics: "Find the sweet spot between speed, shine and detail.", language: "Choose the words you see around the site.",
  watching: "Set the defaults for the next story you open.", history: "Pick up where you left off — or start fresh.", sounds: "Tune the soundtrack and the little sounds in between.", motion: "Keep the flow, or slow things down.",
  "shortcuts-general": "Little ways to get around the settings bay.", "shortcuts-watching": "Playback keys vary with each video source.", "shortcuts-player": "Your video source provides its own playback controls.",
};
const PROVIDERS = [
  ["mclaren", "McLaren · AniEmbed"], ["koenigsegg", "Koenigsegg · Anixo"], ["bugatti", "Bugatti"],
  ["astonmartin", "Aston Martin · AniGato"], ["pagani", "Pagani"], ["hennessey", "Hennessey"],
  ["porsche", "Porsche · Lunar"], ["ferrari", "Ferrari"],
];
const PRESET_META = {
  low: { title: "LOW", blurb: "Speed first · fewer effects", icon: Gauge },
  medium: { title: "MEDIUM", blurb: "Balanced everyday setup", icon: Settings2 },
  high: { title: "HIGH", blurb: "Full visual experience", icon: Sparkles },
  ultra: { title: "ULTRA", blurb: "Maximum atmosphere", icon: BadgeCheck },
};

function SettingsSwitch({ label, description, checked, onChange, icon: Icon = CheckIcon }) {
  return <div className="os-setting-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-row-icon" aria-hidden="true"><Icon size={18} /></span>
    <span className="os-row-copy"><strong>{label}</strong><small>{description}</small></span>
    <button type="button" className={`os-switch${checked ? " is-on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><i /></button>
    <span className={`os-state${checked ? " is-on" : ""}`}>{checked ? "ON" : "OFF"}</span>
  </div>;
}
function CheckIcon() { return <BadgeCheck size={18} />; }

function SettingsRange({ label, description, value, min = 0, max = 100, unit = "%", onChange }) {
  return <label className="os-range-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-range-icon" aria-hidden="true"><Gauge size={17} /></span>
    <span className="os-range-copy"><strong>{label}</strong><small>{description}</small></span>
    <span className="os-range-number">{value}{unit}</span>
    <input type="range" min={min} max={max} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}
function SettingsSelect({ label, description, value, options, onChange }) {
  return <label className="os-select-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-row-icon" aria-hidden="true"><Settings2 size={18} /></span>
    <span className="os-row-copy"><strong>{label}</strong><small>{description}</small></span>
    <select value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>{options.map(([key, title]) => <option value={key} key={key}>{title}</option>)}</select>
  </label>;
}
function SectionHeading({ children, aside }) { return <div className="os-section-heading"><h3>{children}</h3>{aside && <span>{aside}</span>}</div>; }
function InfoCard({ icon: Icon = CircleHelp, title, children, action }) {
  return <div className="os-info-card"><span className="os-info-icon"><Icon size={19} /></span><div><strong>{title}</strong><p>{children}</p>{action}</div></div>;
}

export default function SettingsPage({
  onClose, onOpenProfile, onClearHistory, historyCount = 0, account,
  musicEnabled, setMusicEnabled, musicVolume = SOUND_DEFAULTS.musicVolume, setMusicVolume,
  interfaceSounds, setInterfaceSounds, interfaceVolume = SOUND_DEFAULTS.interfaceVolume, setInterfaceVolume,
  reducedMotion, setReducedMotion, graphics = GRAPHICS_DEFAULTS, setGraphics,
  watchPreferences = WATCH_DEFAULTS, setWatchPreferences,
}) {
  const [started, setStarted] = useState(false);
  const [openGroup, setOpenGroup] = useState(GROUPS[1].title);
  const [activeId, setActiveId] = useState("graphics");
  const [inspectedSetting, setInspectedSetting] = useState(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  // The console layout is a desktop idea; small screens keep the stacked settings room they already have.
  const [consoleMode, setConsoleMode] = useState(true);
  const roomRef = useRef(null);
  const closeRef = useRef(null);
  const startRef = useRef(null);
  const searchRef = useRef(null);
  const audioRef = useRef(null);
  const optionRefs = useRef({});
  const groupRefs = useRef({});
  const padRef = useRef(null);
  const closeCallback = useRef(onClose);
  closeCallback.current = onClose;
  const interfaceSoundRef = useRef(interfaceSounds);
  interfaceSoundRef.current = interfaceSounds;
  const previousFocus = useRef(null);
  const active = PANELS[activeId] || PANELS.graphics;
  const user = account?.auth?.user;
  const accountName = user?.name || "Guest";
  const accountProvider = account?.provider || account?.auth?.provider || "";
  const filteredGroups = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return GROUPS;
    return GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => `${item.label} ${item.search} ${group.title}`.toLowerCase().includes(search)) })).filter((group) => group.items.length);
  }, [query]);
  const visibleItems = filteredGroups.flatMap((group) => group.items);
  const allItems = GROUPS.flatMap((group) => group.items);
  const selectorItems = visibleItems.length ? visibleItems : allItems;
  const activeGroup = GROUPS.find((group) => group.items.some((item) => item.id === activeId)) || GROUPS[1];
  // Desktop console: box one lists the groups, box two lists that group's options and box three
  // expands whichever option is chosen. One group is always "open", exactly like the reference art.
  const openGroupData = GROUPS.find((group) => group.title === openGroup) || activeGroup;
  const openIndex = Math.max(0, GROUPS.findIndex((group) => group.title === openGroupData.title));
  const groupNumber = String(openIndex + 1).padStart(2, "0");
  const groupRail = GROUPS.map((group) => ({ ...group, items: !query.trim() ? group.items : group.items.filter((item) => visibleItems.some((entry) => entry.id === item.id)) })).filter((group) => group.items.length);
  const searchMatches = visibleItems.length ? visibleItems : allItems;
  const activeOptionIndex = Math.max(0, openGroupData.items.findIndex((item) => item.id === activeId));
  const optionNumber = String(activeOptionIndex + 1).padStart(2, "0");
  // While searching, box two narrows to the matching options so the console stays a funnel.
  const listingItems = query.trim()
    ? openGroupData.items.filter((item) => visibleItems.some((entry) => entry.id === item.id))
    : openGroupData.items;
  const groupFiltered = Boolean(query.trim()) && !listingItems.length;
  const openGroupCount = openGroupData.items.length;
  const groupSummary = openGroupData.title === "Your account"
    ? "Sign-in, saved data and the accounts you link."
    : openGroupData.title === "Preferences"
      ? "Everyday comfort: looks, sound, language and motion."
      : "Keyboard and player keys you can lean on.";

  useEffect(() => {
    const owner = GROUPS.find((group) => group.items.some((item) => item.id === activeId));
    if (owner && owner.title !== openGroup) setOpenGroup(owner.title);
  }, [activeId]);

  useEffect(() => {
    optionRefs.current[activeId]?.scrollIntoView?.({ block: "nearest", inline: "center", behavior: reducedMotion ? "auto" : "smooth" });
  }, [activeId, query, reducedMotion]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const query900 = window.matchMedia("(max-width: 900px)");
    const sync = () => setConsoleMode(!query900.matches);
    sync();
    query900.addEventListener("change", sync);
    return () => query900.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    previousFocus.current = document.activeElement;
    startRef.current?.focus({ preventScroll: true });
    const shortcuts = (event) => {
      if (event.key === "Escape") closeCallback.current?.();
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", shortcuts);
    return () => {
      document.removeEventListener("keydown", shortcuts);
      try { audioRef.current?.close?.(); } catch {}
      previousFocus.current?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!started) startRef.current?.focus({ preventScroll: true });
    else optionRefs.current[activeId]?.focus({ preventScroll: true });
  }, [started]);

  const playTick = () => {
    if (!interfaceSoundRef.current) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = audioRef.current || (audioRef.current = new AudioContext());
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(740, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(480, context.currentTime + .07);
      gain.gain.setValueAtTime(.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(.0001, .035 * (interfaceVolume / 35)), context.currentTime + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .08);
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + .085);
    } catch { /* Navigation audio is optional. */ }
  };
  const choosePanel = (id) => {
    if (id === activeId) return;
    setActiveId(id);
    setInspectedSetting(null);
    playTick();
  };
  const inspectSetting = (event) => {
    const option = event.target.closest?.("[data-setting-label]");
    if (!option) return;
    const label = option.dataset.settingLabel;
    const description = option.dataset.settingDescription || "This option is saved on this device and takes effect immediately.";
    setInspectedSetting((current) => current?.label === label && current?.description === description ? current : { label, description });
  };
  const openPanel = (id = activeId) => {
    choosePanel(id);
    optionRefs.current[id]?.focus({ preventScroll: true });
  };
  const focusPanel = (id) => {
    choosePanel(id);
    optionRefs.current[id]?.focus({ preventScroll: true });
  };
  // Box one moves the console: the chosen group takes over box two and the chosen option fills box three.
  const openGroupMenu = (title, focus = false) => {
    if (title === openGroup) return;
    setOpenGroup(title);
    setInspectedSetting(null);
    playTick();
    const group = GROUPS.find((entry) => entry.title === title);
    const first = group?.items[0];
    if (first && !group.items.some((item) => item.id === activeId)) setActiveId(first.id);
    if (focus) window.requestAnimationFrame(() => groupRefs.current[title]?.focus({ preventScroll: true }));
  };
  const stepOption = (direction) => {
    if (!searchMatches.length) return;
    const at = Math.max(0, searchMatches.findIndex((item) => item.id === activeId));
    const next = searchMatches[(at + direction + searchMatches.length) % searchMatches.length];
    choosePanel(next.id);
    window.requestAnimationFrame(() => optionRefs.current[next.id]?.focus({ preventScroll: true }));
  };
  const stepGroup = (direction) => {
    const list = groupRail.length ? groupRail : GROUPS;
    const at = Math.max(0, list.findIndex((group) => group.title === openGroupData.title));
    openGroupMenu(list[(at + direction + list.length) % list.length].title, true);
  };
  useEffect(() => {
    if (query.trim() && visibleItems.length && !visibleItems.some((item) => item.id === activeId)) choosePanel(visibleItems[0].id);
  }, [query]);
  useEffect(() => {
    if (!query.trim()) return;
    const owner = GROUPS.find((group) => group.items.some((item) => item.id === activeId));
    if (owner && owner.title !== openGroup) setOpenGroup(owner.title);
  }, [query]);
  const setGraphic = (name, value) => setGraphics((current) => ({ ...current, [name]: value, preset: "custom" }));
  const setWatchPref = (name, value) => setWatchPreferences((current) => ({ ...current, [name]: value }));
  const resetSettings = () => {
    if (!window.confirm("Restore all site settings to their defaults? Your watch history and account connections will not be changed.")) return;
    setGraphics({ ...GRAPHICS_DEFAULTS });
    setMusicEnabled(true);
    setMusicVolume(SOUND_DEFAULTS.musicVolume);
    setInterfaceSounds(true);
    setInterfaceVolume(SOUND_DEFAULTS.interfaceVolume);
    setReducedMotion(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setWatchPreferences({ ...WATCH_DEFAULTS });
    setToast("Settings restored to defaults.");
  };
  const exportSettings = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      musicEnabled, musicVolume, interfaceSounds, interfaceVolume, reducedMotion,
      graphics, watchPreferences,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "crystal-tears-settings.json"; link.click();
    URL.revokeObjectURL(url);
    setToast("Your settings export is ready.");
  };
  const clearHistory = () => {
    if (!window.confirm(`Clear ${historyCount} locally saved watch-history ${historyCount === 1 ? "entry" : "entries"}? This cannot be undone.`)) return;
    onClearHistory?.();
    setToast("Local watch history cleared.");
  };
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const onKeyDown = (event) => {
    const target = event.target;
    const inOverview = Boolean(target.closest?.(".ct-console-groups, .ct-settings-overview"));
    const inMenu = Boolean(target.closest?.(".ct-console-menu"));
    const inDetail = Boolean(target.closest?.(".ct-console-detail"));
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
    if (inOverview && !typing && ["ArrowDown", "ArrowRight"].includes(event.key)) {
      event.preventDefault(); stepGroup(1);
    } else if (inOverview && !typing && ["ArrowUp", "ArrowLeft"].includes(event.key)) {
      event.preventDefault(); stepGroup(-1);
    } else if (inOverview && !typing && event.key === "Home") {
      event.preventDefault(); openGroupMenu(GROUPS[0].title, true);
    } else if (inOverview && !typing && event.key === "End") {
      event.preventDefault(); openGroupMenu(GROUPS[GROUPS.length - 1].title, true);
    } else if (inMenu && !typing && ["ArrowDown", "ArrowRight"].includes(event.key)) {
      event.preventDefault(); stepOption(1);
    } else if (inMenu && !typing && ["ArrowUp", "ArrowLeft"].includes(event.key)) {
      event.preventDefault(); stepOption(-1);
    } else if (inMenu && !typing && ["Enter", " "].includes(event.key)) {
      event.preventDefault(); openPanel(activeId);
    } else if (inDetail && !typing && ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(event.key) && !target.closest?.(".ct-console-pad")) {
      event.preventDefault();
      if (["ArrowUp", "ArrowLeft"].includes(event.key)) stepOption(-1); else stepOption(1);
    } else if (event.key === "Enter" && target === searchRef.current && visibleItems.length) {
      event.preventDefault(); openPanel(visibleItems[0].id);
    }
    if (event.key === "Tab" && roomRef.current) {
      const focusable = [...roomRef.current.querySelectorAll('button:not([disabled]):not([tabindex="-1"]),input:not([disabled]),select:not([disabled]),[tabindex="0"]')];
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };

  const categoryBody = () => {
    switch (activeId) {
      case "graphics": return <>
        <SectionHeading aside="PRESETS APPLY A COMPLETE VISUAL PROFILE">Graphics quality</SectionHeading>
        <p className="os-panel-intro">Choose a game-style preset, then fine-tune every visual effect below. Editing any option switches the profile to Custom.</p>
        <div className="os-preset-grid" role="group" aria-label="Graphics quality preset">
          {Object.entries(PRESET_META).map(([key, preset]) => {
            const Icon = preset.icon;
            return <button type="button" key={key} onClick={() => setGraphics({ ...GRAPHICS_PRESETS[key] })} className={`os-preset-card${graphics.preset === key ? " is-selected" : ""}`} aria-pressed={graphics.preset === key} data-setting-label={`${preset.title} profile`} data-setting-description={preset.blurb}>
              <span className="os-preset-top"><Icon size={18} /><i>{graphics.preset === key ? "ACTIVE" : key === "ultra" ? "MAX" : ""}</i></span>
              <strong>{preset.title}</strong><small>{preset.blurb}</small>
              <span className="os-preset-meter"><i style={{ width: `${({ low: 25, medium: 50, high: 75, ultra: 100 })[key]}%` }} /></span>
            </button>;
          })}
        </div>
        {graphics.preset === "custom" && <div className="os-custom-note"><Settings2 size={14} /> CUSTOM PROFILE <span>Individual values are in control</span></div>}
        <SectionHeading aside="BACKGROUND & ATMOSPHERE">Environment</SectionHeading>
        <SettingsSwitch label="Animated wave backdrop" description="Show the flowing water ribbons behind full-screen settings." icon={Waves} checked={graphics.backgroundWaves} onChange={(value) => setGraphic("backgroundWaves", value)} />
        <SettingsSwitch label="Floating glass bubbles" description="Decorative bubbles drift through the website background." icon={Sparkles} checked={graphics.ambientBubbles} onChange={(value) => setGraphic("ambientBubbles", value)} />
        <SettingsSwitch label="Parallax scenery" description="Allow decorative backdrops to shift gently with the page." icon={Move} checked={graphics.parallaxBackdrop} onChange={(value) => setGraphic("parallaxBackdrop", value)} />
        <SettingsRange label="Particle density" description="How many ambient bubbles appear at once." value={graphics.ambientParticles} onChange={(value) => setGraphic("ambientParticles", value)} />
        <SettingsRange label="Background brightness" description="Adjust the luminosity of the site’s ambient backdrop." value={graphics.backgroundBrightness} onChange={(value) => setGraphic("backgroundBrightness", value)} />
        <SectionHeading aside="SURFACES & LIGHT">Interface rendering</SectionHeading>
        <SettingsSwitch label="Frosted glass panels" description="Use translucent glass surfaces and background blur." icon={MonitorCog} checked={graphics.glassPanels} onChange={(value) => setGraphic("glassPanels", value)} />
        <SettingsRange label="Glass blur quality" description="Lower values are lighter on older devices." value={graphics.glassBlur} max={32} unit=" px" onChange={(value) => setGraphic("glassBlur", value)} />
        <SettingsSwitch label="Specular reflections" description="Add glossy highlights to glass and control surfaces." icon={Eye} checked={graphics.reflections} onChange={(value) => setGraphic("reflections", value)} />
        <SettingsSwitch label="Soft depth shadows" description="Give cards and controls a little lift from the background." icon={Palette} checked={graphics.softShadows} onChange={(value) => setGraphic("softShadows", value)} />
        <SettingsSwitch label="Glow and bloom" description="Add a soft luminous edge to selected interface details." icon={Sparkles} checked={graphics.glowEffects} onChange={(value) => setGraphic("glowEffects", value)} />
        <SettingsRange label="Glow intensity" description="Set the strength of highlights and ambient light." value={graphics.glowIntensity} onChange={(value) => setGraphic("glowIntensity", value)} />
        <SectionHeading aside="DETAIL & MOTION">Fine tuning</SectionHeading>
        <SettingsSelect label="Artwork sharpness" description="Choose how cover and banner artwork is rendered." value={graphics.artworkQuality} options={[["soft", "Soft"], ["balanced", "Balanced"], ["crisp", "Crisp"]]} onChange={(value) => setGraphic("artworkQuality", value)} />
        <SettingsSelect label="Layout density" description="Set the general breathing room in control surfaces." value={graphics.layoutDensity || "comfortable"} options={[["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]]} onChange={(value) => setGraphic("layoutDensity", value)} />
        <SettingsSwitch label="Animated transitions" description="Use smooth page transitions and selection movement." icon={Move} checked={graphics.pageTransitions} onChange={(value) => setGraphic("pageTransitions", value)} />
        <InfoCard icon={CircleHelp} title="A note on image quality">Artwork comes from its original source; this option adjusts local display sharpness only.</InfoCard>
      </>;
      case "sounds": return <>
        <SectionHeading>Sound & volume</SectionHeading>
        <p className="os-panel-intro">Set the site soundtrack and small interface cues independently.</p>
        <SettingsSwitch label="Background music" description="Keep the Crystal Tears soundtrack playing as you browse." icon={musicEnabled ? Volume2 : VolumeX} checked={musicEnabled} onChange={setMusicEnabled} />
        <SettingsRange label="Music volume" description="The site soundtrack fades with page context at this level." value={musicVolume} onChange={setMusicVolume} />
        <SettingsSwitch label="Interface sounds" description="Play a soft tick as you move through settings." icon={AudioLines} checked={interfaceSounds} onChange={setInterfaceSounds} />
        <SettingsRange label="Interface sound level" description="Set the volume of navigation cues." value={interfaceVolume} onChange={setInterfaceVolume} />
        <InfoCard icon={AudioWaveform} title="Sound is optional">Your browser may require one tap before it allows the background soundtrack to start.</InfoCard>
      </>;
      case "motion": return <>
        <SectionHeading>Motion & accessibility</SectionHeading>
        <p className="os-panel-intro">Keep the interface lively, or dial back movement across the site.</p>
        <SettingsSwitch label="Reduce motion" description="Reduce transitions and animated interface details everywhere." icon={Move} checked={reducedMotion} onChange={setReducedMotion} />
        <SettingsSwitch label="Animated transitions" description="Allow animated page changes and category movement." icon={Waves} checked={graphics.pageTransitions} onChange={(value) => setGraphic("pageTransitions", value)} />
        <InfoCard icon={BadgeCheck} title="Accessibility comes first">Your device’s Reduce Motion setting is respected even when this switch is off.</InfoCard>
      </>;
      case "browsing": return <>
        <SectionHeading>Browsing preferences</SectionHeading>
        <p className="os-panel-intro">Tune the ambient details around pages. These options never hide anime artwork or page content.</p>
        <SettingsSwitch label="Floating bubbles" description="Show the soft ambient bubbles in the site background." icon={Sparkles} checked={graphics.ambientBubbles} onChange={(value) => setGraphic("ambientBubbles", value)} />
        <SettingsRange label="Bubble density" description="Control how many glass bubbles float at once." value={graphics.ambientParticles} onChange={(value) => setGraphic("ambientParticles", value)} />
        <SettingsSwitch label="Parallax scenery" description="Let decorative backdrops shift gently as you explore." icon={Move} checked={graphics.parallaxBackdrop} onChange={(value) => setGraphic("parallaxBackdrop", value)} />
        <InfoCard icon={Compass} title="A calm place to wander">Turn ambient details off whenever you want a quieter page.</InfoCard>
      </>;
      case "watching": return <>
        <SectionHeading>Watching defaults</SectionHeading>
        <p className="os-panel-intro">These defaults are used when you open a title. You can still change both on each watch page.</p>
        <SettingsSelect label="Preferred audio" description="The default audio choice for newly opened titles." value={watchPreferences.defaultVariant === "dub" ? "dub" : "sub"} options={[["sub", "Subtitled"], ["dub", "Dubbed"]]} onChange={(value) => setWatchPref("defaultVariant", value)} />
        <SettingsSelect label="Preferred player" description="The default provider when opening a title to watch." value={PROVIDERS.some(([key]) => key === watchPreferences.defaultProvider) ? watchPreferences.defaultProvider : "mclaren"} options={PROVIDERS} onChange={(value) => setWatchPref("defaultProvider", value)} />
        <InfoCard icon={Clapperboard} title="You’re always in control">The selected provider and audio can still be changed from the watch page.</InfoCard>
      </>;
      case "profile": return <>
        <SectionHeading>Your account</SectionHeading>
        <div className="os-account-card"><span className="os-avatar">{accountName.slice(0, 1).toUpperCase()}</span><div><strong>{accountName}</strong><small>{user ? `Connected with ${accountProvider || "your anime profile"}` : "Browsing as a guest"}</small></div><span className={`os-account-dot${user ? " is-connected" : ""}`} /></div>
        <InfoCard icon={LockKeyhole} title="Stored on this device">Your site preferences are saved locally in this browser.</InfoCard>
        <InfoCard icon={UserRound} title="Profile & privacy">Manage profile details and anime-account privacy from the Profile section.</InfoCard>
        <button className="os-primary-action" type="button" onClick={onOpenProfile}>{user ? "Manage profile" : "Sign in or create a profile"}<ChevronRight size={17} /></button>
      </>;
      case "connected": return <>
        <SectionHeading>Connected accounts</SectionHeading>
        <p className="os-panel-intro">Link an anime profile to sync your library and see account-specific recommendations.</p>
        {["AniList", "MyAnimeList"].map((provider) => {
          const connected = Boolean(user && (provider === "AniList" ? /anilist/i.test(accountProvider) : /myanimelist|\bmal\b/i.test(accountProvider)));
          return <div className="os-connection-row" key={provider}><span className="os-connection-mark">{provider === "AniList" ? "A" : "M"}</span><span><strong>{provider}</strong><small>{connected ? `Connected as ${accountName}` : "Not connected"}</small></span><span className={`os-connection-state${connected ? " is-connected" : ""}`}>{connected ? "CONNECTED" : "AVAILABLE"}</span></div>;
        })}
        <InfoCard icon={Link2} title="Manage connections securely">Connect or disconnect AniList and MyAnimeList through the Profile sign-in screen.</InfoCard>
        <button className="os-primary-action" type="button" onClick={onOpenProfile}>Open account connections<ChevronRight size={17} /></button>
      </>;
      case "data": return <>
        <SectionHeading>Data management</SectionHeading>
        <p className="os-panel-intro">Your settings and guest watch history stay in this browser. Nothing here deletes your connected account.</p>
        <div className="os-data-card"><Database size={20} /><div><strong>Export site settings</strong><small>Download your graphics, sound and playback preferences as a JSON file.</small></div><button type="button" onClick={exportSettings}>EXPORT</button></div>
        <div className="os-data-card"><History size={20} /><div><strong>Local watch history</strong><small>{historyCount} {historyCount === 1 ? "saved title" : "saved titles"} on this device.</small></div><button type="button" className="is-muted" onClick={() => choosePanel("history")}>VIEW</button></div>
        <SectionHeading>Reset</SectionHeading>
        <div className="os-danger-card"><div><strong>Restore default settings</strong><small>Resets visual, sound and playback preferences. Your account and watch history stay untouched.</small></div><button type="button" onClick={resetSettings}>RESTORE</button></div>
      </>;
      case "history": return <>
        <SectionHeading>History & progress</SectionHeading>
        <p className="os-panel-intro">Your recent titles and episode progress are remembered locally so you can pick up where you left off.</p>
        <div className="os-history-count"><History size={25} /><span><strong>{historyCount}</strong><small>titles saved on this device</small></span></div>
        <button className="os-danger-card os-danger-button" type="button" onClick={clearHistory} disabled={!historyCount}><span><strong>Clear local watch history</strong><small>Remove locally saved recent titles and progress from this device.</small></span><span>{historyCount ? "CLEAR" : "EMPTY"}</span></button>
        <InfoCard icon={Database} title="Connected libraries are separate">This only clears this browser’s recent-watch list; it does not alter AniList or MyAnimeList.</InfoCard>
      </>;
      case "language": return <>
        <SectionHeading>Language & region</SectionHeading>
        <p className="os-panel-intro">Choose the language used for website controls.</p>
        <SettingsSelect label="Interface language" description="More interface translations will be added when available." value="en" options={[["en", "English"]]} onChange={() => {}} />
        <InfoCard icon={Languages} title="Language availability">Crystal Tears is currently available in English.</InfoCard>
      </>;
      case "shortcuts-general": return <ShortcutList title="General shortcuts" rows={[["↑ / ↓", "Move between settings sections"], ["Home", "Jump to the first settings section"], ["End", "Jump to the last settings section"], ["Esc", "Close the settings screen"]]} />;
      case "shortcuts-watching": return <>
        <SectionHeading>Watching shortcuts</SectionHeading>
        <InfoCard icon={Clapperboard} title="Shortcuts depend on the provider">Video providers run inside their own player frames, so their playback keys can differ. Use the controls shown by the selected provider.</InfoCard>
        <SettingsSelect label="Default audio" description="Choose the audio track preference used for new titles." value={watchPreferences.defaultVariant === "dub" ? "dub" : "sub"} options={[["sub", "Subtitled"], ["dub", "Dubbed"]]} onChange={(value) => setWatchPref("defaultVariant", value)} />
      </>;
      case "shortcuts-player": return <>
        <SectionHeading>Player controls</SectionHeading>
        <InfoCard icon={Gamepad2} title="Your player, your controls">The player is supplied by the selected video source. For reliable controls across providers, use the on-screen buttons.</InfoCard>
        <div className="os-key-row"><span>FULL SCREEN</span><kbd>Player control</kbd></div>
        <div className="os-key-row"><span>CAPTIONS & AUDIO</span><kbd>Provider menu</kbd></div>
        <div className="os-key-row"><span>PLAYBACK SEEK</span><kbd>Provider controls</kbd></div>
      </>;
      default: return <ShortcutList title="Watching shortcuts" rows={[["↑ / ↓", "Move through settings sections"], ["Esc", "Close settings"]]} />;
    }
  };

  return <section
    ref={roomRef}
    className={`ct-settings-screen${started ? " is-menu-open" : ""}`}
    role="dialog"
    aria-modal="true"
    aria-labelledby="ct-settings-title"
    tabIndex={-1}
    onKeyDown={onKeyDown}
    style={{ "--ct-settings-glass-blur": `${graphics.glassBlur}px`, "--ct-settings-brightness": `${graphics.backgroundBrightness}%` }}
  >
    {!started ? <main className="ct-settings-splash" onClick={() => setStarted(true)} aria-label="Crystal Tears welcome screen. Click anywhere or press start to continue.">
      <div className="ct-splash-sky" aria-hidden="true" />
      <div className="ct-splash-silhouette" aria-hidden="true">
        <img className="ct-splash-girl-echo" src="/reiko-nagase.png" alt="" />
        <img className="ct-splash-girl" src="/reiko-nagase.png" alt="" />
      </div>
      <div className="ct-splash-checker" aria-hidden="true" />
      <div className="ct-splash-ribbons" aria-hidden="true"><i className="ribbon-lilac"/><i className="ribbon-indigo"/><i className="ribbon-coral"/><i className="ribbon-cyan"/><i className="ribbon-mint"/><i className="ribbon-lime"/></div>
      <div className="ct-splash-copy">
        <h1 id="ct-settings-title" className="ct-splash-wordmark">Crystal Tears</h1>
        <span className="ct-splash-tagline">YOUR LITTLE CORNER OF ANIME</span>
        <p>A comfy corner to find your next anime and keep track of the shows you love. Nothing fancy — just find something good and make yourself at home.</p>
      </div>
      <button ref={startRef} className="ct-splash-start" type="button" onClick={() => setStarted(true)}>PRESS START</button>
      <button ref={closeRef} className="ct-splash-close" type="button" aria-label="Close settings" onClick={(event) => { event.stopPropagation(); onClose?.(); }}><X size={20}/></button>
    </main> : <>
    <div className="ct-settings-sky" aria-hidden="true" />
    <div className="ct-menu-character" aria-hidden="true"><img src="/reiko-ridge-racer.webp" alt="" /></div>
    <div className="ct-menu-ribbons" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>

    <div className="ct-settings-frame">
      <header className="ct-settings-header">
        <button ref={closeRef} className="ct-settings-brand" type="button" onClick={onClose} aria-label="Close settings">
          <span className="ct-brand-orb"><Settings2 size={19} /></span><span><b>Crystal Tears</b><small>SETTINGS</small></span>
        </button>
        <label className="ct-settings-search"><Search size={18} aria-hidden="true" /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search all settings" aria-label="Search settings" /><kbd>/</kbd></label>
        <div className="ct-profile-chip"><span className="ct-profile-avatar">{accountName.slice(0, 1).toUpperCase()}</span><span>{accountName}</span></div>
        <button className="ct-settings-close" type="button" onClick={onClose} aria-label="Close settings"><X size={21} /></button>
      </header>

{consoleMode ? <>
      <main className="ct-settings-content ct-settings-workspace ct-console" data-console={consoleMode ? "desktop" : "compact"}>
        <div className="ct-console-stage" aria-hidden="true">
          <div className="ct-console-sky" />
          <div className="ct-console-ribbons">
            <svg className="ct-ribbon-field ct-ribbon-back" viewBox="0 0 1600 900" preserveAspectRatio="none">
              <path className="ct-ribbon ct-ribbon-a" d="M-140 236 C 200 96, 420 330, 700 236 S 1200 96, 1760 226" />
              <path className="ct-ribbon ct-ribbon-b" d="M-140 452 C 220 356, 430 540, 730 448 S 1220 316, 1760 430" />
              <path className="ct-ribbon ct-ribbon-c" d="M-140 726 C 240 626, 470 826, 780 726 S 1260 580, 1760 700" />
            </svg>
            <div className="ct-console-girl"><img src="/reiko-ridge-racer.webp" alt="" /></div>
            <svg className="ct-ribbon-field ct-ribbon-front" viewBox="0 0 1600 900" preserveAspectRatio="none">
              <path className="ct-ribbon ct-ribbon-d" d="M-140 604 C 110 516, 300 690, 520 606 S 770 500, 900 570" />
              <path className="ct-ribbon ct-ribbon-e" d="M-140 812 C 130 728, 300 892, 560 818 S 800 726, 950 790" />
              <path className="ct-ribbon ct-ribbon-f" d="M-140 390 C 110 306, 280 470, 500 386 S 740 296, 870 372" />
            </svg>
          </div>
        </div>

        <aside className={`ct-console-plate ct-console-groups${query.trim() && groupFiltered ? " is-searching" : ""}`} aria-label="Settings groups">
          <div className="ct-plate-head">
            <span className="ct-console-checker" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
            <span className="ct-plate-kicker">Crystal Tears</span>
          </div>
          <h1 id="ct-settings-title" className="ct-plate-title">Settings</h1>
          <div className="ct-console-groups-list" role="menu" aria-label="Settings groups">{groupRail.map((group) => {
            const isOpen = group.title === openGroupData.title;
            return <button
              key={group.title}
              ref={(node) => { groupRefs.current[group.title] = node; }}
              type="button"
              role="menuitem"
              className={`ct-console-group${isOpen ? " is-open" : ""}`}
              aria-expanded={isOpen}
              onClick={() => openGroupMenu(group.title, true)}
            >
              <span className="ct-console-group-label">{group.title}</span>
            </button>;
          })}</div>
          {!groupRail.length && <div className="ct-search-empty"><Search size={22} /><h2>No settings found</h2><p>Try another search term.</p><button type="button" onClick={() => setQuery("")}>Clear search</button></div>}
          <div className="ct-console-foot" aria-hidden="true"><span><i /> Saved on this device</span><span>{String(allItems.length).padStart(2, "0")} options</span></div>
        </aside>

        <aside className="ct-console-plate ct-console-menu" aria-label={`${openGroupData.title} options`}>
          <div className="ct-plate-head">
            <span className="ct-plate-kicker">{groupNumber} · {openGroupData.title}</span>
            <span className="ct-plate-count">{String(listingItems.length).padStart(2, "0")}</span>
          </div>
          <h2 className="ct-plate-title ct-plate-title-sm">{openGroupData.title}</h2>
          <p className="ct-plate-note">{groupSummary}</p>
          <div className="ct-console-menu-list" role="menu" aria-label={`${openGroupData.title} settings`}>
            {!groupFiltered ? listingItems.map((item, index) => {
              const Icon = item.icon;
              return <button
                key={item.id}
                ref={(node) => { optionRefs.current[item.id] = node; }}
                type="button"
                role="menuitem"
                tabIndex={item.id === activeId ? 0 : -1}
                aria-current={item.id === activeId ? "true" : undefined}
                className={`ct-console-option${item.id === activeId ? " is-current" : ""}`}
                onClick={() => openPanel(item.id)}
              >
                <span className="ct-console-option-icon"><Icon size={16} strokeWidth={1.85} aria-hidden="true" /></span>
                <span className="ct-console-option-copy"><strong>{item.label}</strong><small>{DESCRIPTIONS[item.id]}</small></span>
                <span className="ct-console-option-meta">{String(index + 1).padStart(2, "0")}</span>
              </button>;
            }) : <p className="ct-console-menu-empty">No options here match “{query}”.</p>}
          </div>
          <div className="ct-console-language" aria-hidden="true"><small>Chosen</small><span>{active.label}</span></div>
        </aside>

        <section className="ct-console-plate ct-console-detail" aria-label={`${active.label} settings`} onClickCapture={inspectSetting} onFocusCapture={inspectSetting} onChangeCapture={inspectSetting}>
          <div className="ct-console-detail-title">
            <h2>{active.label}</h2>
            <span className="ct-console-badge"><b>CT</b><small>Crystal Tears</small></span>
          </div>
          <p className="ct-console-detail-lede">{DESCRIPTIONS[activeId]}</p>
          {inspectedSetting && <aside className="ct-console-option-inspector" aria-live="polite" aria-label="Selected setting details">
            <span>OPTION DETAILS</span><strong>{inspectedSetting.label}</strong><p>{inspectedSetting.description}</p>
          </aside>}
          <div className="ct-console-detail-body">
            <section className="ct-settings-surface ct-settings-panel" aria-label={`${active.label} settings`} data-density={graphics.layoutDensity || "comfortable"}>
              {categoryBody()}
            </section>
          </div>
        </section>

        <div className="ct-console-corner">
          <div className="ct-console-stage-note">
            <span className="ct-stage-kicker">Now selecting</span>
            <strong>{active.label}</strong>
            <small>{openGroupData.title} · {optionNumber}／{String(openGroupCount).padStart(2, "0")}</small>
          </div>
          {consoleMode && <div className="ct-console-pad" ref={padRef} role="group" aria-label="Console navigation">
            <button type="button" className="ct-pad-key ct-pad-up" aria-label="Previous group" onClick={() => stepGroup(-1)}><ChevronUp size={14} aria-hidden="true" /></button>
            <button type="button" className="ct-pad-key ct-pad-right" aria-label="Next option" onClick={() => stepOption(1)}><ChevronRight size={14} aria-hidden="true" /></button>
            <button type="button" className="ct-pad-key ct-pad-left" aria-label="Previous option" onClick={() => stepOption(-1)}><ChevronLeft size={14} aria-hidden="true" /></button>
            <button type="button" className="ct-pad-key ct-pad-down" aria-label="Next group" onClick={() => stepGroup(1)}><ChevronDown size={14} aria-hidden="true" /></button>
            <button type="button" className="ct-pad-key ct-pad-center" aria-label="Open selected option" onClick={() => { openPanel(activeId); playTick(); }}><i /></button>
          </div>}
        </div>
      </main>
      </> :       <main className="ct-settings-content ct-settings-workspace">
        <aside className="ct-settings-overview" aria-label="Settings categories">
          <section className="ct-overview-hero" aria-label="Crystal Tears settings">
            <div className="ct-hero-copy">
              <span className="ct-settings-eyebrow"><i /> CRYSTAL TEARS <b>／</b> SETTINGS</span>
              <h1>Settings</h1>
              <p>Make this space feel like yours.</p>
              <div className="ct-hero-foot"><span className="ct-hero-save"><i /> SAVED ON THIS DEVICE</span><span>13 OPTIONS</span></div>
            </div>
            <button className="ct-prism-feature" type="button" onClick={() => openPanel("graphics")} aria-label={`Open graphics settings. Current profile: ${PRESET_META[graphics.preset]?.title || "Custom"}`}>
              <span className="ct-prism-profile"><small>VISUAL PROFILE</small><strong>{PRESET_META[graphics.preset]?.title || "CUSTOM"}</strong></span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </section>
          {filteredGroups.length ? <nav className="ct-category-atlas" aria-label="Settings sections">{filteredGroups.map((group) => {
            const groupKey = group.title === "Your account" ? "account" : group.title.toLowerCase();
            return <section className="ct-category-group" data-group={groupKey} key={group.title} aria-label={group.title}>
              <div className="ct-category-group-heading"><span className="ct-group-kicker">{group.title}</span><span className="ct-group-count">{String(group.items.length).padStart(2, "0")}</span></div>
              <div className="ct-category-grid" role="group" aria-label={`${group.title} settings`}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const index = allItems.findIndex((entry) => entry.id === item.id);
                  return <button ref={(node) => { optionRefs.current[item.id] = node; }} key={item.id} type="button" tabIndex={activeId === item.id ? 0 : -1} aria-current={activeId === item.id ? "page" : undefined} className={`ct-settings-category${activeId === item.id ? " is-current" : ""}`} data-category={item.id} style={{ "--menu-order": index }} onFocus={() => choosePanel(item.id)} onClick={() => openPanel(item.id)}>
                    <span className="ct-category-topline"><span className="ct-category-icon"><Icon size={18} strokeWidth={1.8} /></span><span className="ct-category-index">{String(index + 1).padStart(2, "0")}</span></span>
                    <span className="ct-category-copy"><strong>{item.label}</strong><small>{DESCRIPTIONS[item.id]}</small></span>
                    <span className="ct-category-open"><ChevronRight className="ct-category-arrow" size={15} aria-hidden="true" /></span>
                  </button>;
                })}
              </div>
            </section>;
          })}</nav> : <div className="ct-search-empty"><Search size={22} /><h2>No settings found</h2><p>Try another search term.</p><button type="button" onClick={() => setQuery("")}>Clear search</button></div>}
        </aside>
        <section className="ct-settings-active" aria-labelledby="ct-settings-title">
          <div className="ct-detail-heading">
            <div><span className="ct-settings-eyebrow">{activeGroup.title}</span><h1 id="ct-settings-title">{active.label}</h1><p>{DESCRIPTIONS[activeId]}</p></div>
            <span className="ct-detail-heading-mark"><active.icon size={22} strokeWidth={1.8} /></span>
          </div>
          <section className="ct-settings-surface ct-settings-panel" aria-label={`${active.label} settings`} data-density={graphics.layoutDensity || "comfortable"}>
            {categoryBody()}
          </section>
          <footer className="ct-settings-panel-footer"><span>CHANGES SAVE AUTOMATICALLY</span><span>CRYSTAL TEARS · SETTINGS</span></footer>
        </section>
        <aside className="ct-settings-art-note" aria-label="Reiko Nagase, Ridge Racer character">
          <span>RIDGE RACER · CHARACTER ART</span>
          <strong>Reiko Nagase</strong>
        </aside>
      </main>}
      {toast && <div className="ct-settings-toast" role="status">{toast}</div>}
    </div>
    </>}
  </section>;
}

function ShortcutList({ title, rows }) {
  return <><SectionHeading>{title}</SectionHeading><p className="os-panel-intro">Quick ways to move around the settings screen.</p>{rows.map(([keys, label]) => <div className="os-key-row" key={keys}><span>{label}</span><kbd>{keys}</kbd></div>)}<InfoCard icon={Keyboard} title="Keyboard friendly">Browse settings cards with the arrow keys. Home and End jump to the first and last result.</InfoCard></>;
}
