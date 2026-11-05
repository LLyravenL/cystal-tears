# v5 validation

## Checked with live app/backend

- Wrong password rejected; correct password enters; API requests are blocked before entrance and after lock. Application pages are not mounted behind the entrance.
- Password absent from built frontend JS/CSS. It is read from server environment only.
- A fresh browser opening a room invite sees the entrance first; after unlocking, the invite code is preserved.
- First-party API session obtains a short-lived room ticket; a **direct connection to backend port 3001 with no session cookie** successfully joins/chat. This exercises the split-domain auth mechanism rather than relying on third-party cookies.
- Simpler title layout has Overview, Related and Recommendations. Live AniList related/recommended data loads. Character/gallery sections are absent.
- AIR episode images render through `/api/episode-image/...` even when browser requests to TVmaze's image CDN are deliberately blocked. Actual image responses and nonzero natural image widths were checked, not just image-element counts.
- Thin ribbon/bow shelf controls scroll the row. Top search is absent on category discovery.
- Requested icon, biography, minimal watch-party control and hazed player surround are present.
- Phone/tablet spotlight images use `object-fit: contain` and are visible in the stacked layout. Overflow checks at 320, 390, 768 and 1024 passed for Home, title and biography. Screenshots visually inspected.
- No application page errors in these checks.

## Controlled external-service tests

- Production-mode server with HTTPS forwarded-proto header emits Secure cookies; gate CSRF validation works.
- Mock AniList OAuth state/callback/session rotation preserves site entrance; token stays server-side; library imports require consent; import disable works; AniList logout preserves site entrance; site lock blocks API access.
- Two browser clients with controlled AniLink iframe events test manual catch-up URL behavior. No full AniLink synchronization is claimed.
- Two browser clients with a mock YouTube SDK test play/pause/seek propagation and host migration after the new ticket-based connection setup.

## Deployment checks

- Normal production build passes (roughly 384 KB JS / 117 KB gzip, 101 KB CSS / 21 KB gzip).
- Netlify build succeeds with a test HTTPS backend origin, generating the correct forced API proxy rule and SPA fallback.
- Test origin is not shipped in a built artifact. The source build script requires the user's real `BACKEND_ORIGIN`.
- Render listens on its supplied `PORT`; frontend serving can be disabled for backend-only hosting.
- No actual Netlify/Render account deployment was performed. Cloud proxy behavior, service plan limits and live cross-device streaming still require the deployment checklist in NETLIFY-SETUP.md.

## Scope limits

This is not a complete security/accessibility/performance audit. No physical-phone, mobile GPU/battery, every-browser or real-provider playback guarantee is claimed. Bubbles animate transforms/opacity, pause in hidden tabs and disappear for reduced motion and over players. Existing background blur is static, not animated.

Episode artwork sources can lack images, fail or change numbering. The app distinguishes missing metadata from failed delivery and offers retry rather than fabricated episode art. The browser also has a direct-image fallback if backend delivery fails.

Filler highlighting uses the community-maintained `filler` flags from the MAL-backed Jikan/Tenrai `anime/{id}/episodes` catalogue, not the official MAL v2 API. Those flags can be missing or imperfect, and grouped specials are deliberately skipped because their numbers are not one-to-one with MAL episodes. If the upstream is unavailable, episode cards simply keep their normal appearance. The filler state is a full warm-yellow translucent glass card using the same vertical-gloss treatment as the sidebar buttons — no left rail, horizontal fade, badge, legend or swatch.

Previously viewed episodes are remembered locally per MAL id in `localStorage` (capped at 30 titles / 2000 episodes per title). They are shown as a complete soft-green translucent glass card with the same glossy border/shadow language as the sidebar buttons. No diagonal thread, left-edge marker, badge, logo, legend or swatch is rendered. When an episode is both filler and visited, the green visited fill takes precedence while both flags remain available to hover/accessible text on the card itself. This is device-local only; it is not synced to an account or watch party, and visits are recorded only after the build containing this marker is live in that browser.

Sessions/tickets/rooms remain in-memory and single-instance. Restarting the backend loses access sessions and rooms. The gate does not make static Netlify assets private, provide per-person accounts or prevent invite/password sharing.

## Re-run

Configure `SITE_PASSWORD` in `.env` and start the app with `npm run dev`, then in another terminal:

```sh
npx playwright install chromium
# Linux runners may need: npx playwright install-deps chromium
npm test
npm run test:filler
npm run test:visited
npm run build
```

The tests use the configured password without printing it. OAuth tests use only test credentials and a test-only fetch substitute. Live metadata tests depend on upstream availability. Generated screenshots aren't part of the source ZIP.
