# Local setup and AniList OAuth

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

Keep the separately configured `SITE_PASSWORD` line too. Generate a session secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Restart `npm run dev`. The backend does not hot-reload.
5. Enter the site password, click Sign in, authorize on AniList and choose whether to enable library imports. Imports start off and never write to AniList.

AniList grants broad tokens rather than narrowly scoped read-only permission; this app enforces read-only behavior itself. Tokens stay on the server. Disabling imports clears the imported view/cache, not your AniList lists or local favourites. Logging out of AniList leaves site entrance access intact. **Lock the entrance** ends site access.

Use exactly one browser origin during login. Localhost and 127.0.0.1 do not share the same cookies. For a public deployment, both `PUBLIC_ORIGIN` and the registered callback must match the actual frontend HTTPS domain. On Netlify this is the Netlify/custom domain, not Render.

## Enable real list sync (AniList + MyAnimeList)

The **Sync lists** button on a title or watch page opens a write-capable dialog. It is separate from the read-only, username-only profile connection in the Profile tab: these connections use OAuth and can update your actual lists. Entry values are fetched from the provider when the dialog opens and are never stored in `localStorage` or `sessionStorage`.

1. Configure AniList OAuth as above. Its callback is `http://localhost:5173/api/auth/callback`.
2. Create a MyAnimeList API client at https://myanimelist.net/apiconfig/create. Register this exact callback:

```text
http://localhost:5173/api/auth/mal/callback
```

Set `MAL_CLIENT_ID` in `.env`. If MAL issued a client secret, set `MAL_CLIENT_SECRET` too; leave it empty for an app registered as "other". MAL uses OAuth2 PKCE (`plain`), so the verifier never leaves the server.

```dotenv
MAL_CLIENT_ID=your_client_id
MAL_CLIENT_SECRET=your_client_secret
```

3. Restart `npm run dev`, open any anime, and click **Sync lists**. Use **Login AniList** / **Login MAL** to connect in a popup. Both connections can be active at the same time; connecting one does not disconnect the other.
4. **Sync AniList** / **Sync MAL** loads that provider's current entry into the form. **Save to connected lists** writes the form to every connected provider with CSRF protection and an explicit confirmation. **Disconnect** forgets the server-side token; it does not delete anything from your provider list.
5. Scores allow one decimal on AniList, while MyAnimeList stores whole numbers; the dialog shows the rounded MAL value. `Rewatching` maps to MAL's `is_rewatching` flag. Conflicting edits made elsewhere return a 409 and ask you to refresh before saving.

The existing **Add to list** / **My List** heart is still a local browser favourite. The sync dialog deliberately does not write to it. Tokens stay in the server-side session; restarting the backend disconnects both providers. For a public deployment, register the HTTPS callbacks described in NETLIFY-SETUP.md.

## Common local issues

- **Missing script: dev:** wrong directory. Use START-WINDOWS.bat or open the terminal in the folder containing this project's package.json.
- **Set SITE_PASSWORD:** create/edit `.env`, set the shared password and restart the server.
- **Port occupied:** stop the previous project. Vite uses strict port 5173 to keep OAuth callbacks stable.
- **Login needs setup:** OAuth client variables are missing; the site itself still works after the entrance password.
- **MyAnimeList OAuth is not configured:** add `MAL_CLIENT_ID` (and `MAL_CLIENT_SECRET` if your MAL app has one) and register the exact `/api/auth/mal/callback` URL.
- **Sync dialog does not update after sign-in:** if a browser blocks BroadcastChannel and the popup, click **Refresh entries** after returning to the tab.
- **Episode-image API missing:** run the full `npm run dev`, not Vite by itself. Use the complete v5 backend, not an older version.
- **Image could not load:** use Retry images; the source may be unavailable. Numbered “no image supplied” placeholders indicate missing metadata instead.
- **Player looks opaque:** the AniList banner blends into the surrounding player panel. Cross-origin provider iframe backgrounds cannot be restyled by this application.

Sessions/rooms are in memory and reset on backend restart. The site entrance is not a durable multi-user account system. For hosting, persistence and security caveats, see NETLIFY-SETUP.md.
