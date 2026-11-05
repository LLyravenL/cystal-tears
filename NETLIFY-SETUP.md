# Host Crystal Tears v5 on Netlify + Render

This is the two-service setup you chose. **Netlify serves the website; Render runs the Node API, password/session checks, AniList OAuth, image delivery and live rooms.** No Netlify Functions or extra database account is needed for this small single-instance version.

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

Render supplies `PORT`; do not hard-code a different exposed port. AniList OAuth variables are optional until you register your app:

- `ANILIST_CLIENT_ID`
- `ANILIST_CLIENT_SECRET`

For write-capable list sync, also add on Render:

| Variable | What to enter |
|---|---|
| `ANILIST_CLIENT_ID` | From the AniList developer settings in step 5 |
| `ANILIST_CLIENT_SECRET` | From the AniList developer settings in step 5 |
| `MAL_CLIENT_ID` | From https://myanimelist.net/apiconfig/create |
| `MAL_CLIENT_SECRET` | From MAL, if your app type has one; otherwise leave it empty |

Deploy the service. Wait for its health check to pass, then copy its HTTPS origin, e.g. `https://your-service.onrender.com`.

Alternatively, the included `render.yaml` can be used as a Blueprint. Review the environment values and plan before confirming. It explicitly starts with a free plan; a paid always-on instance is recommended for reliable private watch parties. Free services can sleep/restart and cause delays or disconnects. No purchase is made by this code.

## 4. Connect Netlify to Render and deploy

In Netlify's environment variables, add:

```text
BACKEND_ORIGIN = your actual Render HTTPS origin
```

Use only the origin—no `/api`, no path, no query string. Do **not** use localhost.

You do not need to set `VITE_REALTIME_URL` yourself: the build script derives it from `BACKEND_ORIGIN`. This address is public, not a secret. **Do not set SITE_PASSWORD, SESSION_SECRET or AniList client secrets as VITE_* variables.**

Trigger a fresh Netlify deployment. The build will generate the API rewrite and the correct direct realtime address. Open the resulting Netlify URL and enter your chosen password.

The built `dist` can also be uploaded manually to Netlify, but first run the special Netlify build locally with `BACKEND_ORIGIN` set. Uploading `src` or a normal Vite-only build will not generate the needed proxy.

## 5. Configure AniList and MyAnimeList login, if wanted

Register an OAuth client at https://anilist.co/settings/developer and one at https://myanimelist.net/apiconfig/create. Register these exact redirect URIs on the respective provider:

```text
https://YOUR-ACTUAL-NETLIFY-DOMAIN/api/auth/callback
https://YOUR-ACTUAL-NETLIFY-DOMAIN/api/auth/mal/callback
```

They are **not** the Render URL. Add the client IDs/secrets to Render, then redeploy/restart Render. Both callbacks go through Netlify's `/api` proxy, preserving the first-party session cookie. The sync dialog opens these logins in a popup and returns to a same-origin `/sync-connected.html` bridge, so the page you were on is not reloaded.

Imports remain off by default and read-only. Write-capable list sync is a separate OAuth connection from the username-only Profile page; the sync dialog keeps no local copy of an entry. The site password gate and provider logins are separate: disconnecting a provider does not lock the site; **Lock the entrance** does.

## 6. Verify after deployment

1. Open the Netlify URL in a private browser window. You should see the Aero entrance, not the catalogue.
2. A wrong password must be rejected. The correct password opens the site.
3. Open AIR, click **Watch now**, and check episode pictures. Use **Retry images** if an upstream source failed.
4. Open News and Schedule to confirm the HTTP API proxy works.
5. Host a room, then join from a second browser/device using the Netlify invite URL. That second browser must also know the site password.
6. Confirm chat and room selection changes arrive. YouTube uses its playback API; AniLink has only manual catch-up, not continuous synchronization.
7. After registering/configuring both OAuth clients, open a title, click **Sync lists**, connect AniList and MyAnimeList, then save a status change and confirm it appears on both provider sites.
8. Click **Lock the entrance** and confirm protected API access stops.

## Important operational limits

- **Single backend instance only.** Sessions, access tickets, imports, caches, rooms and chat are in memory. Restart/sleep/deploy logs visitors out and loses rooms. This is not a persistent multi-instance production service.
- For a durable or larger deployment, add a persistent session store and shared room state/Socket.IO adapter. Do not scale replicas with the current in-memory design.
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
