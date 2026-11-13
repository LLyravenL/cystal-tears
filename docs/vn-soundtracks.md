# VN soundtracks

The seven user-selected URLs in `VN_SOUNDTRACK_REFERENCES` are now playable through
an isolated YouTube iframe/postMessage transport, using the same command technique
as the music collection. No music-section files, shared tape singleton, collection
queue, volume settings, or controls are changed. No audio is extracted/downloaded.

| Title | User-provided YouTube selection |
| --- | --- |
| AIR | https://youtu.be/X9diLclWJVg |
| Kanon | https://youtu.be/HrD-Ue318v0 |
| Little Busters! | https://youtu.be/UppbLQI562s |
| CLANNAD | https://youtu.be/uSp52w0y3Xg |
| Hourglass of Summer | https://youtu.be/OBmgdSLI0JY |
| Higurashi | https://youtu.be/xtVg3QlNZuE |
| Corpse Party | https://youtu.be/XOzJ56yihVQ |

Opening a mapped title creates a VN-only offscreen host. Playback starts at volume
zero. Once playback is confirmed, the OST waits for the site's music to fade down,
then fades to 35% over **5,000 ms**. The outgoing track fades to zero over **5,000 ms**
and is then stopped/destroyed. GO, Home, Similar selection and Watch2Gether await
the outgoing fade before navigating; browser-driven unmounts retain the host until
the fade completes. Tracks without an assigned source remain silent. Direct audio
sources are still supported.

VN iframe messages are validated by exact origin and source, then consumed in the
capture phase so the collection's legacy global YouTube listener cannot mistake
VN playback/ending for a collection event. Other frames' messages are untouched.

Autoplay may require a subsequent interaction; blocked playback releases the
background-music hold. Embedding refusals also release it. Actual video embedding,
regional availability, and device support for programmatic volume have not been
verified. Some mobile devices can ignore YouTube volume commands; tests use mocked
player messages and cannot guarantee physical-device fades. No visible player is
added to the title-page layout.


## Automatic playback and startup latency

The soundtrack toggle has been removed; mapped titles always request their OST
unless the walkthrough player is open. A single silent iframe is prepared for the
highlighted title (and on pointer-down), then adopted by the title hook without a
reload. It expires after 30 seconds if unused and is disposed when the gallery
unmounts. Preparation itself does not call play or hold the main music.

The title/audio hook now mounts during the 700ms cover transition, with the title
hidden and decorative animations paused until reveal. Time spent waiting for
confirmed playback counts toward the 450ms main-music handoff, instead of always
adding another 450ms afterward. Both actual volume ramps remain 5,000ms. Network,
YouTube buffering and browser autoplay policy can still delay audible playback.

## GO handoff

Clicking GO fades the outgoing OST over **2,500 ms** before starting the
walkthrough. Fade-in and all other outgoing fades remain **5,000 ms**.
The background-music hold stays active until the outgoing fade finishes.
