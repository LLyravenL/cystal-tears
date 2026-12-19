// The "#" titles of the Tokyo Insider library (https://tokyoinsider.com/library): the ones that begin
// with a number or a symbol. Tokyo Insider's library uses its own slugs, not MyAnimeList ids, so each
// title is linked here by its MyAnimeList id, looked up by hand. The slug is the last part of the link.
export const TOKYO_INSIDER_LIBRARY_BASE = "https://tokyoinsider.com/library/";

// [MyAnimeList id, library title, library slug]
const ENTRIES = [
  [2730, "1+2=Paradise", "hG6iTl"],
  [1583, "009-1", "2Ye31N"],
  [11755, "009 Re:Cyborg", "ybslO5"],
  [5525, "07-Ghost", "hc0jre"],
  [3914, "1001 Nights", "EcRkx2"],
  [54714, "100 Girlfriends Who Really, Really, Really, Really, REALLY Love You, The", "6HqVAG"],
  [58919, "100 METERS", "2LzFCO"],
  [33966, "100 Sleeping Princes & the Kingdom of Dreams", "JutskL"],
  [35447, "100% Teacher Pascal", "nuMuU1"],
  [6682, "11eyes", "G90SBp"],
  [32601, "12-sai.: Chiccha na Mune no Tokimeki", "516wV3"],
  [54041, "16bit Sensation: Another Layer", "WwfNwn"],
  [48858, "180-byou de Kimi no Mimi wo Shiawase ni Dekiru ka?", "OENZ5u"],
  [35248, "18if", "jArS89"],
  [6060, "1-gatsu ni wa Christmas", "ghZvfh"],
  [40148, "22/7 (nanabun no nijyuuni)", "TQK9Ug"],
  [40679, "2.43: Seiin High School Boys Volleyball Team", "ObuDoS"],
  [53802, "2.5 Dimensional Seduction", "YVhji6"],
  [36840, "25-Year-Old High School Girl, I Wouldn't Do This with a Kid", "3DmNSw"],
  [1663, "3000 Leagues in Search of Mother", "Cbi5UN"],
  [55887, "365 Days to the Wedding", "5lPWh7"],
  [300, "3x3 Eyes", "IZk2sf"],
  [1689, "5 Centimeters per Second", "53iAef"],
  [8120, "5-tou ni Naritai.", "AD8mSl"],
  [29643, "6HP(Six Hearts Princess)", "xceA32"],
  [38735, "7SEEDS", "0MPyjw"],
  [56352, "7th Time Loop: The Villainess Enjoys a Carefree Life Married to Her Worst Enemy!", "9UStS2"],
  [1233, "801 T.T.S. Airbats", "Btrr36"],
  [16564, "84 Taekwon V", "6HS9XT"],
  [41457, "86 EIGHTY-SIX", "ZRMkGX"],
  [5052, "8 Man", "4h7Gs3"],
  [38830, "8th Son? Are You Kidding Me?, The", "TLTIMI"],
  [32998, "91 Days", "xXGWmN"],
  [58957, "9-nine- Ruler's Crown", "v9vGbV"],
];

export const TOKYO_INSIDER_NUMERIC = ENTRIES.map(([mal, title, slug]) => ({ mal, title, slug }));

const BY_MAL = new Map(ENTRIES.map(([mal, title, slug]) => [mal, { title, slug }]));

/**
 * The library download for a MyAnimeList id that is in the "#" list. Returns { title, url } in the same
 * shape as the server lookup, or null for every other title.
 */
export function libraryDownloadForMal(malId) {
  const entry = BY_MAL.get(Number(malId));
  return entry ? { title: entry.title, url: `${TOKYO_INSIDER_LIBRARY_BASE}${entry.slug}` } : null;
}
