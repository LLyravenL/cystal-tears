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
- Each featured keepsake hangs halfway over the artwork’s bottom edge. In stacked wide banners only (above 760px and below 1101px), WataMote’s phone and With You and the Rain’s umbrella sit on the left; the other three remain on the right. Phone posters and the desktop grid keep all five on the right. Stacked wide banners use larger keepsakes (up to 160×100px rather than 100×40px), with 36px of extra space below the full artwork to clear the buttons without cropping faces. Phone-poster and desktop-grid sizes are unchanged. Inline poster actions reserve clearance inside the artwork slot, including fractional mobile widths. AIR uses the complete user-supplied sketch-sheet image without cropping or redrawing, Tomoko’s phone uses the original anime artwork from a supplied ending-sequence screenshot, and [Chiyo’s father is cut from an anime still](METADATA-LICENSE.md#featured-spotlight-wordmarks-and-keepsakes). The heading retains its text if the wordmark fails. `npm run test:spotlight` checks the layout.
- AniList banner artwork is softly hazed through the player surround. The remote provider still controls its own iframe contents.
- Episode images use a protected same-origin backend delivery route, with a direct-image fallback, explicit failed-image state and Retry images control. Missing metadata remains a numbered placeholder, never a repeated series cover or fabricated still.
- Password entrance with server-side verification, CSRF, rate-limited attempts and session-based API/room protection. Password is not bundled in frontend assets.
- Supplied AIR image used as the local brand icon/favicon; new My biography sidebar page with the supplied biography.
- Top search is removed on discovery/category pages, replaced with the clickable brand.

## Retained features and honest limits

Light-only; exact five spotlight titles and 11-second rotation; Home-only Continue Watching/For You; local My List; discovery and search; news/RSS attribution; airing schedule; mobile drawer; episode range selection; server folder; tribute; AniList OAuth with optional read-only imports; real rooms/chat and host migration.

The Music room is honest about its sources. **LIVE** is a live stream: everyone hears the same song at the same second, the rim shows the station's own progress, and nothing can be scrubbed or skipped — that is the DJ's job. **MY TAPE** plays a public YouTube playlist through the official IFrame player, so it needs YouTube to be reachable and it cannot report every track's title without a YouTube Data API key (thumbnails and the current title come from the player). Artwork for live tracks is an AniList search on the anime the station tags; when that finds nothing, the sleeve shows a plain placeholder rather than someone else's art.

YouTube and AniEmbed/McLaren have API-driven room synchronization. AniEmbed guests follow the host's play, pause and seek commands through its documented PostMessage interface; other anime embeds share the selection but play independently. Autoplay restrictions, provider loading and network delay can still cause drift. See PLAYER-INTEGRATION.md.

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
- `src/forYou.js`: builds a rarity-weighted taste model from every list title (specific non-spoiler tags, genres, studios and format), compares candidate features against the full list, and only keeps confident matches. Recommendation links/votes add evidence; explicit dislikes subtract matches. Metadata and edge requests are bounded and cached.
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

**Individually reviewed batch:** the bundled catalogue now contains **725 explicit MAL-ID mappings across every letter A–Z**. The alphabet-wide pass adds **275 mappings under B–X and Z** on top of the A/Y work. These use the listed TokyoInsider series URLs directly and do not need a live TokyoInsider scrape to resolve. This is a partial reviewed batch, **not** a completed alphabet or full-catalogue audit; `complete` remains `false`. See [`data/tokyoinsider-verified-audit.json`](data/tokyoinsider-verified-audit.json) for every reviewed title, MAL identity, format, year and sources. [`data/tokyoinsider-alphabet-progress.json`](data/tokyoinsider-alphabet-progress.json) tracks per-letter counts and deferred identities. Every letter now has individually assigned identities, but **every letter remains partial**: the remaining catalogue rows still need review. The alphabet-wide batch uses actual autocomplete links from chunks 0–2, not a complete index snapshot. Mixed ARIEL, Major and original Yu-Gi-Oh pages are deliberately deferred; Meguriau Sekai has no MAL ID in the pinned metadata. The identity cross-check metadata is attributed to [manami-project's Anime Offline Database](https://github.com/manami-project/anime-offline-database/tree/2025-18) under [ODbL/DbCL](data/tokyoinsider-audit-LICENSE.txt); the large source dataset is not bundled. Tests exercise every reviewed mapping with metadata offline and forbid TokyoInsider requests, plus season/remake negative checks.

Anime title pages link directly to a matched TokyoInsider series page through the existing **Download** action. The server checks TokyoInsider's live autocomplete first, then checks the full index when a title is missing—even when autocomplete loaded successfully. It never guesses slugs or uses search-result URLs. Matching checks English, romaji, native and synonym titles; bilingual catalogue labels and hyphen/spacing differences are supported, while format, year and season distinctions remain intact. MAL 185 explicitly identifies “Initial D (TV)” as First Stage. Both catalogue mappers retain synonyms, and sparse upstream responses cannot erase title-page aliases. Title metadata hydration triggers a fresh lookup; cache keys include the supplied aliases so an early miss cannot hide a later match. Unavailable or ambiguous matches leave the optional button hidden instead of sending viewers to the wrong season. Most entries depend on the live catalogue unless a complete snapshot has been imported below.

The title page only shows **Download · TokyoInsider** when a verified series URL exists. To use a supplied full index without depending on a live scrape, save the index HTML or TokyoInsider `autocomplete.js` file and run:

```sh
npm run update:tokyoinsider -- ./tokyoinsider-index.html
# or: npm run update:tokyoinsider -- ./autocomplete.js
```

This writes `data/tokyoinsider-catalog.json` with `complete: true`; the backend then uses that bundled catalogue authoritatively. `npm run update:tokyoinsider -- --live` refreshes from TokyoInsider when the host is reachable. The file must contain the actual series links; title text alone is not enough to guarantee correct URLs.

## Editor’s choice

The title-page badge represents scores of 8–10 on the **public AniList anime list** of the
site curator (`Leloill1`), not a visitor’s own scores. Visitors see the same choices without
signing in or providing a username. To publish a new choice, save or sync the score to that
AniList account and keep the list public; a local-only Crystal Tears rating is not shared.
The browser and server each cache the list for three minutes, so updates normally appear
within a few minutes (up to roughly six); an open title refreshes while visible and when
returning to its tab. During an AniList outage the last successful list is retained.

## "Request to add"

The Visual Novels sheet keeps a public wish list of archive titles people want a walkthrough for.

The six curated VN title pages display the original series wordmarks, with accessible text and a text fallback if an image fails. Gallery names remain text.

VN photos use two activations: tap once to select and circle a print, then tap the same print again to open its title page. Selecting another print starts over; hover or keyboard focus alone does not count as the first activation.
**Everyone can open it** — the bell in the sheet bar shows the queue and how many of the month's
five are used — and the only limit is time, not people: **five new titles per calendar month for
the whole site**, five per person, five altogether. Asking for something already on the list is
free and says so; the sixth new title in a month is refused with "All five requests for this month
are taken." and the title page says *Five this month* instead of offering the button again.

Clearing an entry is the owner's, so the list cannot be wiped by someone browsing it. Owner = any
AniList name/id in `OWNER_ANILIST_NAME` / `OWNER_ANILIST_IDS`, otherwise the site's curator (the
account `editors-choice.js` already reads ratings from, `Leloill1`). A device that browses with
only the site password can claim the same right: open the site once with `?vnowner=1` and the bell
panel offers a site-password field, which mints a device key the server keeps only a hash of.

Requests are stored in `data/vn-requests.json` (the month's tally is stored beside them, so
clearing an entry does not hand the slot back), capped at 200, and logged to the server output.

`src/vn-requests.js` keeps one poller for the whole site (started by `App.jsx`, 45 s, plus an
immediate poll when the tab regains focus). When the count goes up everyone is told three ways:
the site's toast, a strip beside the bell in the Visual Novels bar, and — if allowed from the
bell's "Alert me outside the tab" — a desktop notification. Nothing is pushed while the site is
closed; the count is remembered in `localStorage`, so requests that arrived in the meantime are
announced on the next visit.

## VNDB pictures on old phones

Covers and screenshots live on `t.vndb.org` / `s.vndb.org`. Handing those addresses straight to an
Android 6 WebView showed every title and no artwork, so every VNDB picture is rewritten to
`/api/vndb/img?u=…` (`picture()` in `src/vndb.js`, route in `server/vndb-gateway.mjs`). The route
is an allow-list — two hosts, https, image paths only, 8 MB cap, seven-day cache — and the phone
then loads the picture over the connection it is already using.

`src/visual-novels.css` also ends with an `@supports` block for the same phones: `inset`,
`aspect-ratio`, `place-items`, `min()`/`clamp()` sizes and flex `gap` are all restated in longhand,
because that browser drops those declarations silently — which is how six prints came out as six
blank cards with a red number on each.

## Single-server production alternative

Set `PUBLIC_ORIGIN`, `SITE_PASSWORD`, `SESSION_SECRET`, then run `npm run build` and `npm start`. Unless `SERVE_FRONTEND=false`, the Node process serves the built frontend too. For Netlify, use the separate instructions; a normal Vite build alone does not generate its required API rewrite.

Rooms and realtime tickets are in memory and single-instance. Sessions use a local file by default, which may be ephemeral on hosted platforms. A private, authenticated, persistent Redis/Valkey service configured with `REDIS_URL` can keep sessions across backend replacements; see SETUP.md. Scaling rooms still needs further infrastructure. No complete security, accessibility or physical-device performance audit is claimed.

VN Story Notes and Similar use right-side overlay drawers at every supported viewport size. They do not resize or translate the desk; only background text is blurred, not the cover or screenshot prints. Escape, outside tap and close buttons dismiss the drawer, and keyboard focus stays inside while open.

For You analyses all Beloved story profiles before publishing results, reusing complete stored story metadata and fetching missing profiles. Ranking combines specific shared themes, tag strengths, studio overlap and recurring interests across the collection, with explanations rather than popularity filler. Canonical IDs, saved keys and alternate titles exclude already-Beloved entries. If a saved profile cannot be analysed, Retry is shown instead of a partial profile’s results.

Optional real-browser VN overlay checks: `CHROMIUM_PATH=/path/to/chromium node checks/vn-drawers.mjs`.

VN discovery reuses successful archive pools for five minutes in a bounded in-memory cache shared by For You and Similar. Overlapping tag/studio requests share in-flight work when they have the same cancellation owner; errors and aborted requests are not cached. Studio and tag searches run together with bounded concurrency. Similar can display already-matched local stories while archive results load. All-profile ranking and Beloved exclusions still apply to For You.

The VN title-page Back button and Escape return immediately. The outgoing soundtrack stays alive independently for its five-second fade and is cleaned up afterward; GO retains its existing 2.5-second audio handoff.

### Refreshing an in-app page

Browser history entries retain the active screen, selected anime, episode/audio/provider, discovery filters and search text. Refresh restores that entry instead of resetting to Home. VN entries also retain the current section and selected novel, so a refreshed title page is not an empty shell. This is per-entry browser history, not a global “last page” setting: a fresh visit still opens Home, and explicit room, sign-in and shared-anime links take priority. Back/Forward continues to use the same entries without adding a duplicate on reload.

Checks: `node checks/navigation-state.mjs`; with a dev server running, `CHROMIUM_PATH=/path/to/chromium node checks/navigation-refresh.mjs` exercises actual browser reload and Back/Forward with offline API fixtures.

### Compact VN title pages

Short landscape viewports (520px high or less) use a quieter title-page layout: a smaller series logo with its red underline, cover and screenshot prints, and the original overlapping synopsis card with only its preview shortened to two lines. Its natural print-stack flow, paper styling, negative-margin overlap and original stamp are retained—no bottom-pinned replacement. The card remains fixed with the artwork while information scrolls; tapping it or Story Notes opens the full synopsis. The information column scrolls independently while GO/Request, Watch2Gether and Similar stay in a separate visible row with 44px-high touch targets. Taller tablet/desktop layouts retain their existing presentation, and the notes drawers still slide over the unchanged artwork. `checks/vn-drawers.mjs` verifies all six curated titles plus a long archive entry at nine short-height phone and wide-screen sizes, as well as the existing drawer checks. The action row follows the information naturally when it fits, rather than being pushed to the bottom by empty space; only overflowing information shrinks into a scroller.

### Hourglass of Summer walkthrough parts

The screening room includes all seven numbered Hourglass of Summer videos from [the source playlist](https://www.youtube.com/playlist?list=PL7qRFNN9zl_68LTnD-GOmF8DFrK7EQjS2), verified on 2026-11-18. The curated IDs, titles and durations live in `src/visual-novels.js`; playback remains an official YouTube embed (no video downloads). A right-side, independently scrolling Parts shelf switches the active video and highlights it with `aria-current`. Each part saves/resumes its own timestamp; the existing part-one bookmark remains compatible. Explicit video embeds prevent native playlist navigation from desynchronizing the selected part. In the themed screening room, the shelf stays beside the video and scrolls internally. Other novels keep their existing single-video or native-playlist player. Component checks cover all seven switches, stale player messages and bookmark isolation; `checks/vn-drawers.mjs` checks the right-side shelf at five landscape sizes with remote embeds blocked.

Hourglass alone uses a summer-blue treatment sampled from its existing cover: pale sky blue, sea-glass white and deeper blue controls. Original cover artwork is confined to the header, with the existing title logo retained. No generated artwork or added animation. The parts shelf has no added creator credit or outbound playlist link; attribution stays inside the official YouTube embed. Switching stays inside the embedded player (YouTube's own embedded branding is controlled by YouTube).

Hourglass and Corpse Party fit their screening rooms into the dynamic viewport (`100dvh`), with a stable grid row for labelled Save/Resume controls on the left, the video, and (for Hourglass) a matching-height parts panel. Controls never drop below the video; only the parts list scrolls, not the whole room. The video area adapts to the available viewport and YouTube maintains the video's internal aspect ratio. A reserved feedback line prevents save/resume messages from shifting playback. Header text and diagonally clipped original artwork use separate tracks. An hourglass icon identifies the part/time caption; small static blood marks identify Corpse Party's cover seam, away from gameplay and controls. Browser checks cover both themes at six landscape sizes, including 1024×488, left-side labels, viewport containment, diagonal artwork, decorations, equal video/parts height and stable playback geometry.

Corpse Party's screening room uses the same restrained original-art approach, with a separate charcoal/navy palette, muted blood-red rules, pale text, its original wordmark and PSP cover artwork confined to the header. Save/Resume use the responsive labelled controls described above without taking width from the video. Its existing single-video walkthrough remains unchanged: no invented parts, outbound links, generated art, flicker or gameplay overlays. Browser checks cover theme isolation, original art loading, the existing video ID and stationary-player toolbar geometry at six landscape sizes.

### Higurashi screening room

Higurashi uses the replacement [203-video Hou/07th-mod playlist](https://www.youtube.com/playlist?list=PLOxBDkucq83n_EfBEXF4vCD6DdX-wocH-), starting at `ESyo1VOCIJ8`, not the previous standalone video. The green/red screening-room theme reuses the viewport-bound Hourglass layout, original Higurashi logo/cover art, left-side Save/Resume controls and a scrollable right-side episode list. Bookmarks are namespaced separately from the removed video.

`/api/vn/walkthrough/higurashi` retrieves all playlist metadata pages through the existing public metadata front-ends. Only complete, contiguous metadata with a duration for every video produces a total; repeated/partial pages never become an approximate full runtime. The title page rounds the sum to hours and keeps the precise duration and part count in the tooltip. A successful response is cached server-side for six hours and in the browser for a day. If metadata is unavailable, the official playlist embed still works, but no invented runtime is displayed. The numeric live total has not been independently verified in the development sandbox; tests cover the complete calculation with a 203-part fixture, not a claimed real-world duration.

Checks: `node checks/vn-walkthrough.mjs` and `node checks/vn-sections.mjs`.

### CLANNAD route screening room

CLANNAD now uses the supplied 18 route playlists, with a compact Routes/Episodes
browser, spring-blue/cherry-blossom theme, diagonal artwork, dango completion
marks, and route-aware bookmarks. **The mixed Tomoyo playlist is restricted to
its first 34 original-game videos**; the separate Tomoyo After VN is excluded.
The three supplied After Story lists, Sunohara and Jet Saito are included. See
[playlist audit and metadata behaviour](docs/clannad-playlists.md).
`node checks/clannad-walkthrough.mjs` checks metadata validation, parsing,
fallback, sequel exclusion and unique-video runtime calculation offline.
