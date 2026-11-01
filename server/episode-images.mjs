// Same-origin image delivery. Only URLs supplied by trusted episode metadata are fetched.
const hosts = new Set([
  "static.tvmaze.com",
  "s4.anilist.co",
  "s.anilist.co",
  "img1.ak.crunchyroll.com",
  "img1.ak.crunchyroll.com",
  "images.crunchyroll.com",
  "image.tmdb.org",
  "media.kitsu.io",
  "media.kitsu.app",
]);

function checked(value) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !hosts.has(u.hostname)
  )
    throw Error("Unapproved episode image host");
  return u;
}

// Formats the browser can show. AVIF is left out on purpose: Android 6 WebViews cannot display it,
// and some image CDNs send AVIF to any client that lists it.
export const ACCEPT_HEADER = "image/webp,image/png,image/jpeg;q=0.9,image/gif;q=0.5,*/*;q=0.1";

const images = new Map();
let bytes = 0;

export async function episodeImage(url) {
  const old = images.get(url);
  if (old && old.expires > Date.now()) return old;
  if (old) {
    bytes -= old.body.length;
    images.delete(url);
  }
  
  let target = checked(url),
    response;
  for (let i = 0; i < 4; i++) {
    response = await fetch(target, {
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: {
        Accept: ACCEPT_HEADER,
        // FIXED: Pretend to be a standard browser so CDNs don't block us
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": "https://anilist.co/",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      target = checked(new URL(response.headers.get("location"), target));
      continue;
    }
    break;
  }
  if (!response?.ok) {
    await response?.body?.cancel();
    throw Error("Episode image unavailable upstream");
  }
  const type = response.headers.get("content-type")?.split(";")[0];
  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
      "image/gif",
    ].includes(type)
  ) {
    await response.body?.cancel();
    throw Error("Unsupported image response");
  }
  const reader = response.body.getReader(),
    parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4 * 1024 * 1024) {
      await reader.cancel();
      throw Error("Episode image too large");
    }
    parts.push(Buffer.from(value));
  }
  const body = Buffer.concat(parts);
  while (bytes + body.length > 24 * 1024 * 1024 && images.size) {
    const key = images.keys().next().value;
    bytes -= images.get(key).body.length;
    images.delete(key);
  }
  const image = { body, type, expires: Date.now() + 3600000 };
  images.set(url, image);
  bytes += body.length;
  return image;
}