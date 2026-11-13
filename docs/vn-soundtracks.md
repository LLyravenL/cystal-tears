# Invisible title-page audio

The visible YouTube soundtrack players and six video mappings have been removed.
No YouTube audio is extracted or hidden in an iframe.

`useNovelAudio` supports optional `soundtrackUrl` direct audio sources. Opening a
configured novel starts playback at zero volume, holds Crystal Tears' background
music, and fades the track up after the site music fades down. Home, GO, Similar
selection and Watch2Gether await a fade-out before navigation. Unmounts fade out
as well. A media error releases the music hold. Autoplay rejection leaves site
music alone and retries on the next interaction. The walkthrough keeps its own
independent hold.

## Source investigation

Searches for the six home novels did not establish usable direct streams with
permission for this site's background playback. **All six remain unassigned and
therefore silent; soundtrack playback is not complete.** No unrelated medley is
substituted. The existing bundled Key anime medley is not an individual game's OST
and its presence alone does not establish permission, so it is not used here.

Candidate results were downloads/reuploads rather than confirmed permitted sources:
- https://archive.org/details/ClannadOriginalSountrackCD1
- https://archive.org/details/keyclassic-ksla-0090
- https://downloads.khinsider.com/game-soundtracks/album/higurashi-no-naku-koro-ni-kai-original-soundtrack
- https://www.reddit.com/r/Higurashinonakakoroni/comments/qbioga/can_i_download_the_original_higurashi_ost/

These search results are not proof that no suitable source exists. No candidate
was imported, hotlinked, or treated as licensed. To enable a title, assign a
permitted direct audio URL and record its provenance/permission here.
