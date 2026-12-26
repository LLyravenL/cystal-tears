import React, { useEffect, useMemo, useRef, useState } from "react";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import {
  AudioLines, AudioWaveform, BadgeCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CircleHelp, Clapperboard, Compass, Database, Delete, Eye, Gamepad2, Gauge, History, Keyboard, Languages,
  Image, Link2, LockKeyhole, MonitorCog, Move, Palette, Search, ShieldCheck, Settings2, Sparkles, UserCog, UserRound, Volume2,
  VolumeX, Upload, Waves, X,
} from "lucide-react";
import { GRAPHICS_DEFAULTS, GRAPHICS_PRESETS, SOUND_DEFAULTS, WATCH_DEFAULTS } from "./site-preferences.js";
import { AUTO_NEXT_CHOICES, autoNextThreshold } from "./watch-progress.js";
import { AGE_RATING_LEVELS, AGE_RATING_LABELS } from "./age-rating.js";
import { isSixDigitPin, hashParentalPin } from "./parental-pin.js";
import { LANGUAGES, translator, LangContext } from "./i18n.js";
import { LIGHT_COLORS, LIGHT_PATTERNS, bulbTiming, bulbAnimation } from "./christmas-decor.js";
import { useContext } from "react";
import "./settings.css";
import { XmasOrnRow } from "./xmas-strand.jsx";

const GROUPS = [
  { title: "Your account", items: [
    { id: "profile", label: "Profile & privacy", icon: UserRound, description: "Your corner of Crystal Tears.", search: "account profile privacy sign in" },
    { id: "connected", label: "Connected accounts", icon: Link2, search: "anilist myanimelist connect accounts" },
    { id: "data", label: "Data management", icon: Database, search: "export backup reset preferences" },
  ] },
  { title: "Watching", items: [
    { id: "watching", label: "Defaults", icon: Clapperboard, description: "Set the defaults for the next story you open.", search: "watching provider subtitles dub playback preferred player audio autoplay" },
    { id: "parental", label: "Parental controls", icon: ShieldCheck, search: "parental controls age rating pg-13 block children maximum" },
    { id: "history", label: "History & progress", icon: History, search: "watch history progress clear local" },
    { id: "shortcuts-watching", label: "Playback shortcuts", icon: Gamepad2, search: "keyboard shortcuts watching episode keys controls fullscreen captions seek player" },
  ] },
  { title: "Preferences", items: [
    { id: "theme", label: "Theme & addons", icon: Sparkles, search: "theme addons default christmas string lights ambience" },
    { id: "graphics", label: "Graphics", icon: MonitorCog, search: "graphics quality low medium high ultra visuals waves glass" },
    { id: "browsing", label: "Browsing", icon: Compass, search: "browsing bubbles ambient effects" },
    { id: "language", label: "Language", icon: Languages, search: "language locale interface english" },
    { id: "sounds", label: "Sounds", icon: AudioWaveform, search: "sounds audio music volume tick" },
    { id: "motion", label: "Motion", icon: Move, search: "motion animation accessibility reduced" },
    { id: "eyes", label: "Eye protection", icon: Eye, search: "eye protection warm night filter glare comfort screen" },
    { id: "shortcuts-general", label: "Keyboard shortcuts", icon: Keyboard, search: "keyboard shortcuts general navigation arrows home end" },
  ] },
];
const PANELS = Object.fromEntries(GROUPS.flatMap((group) => group.items.map((item) => [item.id, item])));
const DESCRIPTIONS = {
  theme: "Pick a theme, then switch on the addons you want.",
  profile: "Your little corner of Crystal Tears.", connected: "Keep your anime accounts in sync.", data: "Your settings, exports and device-only history.",
  browsing: "Make the world around your pages feel just right.", graphics: "Find the sweet spot between speed, shine and detail.", language: "Choose the words you see around the site.",
  watching: "Set the defaults for the next story you open.", parental: "Hide titles above the age rating you choose.", history: "Pick up where you left off — or start fresh.", sounds: "Tune the soundtrack and the little sounds in between.", motion: "Keep the flow, or slow things down.", eyes: "A warm, softer tint over every page and video.",
  "shortcuts-general": "Little ways to get around the settings bay.", "shortcuts-watching": "Playback keys vary with each video source.",
};
const PROVIDERS = [
  ["mclaren", "McLaren"], ["koenigsegg", "Koenigsegg"], ["bugatti", "Bugatti"],
  ["astonmartin", "Aston Martin"], ["pagani", "Pagani"], ["hennessey", "Hennessey"],
  ["porsche", "Porsche"], ["ferrari", "Ferrari"],
];
const PRESET_META = {
  low: { title: "LOW", blurb: "Speed first · fewer effects", icon: Gauge },
  medium: { title: "MEDIUM", blurb: "Balanced everyday setup", icon: Settings2 },
  high: { title: "HIGH", blurb: "Full visual experience", icon: Sparkles },
  ultra: { title: "ULTRA", blurb: "Maximum atmosphere", icon: BadgeCheck },
};

function SettingsSwitch({ label, description, checked, onChange, icon: Icon = CheckIcon }) {
  const t = useContext(LangContext);
  label = t(label); description = t(description);
  return <div className="os-setting-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-row-icon" aria-hidden="true"><Icon size={18} /></span>
    <span className="os-row-copy"><strong>{label}</strong><small>{description}</small></span>
    <button type="button" className={`os-switch${checked ? " is-on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><i /></button>
    <span className={`os-state${checked ? " is-on" : ""}`}>{checked ? "ON" : "OFF"}</span>
  </div>;
}
const ADDONS_KEY = "ct-addons-open";
function readAddonsKnob() {
  try { return localStorage.getItem(ADDONS_KEY) === "on"; } catch { return false; }
}
function writeAddonsKnob(on) {
  try { localStorage.setItem(ADDONS_KEY, on ? "on" : "off"); } catch { /* storage refused: the knob still works for this visit */ }
}
function CheckIcon() { return <BadgeCheck size={18} />; }

// Live preview of the string lights only: the chosen colours and pattern, nothing else.
function LightPreview({ color, pattern }) {
  const palette = (LIGHT_COLORS[color] || LIGHT_COLORS.classic).colors;
  const count = 14;
  return <div className="xl-preview" aria-label="Preview of the string lights" role="img">
    <span className="xl-wire" aria-hidden="true" />
    {Array.from({ length: count }, (_, i) => {
      const timing = bulbTiming(pattern, i, count);
      const anim = bulbAnimation({ ...timing, anim: timing.anim });
      return <span key={i} className="xl-bulb" style={{ left: `${((i + 0.5) / count) * 100}%`, background: palette[i % palette.length], boxShadow: `0 0 8px 2px ${palette[i % palette.length]}`, animation: anim }} />;
    })}
  </div>;
}

// Christmas addon's string-light settings: colour and pattern presets, ambience mode, and a live preview.
function LightSettings({ xmasLights, setXmasLights, onBack }) {
  const t = useContext(LangContext);
  const colorEntries = Object.entries(LIGHT_COLORS);
  const patternEntries = Object.entries(LIGHT_PATTERNS);
  return <>
    <button type="button" className="os-back-link" onClick={onBack}><ChevronLeft size={15} />{t("Back")}</button>
    <SectionHeading aside="CHRISTMAS ADDON">String lights</SectionHeading>
    <p className="os-panel-intro">Pick a colour and a pattern. The preview shows only the lights.</p>
    <LightPreview color={xmasLights.color} pattern={xmasLights.pattern} />
    <SectionHeading aside={`${colorEntries.length} PRESETS`}>Colour</SectionHeading>
    <div className="os-preset-grid" role="group" aria-label="String light colour">
      {colorEntries.map(([key, preset]) => <button type="button" key={key} onClick={() => setXmasLights({ color: key })} className={`os-preset-card${xmasLights.color === key ? " is-selected" : ""}`} aria-pressed={xmasLights.color === key}>
        <span className="os-preset-top"><i>{xmasLights.color === key ? "ACTIVE" : ""}</i></span>
        <strong>{preset.label}</strong>
        <span className="xl-swatches" aria-hidden="true">{preset.colors.slice(0, 5).map((c) => <i key={c} style={{ background: c }} />)}</span>
      </button>)}
    </div>
    <SectionHeading aside={`${patternEntries.length} PATTERNS`}>Pattern</SectionHeading>
    <div className="os-preset-grid" role="group" aria-label="String light pattern">
      {patternEntries.map(([key, pattern]) => <button type="button" key={key} onClick={() => setXmasLights({ pattern: key })} className={`os-preset-card${xmasLights.pattern === key ? " is-selected" : ""}`} aria-pressed={xmasLights.pattern === key}>
        <span className="os-preset-top"><i>{xmasLights.pattern === key ? "ACTIVE" : ""}</i></span>
        <strong>{pattern.label}</strong>
        <small>{pattern.blurb}</small>
      </button>)}
    </div>
    <SettingsSwitch label="Ambience mode" description="Dims the anime player so only the string lights glow. Buttons stay readable." icon={Sparkles} checked={xmasLights.ambience === true} onChange={(value) => setXmasLights({ ambience: value })} />
  </>;
}

function SettingsRange({ label, description, value, min = 0, max = 100, unit = "%", onChange }) {
  const t = useContext(LangContext);
  label = t(label); description = t(description);
  return <label className="os-range-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-range-icon" aria-hidden="true"><Gauge size={17} /></span>
    <span className="os-range-copy"><strong>{label}</strong><small>{description}</small></span>
    <span className="os-range-number">{value}{unit}</span>
    <input type="range" min={min} max={max} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}
function SettingsSelect({ label, description, value, options, onChange }) {
  const t = useContext(LangContext);
  label = t(label); description = t(description);
  return <label className="os-select-row" data-setting-label={label} data-setting-description={description}>
    <span className="os-row-icon" aria-hidden="true"><Settings2 size={18} /></span>
    <span className="os-row-copy"><strong>{label}</strong><small>{description}</small></span>
    <select value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>{options.map(([key, title]) => <option value={key} key={key}>{title}</option>)}</select>
  </label>;
}
function SectionHeading({ children, aside }) { const t = useContext(LangContext); return <div className="os-section-heading"><h3>{t(children)}</h3>{aside && <span>{t(aside)}</span>}</div>; }
function InfoCard({ icon: Icon = CircleHelp, title, children, action }) {
  const t = useContext(LangContext);
  return <div className="os-info-card"><span className="os-info-icon"><Icon size={19} /></span><div><strong>{t(title)}</strong><p>{children}</p>{action}</div></div>;
}

function ParentalPinDialog({ mode, onSubmit, onCancel, onForgotPin, onSignInToReset }) {
  const t = useContext(LangContext);
  const [digits, setDigits] = useState("");
  const [stage, setStage] = useState("enter");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstPin = useRef("");
  const press = async (value) => {
    if (busy) return;
    const next = value === "back" ? digits.slice(0, -1) : digits.length < 6 ? digits + value : digits;
    setError("");
    setDigits(next);
    if (next.length !== 6) return;
    if (mode === "verify") {
      setBusy(true);
      const ok = await onSubmit(next);
      setBusy(false);
      if (!ok) { setDigits(""); setError(t("Wrong PIN — try again.")); }
      return;
    }
    if (stage === "enter") { firstPin.current = next; setStage("confirm"); setDigits(""); return; }
    if (next === firstPin.current) { setBusy(true); await onSubmit(next); return; }
    setStage("enter"); setDigits(""); setError(t("PINs did not match — start again."));
  };
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") { onCancel?.(); return; }
      if (busy) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const title = mode === "verify" ? t("Enter your PIN") : stage === "confirm" ? t("Repeat your PIN") : t("Set a 6-digit PIN");
  const subtitle = mode === "verify"
    ? t("Parental controls are protected by your PIN.")
    : stage === "confirm"
      ? t("Enter the same 6 digits again.")
      : t("Kids will need this PIN to turn parental controls off or loosen the rating.");
  return (
    <div className="os-pin-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="os-pin-card">
        <ShieldCheck size={26} aria-hidden="true" />
        <h3>{title}</h3>
        <p>{subtitle}</p>
        <div className="os-pin-dots" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={i < digits.length ? "is-filled" : ""} />)}</div>
        <p className="os-pin-error" role="alert">{error}</p>
        <div className="os-pin-pad">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <button type="button" key={d} disabled={busy} onClick={() => press(String(d))} aria-label={String(d)}>{d}</button>)}
          <span />
          <button type="button" disabled={busy} onClick={() => press("0")} aria-label="0">0</button>
          <button type="button" disabled={busy || !digits.length} onClick={() => press("back")} aria-label={t("Delete digit")}><Delete size={20} aria-hidden="true" /></button>
        </div>
        <div className="os-pin-actions">
          {onForgotPin && <button type="button" className="os-pin-forgot" onClick={onForgotPin}>{t("Forgot your PIN? Reset with your account sign-in")}</button>}
          {!onForgotPin && onSignInToReset && <button type="button" className="os-pin-forgot" onClick={onSignInToReset}>{t("No account signed in? Sign in with AniList to reset")}</button>}
          <button type="button" className="os-pin-cancel" onClick={onCancel}>{t("CANCEL")}</button>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage({
  onClose, onOpenProfile, onClearHistory, historyCount = 0, account, oauthSessions = null,
  musicEnabled, setMusicEnabled, musicVolume = SOUND_DEFAULTS.musicVolume, setMusicVolume,
  interfaceSounds, setInterfaceSounds, interfaceVolume = SOUND_DEFAULTS.interfaceVolume, setInterfaceVolume,
  reducedMotion, setReducedMotion, graphics = GRAPHICS_DEFAULTS, setGraphics,
  watchPreferences = WATCH_DEFAULTS, setWatchPreferences,
  language = "en", setLanguage,
  christmas = false, setChristmasOn, xmasLights, setXmasLights,
}) {
  // Every label on this screen goes through t(), so a language switch is instant.
  const t = useMemo(() => translator(language), [language]);
  const [started, setStarted] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [openGroup, setOpenGroup] = useState(GROUPS[1].title);
  // Theme & addons: the addons list can be hidden or shown with its knob; the Christmas addon opens its light settings.
  const [addonsOpen, setAddonsOpen] = useState(() => christmas || readAddonsKnob());
  const [lightsOpen, setLightsOpen] = useState(false);
  const [activeId, setActiveId] = useState("graphics");
  const [inspectedSetting, setInspectedSetting] = useState(null);
  // On phones the detail panel slides over the menu; on wide screens it sits beside it.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia("(max-width: 760px)").matches);
  const sheetRef = useRef(null);
  useEffect(() => {
    const media = matchMedia("(max-width: 760px)");
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  // Destructive actions ask inside the panel instead of through window.confirm.
  const [confirming, setConfirming] = useState("");
  // A panel opened from inside another panel (e.g. Data → View history) remembers
  // where it came from, so a Back control can return there.
  const [panelReturn, setPanelReturn] = useState("");
  const roomRef = useRef(null);
  const closeRef = useRef(null);
  const startRef = useRef(null);
  const startTimerRef = useRef(null);
  const importRef = useRef(null);
  const searchRef = useRef(null);
  const audioRef = useRef(null);
  const optionRefs = useRef({});
  const groupRefs = useRef({});
  const closeCallback = useRef(onClose);
  closeCallback.current = onClose;
  const interfaceSoundRef = useRef(interfaceSounds);
  interfaceSoundRef.current = interfaceSounds;
  const previousFocus = useRef(null);
  const menuRef = useRef(null);

  // Phone scrolling, done from JavaScript instead of hoping the cascade agrees. The menu and the
  // panel page are separate overlay pages, each with its own fixed ancestors and its own cascade, so
  // rather than guessing which rule wins, the offsets are set directly on the element that scrolls.
  // Overflow is only forced where it would otherwise clip, and the measurement is redone if a
  // restored scroll position ever gets clamped back to zero.
  useEffect(() => {
    if (!compact) return undefined;
    const pages = [menuRef.current, sheetRef.current];
    pages.forEach((el) => {
      if (!el) return;
      if (getComputedStyle(el).overflowY !== "auto" && getComputedStyle(el).overflowY !== "scroll") {
        el.style.overflowY = "auto";
      }
      el.style.touchAction = "pan-y";
      el.style.webkitOverflowScrolling = "touch";
      el.style.overscrollBehavior = "contain";
    });
    return undefined;
  }, [compact, started, sheetOpen]);

  // A page whose content is taller than it should be means an ancestor is still clipping. Rather
  // than let the bottom disappear, the page is allowed to grow past the screen height so the real
  // page scroll can reach it. This only runs on compact screens.
  useEffect(() => {
    if (!compact) return undefined;
    const el = sheetOpen ? sheetRef.current : menuRef.current;
    if (!el) return undefined;
    el.style.height = "auto";
    el.style.maxHeight = "none";
    el.style.overflowY = "auto";
    el.scrollTop = 0;
    return () => { if (el) { el.style.height = ""; el.style.maxHeight = ""; el.style.overflowY = ""; } };
  }, [compact, started, sheetOpen, activeId]);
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
      clearTimeout(startTimerRef.current);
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
  const choosePanel = (id, { from = "" } = {}) => {
    if (id === activeId) return;
    setPanelReturn(from);
    setActiveId(id);
    setInspectedSetting(null);
    playTick();
  };
  const goBackPanel = () => {
    if (!panelReturn) return;
    const back = panelReturn;
    setPanelReturn("");
    setActiveId(back);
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
    setSheetOpen(true);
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
  // Parental PIN: turning controls on sets it, turning them off or loosening the rating
  // needs it, and the reset/import shortcuts honour it too — so little fingers cannot
  // quietly undo a parent's settings. Forgotten PINs reset through the account sign-in.
  const [pinRequest, setPinRequest] = useState(null);
  const pinSeqRef = useRef(0);
  const afterPinRef = useRef(null);
  const pinProtected = () => Boolean(watchPreferences.parentalEnabled && watchPreferences.parentalPinHash);
  const askPinSet = (then) => setPinRequest({ id: ++pinSeqRef.current, mode: "set", then });
  const askPinVerify = (then) => setPinRequest({ id: ++pinSeqRef.current, mode: "verify", then });
  const submitPin = async (pin) => {
    if (!pinRequest || !isSixDigitPin(pin)) return false;
    if (pinRequest.mode === "set") {
      const parentalPinHash = await hashParentalPin(pin);
      const then = pinRequest.then;
      setPinRequest(null);
      then?.(parentalPinHash);
      return true;
    }
    const ok = (await hashParentalPin(pin)) === watchPreferences.parentalPinHash;
    if (ok) { const then = pinRequest.then; setPinRequest(null); then?.(true); }
    return ok;
  };
  const cancelPin = () => { setPinRequest(null); afterPinRef.current = null; };
  const forgotParentalPin = () => {
    setPinRequest(null);
    setWatchPreferences((c) => ({ ...c, parentalEnabled: false, parentalPinHash: "" }));
    setToast("Parental controls reset. Turn them back on to set a new PIN.");
    const after = afterPinRef.current;
    afterPinRef.current = null;
    after?.();
  };
  const changeParentalEnabled = (value) => {
    if (value) {
      askPinSet((parentalPinHash) => setWatchPreferences((c) => ({ ...c, parentalEnabled: true, parentalPinHash })));
    } else if (pinProtected()) {
      askPinVerify(() => setWatchPreferences((c) => ({ ...c, parentalEnabled: false, parentalPinHash: "" })));
    } else {
      setWatchPreferences((c) => ({ ...c, parentalEnabled: false, parentalPinHash: "" }));
    }
  };
  const changeParentalMax = (value) => {
    const raising = AGE_RATING_LEVELS.indexOf(value) > AGE_RATING_LEVELS.indexOf(watchPreferences.parentalMax);
    if (raising && pinProtected()) askPinVerify(() => setWatchPref("parentalMax", value));
    else setWatchPref("parentalMax", value);
  };
  const doResetSettings = () => {
    setConfirming("");
    setGraphics({ ...GRAPHICS_DEFAULTS });
    setMusicEnabled(true);
    setMusicVolume(SOUND_DEFAULTS.musicVolume);
    setInterfaceSounds(true);
    setInterfaceVolume(SOUND_DEFAULTS.interfaceVolume);
    setReducedMotion(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setWatchPreferences({ ...WATCH_DEFAULTS });
    setToast("Settings restored to defaults.");
  };
  const resetSettings = () => {
    if (pinProtected()) {
      afterPinRef.current = doResetSettings;
      askPinVerify(() => doResetSettings());
    } else doResetSettings();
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
    setConfirming("");
    onClearHistory?.();
    setToast("Local watch history cleared.");
  };
  // Import the same JSON that Export writes, so a backup can be restored.
  const applySettingsData = (data) => {
    if (data.graphics && typeof data.graphics === "object") setGraphics({ ...GRAPHICS_DEFAULTS, ...data.graphics });
    if (data.watchPreferences && typeof data.watchPreferences === "object") setWatchPreferences({ ...WATCH_DEFAULTS, ...data.watchPreferences });
    if (typeof data.musicEnabled === "boolean") setMusicEnabled(data.musicEnabled);
    if (Number.isFinite(Number(data.musicVolume))) setMusicVolume(Number(data.musicVolume));
    if (typeof data.interfaceSounds === "boolean") setInterfaceSounds(data.interfaceSounds);
    if (Number.isFinite(Number(data.interfaceVolume))) setInterfaceVolume(Number(data.interfaceVolume));
    if (typeof data.reducedMotion === "boolean") setReducedMotion(data.reducedMotion);
    setToast("Settings imported from your backup.");
  };
  const importSettings = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("bad shape");
      const wrongFile = !("graphics" in data) && !("watchPreferences" in data) && !("musicVolume" in data);
      if (wrongFile) throw new Error("not a settings file");
      if (pinProtected() && data.watchPreferences && typeof data.watchPreferences === "object") {
        afterPinRef.current = () => applySettingsData(data);
        askPinVerify(() => applySettingsData(data));
      } else applySettingsData(data);
    } catch {
      setToast("That file is not a Crystal Tears settings export.");
    }
  };
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const onKeyDown = (event) => {
    if (event.key === "Escape") { closeCallback.current?.(); return; }
    const target = event.target;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
    const inGroups = Boolean(target.closest?.(".ct-menu-list"));
    const inOptions = Boolean(target.closest?.(".ct-menu-options"));
    if (typing) return;
    if (inGroups && ["ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); stepGroup(1); }
    else if (inGroups && ["ArrowUp", "ArrowLeft"].includes(event.key)) { event.preventDefault(); stepGroup(-1); }
    else if (inOptions && ["ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); stepOption(1); }
    else if (inOptions && ["ArrowUp", "ArrowLeft"].includes(event.key)) { event.preventDefault(); stepOption(-1); }
    else if (inOptions && ["Enter", " "].includes(event.key)) { event.preventDefault(); openPanel(activeId); playTick(); }
    else if (event.key === "Enter" && target === searchRef.current && visibleItems.length) { event.preventDefault(); openPanel(visibleItems[0].id); }
  };

  const categoryBody = () => {
    switch (activeId) {
      case "theme": return lightsOpen && xmasLights ? <LightSettings xmasLights={xmasLights} setXmasLights={setXmasLights} onBack={() => setLightsOpen(false)} /> : <>
        <SectionHeading aside="THEMES AND ADDONS">Theme & addons</SectionHeading>
        <p className="os-panel-intro">The default theme is the site as it always looks. Addons add extras on top of it.</p>
        <button type="button" className="os-theme-card is-on" aria-pressed="true" onClick={() => setChristmasOn?.(false)}>
          <span className="os-row-icon" aria-hidden="true"><Palette size={18} /></span>
          <span className="os-row-copy"><strong>Default</strong><small>The site without any decoration.</small></span>
        </button>
        <SettingsSwitch label="Show addons" description="Reveal the addons list below the theme." icon={Sparkles} checked={addonsOpen} onChange={(value) => { setAddonsOpen(value); writeAddonsKnob(value); }} />
        {addonsOpen && <>
          <SectionHeading aside="ADDONS">Addons</SectionHeading>
          <div className="os-theme-card os-addon-card">
            <span className="os-row-icon" aria-hidden="true"><Sparkles size={18} /></span>
            <span className="os-row-copy"><strong>Christmas</strong><small>Snowflakes, ornaments, string lights and a festive frame.</small></span>
            <button type="button" className={`os-switch${christmas ? " is-on" : ""}`} role="switch" aria-checked={christmas} aria-label="Christmas addon" onClick={() => setChristmasOn?.(!christmas)}><i /></button>
          </div>
          <button type="button" className="os-link-button" disabled={!christmas} onClick={() => setLightsOpen(true)}>String light settings <ChevronRight size={15} /></button>
        </>}
      </>;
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
        <SettingsSwitch label="Artist as a flat shadow" description="Draw the artist on the PRESS START screen as a solid dark silhouette. Works on every profile, including low and medium." icon={UserCog} checked={graphics.silhouetteArt === true} onChange={(value) => setGraphic("silhouetteArt", value)} />
        <SettingsSwitch label="Menu artwork" description="Show the artist standing beside the settings menu." icon={Image} checked={graphics.menuArt !== false} onChange={(value) => setGraphic("menuArt", value)} />
        <SettingsSelect label="Layout density" description="Set the general breathing room in control surfaces." value={graphics.layoutDensity || "comfortable"} options={[["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]]} onChange={(value) => setGraphic("layoutDensity", value)} />
        <SettingsSwitch label="Animated transitions" description="Use smooth page transitions and selection movement." icon={Move} checked={graphics.pageTransitions} onChange={(value) => setGraphic("pageTransitions", value)} />
        <InfoCard icon={CircleHelp} title="A note on image quality">Artwork comes from its original source; this option adjusts local display sharpness only.</InfoCard>
        <SectionHeading aside="GRAPHICS ONLY">Reset</SectionHeading>
        <div className="os-danger-card">
          <div><strong>{t("Reset graphics settings")}</strong><small>{t("Puts every visual option back to the default profile. Sound, language and your account are untouched.")}</small></div>
          {confirming === "graphics"
            ? <span className="os-confirm-actions">
                <button type="button" className="is-quiet" onClick={() => setConfirming("")}>{t("CANCEL")}</button>
                <button type="button" className="is-danger" onClick={() => { setConfirming(""); setGraphics({ ...GRAPHICS_DEFAULTS }); setToast("Graphics settings reset."); }}>{t("RESET")}</button>
              </span>
            : <button type="button" onClick={() => setConfirming("graphics")}>{t("RESET")}</button>}
        </div>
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
      case "eyes": return <>
        <SectionHeading>Eye protection</SectionHeading>
        <p className="os-panel-intro">A warm tint over the whole site, including full-screen video, for long sessions.</p>
        <SettingsSwitch label="Eye protection" description="Lay a warm, low-glare tint over every page and full-screen player." icon={Eye} checked={graphics.eyeProtection === true} onChange={(value) => setGraphic("eyeProtection", value)} />
        <SettingsRange label="Tint strength" description="How warm the screen looks. Start low and raise it if you want more." value={graphics.eyeProtectionStrength ?? 35} onChange={(value) => setGraphic("eyeProtectionStrength", value)} />
      </>;
      case "browsing": return <>
        <SectionHeading>Browsing preferences</SectionHeading>
        <p className="os-panel-intro">Tune the ambient details around pages. These options never hide anime artwork or page content.</p>
        <SettingsSwitch label="Floating bubbles" description="Show the soft ambient bubbles in the site background." icon={Sparkles} checked={graphics.ambientBubbles} onChange={(value) => setGraphic("ambientBubbles", value)} />
        <SettingsRange label="Bubble density" description="Control how many glass bubbles float at once." value={graphics.ambientParticles} onChange={(value) => setGraphic("ambientParticles", value)} />
        <InfoCard icon={Compass} title="A calm place to wander">Turn ambient details off whenever you want a quieter page.</InfoCard>
      </>;
      case "watching": return <>
        <SectionHeading>Watching defaults</SectionHeading>
        <p className="os-panel-intro">These defaults are used when you open a title. You can still change both on each watch page.</p>
        <SettingsSelect label="Preferred audio" description="The default audio choice for newly opened titles." value={watchPreferences.defaultVariant === "dub" ? "dub" : "sub"} options={[["sub", "Subtitled"], ["dub", "Dubbed"]]} onChange={(value) => setWatchPref("defaultVariant", value)} />
        <SettingsSelect label="Preferred player" description="The default provider when opening a title to watch." value={PROVIDERS.some(([key]) => key === watchPreferences.defaultProvider) ? watchPreferences.defaultProvider : "mclaren"} options={PROVIDERS} onChange={(value) => setWatchPref("defaultProvider", value)} />
        <SettingsSwitch label="Autoplay next episode" description="When an episode reaches its end on the player, the next episode opens. Players without progress reports need Next." checked={!!watchPreferences.autoNext} onChange={(value) => setWatchPreferences((current) => ({ ...current, autoNext: value }))} icon={Clapperboard} />
        <SettingsSelect label="Autoplay threshold" description="Opens the next episode this many seconds before the end (99% = last 2 seconds, 98% = last 3). Players that don't report their length use the percentage instead." value={String(autoNextThreshold(watchPreferences.autoNextAt))} options={AUTO_NEXT_CHOICES.map((v) => [String(v), `${Math.round(v * 100)}%`])} onChange={(value) => setWatchPreferences((current) => ({ ...current, autoNextAt: Number(value) }))} />
        <InfoCard icon={Clapperboard} title="You’re always in control">The selected provider and audio can still be changed from the watch page.</InfoCard>
        <InfoCard icon={Upload} title="Settings follow your account">Every setting is saved in this browser as you change it. Signed in with AniList, they also save to your account and come back on any device you sign in on.</InfoCard>
      </>;
      case "parental": return <>
        <SectionHeading>Parental controls</SectionHeading>
        <p className="os-panel-intro">Titles rated above your chosen level are hidden from shelves, search, schedule and recommendations — and the shelves and Discover fill up with titles at or below it instead. A blocked title’s page shows a notice.</p>
        <SettingsSwitch label="Parental controls" description="Hide titles above the maximum rating below. Turning this off needs your PIN." icon={ShieldCheck} checked={!!watchPreferences.parentalEnabled} onChange={changeParentalEnabled} />
        <SettingsSelect label="Maximum rating" description="Only titles rated at or below this level are shown. Raising it needs your PIN." value={AGE_RATING_LEVELS.includes(watchPreferences.parentalMax) ? watchPreferences.parentalMax : "PG-13"} options={AGE_RATING_LEVELS.map((code) => [code, AGE_RATING_LABELS[code]])} onChange={changeParentalMax} />
        <InfoCard icon={ShieldCheck} title="An honest filter">Ratings come from MyAnimeList. A title with no rating yet is still shown, and your saved lists and accounts are never changed. Kids can't turn this off or loosen it without your 6-digit PIN.</InfoCard>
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
        {[{ key: "anilist", label: "AniList", mark: "A", endpoint: "/api/auth/login" },
          { key: "mal", label: "MyAnimeList", mark: "M", endpoint: "/api/mal-auth/login" }].map((provider) => {
          const sessionUser = oauthSessions?.[provider.key] || null;
          const connected = Boolean(sessionUser) || Boolean(user && (/anilist/i.test(accountProvider) ? provider.key === "anilist" : /myanimelist|\bmal\b/i.test(accountProvider) && provider.key === "mal"));
          return <div className="os-connection-row" key={provider.key}>
            <span className="os-connection-mark">{provider.mark}</span>
            <span><strong>{provider.label}</strong><small>{connected ? `${t("Connected as")} ${sessionUser?.name || sessionUser?.username || accountName}` : t("Not connected")}</small></span>
            <span className={`os-connection-state${connected ? " is-connected" : ""}`}>{t(connected ? "CONNECTED" : "NOT LINKED")}</span>
            <button
              type="button"
              className={`os-oauth-button${connected ? " is-connected" : ""}`}
              onClick={() => { if (!connected) window.location.assign(provider.endpoint); }}
              disabled={connected}
            >{t(connected ? "LINKED" : `SIGN IN WITH ${provider.key === "mal" ? "MAL" : "ANILIST"}`)}</button>
          </div>;
        })}
        <InfoCard icon={Link2} title="One sign-in everywhere">This is the same secure sign-in the list editor and Profile screen use — sign in once and every part of the site knows you're connected, on this device and in your saved settings.</InfoCard>
        <button className="os-primary-action" type="button" onClick={onOpenProfile}>Open account connections<ChevronRight size={17} /></button>
      </>;
      case "data": return <>
        <SectionHeading aside="PORTABLE BACKUP">Backup & transfer</SectionHeading>
        <p className="os-panel-intro">Export your settings as a JSON file, then import that same file on any device to bring them back. Nothing here touches your connected account.</p>
        <div className="os-data-card"><Database size={20} /><div><strong>{t("Export site settings")}</strong><small>{t("Graphics, sound and playback preferences as a JSON file.")}</small></div><button type="button" onClick={exportSettings}>{t("EXPORT")}</button></div>
        <div className="os-data-card"><Upload size={20} /><div><strong>{t("Import site settings")}</strong><small>{t("Load a previously exported Crystal Tears JSON backup.")}</small></div><button type="button" onClick={() => importRef.current?.click()}>{t("IMPORT")}</button><input ref={importRef} type="file" accept="application/json,.json" hidden onChange={importSettings} /></div>
        <SectionHeading aside="THIS DEVICE">Local watch history</SectionHeading>
        <div className="os-data-card"><History size={20} /><div><strong>{historyCount} {historyCount === 1 ? "saved title" : "saved titles"}</strong><small>Recent titles and progress stored in this browser.</small></div><button type="button" className="is-muted" onClick={() => choosePanel("history", { from: "data" })}>{t("VIEW")}</button></div>
        <SectionHeading aside="CANNOT BE UNDONE">Reset</SectionHeading>
        <div className="os-danger-card">
          <div><strong>{t("Restore default settings")}</strong><small>{t("Resets visual, sound and playback preferences. Your account and watch history stay untouched.")}</small></div>
          {confirming === "restore"
            ? <span className="os-confirm-actions">
                <button type="button" className="is-quiet" onClick={() => setConfirming("")}>{t("CANCEL")}</button>
                <button type="button" className="is-danger" onClick={resetSettings}>{t("YES, RESTORE")}</button>
              </span>
            : <button type="button" onClick={() => setConfirming("restore")}>{t("RESTORE")}</button>}
        </div>
      </>;
      case "history": return <>
        <SectionHeading>History & progress</SectionHeading>
        <p className="os-panel-intro">Your recent titles and episode progress are remembered locally so you can pick up where you left off.</p>
        <div className="os-history-count"><History size={25} /><span><strong>{historyCount}</strong><small>titles saved on this device</small></span></div>
        <div className="os-danger-card">
          <div><strong>{t("Clear local watch history")}</strong><small>{t("Removes recent titles and progress saved in this browser. Connected libraries are not touched.")}</small></div>
          {!historyCount ? <span className="os-confirm-actions"><button type="button" className="is-quiet" disabled>NOTHING SAVED</button></span>
            : confirming === "history"
              ? <span className="os-confirm-actions">
                  <button type="button" className="is-quiet" onClick={() => setConfirming("")}>{t("CANCEL")}</button>
                  <button type="button" className="is-danger" onClick={clearHistory}>{t("CLEAR IT")}</button>
                </span>
              : <button type="button" onClick={() => setConfirming("history")}>{t("CLEAR")}</button>}
        </div>
        <InfoCard icon={Database} title="Connected libraries are separate">This only clears this browser’s recent-watch list; it does not alter AniList or MyAnimeList.</InfoCard>
      </>;
      case "language": return <>
        <SectionHeading>Language & region</SectionHeading>
        <p className="os-panel-intro">Choose the language used for website controls.</p>
        <SettingsSelect label="Interface language" description="The whole settings screen switches immediately." value={language} options={LANGUAGES} onChange={(value) => { setLanguage?.(value); setToast("Language updated."); }} />
        <InfoCard icon={Languages} title="Language availability">Crystal Tears is available in English, Russian and Japanese. Names, titles and artwork stay as their creators wrote them.</InfoCard>
      </>;
      case "shortcuts-general": return <ShortcutList title="General shortcuts" rows={[["↑ / ↓", "Move between settings sections"], ["Home", "Jump to the first settings section"], ["End", "Jump to the last settings section"], ["Esc", "Close the settings screen"]]} />;
      case "shortcuts-watching": return <>
        <SectionHeading>Watching shortcuts</SectionHeading>
        <p className="os-panel-intro">Video players run inside their own provider frames, so playback keys and controls come from the selected provider.</p>
        <InfoCard icon={Clapperboard} title="Shortcuts depend on the provider">Their playback keys can differ from server to server. Use the controls shown by the selected provider.</InfoCard>
        <div className="os-key-row"><span>FULL SCREEN</span><kbd>Player control</kbd></div>
        <div className="os-key-row"><span>CAPTIONS & AUDIO</span><kbd>Provider menu</kbd></div>
        <div className="os-key-row"><span>PLAYBACK SEEK</span><kbd>Provider controls</kbd></div>
        <InfoCard icon={Gamepad2} title="Your player, your controls">For reliable controls across providers, use the on-screen buttons.</InfoCard>
      </>;
      default: return <ShortcutList title="Playback shortcuts" rows={[["↑ / ↓", "Move through settings sections"], ["Esc", "Close settings"]]} />;
    }
  };

  const startGame = () => {
    if (launching || started) return;
    setLaunching(true);
    playTick();
    startTimerRef.current = window.setTimeout(() => {
      setStarted(true);
      setLaunching(false);
    }, 620);
  };

  return <LangContext.Provider value={t}><section
    ref={roomRef}
    className={`ct-settings-screen${started ? " is-menu-open" : ""}${started && sheetOpen ? " is-sheet-open" : ""}`}
    role="dialog"
    aria-modal="true"
    aria-labelledby="ct-settings-title"
    tabIndex={-1}
    onKeyDown={onKeyDown}
    style={{ "--ct-settings-glass-blur": `${graphics.glassBlur}px`, "--ct-settings-brightness": `${graphics.backgroundBrightness}%` }}
  >
    {!started ? <main className={`ct-settings-splash${launching ? " is-launching" : ""}`} onClick={startGame} aria-label="Crystal Tears welcome screen. Click anywhere or press start to continue.">
      <div className="ct-splash-sky" aria-hidden="true" />
            <span className="xmas-splash-stripe-orn" aria-hidden="true" />
      <div className="ct-splash-silhouette" aria-hidden="true">
        <img className="ct-splash-girl-echo" src="/menu-artist.png" alt="" />
        <img className="ct-splash-girl" src="/menu-artist.png" alt="" />
        <span className="xmas-splash-hat" aria-hidden="true" />
      </div>
      <div className="ct-splash-checker" aria-hidden="true"><span className="xmas-splash-band-orn" /></div>
      <div className="ct-splash-ribbons" aria-hidden="true"><i className="ribbon-lilac"/><i className="ribbon-indigo"/><i className="ribbon-coral"/><i className="ribbon-cyan"/><i className="ribbon-mint"/><i className="ribbon-lime"/></div>
      <div className="ct-splash-copy">
        <h1 id="ct-settings-title" className="ct-splash-wordmark">Crystal Tears</h1>
        <span className="ct-splash-tagline">YOUR LITTLE CORNER OF ANIME</span>
        <p>A comfy corner to find your next anime and keep track of the shows you love. Nothing fancy — just find something good and make yourself at home.</p>
      </div>
      <button ref={startRef} className="ct-splash-start" type="button" onClick={startGame}><span className="xmas-splash-start-orn xmas-splash-start-l" aria-hidden="true" />{t("PRESS START")}<span className="xmas-splash-start-orn xmas-splash-start-r" aria-hidden="true" /></button>
      <button ref={closeRef} className="ct-splash-close" type="button" aria-label="Close settings" onClick={(event) => { event.stopPropagation(); onClose?.(); }}><X size={20}/></button>
    </main> : <div className="ct-menu" ref={menuRef}>
      <div className="ct-menu-sky" aria-hidden="true" />
      <span className="xmas-menu-corner" aria-hidden="true" />
      <div className="ct-menu-stripes" aria-hidden="true"><i /><i /><i /></div>
      <div className="ct-menu-girl" aria-hidden="true"><img src="/menu-artist-racing.webp" alt="" /></div>

      <div className="ct-menu-inner">
        <header className="ct-menu-head">
          <div>
            <span className="ct-menu-kicker">{t("Crystal Tears")}</span>
            <h1 id="ct-settings-title">{t("Settings")}</h1>
          </div>
          <button className="ct-menu-close" type="button" onClick={onClose} aria-label="Close settings"><X size={20} /></button>
        </header>

        <div className="ct-menu-body">
          <nav className="ct-menu-list" aria-label="Settings sections">{groupRail.map((group, index) => {
            const isOpen = group.title === openGroupData.title;
            return <button
              key={group.title}
              ref={(node) => { groupRefs.current[group.title] = node; }}
              type="button"
              className={`ct-menu-item${isOpen ? " is-active" : ""}`}
              aria-expanded={isOpen}
              onClick={() => { openGroupMenu(group.title, true); setSheetOpen(false); playTick(); }}
            >
              <span className="xmas-menu-tab-orn" aria-hidden="true" style={{ backgroundImage: `url(/christmas/deco/${["star.svg", "bauble.png", "candle.png"][index % 3]})` }} /><span className="ct-menu-item-name">{t(group.title)}</span>
              <span className="ct-menu-item-count">{String(index + 1).padStart(2, "0")}</span>
            </button>;
          })}{!groupRail.length && <p className="ct-menu-empty">Nothing matches “{query}”.</p>}</nav>

          <section className="ct-menu-pane" aria-label={`${openGroupData.title} options`}>
            <div className="ct-menu-pane-head">
              <span className="ct-menu-kicker">{t(openGroupData.title)}</span>
              <XmasOrnRow names={["holly.png", "snowflake.png", "gingerbread.png"]} className="xmas-menu-head-row" />
              <span className="ct-menu-pane-count">{String(listingItems.length).padStart(2, "0")}</span>
            </div>
            <div className="ct-menu-options" role="menu" aria-label={`${openGroupData.title} settings`}>{!groupFiltered ? listingItems.map((item, index) => {
              const Icon = item.icon;
              return <button
                key={item.id}
                ref={(node) => { optionRefs.current[item.id] = node; }}
                type="button"
                role="menuitem"
                aria-current={item.id === activeId ? "true" : undefined}
                className={`ct-menu-option${item.id === activeId ? " is-selected" : ""}`}
                onClick={() => { openPanel(item.id); playTick(); }}
              >
                <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                <span className="ct-menu-option-name">{t(item.label)}</span>
                <span className="ct-menu-option-count">{String(index + 1).padStart(2, "0")}</span>
              </button>;
            }) : <p className="ct-menu-empty">No options here match “{query}”.</p>}</div>
          </section>
        </div>

        <section className="ct-menu-sheet" ref={sheetRef} aria-label={`${active.label} settings`}>
          <div className="ct-menu-sheet-head">
            <div className="ct-menu-sheet-title">
              {panelReturn && <button type="button" className="ct-menu-sheet-back" onClick={goBackPanel} aria-label="Back to the previous panel"><ChevronLeft size={14} />{t("Back")}</button>}
              <span className="ct-menu-kicker">{t(openGroupData.title)}</span>
              <h2>{t(active.label)}</h2>
            </div>
            <button type="button" className="ct-menu-sheet-close" onClick={() => { setSheetOpen(false); setPanelReturn(""); playTick(); }} aria-label="Back to the menu"><X size={16} /></button>
          </div>
          <div className="ct-menu-sheet-body">
            <div className="ct-settings-surface ct-settings-panel" data-density={graphics.layoutDensity || "comfortable"}>
              {categoryBody()}
            </div>
          </div>
        </section>
      </div>


      {pinRequest && <ParentalPinDialog
        key={pinRequest.id}
        mode={pinRequest.mode}
        onSubmit={submitPin}
        onCancel={cancelPin}
        onForgotPin={pinRequest.mode === "verify" && (oauthSessions?.anilist || oauthSessions?.mal || user) ? forgotParentalPin : null}
        onSignInToReset={pinRequest.mode === "verify" && !oauthSessions?.anilist && !oauthSessions?.mal && !user ? () => window.location.assign("/api/auth/login") : null}
      />}
      {toast && <div className="ct-settings-toast" role="status">{toast}</div>}
    </div>}
  </section></LangContext.Provider>;
}


function ShortcutList({ title, rows }) {
  return <><SectionHeading>{title}</SectionHeading><p className="os-panel-intro">Quick ways to move around the settings screen.</p>{rows.map(([keys, label]) => <div className="os-key-row" key={keys}><span>{label}</span><kbd>{keys}</kbd></div>)}<InfoCard icon={Keyboard} title="Keyboard friendly">Browse settings cards with the arrow keys. Home and End jump to the first and last result.</InfoCard></>;
}
