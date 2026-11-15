# Corvette (experimental Gotaku player mappings)

The user confirmed that the supplied Vifam 13 episode 1 embed played in the isolated
sandbox experiment, including English subtitles. This is not verification of other
episodes, devices, production origins, or permission for external reuse.

Vifam 13 defaults to that tested player for episode 1 in solo and room playback.
Unmapped episodes retain the original Bilibili fallback, preserving all 26 parts.
Other anime can select Corvette and supply an exact `https://gotakudl.top/embed/…`
URL via Add player link. Local mappings are keyed by AniList ID and episode; they
are browser-local, not sent to room guests. Room guests need the same mapping on
their browser. No stream is downloaded/proxied, no catalogue scraper is deployed,
and no ID-to-token algorithm is assumed. Only the exact embed origin is accepted.

A subsequent page fetch exposed a different token for the same Vifam episode.
Links may rotate/expire, so Update player link is available, including on episode 1.
Iframe load events cannot reliably determine playback failure. English subtitle
availability is user-verified only for the original episode 1 link.

This is NOT an automatic catalogue-wide server. Next steps require stable supported
lookup access or permission and inspection sufficient to build a reliable episode
resolver. The development environment could read rendered page text but could not
connect directly to Gotaku to inspect its underlying API/HTML. Episode tokens must
not be guessed or silently substituted. Other providers and For You are unchanged.
