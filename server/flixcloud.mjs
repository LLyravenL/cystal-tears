// Resolve the public embed URL only; the upstream player handles video delivery.
export function flixcloudSources(body, variant = "sub") {
  if (body?.success !== true || !Array.isArray(body.servers) || !/^(sub|dub)$/.test(variant)) return [];
  const found = [];
  const seen = new Set();
  const servers = [...body.servers].sort((a, b) =>
    (a?.serverName === "HD-2" ? 0 : 1) - (b?.serverName === "HD-2" ? 0 : 1));
  for (const server of servers) {
    // sub is not the same thing as hardsub. Older shows may have no hardsub flag.
    if (server?.dataType !== variant) continue;
    try {
      const url = new URL(server.dataLink);
      if (url.protocol !== "https:" || url.hostname !== "flixcloud.cc" || url.port ||
          url.username || url.password || !/^\/e\/[a-zA-Z0-9_-]+$/.test(url.pathname)) continue;
      url.hash = "";
      if (!seen.has(url.href)) { seen.add(url.href); found.push(url.href); }
    } catch { /* malformed upstream entry */ }
  }
  return found;
}

// Return only bounded, non-sensitive categories to the phone, never raw errors/URLs.
export function hennesseyFailureCode(error) {
  if (error?.status === 404) return "NO_SOURCE";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "LOOKUP_TIMEOUT";
  if (Number.isInteger(error?.upstreamStatus) && error.upstreamStatus >= 100 && error.upstreamStatus <= 599) {
    return `LOOKUP_HTTP_${error.upstreamStatus}`;
  }
  if (error?.name === "SyntaxError" || error?.invalidResponse) return "LOOKUP_RESPONSE";
  const cause = error?.cause?.code;
  if (["ENOTFOUND", "EAI_AGAIN"].includes(cause)) return "LOOKUP_DNS";
  if (["CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID"].includes(cause)) return "LOOKUP_TLS";
  if (cause === "UND_ERR_CONNECT_TIMEOUT" || cause === "ETIMEDOUT") return "LOOKUP_TIMEOUT";
  return "LOOKUP_CONNECTION";
}

export async function resolveFlixcloud(id, episode, variant = "sub", fetchImpl = fetch) {
  if (!/^[1-9]\d{0,8}$/.test(String(id)) || !/^[1-9]\d{0,5}$/.test(String(episode)) || !/^(sub|dub)$/.test(variant)) {
    throw Object.assign(new Error("Invalid anime id, episode or audio."), { status: 400 });
  }
  const response = await fetchImpl(`https://reanime.to/api/flix/${id}/${episode}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    redirect: "follow",
  });
  if (!response.ok) throw Object.assign(new Error(`Episode lookup returned HTTP ${response.status}.`), { status: 502, upstreamStatus: response.status });
  const body = await response.json();
  if (body?.success !== true || !Array.isArray(body.servers)) {
    throw Object.assign(new Error("Episode lookup returned an invalid source list."), { status: 502, invalidResponse: true });
  }
  const sources = flixcloudSources(body, variant);
  if (!sources.length) throw Object.assign(new Error(`No ${variant === "dub" ? "dubbed" : "subtitled"} source for this episode. Try another audio option or server.`), { status: 404 });
  return { url: sources[0], sources };
}

export function installFlixcloud(app, { cached, asyncRoute, log = (message) => console.warn(message) }) {
  app.get("/api/players/hennessey/:id/:episode/:variant", asyncRoute(async (req, res) => {
    const { id, episode, variant } = req.params;
    if (!/^[1-9]\d{0,8}$/.test(id) || !/^[1-9]\d{0,5}$/.test(episode) || !/^(sub|dub)$/.test(variant)) {
      return res.status(400).json({ error: "Invalid anime id, episode or audio." });
    }
    try {
      // Separate sub/dub keys and a new namespace: never reuse old hard-sub-only results.
      const result = await cached(`hennessey-v2-${id}-${episode}-${variant}`, 300000, () => resolveFlixcloud(id, episode, variant));
      res.set("Cache-Control", "private, max-age=60").json(result);
    } catch (error) {
      const diagnostic = hennesseyFailureCode(error);
      log(`Hennessey ${id}/${episode}/${variant} [${diagnostic}]: ${error.message}`);
      res.set("Cache-Control", "no-store").status(error.status || 502).json({
        code: diagnostic,
        error: error.status === 404 ? error.message : "Hennessey is unavailable right now. Try again or choose another server.",
      });
    }
  }));
}
