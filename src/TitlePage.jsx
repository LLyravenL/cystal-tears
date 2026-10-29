import React, { useEffect, useState } from "react";
import { ArrowLeft, Play, Heart, Check } from "lucide-react";
import "./revision.css";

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
  const [detail, setDetail] = useState(anime);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState("Characters");

  // Fetch Core AniList Data (Includes characters)
  useEffect(() => {
    let cancel = false;
    load(
      `query($id:Int){Media(id:$id,type:ANIME){${fields} season source countryOfOrigin startDate{year month day} endDate{year month day} popularity favourites synonyms title{native} nextAiringEpisode{episode airingAt} characters(perPage:24,sort:[ROLE,RELEVANCE]){edges{role node{id name{full} image{large}}}} relations{edges{relationType node{id type isAdult title{english romaji} coverImage{large} bannerImage format seasonYear status}}} recommendations(perPage:18,sort:RATING_DESC){nodes{mediaRecommendation{${fields} isAdult}}}}}`,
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

  const d = detail;
  const description = clean(d.description);
  const related = d.relations?.edges?.filter((e) => e.node?.type === "ANIME" && !e.node.isAdult) || [];
  const recommended = d.recommendations?.nodes?.map((x) => x.mediaRecommendation).filter((x) => x && !x.isAdult) || [];
  const characters = d.characters?.edges || [];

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
      
      <div className="title-toolbar">
        {menuControl}
        <button 
          className="back-link" 
          onClick={onBack}
          style={{
            padding: '9px 18px', borderRadius: '24px', display: 'flex', alignItems: 'center', gap: '8px',
            fontSize: '13px', fontWeight: '600', color: '#a7e5ed', margin: 0,
            background: 'rgba(6, 45, 67, 0.45)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
            border: '1px solid rgba(167, 229, 237, 0.3)', boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)', 
            cursor: 'pointer', transition: 'all 0.2s ease'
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
                <a href={`https://anilist.co/anime/${d.id}`} target="_blank" rel="noreferrer">
                  AniList
                </a>
                {d.idMal && (
                  <a href={`https://myanimelist.net/anime/${d.idMal}`} target="_blank" rel="noreferrer">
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
          
          <section className="simple-title-panel">
            {loading && <p role="status" className="muted">Loading anime information…</p>}
            {error && <p role="alert">{error}</p>}
            
            {/* COMPACT PREMIUM CHARACTER GRID */}
            {tab === "Characters" && (
              <>
                {characters.length === 0 ? (
                  <p className="muted">No characters listed on AniList yet.</p>
                ) : (
                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fill, minmax(85px, 1fr))', // Smaller columns
                    gap: '10px', // Tighter gap
                    marginTop: '10px' 
                  }}>
                    {characters.map((edge) => (
                      <div key={edge.node.id} style={{ 
                        background: 'rgba(255, 255, 255, 0.4)', 
                        backdropFilter: 'blur(10px)',
                        WebkitBackdropFilter: 'blur(10px)',
                        borderRadius: '12px', 
                        padding: '10px 5px', // Tighter padding
                        border: '1px solid rgba(255, 255, 255, 0.7)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)'
                      }}>
                        <img 
                          src={edge.node.image?.large || "/site-icon.jpg"} 
                          alt={edge.node.name.full} 
                          style={{ 
                            width: '45px', // Smaller avatar
                            height: '45px', 
                            borderRadius: '50%', 
                            objectFit: 'cover',
                            border: '2px solid white',
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.08)',
                            marginBottom: '8px'
                          }} 
                        />
                        <strong style={{ 
                          fontSize: '10px', // Smaller text
                          color: '#164858', 
                          lineHeight: '1.2',
                          fontFamily: '"Manrope", sans-serif',
                          marginBottom: '4px',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}>
                          {edge.node.name.full}
                        </strong>
                        <span style={{ 
                          fontSize: '7px', // Tiny role pill
                          color: '#00a8ce', 
                          fontWeight: '700', 
                          textTransform: 'uppercase', 
                          letterSpacing: '0.5px',
                          background: 'rgba(0, 168, 206, 0.1)',
                          padding: '2px 5px',
                          borderRadius: '8px'
                        }}>
                          {edge.role}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === "Related" && (
              <>
                <div className="simple-related-grid">
                  {related.map((e) => (
                    <button className="simple-related-card" key={e.node.id} onClick={() => onOpen(e.node)}>
                      <Poster anime={e.node} />
                      <strong>{title(e.node)}</strong>
                      <small>{nice(e.relationType)}</small>
                    </button>
                  ))}
                </div>
                {!loading && !related.length && (
                  <p className="muted">No related anime listed on AniList yet.</p>
                )}
              </>
            )}

            {tab === "Recommendations" && (
              <>
                <div className="simple-related-grid">
                  {recommended.map((a) => (
                    <button className="simple-related-card" key={a.id} onClick={() => onOpen(a)}>
                      <Poster anime={a} />
                      <strong>{title(a)}</strong>
                      <small>{a.seasonYear || a.format}</small>
                    </button>
                  ))}
                </div>
                {!loading && !recommended.length && (
                  <p className="muted">No recommendations listed on AniList yet.</p>
                )}
              </>
            )}
          </section>
          <p className="simple-title-source">Information & artwork from AniList.</p>
        </div>
      </div>
    </article>
  );
}