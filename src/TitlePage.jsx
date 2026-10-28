import React, { useEffect, useState } from "react";
import { ArrowLeft, Play, Heart, Check, Sparkles } from "lucide-react";
import "./revision.css";
import ListEditor from "./ListEditor.jsx";

const title = (a) => a?.title?.english || a?.title?.romaji || "Anime";
const clean = (s) =>
  String(s || "")
    .replace(/<br\s*\/?\s*>/gi, "\n")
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

function Poster({ anime }) {
  return (
    <img
      src={anime.coverImage?.large || anime.cover || "/site-icon.jpg"}
      alt={title(anime)}
      loading="lazy"
      onError={(e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = "/site-icon.jpg";
      }}
    />
  );
}

export default function TitlePage({
  anime,
  account,
  accountControl,
  menuControl,
  fields,
  load,
  onWatch,
  onSave,
  saved,
  onBack,
  onOpen,
  initialEpisode = 1,
  variant = "sub",
}) {
  const [detail, setDetail] = useState(anime),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [expanded, setExpanded] = useState(false),
    [tab, setTab] = useState("Overview");

  useEffect(() => {
    let cancel = false;
    load(
      `query($id:Int){Media(id:$id,type:ANIME){${fields} season source countryOfOrigin startDate{year month day} endDate{year month day} popularity favourites synonyms title{native} nextAiringEpisode{episode airingAt} relations{edges{relationType node{id type isAdult title{english romaji} coverImage{large} bannerImage format seasonYear status}}} recommendations(perPage:18,sort:RATING_DESC){nodes{mediaRecommendation{${fields} isAdult}}}}}`,
      { id: anime.id },
    )
      .then((d) => {
        if (!cancel) setDetail(d.Media || anime);
      })
      .catch((e) => {
        if (!cancel) setError(e.message);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [anime.id]);

  const d = detail,
    description = clean(d.description),
    related =
      d.relations?.edges?.filter(
        (e) => e.node?.type === "ANIME" && !e.node.isAdult,
      ) || [],
    recommended =
      d.recommendations?.nodes
        ?.map((x) => x.mediaRecommendation)
        .filter((x) => x && !x.isAdult) || [];

  const facts = [
    ["Type", d.format?.replaceAll("_", " ") || "—"],
    ["Episodes", d.episodes || "TBA"],
    ["Duration", d.duration ? `${d.duration} min` : "—"],
    ["Status", nice(d.status)],
    ["Season", [nice(d.season), d.seasonYear].filter(Boolean).join(" ")],
    ["Studio", d.studios?.nodes?.map((s) => s.name).join(", ") || "—"],
    ["Source", nice(d.source)],
    ["Score", d.averageScore ? `${d.averageScore / 10} / 10` : "Not rated"],
    ["Native title", d.title?.native || "—"],
  ];

  return (
    <article
      className="simple-title"
      style={{
        "--title-banner": d.bannerImage ? `url("${d.bannerImage}")` : "none",
      }}
    >
      <div className="simple-title-backdrop" aria-hidden="true" />
      
      {/* PREMIUM MIDNIGHT-BLUE GLASS BACK BUTTON */}
      <div className="title-toolbar">
        {menuControl}
        <button 
          className="back-link" 
          onClick={onBack}
          style={{
            padding: '9px 18px',
            borderRadius: '24px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: '600',
            color: '#a7e5ed', // Soft light cyan text
            margin: 0,
            background: 'rgba(6, 45, 67, 0.45)', // Deep teal/blue glass
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: '1px solid rgba(167, 229, 237, 0.3)', // Subtle cyan border
            boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)', 
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.background = 'rgba(6, 45, 67, 0.65)';
            e.currentTarget.style.borderColor = 'rgba(167, 229, 237, 0.6)';
            e.currentTarget.style.transform = 'translateY(-1px)';
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.background = 'rgba(6, 45, 67, 0.45)';
            e.currentTarget.style.borderColor = 'rgba(167, 229, 237, 0.3)';
            e.currentTarget.style.transform = 'translateY(0)';
          }}
        >
          <ArrowLeft size={16} strokeWidth={2.5} />
          Back
        </button>
        {accountControl}
      </div>

      <div className="simple-title-layout">
        <aside className="simple-title-aside">
          <div className="simple-title-poster">
            <Poster anime={d} />
          </div>
          <dl>
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </aside>
        <div className="simple-title-main">
          <section className="simple-title-summary">
            <h1>{title(d)}</h1>
            <p
              className={`simple-title-synopsis ${expanded ? "expanded" : ""}`}
            >
              {description || "No synopsis has been supplied yet."}
            </p>
            {description.length > 300 && (
              <button
                className="read-more"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Read less" : "Read more"}
              </button>
            )}
            <div className="simple-genres">
              {d.genres?.map((g) => (
                <span key={g}>{g}</span>
              ))}
            </div>
            <div className="simple-title-actions">
              <button
                className="primary"
                disabled={d.status === "NOT_YET_RELEASED"}
                onClick={() => onWatch(d, initialEpisode, variant)}
              >
                <Play size={15} fill="currentColor" />
                {d.status === "NOT_YET_RELEASED"
                  ? "Not yet released"
                  : initialEpisode > 1
                    ? `Watch episode ${initialEpisode}`
                    : "Watch now"}
              </button>
              <button className="soft-button" onClick={() => onSave(d)}>
                {saved ? <Check size={15} /> : <Heart size={15} />}{" "}
                {saved ? "In My List" : "Add to list"}
              </button>
              <div className="minimal-database-links">
                <a
                  href={`https://anilist.co/anime/${d.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  AniList
                </a>
                {d.idMal && (
                  <a
                    href={`https://myanimelist.net/anime/${d.idMal}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    MyAnimeList
                  </a>
                )}
              </div>
            </div>
            <div className="simple-title-chips">
              <span>{d.format?.replaceAll("_", " ") || "Anime"}</span>
              {d.duration && <span>{d.duration} min</span>}
              <span>{nice(d.status)}</span>
              {d.seasonYear && (
                <span>
                  {nice(d.season)} {d.seasonYear}
                </span>
              )}
            </div>
          </section>

          {/* PREMIUM MINIMAL ANILIST SYNC */}
          {account?.auth?.user ? (
            <ListEditor mediaId={anime.id} account={account} />
          ) : (
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '16px 0', 
              borderBottom: '1px solid rgba(255,255,255,0.4)',
              marginBottom: '20px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={14} style={{ color: '#00a8ce' }} />
                <span style={{ fontSize: '13px', fontWeight: '600', color: '#164858' }}>AniList Sync</span>
                <span style={{ fontSize: '11px', color: '#5a7d86', opacity: 0.8 }}>· Optional</span>
              </div>
              <button 
                onClick={() => window.location.href = '/api/auth/login'} 
                style={{ 
                  background: 'transparent', 
                  border: 'none', 
                  color: '#00a8ce', 
                  fontSize: '11px', 
                  fontWeight: '650', 
                  cursor: 'pointer', 
                  padding: 0,
                  letterSpacing: '0.3px'
                }}
              >
                Connect account →
              </button>
            </div>
          )}
          {/* ─────────────────────────────────── */}

          <nav className="simple-title-tabs" aria-label="Anime information">
            {["Overview", "Related", "Recommendations"].map((t) => (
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
          <section className="simple-title-panel">
            {loading && (
              <p role="status" className="muted">
                Loading anime information…
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {tab === "Overview" ? (
              <>
                <h2>Overview</h2>
                <p>{description || "No synopsis available."}</p>
                {d.nextAiringEpisode && (
                  <p className="simple-airing">
                    Episode {d.nextAiringEpisode.episode} airs{" "}
                    {new Date(
                      d.nextAiringEpisode.airingAt * 1000,
                    ).toLocaleString()}
                  </p>
                )}
                {d.synonyms?.length > 0 && (
                  <details>
                    <summary>Other names</summary>
                    <p>{d.synonyms.join(" · ")}</p>
                  </details>
                )}
              </>
            ) : (
              <>
                <h2>{tab}</h2>
                <div className="simple-related-grid">
                  {(tab === "Related"
                    ? related.map((e) => ({
                        anime: e.node,
                        label: nice(e.relationType),
                      }))
                    : recommended.map((a) => ({
                        anime: a,
                        label: a.seasonYear || a.format,
                      }))
                  ).map(({ anime: a, label }) => (
                    <button
                      className="simple-related-card"
                      key={a.id}
                      onClick={() => onOpen(a)}
                    >
                      <Poster anime={a} />
                      <strong>{title(a)}</strong>
                      <small>{label}</small>
                    </button>
                  ))}
                </div>
                {!loading &&
                  !(tab === "Related" ? related : recommended).length && (
                    <p className="muted">
                      No {tab.toLowerCase()} listed on AniList yet.
                    </p>
                  )}
              </>
            )}
          </section>
          <p className="simple-title-source">
            Information & artwork from AniList.
          </p>
        </div>
      </div>
    </article>
  );
}