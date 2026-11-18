# Episode metadata and artwork attribution

AniList supplies catalogue data, promotional art, characters and available streaming-episode thumbnails. Links to AniList are shown in the app.

TVmaze's public API supplies additional episode metadata/images when an animated show's normalized title and premiere year match AniList. The implementation does not assume that the first fuzzy search result is correct. It ignores other seasons, rejects out-of-range/duplicate episode images and retains existing AniList thumbnails. Dates, numbering and upstream metadata can still vary; ambiguous matches deliberately remain placeholders.

TVmaze API data use is under **Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)**:
- API and licensing: https://www.tvmaze.com/api#licensing
- License: https://creativecommons.org/licenses/by-sa/4.0/

TVmaze-derived metadata is attributed via source links in the episode panel and title gallery. Any redistribution/adaptation of TVmaze-derived metadata must retain attribution and comply with ShareAlike. The app normalizes episode-number fields, filters results and combines metadata with separately attributed sources. These licensing notes are not a claim to ownership of underlying anime or a grant of video-streaming rights; artwork remains subject to its respective rights holders.

No anime stills are generated, extracted from videos or replaced by repeated series covers. Numbered placeholders explicitly mean no usable episode-specific image is available. Generated Aero background art is separate from anime/episode artwork.

## Featured spotlight wordmarks and keepsakes

The Home spotlight can show a series' own logo and one small keepsake instead of a typed title. Each keepsake is shown bare — no case, frame or caption — and carries no text of its own. They are drawn after the shows' own props and are not frames or official merchandise.

- The wordmarks (`public/featured/logos/`) are the published title logos for Air, K-ON!, Azumanga Daioh, With You and the Rain and WataMote, used to identify those series on this small fan project. They remain the property of their rights holders and are not offered for reuse here.
- The keepsake objects (`public/featured/keepsakes/`) are original illustrations made for this project: a small cherry-sunburst electric guitar, a plush brontosaurus toy, the yellow Chiyo-chichi cat-spirit, a clear vinyl umbrella and a pair of violet wired headphones. They are not frames from the shows.
- If a logo or keepsake cannot load, the slide falls back to the typed title, so nothing about the page depends on these files.
