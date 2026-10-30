import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiFetch, roomTicket } from "./network.js";
import {
  ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Check, Clock3,
  Copy, ExternalLink, Heart, Leaf, Link, LoaderCircle, LogIn, LogOut,
  MessageCircle, Newspaper, Pause, Play, RefreshCw, Search, Settings2,
  ShieldCheck, Sparkles, Users, Video, X, User
} from "lucide-react";
import "./community.css";
import { fetchJikan, mapJikanAnime, apiFetch as ctApiFetch } from "./catalogue.js"; // 🟢 Import our XHR fetch

const title = (a) => a?.title?.english || a?.title?.romaji || "Anime";
const cover = (a) => a?.coverImage?.large || a?.coverImage?.medium || "";
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const STATUS = [
  ["CURRENT", "Watching"], ["COMPLETED", "Completed"], ["PLANNING", "Planning"],
  ["DROPPED", "Dropped"], ["PAUSED", "Paused"], ["REPEATING", "Rewatching"],
];

async function request(url, options = {}) {
  const r = await apiFetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  let d;
  try { d = await r.json(); } catch {
    throw new Error("The community server is not connected.");
  }
  if (!r.ok) throw new Error(d.error || "Request failed.");
  return d;
}

function Art({ anime, className = "" }) {
  const [failed, setFailed] = useState(false);
  const src = cover(anime) || anime?.images?.jpg?.image_url;
  return src && !failed ? (
    <img className={className} src={src} alt={title(anime)} loading="lazy" onError={() => setFailed(true)} />
  ) : (
    <span className={`art-placeholder ${className}`}><Leaf size={22} /></span>
  );
}

function Heading({ eyebrow, title: label, children }) {
  return (
    <div className="page-title community-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{label}<span>.</span></h1>
      {children && <p>{children}</p>}
    </div>
  );
}

function Loading({ text = "Finding your next little escape…" }) {
  return (
    <div className="community-loading" role="status">
      <LoaderCircle className="gentle-spin" size={23} />
      <span>{text}</span>
    </div>
  );
}

function ErrorBox({ error, retry }) {
  return (
    <div className="community-error" role="alert">
      <p>{error}</p>
      {retry && <button className="text-link" onClick={retry}><RefreshCw size={14} />Try again</button>}
    </div>
  );
}

// 🟢 FIXED: Uses XHR (ctApiFetch) and direct Render URL
export function useAniListAccount() {
  const [auth, setAuth] = useState({ user: null, loading: true, error: "" });
  const [entries, setEntries] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [listUpdated, setListUpdated] = useState(null);

  const refresh = async () => {
    const savedUsername = localStorage.getItem("ct-anilist-username");
    if (!savedUsername) {
      setAuth({ user: null, loading: false, error: "" });
      setEntries([]);
      return;
    }

    setAuth(prev => ({ ...prev, loading: true, error: "" }));
    setListLoading(true);
    setListError("");

    try {
      const profileQuery = `query ($name: String) { User(name: $name) { id name avatar { large medium } bannerImage siteUrl statistics { anime { count episodesWatched minutesWatched } } } }`;
      
      // 🟢 Use ctApiFetch and direct Render URL
      const profileRes = await ctApiFetch('https://cystal-tears-1.onrender.com/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: profileQuery, variables: { name: savedUsername } })
      });
      
      const profileJson = await profileRes.json();
      if (profileJson.errors) throw new Error(profileJson.errors[0].message);
      
      setAuth({ user: profileJson.data.User, loading: false, error: "" });

      const listQuery = `
        query ($name: String) {
          MediaListCollection(userName: $name, type: ANIME) {
            lists {
              name status
              entries {
                id status score(format: POINT_10_DECIMAL) progress repeat
                media { id idMal title { english romaji } coverImage { large medium } bannerImage episodes format seasonYear averageScore }
              }
            }
          }
        }
      `;
      const listRes = await ctApiFetch('https://cystal-tears-1.onrender.com/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: listQuery, variables: { name: savedUsername } })
      });

      const listJson = await listRes.json();
      if (listJson.errors) throw new Error(listJson.errors[0].message);

      const rawEntries = listJson.data.MediaListCollection.lists.flatMap(list => list.entries);
      const uniqueEntries = Array.from(new Map(rawEntries.map(item => [item.id, item])).values());

      setEntries(uniqueEntries);
      setListUpdated(Date.now());

    } catch (e) {
      setAuth({ user: null, loading: false, error: e.message });
      setListError(e.message);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => { refresh(); }, []);

  const login = (username) => {
    localStorage.setItem("ct-anilist-username", username.trim());
    refresh();
  };

  const logout = () => {
    localStorage.removeItem("ct-anilist-username");
    setAuth({ user: null, loading: false, error: "" });
    setEntries([]);
  };

  return {
    auth, entries, listLoading, listError, listUpdated,
    busy: false, imports: () => {}, logout, login, refresh, reloadList: refresh
  };
}

// ... (Keep AccountPage, SchedulePage, NewsPage, SyncedYouTube, WatchTogetherPage exactly the same as your last working version)
// I've omitted them here to keep the message clean, but you should just paste this over your existing file!
