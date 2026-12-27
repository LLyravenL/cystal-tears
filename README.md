# Crystal Tears

Crystal Tears is a personal anime streaming and tracking hub — one cozy home page for discovering, watching, and keeping your lists in sync. A React/Vite frontend talks to a small Node/Express backend that handles the entrance password, AniList/MyAnimeList sign-in and list sync, account settings sync, watch rooms, and a few community features.

Live site: https://crystal-tears.vercel.app (a shared entrance password is required — see *Running locally*).

## Features

### Watching

- Embedded multi-server player (sub & dub) — switch servers mid-episode; your preferred server is remembered across episodes and deploys.
- Resume that works on **every** server: the exact playback second is saved per episode, with closed-loop seeking that retries until the player is actually ready.
- Auto-next-episode based on a "seconds remaining" threshold you pick (e.g. roll into the next episode when 3 seconds are left).
- Theatre mode: lights-out ambience focused on the player, including a seasonal strand of lights around it.
- Single-episode downloads where a source offers them.
- Watch rooms with friends: shared episode selection, chat, and host-synced playback on providers that report their position (follow the host's play/pause/seek with one click).

### Discovering

- Home shelves for Trending, Popular, This Season and Upcoming — under parental limits these fill with allowed titles instead of going sparse.
- Discover page with genre/tag filters and full-text search.
- **For You** recommendations, built from your list's tags, genres, studios and format.
- Airing Schedule and anime News feeds.
- Title pages with synopsis, facts, episode artwork, related titles and recommendations — plus a compact age-rating chip (see below).

### Your library & tracking

- **My List**: favourites and high scores (7–10) kept close, backed by full local tracking on this device (status, progress, score, rewatches, notes).
- **Editor / sync modal**: edit an entry locally, then sync it to AniList and/or MyAnimeList. One sign-in covers both, and it persists — the editor never re-asks for OAuth. The rating box starts blank (a visible `0` reads as a deliberate choice and used to register silently), and trying to mark an entry Completed without a rating focuses the score box instead of failing.
- Import your public AniList/MyAnimeList list as a starting point; profiles are linked to your signed-in account where they match.
- Continue Watching shelf and a Statistics page summarising your tracking.

### Families: age ratings & parental controls

- Every title shows its MyAnimeList age rating (G, PG, PG-13, R, R+, Rx) via the Jikan API — a small chip on mobile/inline, a fuller card on large landscape screens. Titles without a MAL rating show no badge.
- **Parental controls** cap the highest rating shown anywhere on the site. Home shelves automatically fill with allowed titles rating-by-rating, so nothing goes empty.
- Turning controls off, loosening the cap, resetting settings, or importing settings while protected requires a **6-digit parental PIN** (entered on a numpad; only a salted hash is stored, synced with your account settings). Controls are off by default and stay as you set them.

### Settings that stick

- Graphics presets, reduced motion, music and interface volumes, interface language, seasonal theme, and watch preferences (default audio track, default player server, auto-next).
- Saved instantly on this device, and — when you're signed in — synced to your account on the server, so they survive across browsers, devices and deploys. (Sign-in happens on the production origin; guests and preview origins stay device-local.)

### More corners of the site

- **Music room**: a live anime radio station (**LIVE** — everyone hears the same song at the same second) and your own shuffled YouTube playlist (**MY TAPE**), both keep playing while you browse.
- **Novels & Visual Novels**: shelves, walkthroughs, and a monthly-request queue where visitors can ask for titles (five new titles per month for the whole site).
- **Community wishes** inbox, part of the seasonal theme.
- A toggleable seasonal (Christmas) theme: even snowfall, decorations, and string lights around the player in theatre/ambience mode. The popup returns every few hours after closing; sound is on by default with a mute.

## Tech stack

- **Frontend**: React 19 + Vite, Lucide icons, Vercel Analytics.
- **Backend**: Express 5 + Socket.IO (rooms/chat), cookie sessions with CSRF-protected mutations, rate limiting.
- **Data**: AniList GraphQL, MyAnimeList OAuth, Jikan (age ratings), TMDB/TVmaze artwork metadata, RSS for news.
- **Storage**: `localStorage` for on-device state; on the server, Redis when `REDIS_URL` is set (sessions, wishes, synced account settings) with JSON-file fallbacks.

## Running locally

Requires Node.js 20+ (22 recommended).

1. Copy `.env.example` to `.env` next to `package.json` and set `SITE_PASSWORD` — the shared entrance password for the API and rooms. Everything else is optional.
2. Install and start:

   ```sh
   npm install
   npm run dev
   ```

3. Open **http://localhost:5173** — Vite and the API run together (Vite binds `0.0.0.0:5173`; the API uses `API_PORT`, 3001 in the example).

Without AniList/MyAnimeList keys the site still runs fully; sign-in and write-sync just stay disabled. In production set `PUBLIC_ORIGIN` to your public origin (OAuth callbacks are derived from it) and give `SESSION_SECRET` an explicit value (otherwise the server generates one and persists it in its session store). `REDIS_URL` is recommended for durable sessions, wishes and settings on hosts that wipe their disk.

## Scripts

- `npm run dev` — frontend + backend together for development.
- `npm run build` — production frontend build.
- `npm run start` — serve the built app and API.
- `npm test` — the fixture/check suite in `checks/` (some checks need network access or a browser).

## Deployment

The frontend is a static Vite build (Netlify/Vercel configs are included, e.g. `netlify.toml`); the backend runs as a Node service (`render.yaml` targets Render, and the session store / health endpoint report whether Redis or files are in use). Configure the environment variables above on the backend host.

## Project layout

- `src/` — the React app: pages, player, list editor, settings, rooms, themes.
- `server/` — the Express API: auth, list/settings sync, wishes, news filtering, rooms.
- `checks/` — regression checks, one per feature area (`node checks/<name>.mjs`).
- `scripts/` — dev, start and build helpers.

## Honest limits

- Playback is embedded from third-party providers — the site hosts no video. Availability and quality vary by title and server, and embeds can go down without warning.
- Resume uses progress reported by the provider; a few legacy entries saved as bare fractions show their progress bar but restart at 0.
- Catalogue policy: donghua and hentai are excluded from browsing surfaces (your own library is never filtered); ecchi titles remain.
- The entrance password is an application-level gate for the API and rooms — static assets stay public, and it is not DRM or per-user identity.
- AniList, MyAnimeList, Jikan and TMDB endpoints can rate-limit or fail; the app caches responses and degrades gracefully.
- Account settings sync needs a signed-in session on the production origin (OAuth always returns there).
- The parental PIN protects settings changes on devices that share the synced account; a forgotten PIN can be reset after signing in with AniList/MAL.

## License

Personal project © LLyravenL. The source is public for reference; no license is granted for reuse.
