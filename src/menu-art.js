// Official Ridge Racer Type 4 figures supplied by the user, cut from the Namco render sheet and
// stored as local assets. Each settings group gets its own rotation, so opening a different section
// genuinely changes what is on screen rather than replaying the same picture.
const FIGURES = ["/settings-art/p1.webp", "/settings-art/p2.webp", "/settings-art/p3.webp", "/settings-art/p4.webp"];
const SCENES = ["/settings-art/s1.webp", "/settings-art/s2.webp"];

const BY_GROUP = {
  account: [FIGURES[3], FIGURES[1]],
  preferences: [FIGURES[0], SCENES[0]],
  shortcuts: [FIGURES[2], SCENES[1]],
};
const BY_SECTION = {
  graphics: [FIGURES[0], SCENES[1]],
  watching: [SCENES[0], FIGURES[0]],
  sounds: [FIGURES[2], SCENES[1]],
  motion: [FIGURES[1], SCENES[0]],
  language: [FIGURES[0], FIGURES[3]],
  history: [SCENES[1], FIGURES[1]],
  data: [FIGURES[3], FIGURES[2]],
  profile: [FIGURES[3], FIGURES[0]],
  connected: [FIGURES[1], SCENES[0]],
};

// A section's own pair when it has one, otherwise its group's, otherwise the first figure.
export function artFor(groupTitle, sectionId) {
  return BY_SECTION[sectionId] || BY_GROUP[groupTitle] || [FIGURES[0], FIGURES[1]];
}
