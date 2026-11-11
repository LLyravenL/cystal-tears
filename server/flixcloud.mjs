// Resolve only the public embed URL; video delivery stays with FlixCloud.
export function flixcloudHardSub(body) {
  if (body?.success !== true || !Array.isArray(body.servers)) return null;
  for (const server of body.servers) {
    if (server?.dataType !== "sub" || server.hardsub !== true || server.softsub === true) continue;
    try {
      const url = new URL(server.dataLink);
      if (url.protocol !== "https:" || url.hostname !== "flixcloud.cc" || url.port ||
          url.username || url.password || !/^\/e\/[a-zA-Z0-9_-]+$/.test(url.pathname)) continue;
      url.hash = "";
      return url.href;
    } catch { /* malformed upstream entry */ }
  }
  return null;
}

export async function resolveFlixcloud(id, episode, fetchImpl = fetch) {
  if (!/^[1-9]\d{0,8}$/.test(String(id)) || !/^[1-9]\d{0,5}$/.test(String(episode))) {
    throw Object.assign(new Error("Invalid anime id or episode."), { status: 400 });
  }
  const response = await fetchImpl(`https://reanime.to/api/flix/${id}/${episode}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!response.ok) throw Object.assign(new Error("FlixCloud's episode source is unavailable. Try another server."), { status: 502 });
  const url = flixcloudHardSub(await response.json());
  if (!url) throw Object.assign(new Error("No hard-subbed FlixCloud source for this episode. Try another server."), { status: 404 });
  return { url };
}

export function installFlixcloud(app, { cached, asyncRoute }) {
  app.get("/api/players/flixcloud/:id/:episode", asyncRoute(async (req, res) => {
    // Validate before cache access as well as inside the resolver.
    const { id, episode } = req.params;
    if (!/^[1-9]\d{0,8}$/.test(id) || !/^[1-9]\d{0,5}$/.test(episode)) {
      return res.status(400).json({ error: "Invalid anime id or episode." });
    }
    try {
      const result = await cached(`flixcloud-hsub-${id}-${episode}`, 300000, () => resolveFlixcloud(id, episode));
      res.set("Cache-Control", "private, max-age=60").json(result);
    } catch (error) {
      res.set("Cache-Control", "no-store").status(error.status || 502).json({
        error: error.status === 404 ? error.message : "FlixCloud's episode source is unavailable. Try another server.",
      });
    }
  }));
}
