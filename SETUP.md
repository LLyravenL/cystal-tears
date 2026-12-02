# Local setup and AniList / MyAnimeList OAuth

For Netlify + Render, use NETLIFY-SETUP.md instead.

## Local setup

Install Node.js 22, extract the complete ZIP into a new folder and open a terminal **where package.json is located**.

Copy `.env.example` to `.env`:

- Windows PowerShell: `Copy-Item .env.example .env`
- Windows Command Prompt: `copy .env.example .env`
- macOS/Linux: `cp .env.example .env`

Set `SITE_PASSWORD` to the shared password you chose. This value is server-only. Do not add a `VITE_` prefix or commit `.env`.

Then run `npm install` and `npm run dev`. Open http://localhost:5173. The Windows launcher performs the directory change and initial `.env` creation for you, but you still must enter the password in that file.

## Register AniList login

1. Sign into AniList and create an OAuth client at https://anilist.co/settings/developer.
2. Register this exact local callback: `http://localhost:5173/api/auth/callback`.
3. Set these server values in `.env`:

```dotenv
PUBLIC_ORIGIN=http://localhost:5173
ANILIST_CLIENT_ID=your_client_id
ANILIST_CLIENT_SECRET=your_client_secret
SESSION_SECRET=your_long_random_secret
API_PORT=3001
```

Optional: GIFs in Watch2Gether chat come from **KLIPY**. Google shut the Tenor API down on 30 June 2026, so Tenor is no longer an option; old Tenor GIF messages still render.

There are two ways to supply a key, and the first needs no rebuild:

1. **In the app.** The GIF button is always in the chat composer. Without a key, the panel asks for one and keeps it in that browser (`localStorage`, `ct-gif-key-klipy`). Get one free from https://partner.klipy.com/api-keys — test keys allow 100 calls an hour, production access is a request in the same panel.
2. **At build time**, so nobody is ever asked. This is the only place a GIF key may be public:

```dotenv
VITE_KLIPY_API_KEY=your_klipy_key
```

A build-time key always wins over a saved one. Requests go through the same-origin `/klipy-api` proxy (Vite in dev, `_redirects` on Netlify, `rewrites` on Vercel, the Express proxy on Render). KLIPY's partner terms ask for direct client calls and prior approval before proxying, and require their attribution ("GIFs by KLIPY") to stay visible — fine for a friends site, worth an email to developers@klipy.com if this ever goes public.

Keep the separately configured `SITE_PASSWORD` line too. Generate a session secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Restart `npm run dev`. The backend does not hot-reload.
5. Enter the site password, click Sign in, authorize on AniList and choose whether to enable library imports. Imports start off and never write to AniList.

AniList grants broad tokens rather than narrowly scoped read-only permission; this app enforces read-only behavior itself. Tokens stay on the server. Disabling imports clears the imported view/cache, not your AniList lists or local favourites. Logging out of AniList leaves site entrance access intact. **Lock the entrance** ends site access.

Use exactly one browser origin during login. Localhost and 127.0.0.1 do not share the same cookies. For a public deployment, both `PUBLIC_ORIGIN` and the registered callback must match the actual frontend HTTPS domain. On Netlify this is the Netlify/custom domain, not Render.

## Register MyAnimeList list sync

1. Create a MyAnimeList API application at https://myanimelist.net/apiconfig.
2. Set its redirect/callback URL to exactly `http://localhost:5173/api/mal-auth/callback` for local development.
3. Add these server-side values to `.env` (keep the same `PUBLIC_ORIGIN` and `SESSION_SECRET` used above):

```dotenv
MAL_CLIENT_ID=your_mal_client_id
MAL_CLIENT_SECRET=your_mal_client_secret_if_the_app_has_one
```

`MAL_CLIENT_SECRET` is optional for public/PKCE applications. Never use a `VITE_` prefix or expose MAL OAuth tokens in the browser. Restart `npm run dev` after changing the values. In the title editor, choose **MyAnimeList** and then **Connect MyAnimeList**. List edits are sent only to the provider currently selected; MAL uses whole-number scores, while AniList accepts tenths. The public username connection in Profile remains read-only and is separate from this OAuth permission.

For a hosted site, register `https://YOUR-FRONTEND-DOMAIN/api/mal-auth/callback` instead. As with AniList, the frontend origin—not the Render backend origin—must match `PUBLIC_ORIGIN`.

## The shared AniList budget

Every visitor's AniList request leaves from this server's single IP, so the limit is shared. Three things keep it cheap, and none of them need configuration:

- **One cache for everyone, also on disk.** Public catalogue answers are kept for six hours and written to `.anilist-cache.json`, so a restart, a deploy or a host that sleeps when idle starts warm instead of asking again. Expired copies stay readable: when AniList is busy the site shows the last known picture and title rather than an error.
- **One budget, two lanes.** Background prefetching (the For You crawl) may only use part of the minute's allowance, so signing in or opening a profile never queues behind it. The ceiling is AniList's own degraded limit (30 a minute), not a smaller guess.
- **Retry-After is honoured end to end.** A 429 from AniList pauses every outgoing request until the window passes, and the browser is told when to come back.

Optional overrides, only if you know your traffic: `ANILIST_MAX_PER_MINUTE` (default 30), `ANILIST_BACKGROUND_PER_MINUTE` (10), `ANILIST_INTERACTIVE_RESERVE` (8), `ANILIST_CACHE_TTL_MS` (6 hours), `ANILIST_PROFILE_TTL_MS` (3 minutes), `ANILIST_CACHE_MAX` (800 entries), `ANILIST_CACHE_FILE` (`.anilist-cache.json`). The cache file is a cache, never a source of truth, and is git-ignored.

## Common local issues

- **Missing script: dev:** wrong directory. Use START-WINDOWS.bat or open the terminal in the folder containing this project's package.json.
- **Set SITE_PASSWORD:** create/edit `.env`, set the shared password and restart the server.
- **Port occupied:** stop the previous project. Vite uses strict port 5173 to keep OAuth callbacks stable.
- **Login needs setup:** OAuth client variables are missing; the site itself still works after the entrance password.
- **Episode-image API missing:** run the full `npm run dev`, not Vite by itself. Use the complete v5 backend, not an older version.
- **Image could not load:** use Retry images; the source may be unavailable. Numbered “no image supplied” placeholders indicate missing metadata instead.
- **Player looks opaque:** the AniList banner blends into the surrounding player panel. Cross-origin provider iframe backgrounds cannot be restyled by this application.

## Keeping sync logins across backend replacements

Set server-only `REDIS_URL` to a private, authenticated Redis/Valkey instance with persistence enabled. Use `rediss://` when the connection crosses a network that is not already protected. This stores OAuth credentials on the server-side service, not in browser storage. Keep `SESSION_SECRET` stable and private across deploys: changing it invalidates existing cookies. Redis must not be publicly accessible or shared with untrusted applications; protect its backups too, since session data contains provider tokens.

The browser cookie is HttpOnly and lasts 30 days, refreshed on use. Provider expiry, revoked access, a cleared browser cookie or deliberate sign-out can still require reconnecting. Configure the Redis service's persistence, expiration and eviction policies so sessions are not unexpectedly discarded; do not rely on a free ephemeral instance as durable storage. Adding `REDIS_URL` changes stores, so existing sessions need to sign in again once. If the configured store is unavailable the server refuses to start rather than silently losing logins. Without `REDIS_URL`, the local session file is only as durable as the host's filesystem and can disappear when the instance is replaced. Rooms and realtime tickets remain in memory, and the site entrance is not a durable multi-user account system. For hosting and security caveats, see NETLIFY-SETUP.md.
