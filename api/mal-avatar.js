import { parseJikanAvatar } from "../server/mal-account.mjs";
import { validMalUsername, parseMalProfile } from "../server/mal-account.mjs";

const MAL_PROFILE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://myanimelist.net/",
  "Upgrade-Insecure-Requests": "1",
};

/** Use Vercel's egress as an independent path when Render cannot reach the avatar sources. */
export async function resolveMalAvatar(username, fetchImpl = fetch) {
  let malProfileStatus = null;
  let jikanStatus = null;
  let malAvatarFound = false;
  let jikanAvatarFound = false;
  let avatar = "";

  try {
    const response = await fetchImpl(`https://myanimelist.net/profile/${encodeURIComponent(username)}`, {
      headers: MAL_PROFILE_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    malProfileStatus = response.status;
    if (response.ok) {
      avatar = parseMalProfile(await response.text()).avatar;
      malAvatarFound = Boolean(avatar);
    }
  } catch {
    malProfileStatus = "error";
  }

  if (!avatar) {
    try {
      const response = await fetchImpl(`https://api.jikan.moe/v4/users/${encodeURIComponent(username)}/full`, {
        headers: { Accept: "application/json", "User-Agent": "CrystalTears/1.0 (public MAL avatar fallback)" },
        signal: AbortSignal.timeout(10000),
      });
      jikanStatus = response.status;
      if (response.ok) {
        avatar = parseJikanAvatar(await response.text());
        jikanAvatarFound = Boolean(avatar);
      }
    } catch {
      jikanStatus = "error";
    }
  }

  return {
    avatar,
    malProfileStatus,
    malAvatarFound,
    jikanStatus,
    jikanAvatarFound,
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  const username = String(req.query?.username || "");
  if (!validMalUsername(username)) return res.status(400).json({ error: "Enter a valid MyAnimeList username." });
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  const result = await resolveMalAvatar(username);
  if (req.query?.debug === "1") return res.status(200).json(result);
  return res.status(200).json({ avatar: result.avatar });
}
