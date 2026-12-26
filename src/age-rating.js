// Age ratings from MyAnimeList (via Jikan). MAL requires a rating on every entry — niche
// OVAs included — so this is the one source that covers titles AniList has no rating for
// at all (AniList only exposes its adult flag). The strings are MAL's six:
//
//   "G - All Ages", "PG - Children", "PG-13 - Teens 13 or older",
//   "R - 17+ (violence & profanity)", "R+ - Mild Nudity", "Rx - Hentai"
//
// Rx never reaches the page (adult titles are not listed), but it parses safely anyway.

const MAL_RATINGS = {
  G: { tone: "g", badge: "G", text: "Suitable for all ages." },
  PG: { tone: "pg", badge: "PG", text: "Parental guidance is suggested for younger children." },
  "PG-13": { tone: "pg13", badge: "PG-13", text: "May not be suitable for children under 13." },
  R: { tone: "r", badge: "R", text: "For viewers aged 17 and older." },
  "R+": { tone: "rplus", badge: "R+", text: "Contains mild nudity — recommended for viewers 17 and older." },
  Rx: { tone: "rx", badge: "Rx", text: "Adults only." },
};

// One MAL rating string -> display facts for the title page card, or null when MAL has
// no rating for the title (rare, and new entries until MAL is updated).
export function ageRatingFromMal(rating) {
  if (typeof rating !== "string" || !rating.trim()) return null;
  const text = rating.trim();
  // Known codes first, longest prefix winning (PG-13 before PG, R+ / Rx before R).
  const match = text.match(/^(PG-13|R\+|Rx|PG|R|G)(?:\s*-\s*(.+))?$/i)
    || text.match(/^([A-Za-z0-9+]+)(?:\s*-\s*(.+))?$/);
  if (!match) return null;
  const upper = match[1].toUpperCase();
  const code = upper === "RX" ? "Rx" : upper;
  const label = (match[2] || "").trim();
  const known = MAL_RATINGS[code];
  if (!known) return { code, badge: code, label: label || code, text: "", tone: "other" };
  return { code, badge: known.badge, label: label || known.badge, text: known.text, tone: known.tone };
}
