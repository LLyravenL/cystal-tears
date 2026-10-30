import React, { useEffect, useState } from "react";
import { ArrowLeft, Play, Heart, Check } from "lucide-react";
import "./revision.css";
// 🟢 FIXED: Changed to .jsx for Vercel
import { fetchJikan, mapJikanAnime, fetchTMDbBanner, mapAniListAnime, apiFetch } from "./catalogue.jsx";
import { getAniListId } from './id-mapper.js';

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
  onWatch,
  onSave,
  saved,
  onBack,
  onOpen,
  initialEpisode = 1,
  variant = "sub",
}) {
  const [detail, setDetail] = useState(anime);
  const [characters, setCharacters] = useState([]);
  const [relations, setRelations] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState("Characters");
  const [tmdbBanner, setTmdbBanner] = useState(null);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setError("");
    setTmdbBanner(null);

    // 🟢 RESTORED: Using AniList's actual recommendation algorithm
    const alQuery = `
      query ($idMal: Int) {
        Media(idMal: $idMal) {
          recommendations(sort: RATING_DESC, perPage: 12) {
            nodes {
              mediaRecommendation {
                id
                idMal
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                episodes
                duration
                seasonYear
                averageScore
                genres
                status
                studios(isMain: true) { nodes { name } }
              }
            }
          }
        }
      }
    `;

    Promise.allSettled([
      fetchJikan(`anime/${anime.id}/full`),
      fetchJikan(`anime/${anime.id}/characters`),
      fetchJikan(`anime/${anime.id}/relations`),
      apiFetch('/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: alQuery, variables: { idMal: Number(anime.id) } })
      }).then(res => res.ok ? res.json() : null).catch((e) => {
        console.warn('[TitlePage] recommendations fetch failed:', e);
        return null;
      }),
      fetchTMDbBanner(anime.title.english || anime.title.romaji),
    ])
      .then(async (results) => {
        if (cancel) return;

        let newDetail = anime;
        let newCharacters = [];
        let newRelations = [];
        let newRecommended = [];
        let bannerUrl = null;

        if (results[0].status === "fulfilled" && results[0].value?.data) {
          newDetail = { ...newDetail, ...mapJikanAnime(results[0].value.data) };
        }

        if (results[1].status === "fulfilled" && results[1].value?.data) {
          newCharacters = results[1].value.data.map((c) => ({
            node: {
              id: c.character.mal_id,
              name: { full: c.character.name },
              image: { large: c.character.images?.jpg?.image_url || "/site-icon.jpg" },
            },
            role: c.role,
          }));
        }

        if (results[2].status === "fulfilled" && results[2].value?.data) {
          const rawRelations = results[2].value.data.flatMap((r) =>
            r.entry
              .filter((entryItem) => entryItem.type === "anime")
              .map((entryItem) => ({
                relationType: r.relation,
                mal_id: entryItem.mal_id,
                name: entryItem.name,
              }))
          );

          const relationsWithImages = [];
          for (const rel of rawRelations) {
            if (cancel) break;
            try {
              const detailData = await fetchJikan(`anime/${rel.mal_id}`);
              relationsWithImages.push({
                relationType: rel.relationType,
                node: mapJikanAnime(detailData.data),
              });
            } catch (e) {
              relationsWithImages.push({
                relationType: rel.relationType,
                node: {
                  id: rel.mal_id,
                  title: { english: rel.name, romaji: rel.name },
                  coverImage: { large: "/aero-world.jpg" },
                  type: "anime",
                },
              });
            }
            await new Promise(r => setTimeout(r, 300));
          }
          newRelations = relationsWithImages;
        }

        if (results[3].status === "fulfilled" && results[3].value) {
          const json = results[3].value;
          if (json && json.data && json.data.Media && json.data.Media.recommendations) {
            newRecommended = json.data.Media.recommendations.nodes
              .map(n => mapAniListAnime(n.mediaRecommendation))
              .filter(Boolean);
          }
        }

        if (results[4].status === "fulfilled" && results[4].value) {
          bannerUrl = results[4].value;
        }

        if (cancel) return;

        setDetail(newDetail);
        setCharacters(newCharacters);
        setRelations(newRelations);
        setRecommended(newRecommended);
        setTmdbBanner(bannerUrl);
        setLoading(false);
      })
      .catch((e) => {
        if (!cancel) {
          setError(e.message);
          setLoading(false);
        }
      });

    return () => {
      cancel = true;
    };
  }, [anime.id]);

  const d = detail;
  const description = clean(d.description);

  const bannerUrl = 
    tmdbBanner || 
    d.bannerImage || 
    d.coverImage?.large || 
    anime.coverImage?.large || 
    anime.cover || 
    "/aero-world.jpg";

  const alId = getAniListId(d.id) || d.idAniList;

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

  return (
    <article
      className="simple-title"
      style={{
        "--title-banner": `url("${bannerUrl}")`,
      }}
    >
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
          backdrop-filter: blur(16px) !important;
          -webkit-backdrop-filter: blur(16px) !important;
          border-radius: 24px !important;
          padding: 35px !important;
          border: 1px solid rgba(255, 255, 255, 0.8) !important;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05) !important;
          margin-top: 10px !important;
          margin-left: 20px !important;
        }
        .simple-title-main h1, 
        .simple-title-main p, 
        .simple-title-main .simple-title-synopsis {
          text-shadow: 0 1px 3px rgba(255, 255, 255, 0.9) !important;
        }
        @media (max-width: 768px) {
          .simple-title-main {
            margin-left: 0 !important;
            margin-right: 0 !important;
            margin: 10px auto !important;
            width: 100% !important;
            box-sizing: border-box !important;
            padding: 20px !important;
          }
        }
      `}</style>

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
            {/* 🟢 Changed "Recommendations" to "Similar" to match your request, keeping the good logic */}
            {["Characters", "Related", "Similar"].map((t) => (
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
            
            {tab === "Characters" && (
              <>
                {characters.length === 0 && !loading ? (
                  <p className="muted">No characters listed yet.</p>
                ) : (
                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fill, minmax(85px, 1fr))',
                    gap: '10px',
                    marginTop: '10px' 
                  }}>
                    {characters.map((edge) => (
                      <div key={edge.node.id} style={{ 
                        background: 'rgba(255, 255, 255, 0.6)', 
                        backdropFilter: 'blur(10px)',
                        WebkitBackdropFilter: 'blur(10px)',
                        borderRadius: '12px', 
                        padding: '10px 5px',
                        border: '1px solid rgba(255, 255, 255, 0.9)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)'
                      }}>
                        <img 
                          src={edge.node.image?.large || "/site-icon.jpg"} 
                          alt={edge.node.name.full} 
                          style={{ 
                            width: '45px',
                            height: '45px', 
                            borderRadius: '50%', 
                            objectFit: 'cover',
                            border: '2px solid white',
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.08)',
                            marginBottom: '8px'
                          }} 
                        />
                        <strong style={{ 
                          fontSize: '10px',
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
                          fontSize: '7px',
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
                  {relations.map((e) => (
                    <button className="simple-related-card" key={e.node.id} onClick={() => onOpen(e.node)}>
                      <Poster anime={e.node} />
                      <strong>{title(e.node)}</strong>
                      <small>{nice(e.relationType)}</small>
                    </button>
                  ))}
                </div>
                {!loading && !relations.length && (
                  <p className="muted">No related anime listed yet.</p>
                )}
              </>
            )}

            {tab === "Similar" && (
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
                  <p className="muted">No similar anime listed yet.</p>
                )}
              </>
            )}
          </section>
          <p className="simple-title-source">Information & artwork from MyAnimeList (via Tenrai) and AniList.</p>
        </div>
      </div>
    </article>
  );
                }            <Poster anime={d} />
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
            {/* 🟢 Changed "Recommendations" to "Similar" */}
            {["Characters", "Related", "Similar"].map((t) => (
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
            
            {tab === "Characters" && (
              <>
                {characters.length === 0 && !loading ? (
                  <p className="muted">No characters listed yet.</p>
                ) : (
                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fill, minmax(85px, 1fr))',
                    gap: '10px',
                    marginTop: '10px' 
                  }}>
                    {characters.map((edge) => (
                      <div key={edge.node.id} style={{ 
                        background: 'rgba(255, 255, 255, 0.6)', 
                        backdropFilter: 'blur(10px)',
                        WebkitBackdropFilter: 'blur(10px)',
                        borderRadius: '12px', 
                        padding: '10px 5px',
                        border: '1px solid rgba(255, 255, 255, 0.9)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)'
                      }}>
                        <img 
                          src={edge.node.image?.large || "/site-icon.jpg"} 
                          alt={edge.node.name.full} 
                          style={{ 
                            width: '45px',
                            height: '45px', 
                            borderRadius: '50%', 
                            objectFit: 'cover',
                            border: '2px solid white',
                            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.08)',
                            marginBottom: '8px'
                          }} 
                        />
                        <strong style={{ 
                          fontSize: '10px',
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
                          fontSize: '7px',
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
                  {relations.map((e) => (
                    <button className="simple-related-card" key={e.node.id} onClick={() => onOpen(e.node)}>
                      <Poster anime={e.node} />
                      <strong>{title(e.node)}</strong>
                      <small>{nice(e.relationType)}</small>
                    </button>
                  ))}
                </div>
                {!loading && !relations.length && (
                  <p className="muted">No related anime listed yet.</p>
                )}
              </>
            )}

            {tab === "Similar" && (
              <>
                <div className="simple-related-grid">
                  {similar.map((a) => (
                    <button className="simple-related-card" key={a.id} onClick={() => onOpen(a)}>
                      <Poster anime={a} />
                      <strong>{title(a)}</strong>
                      <small>{a.seasonYear || a.format}</small>
                    </button>
                  ))}
                </div>
                {!loading && !similar.length && (
                  <p className="muted">No similar anime listed yet.</p>
                )}
              </>
            )}
          </section>
          <p className="simple-title-source">Information & artwork from MyAnimeList (via Tenrai) and AniList.</p>
        </div>
      </div>
    </article>
  );
}
