// The "#" titles of the Tokyo Insider library (https://tokyoinsider.com/library): the ones that begin
// with a number or a symbol. Tokyo Insider's library uses its own slugs, so these are linked by hand.
// A title gets a Download button only when one of its names matches an entry exactly; no guessing.
export const TOKYO_INSIDER_LIBRARY_BASE = "https://tokyoinsider.com/library/";

export const TOKYO_INSIDER_NUMERIC = [
  { title: "1+2=Paradise", slug: "hG6iTl" },
  { title: "009-1", slug: "2Ye31N" },
  { title: "009 Re:Cyborg", slug: "ybslO5" },
  { title: "07-Ghost", slug: "hc0jre" },
  { title: "1001 Nights", slug: "EcRkx2" },
  { title: "100 Girlfriends Who Really, Really, Really, Really, REALLY Love You, The", slug: "6HqVAG" },
  { title: "100 METERS", slug: "2LzFCO" },
  { title: "100 Sleeping Princes & the Kingdom of Dreams", slug: "JutskL" },
  { title: "100% Teacher Pascal", slug: "nuMuU1" },
  { title: "11eyes", slug: "G90SBp" },
  { title: "12-sai.: Chiccha na Mune no Tokimeki", slug: "516wV3" },
  { title: "16bit Sensation: Another Layer", slug: "WwfNwn" },
  { title: "180-byou de Kimi no Mimi wo Shiawase ni Dekiru ka?", slug: "OENZ5u" },
  { title: "18if", slug: "jArS89" },
  { title: "1-gatsu ni wa Christmas", slug: "ghZvfh" },
  { title: "22/7 (nanabun no nijyuuni)", slug: "TQK9Ug" },
  { title: "2.43: Seiin High School Boys Volleyball Team", slug: "ObuDoS" },
  { title: "2.5 Dimensional Seduction", slug: "YVhji6" },
  { title: "25-Year-Old High School Girl, I Wouldn't Do This with a Kid", slug: "3DmNSw" },
  { title: "3000 Leagues in Search of Mother", slug: "Cbi5UN" },
  { title: "365 Days to the Wedding", slug: "5lPWh7" },
  { title: "3x3 Eyes", slug: "IZk2sf" },
  { title: "5 Centimeters per Second", slug: "53iAef" },
  { title: "5-tou ni Naritai.", slug: "AD8mSl" },
  { title: "6HP(Six Hearts Princess)", slug: "xceA32" },
  { title: "7SEEDS", slug: "0MPyjw" },
  { title: "7th Time Loop: The Villainess Enjoys a Carefree Life Married to Her Worst Enemy!", slug: "9UStS2" },
  { title: "801 T.T.S. Airbats", slug: "Btrr36" },
  { title: "84 Taekwon V", slug: "6HS9XT" },
  { title: "86 EIGHTY-SIX", slug: "ZRMkGX" },
  { title: "8 Man", slug: "4h7Gs3" },
  { title: "8th Son? Are You Kidding Me?, The", slug: "TLTIMI" },
  { title: "91 Days", slug: "xXGWmN" },
  { title: "9-nine- Ruler's Crown", slug: "v9vGbV" },
];

const key = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const BY_TITLE = new Map(TOKYO_INSIDER_NUMERIC.map((entry) => [key(entry.title), entry]));

/**
 * The library download for a title, when one of its names is exactly an entry in the "#" list.
 * Returns { title, url } in the same shape as the server lookup, or null.
 */
export function libraryDownloadFor(names) {
  for (const name of names || []) {
    const entry = BY_TITLE.get(key(name));
    if (entry) return { title: entry.title, url: `${TOKYO_INSIDER_LIBRARY_BASE}${entry.slug}` };
  }
  return null;
}
