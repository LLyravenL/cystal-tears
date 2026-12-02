# Host Crystal Tears v5 on Netlify + Render

This setup uses Netlify for the website and Render for the Node API, password/session checks, AniList OAuth, image delivery and live rooms. A separately configured Redis/Valkey service is needed if sync logins should survive backend replacement; without one the local session file may be lost.

The project has been adapted for this architecture and tested locally, but **it has not been deployed to your Netlify/Render accounts**. You must complete the following steps.

## What changed to support this

- `netlify.toml` selects the proper build command and output folder.
- `npm run build:netlify` requires `BACKEND_ORIGIN`, builds the frontend with a public realtime backend address, and generates `dist/_redirects`:
  - `/api/*` is proxied to Render on the same browser-facing origin.
  - Other app routes fall back to `index.html`.
- HTTP APIs and secure session cookies remain first-party on your Netlify domain. **Do not replace API calls with direct browser requests to Render.** That would reintroduce cross-site cookie problems.
- Socket.IO connects directly to Render, rather than trying to proxy a long-running WebSocket through Netlify. It authenticates with a random, one-use, 60-second ticket issued through the protected same-origin API. No third-party session cookie is needed on the socket connection.
- Render's `PORT` environment variable is supported and the production listener binds to `0.0.0.0`.
- Episode pictures can be delivered through `/api/episode-image/...`, so the browser does not have to contact every external image CDN.
- The site password is checked on Render, not hard-coded in frontend JavaScript or localStorage.

## 1. Put the complete project in a Git repository

Extract `Crystal-Tears-Aero-v5.zip`. Upload the **contents of `crystal-tears-aero-v5`** to the repository root: `package.json`, `src`, `server`, `scripts`, `public`, `netlify.toml`, etc.

Do **not** upload `.env`, `node_modules`, logs, or credentials. Do not upload the ZIP as the only repository file. This project already contains `.gitignore`.

Both hosting services will use this same repository. If you keep the project inside a repository subfolder, configure that same subfolder as the base/root directory in both services.

## 2. Create the Netlify project and get its public URL

Import the repository into Netlify. Use:

| Setting | Value |
|---|---|
| Base directory | Repository root, or the subfolder containing package.json |
| Build command | `npm run build:netlify` |
| Publish directory | `dist` |
| Node version | `22` (already set in netlify.toml) |

Copy the assigned HTTPS project URL, for example `https://your-chosen-name.netlify.app`. This must be your actual URL, not the example.

**The first build may fail with “Set BACKEND_ORIGIN” until step 4. That is intentional:** the build refuses to silently publish a site with a broken backend. If Netlify lets you configure the project without immediately deploying, simply wait to deploy until step 4.

Use a stable project URL. Preview deployment domains will not automatically be allowed by the backend.

## 3. Create the Render backend

Create a **Web Service**, not a Static Site, from the same repository:

| Setting | Value |
|---|---|
| Runtime | Node |
| Root directory | Same project directory as Netlify |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health-check path | `/api/health` |

Set these environment variables **on Render**:

| Variable | What to enter |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22.16.0` or a supported Node 22 version |
| `SERVE_FRONTEND` | `false` |
| `PUBLIC_ORIGIN` | Your exact Netlify HTTPS origin, without trailing slash/path |
| `SITE_PASSWORD` | The shared password you specified in the conversation |
| `SESSION_SECRET` | A long random secret generated below |

Generate a session secret locally:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste that output into Render's `SESSION_SECRET`. It is **not** the site password. Do not put it in Netlify frontend variables or commit it.

Render supplies `PORT`; do not hard-code a different exposed port. OAuth variables are optional until you register the corresponding apps:

- AniList: `ANILIST_CLIENT_ID`, `ANILIST_CLIENT_SECRET`
- MyAnimeList: `MAL_CLIENT_ID`, optional `MAL_CLIENT_SECRET`

Deploy the service. Wait for its health check to pass, then copy its HTTPS origin, e.g. `https://your-service.onrender.com`.

Alternatively, the included `render.yaml` can be used as a Blueprint. Review the environment values and plan before confirming. It explicitly starts with a free plan; a paid always-on instance is recommended for reliable private watch parties. Free services can sleep/restart and cause delays or disconnects. No purchase is made by this code.

## 4. Connect Netlify to Render and deploy

In Netlify's environment variables, add:

```text
BACKEND_ORIGIN = your actual Render HTTPS origin
```

Use only the origin—no `/api`, no path, no query string. Do **not** use localhost.

You do not need to set `VITE_REALTIME_URL` yourself: the build script derives it from `BACKEND_ORIGIN`. This address is public, not a secret. **Do not set SITE_PASSWORD, SESSION_SECRET or AniList/MyAnimeList client secrets as VITE_* variables.**

Trigger a fresh Netlify deployment. The build will generate the API rewrite and the correct direct realtime address. Open the resulting Netlify URL and enter your chosen password.

The built `dist` can also be uploaded manually to Netlify, but first run the special Netlify build locally with `BACKEND_ORIGIN` set. Uploading `src` or a normal Vite-only build will not generate the needed proxy.

## 5. Configure AniList login, if wanted

Register an OAuth client at https://anilist.co/settings/developer.

The exact redirect URI is:

```text
https://YOUR-ACTUAL-NETLIFY-DOMAIN/api/auth/callback
```

It is **not** the Render URL. Add the client ID and secret to Render, then redeploy/restart Render. The callback goes through Netlify's `/api` proxy, preserving the first-party session cookie.

Imports remain off by default and read-only. The site password gate and AniList login are separate: logging out of AniList does not lock the site; **Lock the entrance** does.

### MyAnimeList list editing

1. Create a MyAnimeList API application at https://myanimelist.net/apiconfig.
2. Register this exact redirect URI on the MyAnimeList application:

```text
https://YOUR-ACTUAL-NETLIFY-DOMAIN/api/mal-auth/callback
```

3. Set `MAL_CLIENT_ID` on Render. Set `MAL_CLIENT_SECRET` too if your MAL application provides one; public/PKCE apps may leave it unset. Redeploy/restart Render after changing either value.

The title editor offers separate AniList and MyAnimeList choices. MAL entries use integer scores; AniList allows decimal tenths. Each OAuth token stays server-side, and disconnecting/logging out of one provider does not remove the other provider's connection.

## 6. Verify after deployment

1. Open the Netlify URL in a private browser window. You should see the Aero entrance, not the catalogue.
2. A wrong password must be rejected. The correct password opens the site.
3. Open AIR, click **Watch now**, and check episode pictures. Use **Retry images** if an upstream source failed.
4. Open News and Schedule to confirm the HTTP API proxy works.
5. Host a room, then join from a second browser/device using the Netlify invite URL. That second browser must also know the site password.
6. Confirm chat and room selection changes arrive. YouTube uses its playback API; AniLink has only manual catch-up, not continuous synchronization.
7. Test AniList and MyAnimeList sign-in after registering/configuring each OAuth client.
8. Click **Lock the entrance** and confirm protected API access stops.

## Important operational limits

- **Durable logins require setup.** Set `REDIS_URL` on the Render backend to a private, authenticated Redis/Valkey service with persistence enabled and a no-eviction policy suitable for sessions. Use TLS (`rediss://`) where the network is not already protected. This service stores OAuth tokens; protect its access and backups. Keep the same `SESSION_SECRET` across deploys. The existing file store on Render's ephemeral filesystem is not durable, and changing to Redis requires users to sign in again once. The server refuses to start if a configured Redis is unreachable instead of silently reverting to temporary sessions.
- **Single backend instance only.** Rooms, chat and access tickets still live in memory and are lost on restart. Shared room state and a Socket.IO adapter are needed before scaling replicas; durable sessions alone do not make rooms multi-instance safe. Browser cookie deletion, provider revocation and token expiry can still require a fresh sign-in.
- A shared password can be shared by friends; it is not per-person authorization. Change `SITE_PASSWORD` and restart Render to rotate it.
- The gate protects the app's API/data and room connection. Netlify still serves the static app shell, JavaScript, background and icon publicly; it is not whole-deployment edge authentication or DRM.
- Third-party streaming availability, ads, region restrictions and licenses are outside this app. Use media you are authorized to view.
- No live cloud deployment, full security audit or real-device streaming audit has been performed.

## Troubleshooting

**“Set BACKEND_ORIGIN” during Netlify build** — add the Render origin to Netlify and redeploy.

**Render fails to start** — check `SITE_PASSWORD`, `SESSION_SECRET`, `PUBLIC_ORIGIN`, Node version and the root directory. API startup intentionally fails if required secrets/configuration are absent.

**Entrance server unavailable** — wait for Render to wake, then retry; check its health endpoint and Netlify rewrite. An always-on service avoids cold-start interruptions.

**Password accepted but the page locks again** — verify all browser API traffic uses the Netlify `/api` path, HTTPS is used, `PUBLIC_ORIGIN` exactly matches the browser's site origin and cookies are allowed. The backend trusts one reverse-proxy hop; review that setting if you add custom proxy layers.

**Rooms fail but catalogue works** — check the build used the current `BACKEND_ORIGIN`, and that Render's `PUBLIC_ORIGIN` is exactly your current Netlify/custom domain. Check WebSocket support/firewalls. Retry the connection after the backend wakes. Redeploy Netlify after changing its build variables.

**Episode API missing / HTML instead of JSON** — the deployed build is missing its API rewrite, or the backend is outdated. Deploy the whole v5 project on both services.

**Images still unavailable** — the UI distinguishes missing metadata from failed image delivery. The backend supports an allowlisted set of source CDNs, not arbitrary remote URLs. Check Render logs and upstream availability. No source can guarantee episode stills for every anime.

**Custom domain or renamed Netlify project** — update Render's `PUBLIC_ORIGIN` and AniList's registered redirect URI. The Render address can stay unchanged. Preview-domain access is intentionally not wildcarded.
