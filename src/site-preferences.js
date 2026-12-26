export const GRAPHICS_DEFAULTS = {
  preset: "high",
  backgroundWaves: true,
  ambientBubbles: true,
  glassPanels: true,
  reflections: true,
  softShadows: true,
  glowEffects: true,
  pageTransitions: true,
  ambientParticles: 80,
  backgroundBrightness: 100,
  glassBlur: 20,
  glowIntensity: 65,
  interfaceScale: 100,
  artworkQuality: "crisp",
  layoutDensity: "comfortable",
  // The menu artist as a flat dark shadow: readable on the weakest profile, and a look some prefer.
  silhouetteArt: false,
  // Decorative artwork on the preferences screens.
  menuArt: true,
  // A warm, low-glare tint over the whole site, including full-screen video. Off by default.
  eyeProtection: false,
  eyeProtectionStrength: 35,
};

export const GRAPHICS_PRESETS = {
  low: {
    ...GRAPHICS_DEFAULTS,
    preset: "low",
    backgroundWaves: false,
    ambientBubbles: false,
    glassPanels: false,
    reflections: false,
    softShadows: false,
    glowEffects: false,
    pageTransitions: false,
    ambientParticles: 0,
    backgroundBrightness: 92,
    glassBlur: 0,
    glowIntensity: 0,
    interfaceScale: 100,
    artworkQuality: "balanced",
  },
  medium: {
    ...GRAPHICS_DEFAULTS,
    preset: "medium",
    backgroundWaves: true,
    ambientBubbles: true,
    glassPanels: true,
    reflections: false,
    softShadows: true,
    glowEffects: false,
    pageTransitions: true,
    ambientParticles: 35,
    backgroundBrightness: 100,
    glassBlur: 10,
    glowIntensity: 20,
    interfaceScale: 100,
    artworkQuality: "balanced",
  },
  high: { ...GRAPHICS_DEFAULTS },
  ultra: {
    ...GRAPHICS_DEFAULTS,
    preset: "ultra",
    ambientParticles: 100,
    glassBlur: 30,
    glowIntensity: 90,
    artworkQuality: "crisp",
  },
};

export const SOUND_DEFAULTS = { musicVolume: 70, interfaceVolume: 35 };
export const WATCH_DEFAULTS = { defaultVariant: "sub", defaultProvider: "mclaren", autoNext: false, autoNextAt: 0.98, parentalEnabled: false, parentalMax: "PG-13", parentalPinHash: "" };
