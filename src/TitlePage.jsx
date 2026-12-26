import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Play, Heart, Check, Share2, Award, Download, Pencil, ShieldCheck } from "lucide-react";
import "./revision.css";
import "./title-logo.css";
import "./title-characters.css";
import "./title-age-rating.css";
import "./editors-choice.css";
import { fetchJikan, mapJikanAnime, fetchTMDbTitleBanner, fetchTMDbBannerCached, warmTMDbTitleSearch, excludeDonghuaAndHentai } from "./catalogue.js";
import { curatedTitleLogo, TitleLogo, useTitleLogo } from "./title-logo.jsx";
import { artMemory, artOrder, artPicture } from "./art.js";
import { getAniListId, getMalId } from './id-mapper.js';
import './title-controls.css';
import { mapTenraiRecommendations } from "./recommendations.js";
import { ageRatingFromMal, exceedsAgeRating, AGE_RATING_LABELS } from "./age-rating.js";
import { EDITORS_CHOICE_TTL_MS, isEditorsChoice, loadEditorsChoice } from "./editors-choice.js";
import { apiJson } from "./network.js";
import { buildTitleBannerQuery, mapTitleBannerMedia, preferredTitleBackdrop, userTitleBackdropCandidates, prefersHistoryBackdrop, historyCover } from "./title-banners.js";
import ListEditor from "./ListEditor.jsx";
import AniSnatchEpisodes, { episodeCountFor } from "./AniSnatchEpisodes.jsx";
import TitleNote from "./TitleNote.jsx";
import { KITSU_DEFAULT_BANNER } from "./kitsu-banner-default.js";
import { loadKitsuBanner, readKitsuBannerCache } from "./kitsu-banner-client.js";
import { chooseBackdrop } from "./backdrop-choice.js";
import "./title-sync.css";

const title = (a) => a?.title?.english || a?.title?.romaji || "Anime";
const clean = (s) =>
  String(s || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
const nice = (s) =>
  s
    ? String(s)
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase())
    : "—";

const PLACEHOLDER = "/site-icon.jpg";
// Long series list a thousand or more characters. Drawing them all at once keeps a phone busy for so
// long that taps (Download included) wait behind it, so they are drawn a batch at a time.
export const CHARACTER_BATCH = 60;

/** The poster's addresses: every size of one picture, direct ones first, then this site's copies. */
function pictureChain(...values) {
  return [...artOrder(...values), PLACEHOLDER];
}

/**
 * Walks the addresses for one picture, one at a time, and reports the first that actually arrives.
 *
 * Nothing is handed to an element until it has loaded. An `<img>` paints the browser's "missing
 * picture" glyph the instant an address fails — that glyph, twice in a row, is the blink this
 * exists to remove. So the page asks with a detached picture (which paints nothing) and the poster
 * only ever receives an address that is already in the browser's cache: it appears whole, on the
 * first try that works, with no broken frame in between.
 *
 * One address is in flight at a time — a picture that works is never raced by a second copy that
 * would only replace it late — and an address that neither loads nor fails (a connection that
 * stalls instead of closing) is given `timeoutMs` before the next one is asked for.
 */
function usePictureWalk(sources, timeoutMs = 8000) {
  const signature = sources.join("|");
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState("");
  const [loaded, setLoaded] = useState(false);
  const last = Math.max(0, sources.length - 1);

  // A new list (the detail arrived with a better cover, or another anime) starts at the top of its
  // own ladder. `shown` is kept: the picture on screen stays until a better one has arrived.
  useEffect(() => {
    setStep(0);
    setLoaded(false);
  }, [signature]);

  const noteLoaded = useCallback((url) => {
    artMemory.note(url, true);
    setShown(url);
    setLoaded(true);
  }, []);
  const noteRefused = useCallback(
    (url, status = 0) => {
      artMemory.note(url, false, status);
      setLoaded(false);
      setStep((current) => Math.min(current + 1, last));
    },
    [last],
  );

  const current = sources[Math.min(step, sources.length - 1)] || "";
  const src = current || PLACEHOLDER;

  useEffect(() => {
    if (!src) return undefined;
    let cancel = false;
    const picture = new Image();
    picture.onload = () => {
      if (!cancel) noteLoaded(src);
    };
    picture.onerror = () => {
      if (!cancel) noteRefused(src);
    };
    picture.src = src;
    return () => {
      cancel = true;
    };
  }, [src, noteLoaded, noteRefused]);

  // A stalled address is a failure with a delay: move on once it has had its chance.
  useEffect(() => {
    if (loaded || step >= last) return undefined;
    const timer = setTimeout(() => noteRefused(src), timeoutMs);
    return () => clearTimeout(timer);
  }, [src, loaded, step, last, timeoutMs, noteRefused]);

  return { current, shown, loaded, noteRefused };
}

/** The title backdrop: the highest-ranked address that loads (see backdrop-choice.js). The picture
 * already on screen stays until a better-ranked one has arrived, so a new list never blanks it. */
function useBackdrop(sources, identity, timeoutMs = 4000, prioritySources = []) {
  const signature = JSON.stringify([identity, sources]);
  const [chosen, setChosen] = useState("");
  useEffect(() => {
    if (!sources.length) return undefined;
    return chooseBackdrop(sources, {
      // A user-chosen picture (Catbox) is the one the title is meant to show, and it is a large file
      // fetched cold. Abandoning it at 1.4 s let TMDB and Kitsu start, each with its own deadline, so
      // the page sat for ten seconds before anything showed. It gets patience; the rest keep theirs.
      timeoutFor: (url) => (prioritySources.includes(url) ? 8000 : timeoutMs),
      onChoose: setChosen,
    });
  }, [signature]);
  const current = sources.includes(chosen) ? chosen : "";
  return { current, loaded: Boolean(current) };
}

function Poster({ anime }) {
  const sources = useMemo(
    () => pictureChain(anime?.coverImage?.sharp, anime?.coverImage?.large, anime?.cover),
    [anime?.coverImage?.sharp, anime?.coverImage?.large, anime?.cover],
  );
  const { shown, noteRefused } = usePictureWalk(sources);
  // Until an address has arrived there is nothing to draw: the box keeps its own tint, which is
  // quieter than a broken-picture glyph and does not blink when the next address is tried.
  if (!shown) return null;
  return (
    <img
      src={shown}
      alt={title(anime)}
      loading="lazy"
      decoding="async"
      onError={() => noteRefused(shown)}
    />
  );
}

export default function TitlePage({
  anime,
  parentalMax = null,
  account,
  accountControl,
  menuControl,
  onWatch,
  onSave,
  onSaveLocal,
  onRemoveLocal,
  localEntry = null,
  historyEntry = null,
  saved,
  onBack,
  onOpen,
  initialEpisode = 1,
  variant = "sub",
  initialSyncOpen = false,
  initialSyncProvider = "anilist",
  initialSyncNotice = "",
  onSyncOpenConsumed,
}) {
  const [detail, setDetail] = useState(anime);
  const [characters, setCharacters] = useState([]);
  const [characterLimit, setCharacterLimit] = useState(CHARACTER_BATCH);
  const [relations, setRelations] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const [recError, setRecError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState("Characters");
  const [shareNote, setShareNote] = useState("");
  const [editorsChoiceIds, setEditorsChoiceIds] = useState(null);
  const editorsChoice = isEditorsChoice(editorsChoiceIds, anime);
  const [syncOpen, setSyncOpen] = useState(initialSyncOpen);
  const [tmdbBanner, setTmdbBanner] = useState({ key: "", url: "" });
  const [historyBanner, setHistoryBanner] = useState({ key: "", url: "" });
  const [bannerDetailSettledKey, setBannerDetailSettledKey] = useState("");
  const detailIdentityKey = JSON.stringify([anime.id, anime.idMal, anime.idAniList]);
  // Detail may add the original title, type and year after the page opens. Do not
  // use the previous anime's detail during a navigation render.
  const currentMalId = anime.idMal || (anime.idAniList ? getMalId(anime.idAniList) : anime.id);
  const detailMatchesAnime = detail === anime || Boolean(currentMalId && String(detail.idMal || detail.id) === String(currentMalId));
  const bannerDetail = detailMatchesAnime ? detail : anime;
  const tmdbNames = [anime.title?.english, anime.title?.romaji, anime.title?.native, bannerDetail.title?.english, bannerDetail.title?.romaji, bannerDetail.title?.native]
    .filter((name, index, all) => typeof name === "string" && name.trim() && all.indexOf(name) === index);
  const tmdbKey = JSON.stringify({ id: anime.id, malId: anime.idMal, aniListId: anime.idAniList, names: tmdbNames, format: bannerDetail.format || anime.format || "", year: bannerDetail.seasonYear || anime.seasonYear || null });
  const titleLogo = useTitleLogo({
    anime,
    detail: bannerDetail,
    knownLogo: curatedTitleLogo(anime),
    identitySettled: bannerDetailSettledKey === detailIdentityKey,
  });
  const historyName = anime.title?.english || anime.title?.romaji || anime.title || "Untitled anime";
  const historyKey = JSON.stringify([currentMalId, historyName]);
  const historyPreferred = prefersHistoryBackdrop(currentMalId, [anime.title?.english, anime.title?.romaji, anime.title?.native, typeof anime.title === "string" ? anime.title : ""]);
  useEffect(() => {
    if (!historyPreferred) return undefined;
    let cancelled = false;
    fetchTMDbBannerCached(historyName).then(url => { if (!cancelled) setHistoryBanner({ key: historyKey, url: url || "" }); })
      .catch(() => { if (!cancelled) setHistoryBanner({ key: historyKey, url: "" }); });
    return () => { cancelled = true; };
  }, [historyPreferred, historyKey, historyName]);
  const waitForBannerIdentity = Boolean(currentMalId && bannerDetailSettledKey !== detailIdentityKey && (!bannerDetail.format || !bannerDetail.seasonYear));
  const [titleBannerData, setTitleBannerData] = useState(null);
  const [titleBannerLoading, setTitleBannerLoading] = useState(false);
  useEffect(() => {
    if (initialSyncOpen) onSyncOpenConsumed?.();
  }, [initialSyncOpen]);
  useEffect(() => {
    let cancel = false;
    const refresh = () => loadEditorsChoice().then(ids => { if (!cancel) setEditorsChoiceIds(ids); });
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    const timer = setInterval(onVisible, EDITORS_CHOICE_TTL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancel = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [anime.id, anime.idMal, anime.idAniList]);

  // Results are keyed to both the anime and its title/type/year, so a late
  // lookup for another title or an earlier incomplete identity cannot leak in.
  // The search does not depend on the detail; only choosing the match does. Start it now, so it runs
  // alongside the detail request rather than after it.
  useEffect(() => { warmTMDbTitleSearch(tmdbNames); }, [tmdbKey]);
  useEffect(() => {
    if (waitForBannerIdentity) return undefined;
    let cancel = false;
    const { names, format, year } = JSON.parse(tmdbKey);
    fetchTMDbTitleBanner({ names, format, year })
      .then(url => { if (!cancel) setTmdbBanner({ key: tmdbKey, url: url || "" }); })
      .catch(() => { if (!cancel) setTmdbBanner({ key: tmdbKey, url: "" }); });
    return () => { cancel = true; };
  }, [tmdbKey, waitForBannerIdentity]);

  // Native share sheet where it exists (WhatsApp is in it on phones); otherwise copy the link.
  async function shareTitle(d) {
    const name = d.title?.english || d.title?.romaji || "Anime";
    const url = `${location.origin}/share/anime/${d.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: name, text: `${name} on Crystal Tears`, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNote("Link copied");
      setTimeout(() => setShareNote(""), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }
  const [charactersLoading, setCharactersLoading] = useState(true);
  const [charactersError, setCharactersError] = useState("");
  const [relationsLoading, setRelationsLoading] = useState(true);
  const [recommendationsLoading, setRecommendationsLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    const mal = anime.idMal || (anime.idAniList ? getMalId(anime.idAniList) : anime.id);
    setDetail(anime);
    setCharacters([]);
    setCharacterLimit(CHARACTER_BATCH);
    setRelations([]);
    setRecommended([]);
    setLoading(true);
    setCharactersLoading(true);
    setRelationsLoading(true);
    setRecommendationsLoading(true);
    setError("");
    setCharactersError("");
    setRecError("");

    // Each section publishes as soon as its own request finishes. Characters are
    // requested first and never wait for recommendations or related-title posters.
    if (mal) {
      // The detail goes first: the banner waits for it when a title lacks its format or year.
      fetchJikan(`anime/${mal}/full`).then(result => {
        if (!cancel && result.data) {
          const mapped = mapJikanAnime(result.data);
          setDetail({ ...anime, ...mapped, episodes: Math.max(episodeCountFor(mapped), episodeCountFor(anime)) || mapped?.episodes || 0 });
        }
      }).catch(e => { if (!cancel) setError(e.message); })
        .finally(() => { if (!cancel) { setLoading(false); setBannerDetailSettledKey(detailIdentityKey); } });

      fetchJikan(`anime/${mal}/characters`).then(result => {
        if (cancel) return;
        setCharacters((result.data || []).map(c => ({
          node: {
            id: c.character.mal_id,
            name: { full: c.character.name },
            image: { large: c.character.images?.jpg?.image_url || "/site-icon.jpg" },
          },
          role: c.role,
        })));
      }).catch(e => { if (!cancel) setCharactersError(e.message || "Characters could not be loaded."); })
        .finally(() => { if (!cancel) setCharactersLoading(false); });

      fetchJikan(`anime/${mal}/recommendations`).then(async result => {
        const cards = await excludeDonghuaAndHentai(mapTenraiRecommendations(result), undefined, parentalMax);
        if (!cancel) setRecommended(cards);
      }).catch(e => { if (!cancel) setRecError(e.message || "Recommendations could not be loaded right now."); })
        .finally(() => { if (!cancel) setRecommendationsLoading(false); });

      fetchJikan(`anime/${mal}/relations`).then(async result => {
        if (cancel) return;
        const raw = (result.data || []).flatMap(r => r.entry
          .filter(entry => entry.type === "anime")
          .map(entry => ({ relationType: r.relation, node: {
            id: entry.mal_id,
            title: { english: entry.name, romaji: entry.name },
            coverImage: { large: "/aero-world.jpg" }, type: "anime",
          } })));
        // Donghua and adult relations are not listed either; the rest show names immediately,
        // then hydrate posters with bounded parallelism.
        const cleanRaw = await excludeDonghuaAndHentai(raw, (item) => item?.node?.id, parentalMax);
        if (cancel) return;
        setRelations(cleanRaw);
        let cursor = 0;
        await Promise.all(Array.from({ length: Math.min(3, cleanRaw.length) }, async () => {
          while (!cancel && cursor < cleanRaw.length) {
            const index = cursor++;
            try {
              const response = await fetchJikan(`anime/${cleanRaw[index].node.id}`);
              const node = mapJikanAnime(response.data);
              if (!cancel && node) setRelations(current => current.map((r, i) =>
                i === index ? { ...r, node } : r));
            } catch { /* Keep the already-visible title if its poster is unavailable. */ }
          }
        }));
      }).catch(() => {}).finally(() => { if (!cancel) setRelationsLoading(false); });
    } else {
      setLoading(false);
      setCharactersLoading(false);
      setRelationsLoading(false);
      setRecommendationsLoading(false);
    }

    return () => { cancel = true; };
  }, [anime.id, anime.idMal, anime.idAniList]);

  const d = detail;
  const description = clean(d.description);

  const alId = anime.idAniList || getAniListId(Number(anime.idMal || anime.id)) || (detailMatchesAnime && (d.idAniList || getAniListId(Number(d.idMal || d.id))));
  // Imported AniList-only titles use their AniList id as `id`; resolve the MAL
  // id explicitly rather than sending that number to the MAL-keyed catalogue.
  const malId = d.idMal || anime.idMal || getMalId(d.idAniList || anime.idAniList || d.id);

  // Banner identity comes from the current title, not the previous detail while
  // navigation is in progress. Hourglass has one explicitly selected exception.
  const backdropMalId = currentMalId;
  const backdropAniId = anime.idAniList || (backdropMalId ? getAniListId(Number(backdropMalId)) : null);
  const customBannerSources = userTitleBackdropCandidates(backdropMalId, backdropAniId);
  const historyPending = historyPreferred && historyBanner.key !== historyKey;
  const historyPoster = historyPreferred ? historyCover(anime) : "";
  const historyArt = historyPreferred && !historyPending ? historyBanner.url || historyPoster : "";
  const selectedTmdbBanner = historyPending ? "" : historyArt || preferredTitleBackdrop(backdropMalId) || (tmdbBanner.key === tmdbKey ? tmdbBanner.url : "");
  const validKitsuId = (id) => Number.isSafeInteger(Number(id)) && Number(id) > 0 && Number(id) <= 10_000_000;
  const kitsuKey = validKitsuId(backdropMalId) ? `malId=${Number(backdropMalId)}` : validKitsuId(backdropAniId) ? `aniListId=${Number(backdropAniId)}` : "";
  const [kitsuBanner, setKitsuBanner] = useState(() => ({
    key: kitsuKey,
    url: readKitsuBannerCache(kitsuKey),
  }));
  useEffect(() => {
    if (!kitsuKey) return undefined;
    const cached = readKitsuBannerCache(kitsuKey);
    if (cached) {
      setKitsuBanner({ key: kitsuKey, url: cached });
      return undefined;
    }
    let cancelled = false;
    loadKitsuBanner(kitsuKey)
      .then((url) => { if (!cancelled) setKitsuBanner({ key: kitsuKey, url }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [kitsuKey]);
  // Kitsu is not held back for the TMDB lookup: its address is ranked behind TMDB anyway, so when it is
  // ready first it can show at once and the better-ranked picture takes over when it arrives.
  const titleKitsuBanner = !historyPending && kitsuBanner.key === kitsuKey && kitsuBanner.url !== KITSU_DEFAULT_BANNER ? kitsuBanner.url : "";
  // Catbox choices stay first. Initial D mirrors Continue Watching (including
  // its cover fallback); other titles use TMDB then title-specific Kitsu art.
  const bannerSources = useMemo(
    () => [...new Set([...customBannerSources, ...artPicture(selectedTmdbBanner), ...artPicture(!historyPending && historyBanner.url ? historyPoster : ""), ...artPicture(titleKitsuBanner)])],
    [backdropMalId, backdropAniId, selectedTmdbBanner, titleKitsuBanner, historyPending, historyBanner.url, historyPoster],
  );
  const { current: bannerUrl, loaded: bannerLoaded } = useBackdrop(bannerSources, tmdbKey, 2600, customBannerSources);
  const bannerProvider = !bannerLoaded ? "" : customBannerSources.includes(bannerUrl) ? "Catbox" : historyPoster && artPicture(historyPoster).includes(bannerUrl) ? "Cover" : artPicture(selectedTmdbBanner).includes(bannerUrl) ? "TMDB" : artPicture(titleKitsuBanner).includes(bannerUrl) ? "Kitsu" : "";
  const bannerProviderUrl = bannerProvider === "Catbox" ? customBannerSources[1] : bannerProvider === "Cover" ? historyPoster : bannerProvider === "TMDB" ? selectedTmdbBanner.replace(/^\/tmdb-img\//, "https://image.tmdb.org/") : bannerProvider === "Kitsu" ? titleKitsuBanner : "";
  const bannerSearch = d.title?.english || d.title?.romaji || anime.title?.english || anime.title?.romaji || "";

  // AniList still supplies identity and artwork to the separate list editor; it is
  // not used as a title-page background.
  useEffect(() => {
    const request = buildTitleBannerQuery({ aniListId: alId, malId, search: bannerSearch });
    if (!request) {
      setTitleBannerData(null);
      setTitleBannerLoading(false);
      return undefined;
    }
    let cancel = false;
    setTitleBannerData(null);
    setTitleBannerLoading(true);
    apiJson("/api/anilist", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Anilist-Lane": "background" },
      body: JSON.stringify(request),
      timeout: 25000,
    })
      .then((answer) => {
        if (!cancel) setTitleBannerData(mapTitleBannerMedia(answer?.data?.Media));
      })
      .catch(() => {
        if (!cancel) setTitleBannerData(null);
      })
      .finally(() => {
        if (!cancel) setTitleBannerLoading(false);
      });
    return () => { cancel = true; };
  }, [alId, malId, bannerSearch]);

  // Download: every title with a MyAnimeList id opens a panel listing its episodes, each one a link to AniSnatch.
  const [downloadOpen, setDownloadOpen] = useState(false);
  const closeDownload = useCallback(() => setDownloadOpen(false), []);
  // AniSnatch is keyed by MyAnimeList id. currentMalId is known from the card that was opened.
  const downloadMalId = anime.idMal || (detailMatchesAnime && d.idMal) || currentMalId;
  const downloadEpisodes = Math.max(episodeCountFor(anime), detailMatchesAnime ? episodeCountFor(d) : 0);

  const ageRating = ageRatingFromMal(d.rating);
  const parentalBlocked = !!parentalMax && exceedsAgeRating(d.rating, parentalMax);
  const facts = [
    ["Type", d.format?.replaceAll("_", " ") || "—"],
    ["Episodes", d.episodes || "TBA"],
    ["Duration", d.duration ? `${d.duration} min` : "—"],
    ["Status", nice(d.status)],
    ["Season", [nice(d.season), d.seasonYear].filter(Boolean).join(" ")],
    ["Studio", d.studios?.nodes?.map((s) => s.name).join(", ") || "—"],
    ["Score", d.averageScore ? `${d.averageScore / 10} / 10` : "Not rated"],
    ["Native title", d.title?.native || "—"],
  ];

  if (parentalBlocked) {
    return (
      <article className="simple-title">
        <div className="simple-title-backdrop" aria-hidden="true" />
        <div className="title-toolbar">
          {menuControl}
          <button className="back-link title-back-button" onClick={onBack}>
            <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
            <span>Back</span>
          </button>
          {accountControl}
        </div>
        <section className="title-parental-block">
          <ShieldCheck size={34} aria-hidden="true" />
          <h1>This title is blocked</h1>
          <p>Parental controls hide titles rated above {AGE_RATING_LABELS[parentalMax] || parentalMax}.</p>
          {ageRating && <p className="title-parental-block-rating">{ageRating.badge} — {ageRating.label}</p>}
        </section>
      </article>
    );
  }

  return (
    <article
      className="simple-title"
      style={{
        "--title-banner": bannerUrl ? `url("${bannerUrl}")` : "none",
      }}
    >
      {/* 🟢 CSS OVERRIDE: Increased banner opacity to 0.7 */}
      <style>{`
        .simple-title-backdrop {
          background-image: var(--title-banner) !important;
          background-size: cover !important;
          background-position: center top !important;
          opacity: 0.7 !important;
          mask-image: linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%) !important;
          -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%) !important;
          filter: none !important;
        }
        .simple-title-main {
          background: rgba(255, 255, 255, 0.45) !important;
          backdrop-filter: blur(var(--ct-glass-blur, 16px)) !important;
          -webkit-backdrop-filter: blur(var(--ct-glass-blur, 16px)) !important;
          border-radius: 24px !important;
          padding: 35px !important;
          border: 1px solid rgba(255, 255, 255, 0.8) !important;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05) !important;
          margin-top: 10px !important;
          margin-left: 20px !important;
        }
        /* The low graphics profile drops glass entirely on weak devices (phones, tablets);
           without this, the 20px backdrop blur above survives it and freezes the title page. */
        html.ct-graphics-no-glass .simple-title-main {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          background: rgba(255, 255, 255, 0.92) !important;
        }
        .simple-title-main h1,
        .simple-title-main p,
        .simple-title-main .simple-title-synopsis {
          text-shadow: 0 1px 3px rgba(255, 255, 255, 0.9) !important;
        }

      `}</style>

      <div className="simple-title-backdrop" aria-hidden="true" />

      <div className="title-toolbar">
        {menuControl}
        <button className="back-link title-back-button" onClick={onBack}>
          <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
          <span>Back</span>
        </button>
        {accountControl}
      </div>

      <div className="simple-title-layout">
        <aside className="simple-title-aside">
          <div className="xmas-poster-frame">
            <span className="xmas-poster-corner" aria-hidden="true" />
            <div className="simple-title-poster">
              <Poster anime={d} />
            </div>
            <span className="xmas-poster-orn xmas-poster-orn-left" aria-hidden="true" />
            <span className="xmas-poster-orn xmas-poster-orn-right" aria-hidden="true" />
            <span className="xmas-poster-low xmas-poster-low-left" aria-hidden="true" />
            <span className="xmas-poster-low xmas-poster-low-right" aria-hidden="true" />
          </div>
          <TitleLogo logo={titleLogo} className="simple-title-logo simple-title-logo-mobile" />
          <dl>
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {ageRating && (
            <section className={`title-age-rating title-age-rating--${ageRating.tone}`} aria-label={`Age rating ${ageRating.badge}`}>
              <h2><ShieldCheck size={13} aria-hidden="true" /> Age rating</h2>
              <div className="title-age-rating-badge" aria-hidden="true">{ageRating.badge}</div>
              <div className="title-age-rating-copy">
                <p className="title-age-rating-label">{ageRating.label}</p>
                <p className="title-age-rating-text">{ageRating.text}</p>
              </div>
            </section>
          )}
        </aside>

        <div className={`simple-title-main${tab === "Characters" && characters.length ? " characters-visible" : ""}`}>
          <div className="simple-title-glass-header">
            <span className="xmas-glass-orn xmas-glass-orn-right" aria-hidden="true" />
            <section className="simple-title-summary">
              {!editorsChoice && <span className="xmas-title-orn" aria-hidden="true" />}
              {editorsChoice && (
                <span className="editors-choice" title="Editor's choice: rated 8 to 10 by the site's curator">
                  <Award size={12} aria-hidden="true" />
                  Editor’s choice
                  <span className="xmas-badge-orn" aria-hidden="true" />
                </span>
              )}
              <h1 className="simple-title-heading">
                <span className="simple-title-name">{title(d)}</span>
                <TitleLogo logo={titleLogo} className="simple-title-logo simple-title-logo-desktop" />
              </h1>
              <p className={`simple-title-synopsis ${expanded ? "expanded" : ""}`}>
                {description || "No synopsis has been supplied yet."}
              </p>
              {description.length > 300 && (
                <button className="read-more" onClick={() => setExpanded(!expanded)}>
                  {expanded ? "Read less" : "Read more"}
                </button>
              )}
              <div className="simple-genres">
                {d.genres?.map((g) => (
                  <span key={g}>{g}</span>
                ))}
              </div>
              <div className="simple-title-actions">
                <div className="title-watch-group" role="group" aria-label={`Watch or edit ${title(d)}`}>
                  <button
                    className="primary title-watch-button"
                    disabled={d.status === "NOT_YET_RELEASED"}
                    onClick={() => onWatch({ ...d, titlePageBackdrop: bannerLoaded ? bannerUrl : "" }, initialEpisode, variant)}
                  >
                    <Play size={15} fill="currentColor" aria-hidden="true" />
                    {d.status === "NOT_YET_RELEASED" ? "Not yet released" : "Watch now"}
                  </button>
                  <button
                    className="title-watch-edit"
                    type="button"
                    onClick={() => setSyncOpen(true)}
                    aria-label={`Edit ${title(d)} on AniList or MyAnimeList`}
                    title="Edit list entry"
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                </div>
                <button className="soft-button" onClick={() => onSave(d)}>
                  {saved ? <Check size={15} /> : <Heart size={15} />}{" "}
                  {saved ? "In My List" : "Add to list"}
                </button>
                <button className="soft-button" onClick={() => shareTitle(d)}>
                  {shareNote ? <Check size={15} /> : <Share2 size={15} />}{" "}
                  {shareNote || "Share"}
                </button>
                {downloadMalId && (
                  <button type="button" className="soft-button title-download-button" aria-haspopup="dialog" aria-expanded={downloadOpen} onClick={() => setDownloadOpen(true)}>
                    <Download size={15} aria-hidden="true" />
                    <span>Download</span>
                  </button>
                )}
                <div className="minimal-database-links">
                  <a href={`https://myanimelist.net/anime/${d.id}`} target="_blank" rel="noreferrer">
                    MyAnimeList
                  </a>
                  {alId && (
                    <a href={`https://anilist.co/anime/${alId}`} target="_blank" rel="noreferrer" style={{ marginLeft: '12px' }}>
                      AniList
                    </a>
                  )}
                </div>
              </div>
              <div className="simple-title-chips">
                <i className="xmas-chips-orn xmas-chips-orn-1" aria-hidden="true" />
                <i className="xmas-chips-orn xmas-chips-orn-2" aria-hidden="true" />
                <i className="xmas-chips-orn xmas-chips-orn-3" aria-hidden="true" />
                <div className="chips-start">
                  <span>{d.format?.replaceAll("_", " ") || "Anime"}</span>
                  {d.duration && <span>{d.duration} min</span>}
                </div>
                <div className="chips-end">
                  <span>{nice(d.status)}</span>
                  {d.seasonYear && (
                    <span>
                      {nice(d.season)} {d.seasonYear}
                    </span>
                  )}
                </div>
              </div>
            </section>

            <TitleNote note={localEntry?.notes} />

            <nav className="simple-title-tabs" aria-label="Anime information">
              {["Characters", "Related", "Recommendations"].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  className={tab === t ? "active" : ""}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
          </div>

          <section className="simple-title-panel">
            {loading && <p role="status" className="muted">Loading anime information…</p>}
            {error && <p role="alert">{error}</p>}

            {tab === "Characters" && (
              <>
                {charactersLoading && <p role="status" className="muted">Loading characters…</p>}
                {charactersError && <p role="alert">{charactersError}</p>}
                {characters.length === 0 && !charactersLoading && !charactersError ? (
                  <p className="muted">No characters listed yet.</p>
                ) : (
                  <div className="simple-character-grid">
                    {characters.slice(0, characterLimit).map((edge) => (
                      <div key={edge.node.id} className="simple-character-card">
                        <img
                          src={edge.node.image?.large || "/site-icon.jpg"}
                          loading="lazy" decoding="async" width="45" height="45"
                          alt={edge.node.name.full}
                        />
                        <strong>{edge.node.name.full}</strong>
                        <span>{edge.role}</span>
                      </div>
                    ))}
                  </div>
                )}
                {characters.length > characterLimit && (
                  <button type="button" className="soft-button simple-character-more" onClick={() => setCharacterLimit((limit) => limit + CHARACTER_BATCH)}>
                    Show more characters ({characters.length - characterLimit} left)
                  </button>
                )}
              </>
            )}

            {tab === "Related" && (
              <>
                <div className="simple-related-grid">
                  {relations.map((e) => (
                    <button className="simple-related-card" key={e.node.id} onClick={() => onOpen(e.node)}>
                      <Poster anime={e.node} />
                      <strong>{title(e.node)}</strong>
                      <small>{nice(e.relationType)}</small>
                    </button>
                  ))}
                </div>
                {!relationsLoading && !relations.length && (
                  <p className="muted">No related anime listed yet.</p>
                )}
              </>
            )}

            {tab === "Recommendations" && (
              <>
                {recError && <p role="alert" className="muted">Recommendations unavailable: {recError}</p>}
                <div className="simple-related-grid">
                  {recommended.map((a) => (
                    <button className="simple-related-card" key={a.id} onClick={() => onOpen(a)}>
                      <Poster anime={a} />
                      <strong>{title(a)}</strong>
                      <small>{a.seasonYear || a.format}</small>
                    </button>
                  ))}
                </div>
                {!recommendationsLoading && !recError && !recommended.length && (
                  <p className="muted">No recommendations listed yet.</p>
                )}
              </>
            )}
          </section>
          <p className="simple-title-source">Information and posters: MyAnimeList (via Tenrai) and AniList.{bannerProvider && <> Backdrop: <a href={bannerProviderUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open backdrop image from ${bannerProvider}`}>{bannerProvider}</a>.</>}</p>
        </div>
      </div>
      {downloadOpen && downloadMalId && (
        <AniSnatchEpisodes key={downloadMalId} title={title(d)} aniListId={alId} malId={downloadMalId} episodes={downloadEpisodes} status={d.status} onClose={closeDownload} />
      )}
      {syncOpen && (
        <ListEditor
          anime={d}
          account={account}
          aniListId={titleBannerData?.mediaId || alId}
          malId={malId}
          titleDataLoading={titleBannerLoading}
          titleLogo={titleLogo}
          kitsuBannerUrl={kitsuBanner.key === kitsuKey && kitsuBanner.url !== KITSU_DEFAULT_BANNER ? kitsuBanner.url : ""}
          localEntry={localEntry}
          historyEntry={historyEntry}
          onSaveLocal={onSaveLocal}
          onRemoveLocal={onRemoveLocal}
          initialSyncProvider={initialSyncProvider}
          initialSyncNotice={initialSyncNotice}
          onClose={() => setSyncOpen(false)}
        />
      )}
    </article>
  );
}
