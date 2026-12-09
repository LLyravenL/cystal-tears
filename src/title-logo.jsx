import React, { useEffect, useState } from "react";
import featured from "./featured.json";
import { getMalId } from "./id-mapper.js";
import { fetchTMDbTitleLogo } from "./catalogue.js";

const WORDMARKS_BY_MAL = {
  2167: "/vn/logos/clannad.webp",
  1530: "/vn/logos/kanon.webp",
  934: "/vn/logos/higurashi.webp",
};

const FEATURED_LOGOS = new Map(featured.map(item => [
  Number(item.idMal || item.id),
  item.spotlight?.logo || "",
]).filter(([, logo]) => logo));

export function curatedTitleLogo(anime) {
  const mal = Number(anime?.idMal || (anime?.idAniList ? getMalId(anime.idAniList) : anime?.id) || 0);
  return FEATURED_LOGOS.get(mal) || WORDMARKS_BY_MAL[mal] || "";
}

/** Resolve one title's optional wordmark without letting a late response cross titles. */
export function useTitleLogo({ anime, detail, knownLogo = "", enabled = true, identitySettled = true }) {
  const mal = anime.idMal || getMalId(anime.idAniList) || (!anime.idAniList ? anime.id : 0);
  const sameDetail = Number(detail?.idMal || detail?.id) === Number(mal);
  const current = sameDetail ? detail : anime;
  const names = [
    anime.title?.english, anime.title?.romaji, anime.title?.native,
    typeof anime.title === "string" ? anime.title : "",
    current.title?.english, current.title?.romaji, current.title?.native,
  ].filter((name, index, all) => typeof name === "string" && name.trim() && all.indexOf(name) === index);
  const format = current.format || anime.format || "";
  const year = current.seasonYear || anime.seasonYear || null;
  const waiting = Boolean(mal && !identitySettled && (!format || !year));
  const key = JSON.stringify([anime.id, mal, anime.idAniList, names, format, year]);
  const [resolved, setResolved] = useState({ key: "", url: "" });

  useEffect(() => {
    if (!enabled || knownLogo || waiting) return undefined;
    let cancelled = false;
    const [, , , terms, titleFormat, titleYear] = JSON.parse(key);
    fetchTMDbTitleLogo({ names: terms, format: titleFormat, year: titleYear })
      .then(url => { if (!cancelled) setResolved({ key, url: url || "" }); })
      .catch(() => { if (!cancelled) setResolved({ key, url: "" }); });
    return () => { cancelled = true; };
  }, [enabled, knownLogo, waiting, key]);

  return knownLogo || (enabled && resolved.key === key ? resolved.url : "");
}

/** Show an optional logo only after it loads; remove it again if the image fails. */
export function TitleLogo({ logo, className = "", onLoad, onError }) {
  const [state, setState] = useState({ logo: "", status: "loading" });
  const failed = state.logo === logo && state.status === "error";
  const loaded = state.logo === logo && state.status === "loaded";
  if (!logo || failed) return null;
  return <img
    className={`${className}${loaded ? " is-loaded" : ""}`.trim()}
    src={logo}
    alt=""
    onLoad={() => { setState({ logo, status: "loaded" }); onLoad?.(); }}
    onError={() => { setState({ logo, status: "error" }); onError?.(); }}
  />;
}

/** Keep the readable title visible; the wordmark is an additional treatment, never a replacement. */
export function TitleWordmark({ title, logo, className = "", nameClass = "", logoClass = "", loadedClass = "" }) {
  const [loadedLogo, setLoadedLogo] = useState("");
  const loaded = Boolean(logo && loadedLogo === logo);
  return <h1 className={`${className}${loaded ? ` ${loadedClass}` : ""}`.trim()}>
    <span className={nameClass}>{title}</span>
    <TitleLogo logo={logo} className={logoClass} onLoad={() => setLoadedLogo(logo)} onError={() => setLoadedLogo("")} />
  </h1>;
}
