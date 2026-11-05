// Test-only upstream substitute for the list-sync check. Never imported by the app.
const real = globalThis.fetch;
const state = globalThis.__listSyncState = {
  anilistEntry: {
    id: 9001,
    status: "CURRENT",
    progress: 5,
    score: 8.5,
    repeat: 1,
    notes: "From AniList",
    updatedAt: 1700000000,
  },
  malEntry: {
    status: "watching",
    score: 8,
    num_episodes_watched: 4,
    num_times_rewatched: 1,
    comments: "From MAL",
    is_rewatching: false,
    updated_at: "2026-11-05T10:00:00+00:00",
  },
  anilistMutation: null,
  malWrite: null,
  refreshes: 0,
  firstMalTokenRejected: false,
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

globalThis.fetch = async (url, options = {}) => {
  const href = String(url);

  if (href === "https://anilist.co/api/v2/oauth/token")
    return json({ access_token: "anilist-token", expires_in: 3600 });

  if (href === "https://graphql.anilist.co") {
    const body = JSON.parse(options.body || "{}");
    const query = String(body.query || "");
    const variables = body.variables || {};
    if (/mutation/i.test(query) && /SaveMediaListEntry/i.test(query)) {
      state.anilistMutation = variables;
      state.anilistEntry = {
        ...state.anilistEntry,
        status: variables.status,
        progress: variables.progress,
        score: variables.scoreRaw / 10,
        repeat: variables.repeat,
        notes: variables.notes,
        updatedAt: state.anilistEntry.updatedAt + 1,
      };
      return json({ data: { SaveMediaListEntry: state.anilistEntry } });
    }
    if (query.includes("Viewer"))
      return json({
        data: {
          Viewer: {
            id: 42,
            name: "Test Viewer",
            avatar: {},
            statistics: { anime: { count: 6 } },
          },
        },
      });
    if (query.includes("MediaListCollection"))
      return json({
        data: { MediaListCollection: { lists: [{ entries: [] }] } },
      });
    if (query.includes("Media")) {
      const id = Number(variables.id || variables.idMal || 1887);
      return json({
        data: {
          Media: {
            id,
            idMal: 1887,
            isAdult: false,
            episodes: 24,
            mediaListEntry: state.anilistEntry,
          },
        },
      });
    }
    return json({ data: {} });
  }

  if (href === "https://myanimelist.net/v1/oauth2/token") {
    const params = new URLSearchParams(String(options.body || ""));
    if (params.get("grant_type") === "refresh_token") {
      state.refreshes++;
      return json({
        token_type: "Bearer",
        expires_in: 3600,
        access_token: "mal-access-2",
        refresh_token: "mal-refresh-2",
      });
    }
    return json({
      token_type: "Bearer",
      expires_in: 3600,
      access_token: "mal-access-1",
      refresh_token: "mal-refresh-1",
    });
  }

  if (href === "https://api.myanimelist.net/v2/users/@me")
    return json({ id: 7, name: "Test MAL User" });

  if (href.startsWith("https://api.myanimelist.net/v2/anime/1887")) {
    const auth = options.headers?.Authorization || "";
    // Force one 401 so the check exercises MAL's refresh-token retry path.
    if (auth.includes("mal-access-1") && !state.firstMalTokenRejected) {
      state.firstMalTokenRejected = true;
      return json({ error: "invalid_token" }, 401);
    }
    if (options.method === "PUT") {
      const params = new URLSearchParams(String(options.body || ""));
      state.malWrite = Object.fromEntries(params.entries());
      state.malEntry = {
        status: params.get("status"),
        score: Number(params.get("score") || 0),
        num_episodes_watched: Number(params.get("num_watched_episodes") || 0),
        num_times_rewatched: Number(params.get("num_times_rewatched") || 0),
        comments: params.get("comments") || "",
        is_rewatching: params.get("is_rewatching") === "true",
        updated_at: "2026-11-05T11:00:00+00:00",
      };
      return json(state.malEntry);
    }
    return json({
      id: 1887,
      num_episodes: 24,
      my_list_status: state.malEntry,
    });
  }

  return real(url, options);
};
