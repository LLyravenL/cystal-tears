# Crystal Tears — Aero v5

Complete standalone React/Vite frontend + Node backend. Previous Aero ZIPs are rollback copies; extract this into a **new folder**.

## Start locally

Requires Node.js 20+ (Node 22 recommended).

1. Copy `.env.example` to `.env` next to `package.json`.
2. Set `SITE_PASSWORD` to your shared entrance password. The password from the conversation is configured in the hosted workspace preview, but secrets are **not included in this ZIP**.
3. Run:

```sh
npm install
npm run dev
```

Open **http://localhost:5173**. Both Vite and the Node backend run together. On Windows, `START-WINDOWS.bat` automatically uses the correct project folder. On first run it opens `.env` in Notepad so you can set the password; save and close Notepad to continue.

The site password is separate from AniList login. News, Schedule and rooms do not require AniList credentials, but they do require passing the site entrance.

## Host on Netlify

Read **[NETLIFY-SETUP.md](NETLIFY-SETUP.md)**. The chosen architecture is Netlify frontend + Render backend. This version includes Netlify build/proxy configuration, Render port support and cookie-independent realtime tickets. It has not been deployed to your cloud accounts.

## v5 changes

- Simpler reference-led anime page: poster, synopsis/Read more, facts, compact controls and Overview / Related / Recommendations tabs. No character cards or episode-picture gallery.
- Plain AniList/MyAnimeList links, without decorative badges/arrows.
- Thin ribbon strands tied into a small bow beside minimal shelf arrows. No large arrow-panel boxes.
- More visible bubbles traveling diagonally from upper-right toward lower-left; reduced motion hides them. They remain absent over actual player/room screens.
- Phone/tablet spotlight uses the complete image above the copy instead of cropping a desktop background into a narrow viewport.
- Small **watch with friends** control below the player instead of the oversized panel.
- AniList banner artwork is softly hazed through the player surround. The remote provider still controls its own iframe contents.
- Episode images use a protected same-origin backend delivery route, with a direct-image fallback, explicit failed-image state and Retry images control. Missing metadata remains a numbered placeholder, never a repeated series cover or fabricated still.
- Password entrance with server-side verification, CSRF, rate-limited attempts and session-based API/room protection. Password is not bundled in frontend assets.
- Supplied AIR image used as the local brand icon/favicon; new My biography sidebar page with the supplied biography.
- Top search is removed on discovery/category pages, replaced with the clickable brand.

## Retained features and honest limits

Light-only; exact five spotlight titles and 11-second rotation; Home-only Continue Watching/For You; local My List; discovery and search; news/RSS attribution; airing schedule; mobile drawer; episode range selection; server folder; tribute; AniList OAuth with optional read-only imports; real rooms/chat and host migration.

The Music room is honest about its sources. **LIVE** is a live stream: everyone hears the same song at the same second, the rim shows the station's own progress, and nothing can be scrubbed or skipped — that is the DJ's job. **MY TAPE** plays a public YouTube playlist through the official IFrame player, so it needs YouTube to be reachable and it cannot report every track's title without a YouTube Data API key (thumbnails and the current title come from the player). Artwork for live tracks is an AniList search on the anime the station tags; when that finds nothing, the sleeve shows a plain placeholder rather than someone else's art.

YouTube has API-driven synchronization. AniLink/McLaren can share reported host position and offer an explicit **Catch up to host** reload; it has no documented remote play/pause/seek interface. Other embeds play independently. See PLAYER-INTEGRATION.md. Do not interpret “watch party” as guaranteed synchronization of every external player.

Continue Watching records selected episode/audio, not actual completion or timestamps. AniList data, news and providers can fail or rate-limit. Episode pictures are only available where metadata sources supply them. The app uses AniList plus conservatively matched TVmaze metadata; see METADATA-LICENSE.md.

The password gate is application-level, protecting APIs and room connections—not whole-site edge authentication. Static assets and code remain public on Netlify. A shared password does not identify individual friends and is not DRM.

## Files and setup

- `src/App.jsx`, `src/App.css`, `src/v5.css`: main UI and current styling
- `src/TitlePage.jsx`, `src/Biography.jsx`, `src/AccessGate.jsx`: simplified title page, biography and entrance
- `src/Community.jsx`, `src/community.css`, `src/AniLinkRoom.jsx`: account, feeds, schedule and rooms
- `src/EpisodeMedia.jsx`, `server/episode-art.mjs`, `server/episode-images.mjs`: metadata, attribution and protected image delivery
- `src/network.js`, `server/access.mjs`: entrance-aware requests and room tickets
- `server/tokyoinsider.mjs`, `src/tokyoinsider.js`, `data/tokyoinsider-catalog.json`: optional title-page Download link, resolved against a supplied/verified TokyoInsider catalogue first, then TokyoInsider's autocomplete catalogue and full series index; hidden when no exact catalogue match exists (`npm run test:downloads`)
- `src/MusicPage.jsx`, `src/music.css`: the music room. A jewel case on a pale desk: a spinning CD whose rim is the seek bar, the cover art standing behind it, an obi strip with the anime's name, and a glass transport panel. Two sources share the case — **LIVE** (the R/a/dio anime station, full-length tracks mixed by a human, real queue and DJ art) and **MY TAPE** (your own YouTube playlist, shuffled and looping)
- `server/music.mjs`: the station's now-playing answer, its DJ artwork and the AniList cover lookup. Cached hard (12 s for the station, a week for art); the audio stream is never proxied, so the browser talks to the station directly. `MUSIC_DEMO=1` serves a canned answer for previews on a machine with no network — off by default and labelled "DEMO" on the page
- `src/youtube.js`, `src/radio.js`: the two players, created once and mounted outside the page views, so music keeps playing while you browse
- `src/forYou.js`: whole-list taste profile (every list title's genres, weighted by your own rating), AniList recommendation edges for the strongest seeds, Tenrai fallback, per-title caches and the once-a-day reshuffle
- `src/gifs.js`: GIF search for Watch2Gether chat over KLIPY (Tenor's API was shut down in June 2026). The key comes from `VITE_KLIPY_API_KEY` or is pasted into the panel once per browser; a GIF is sent as its URL and only KLIPY's media hosts are ever rendered
- `src/xhr.js`: XMLHttpRequest wrapper used for Tenrai, TMDB and title-page recommendations, so older Android WebViews do not depend on `fetch`
- `server/index.mjs`: Node API, AniList OAuth and Socket.IO
- `netlify.toml`, `render.yaml`, `scripts/netlify-build.mjs`: split-host deployment configuration
- `SETUP.md`: local and AniList setup
- `NETLIFY-SETUP.md`: step-by-step cloud hosting guide
- `TESTING.md`: live vs mocked coverage and limitations

## Tribute originals

The original user-local images/audio were not uploaded. Copy them to `public/` to restore the original assets; existing fallback/error handling remains.

Desktop: `Air-Cover.png`, `Clannad-Cover.jpg`, `Kanon-Cover.jpg`, `Angel Beats!-Cover.webp`, `Little Busters!-Cover.webp`.

Mobile: `Air-Mobile.jpg`, `Clannad-Mobile.jpg`, `Kanon-Mobile.jpg`, `Angel Beats!-Mobile.jpg`, `Little Busters!-Mobile.jpg`.

Audio: `Air (TV), Kanon (2006), Clannad After Story - Key anime piano medley.mp3`.

## TokyoInsider download catalogue

The title page only shows **Download · TokyoInsider** when a verified series URL exists. To use a supplied full index without depending on a live scrape, save the index HTML or TokyoInsider `autocomplete.js` file and run:

```sh
npm run update:tokyoinsider -- ./tokyoinsider-index.html
# or: npm run update:tokyoinsider -- ./autocomplete.js
```

This writes `data/tokyoinsider-catalog.json` with `complete: true`; the backend then uses that bundled catalogue authoritatively. `npm run update:tokyoinsider -- --live` refreshes from TokyoInsider when the host is reachable. The file must contain the actual series links; title text alone is not enough to guarantee correct URLs.

## "Request to add" notifications

The Visual Novels sheet has a bell for novels someone asked the owner to add. Only the owner
sees it: the queue is matched to the AniList account the site already reads for its Editor's
choice badges (**Leloill1**), so nothing has to be configured — sign in with AniList as that
account and the bell is there. To give the queue to a different account, set either variable
on the server:

```sh
OWNER_ANILIST_NAME=SomeAniListName     # comma separated for more than one
OWNER_ANILIST_IDS=1234567              # AniList numeric ids, comma separated
```

An explicit `OWNER_ANILIST_NAME` replaces the curator default rather than adding to it.
Requests need no login to send: they are recorded to `data/vn-requests.json`, capped at 200,
and logged to the server output, which is the durable copy on a host with an ephemeral disk.

A device that browses with only the site password (no AniList login) can claim the queue for
itself: open the site once with `?vnowner=1`, and the bell panel offers a site-password field.
The server mints an owner key, keeps only its hash in `data/vn-owner-keys.json`, and the browser
stores the key in `localStorage`; nothing in the interface points at that URL, so a visitor never
sees a way to ask for the queue. If the bell is open on one device and silent on another, this is
the difference — the AniList rule follows the account, the key follows the browser.

When the queue is shut, the bell still opens: it says whether this browser is signed in, as whom,
and that requests belong to the curator. That is deliberate — a silent bell was indistinguishable
from a broken one.

`src/vn-requests.js` keeps one poller for the whole site (started by `App.jsx`, 45 s, plus an
immediate poll when the tab regains focus). When the count goes up the owner is told three
ways: the site's toast, a strip beside the bell in the Visual Novels bar, and — if allowed
from the bell's "Alert me outside the tab" — a desktop notification. Nothing is pushed while
the site is closed; the count is remembered in `localStorage`, so requests that arrived in the
meantime are announced on the next visit.

## Single-server production alternative

Set `PUBLIC_ORIGIN`, `SITE_PASSWORD`, `SESSION_SECRET`, then run `npm run build` and `npm start`. Unless `SERVE_FRONTEND=false`, the Node process serves the built frontend too. For Netlify, use the separate instructions; a normal Vite build alone does not generate its required API rewrite.

Rooms, sessions and caches are in memory, single-instance and lost on restart. Persistent deployment/scaling needs further infrastructure. No complete security, accessibility or physical-device performance audit is claimed.
