# Episode metadata and artwork attribution

AniList supplies catalogue data, promotional art, characters and available streaming-episode thumbnails. Links to AniList are shown in the app.

TVmaze's public API supplies additional episode metadata/images when an animated show's normalized title and premiere year match AniList. The implementation does not assume that the first fuzzy search result is correct. It ignores other seasons, rejects out-of-range/duplicate episode images and retains existing AniList thumbnails. Dates, numbering and upstream metadata can still vary; ambiguous matches deliberately remain placeholders.

TVmaze API data use is under **Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)**:
- API and licensing: https://www.tvmaze.com/api#licensing
- License: https://creativecommons.org/licenses/by-sa/4.0/

TVmaze-derived metadata is attributed via source links in the episode panel and title gallery. Any redistribution/adaptation of TVmaze-derived metadata must retain attribution and comply with ShareAlike. The app normalizes episode-number fields, filters results and combines metadata with separately attributed sources. These licensing notes are not a claim to ownership of underlying anime or a grant of video-streaming rights; artwork remains subject to its respective rights holders.

No episode thumbnails are generated, extracted from videos or replaced by repeated series covers. Numbered placeholders explicitly mean no usable episode-specific image is available. Generated Aero background art is separate from anime/episode artwork.

## Featured spotlight wordmarks and keepsakes

The Home spotlight can show a series' own wordmark and one decorative keepsake. Each keepsake is shown without a case, frame or caption.

- The wordmarks (`public/featured/logos/`) are the published title logos for Air, K-ON!, Azumanga Daioh, With You and the Rain and WataMote, used to identify those series on this small fan project. They remain the property of their rights holders and are not offered for reuse here.
- Two of the keepsakes (`public/featured/keepsakes/`) are illustrations made for this project: the cherry-sunburst guitar and clear umbrella.
- **AIR sketch sheet** (`air-sketch-sheet.webp`) is the complete user-supplied image `hq720.jpg`, selected by the user for AIR. It was converted to WebP without cropping, background removal or redrawing. Its original publication and rights holder have not been independently verified. Rights remain with their respective holders; this attribution does not grant a reuse license.
- **Tomoko’s phone** (`tomoko-phone-anime.webp`) uses the original 2D artwork from a user-supplied WataMote ending-sequence screenshot (`Screenshot_20261118_215525_YouTube ReVanced.jpg`). Only the background outside the phone and its charm was masked away and transparent edges trimmed; the screen, phone and charm were not redrawn or generated. This is anime artwork, not a merchandise photograph. The original frame and underlying character/design rights remain with their respective rights holders; this attribution does not grant a reuse license.
- **Chiyo-chichi** (`chiyo-chichi-anime.webp`) is a cutout from [this still of Chiyo's father running](https://i.pinimg.com/originals/f8/cd/3c/f8cd3c07ee3f3e841918e01d9f350fd7.jpg) in the *Azumanga Daioh* anime. The background was masked and the transparent edges trimmed; the character was not redrawn. [Series credits](https://king-cr.jp/special/azuma/): © Kiyohiko Azuma / ASCII Media Works / Azumanga Daioh Production Committee. Rights in the character and the original frame remain with their respective holders; this attribution does not grant a reuse license.
- The heading retains the series title even without the decorative image, and a failed wordmark falls back to text.

## Visual novel title-page wordmarks

The six curated VN title pages use published series logos, not newly typeset imitations. The gallery, search results and screening-room headings remain text. Unknown titles and failed images retain a readable text heading.

- AIR reuses the series wordmark already documented above (`public/featured/logos/101.webp`).
- CLANNAD: [Wikimedia Commons, Clannad Logo.svg](https://commons.wikimedia.org/wiki/File:Clannad_Logo.svg).
- Kanon: [Wikimedia Commons, Kanon logo.svg](https://commons.wikimedia.org/wiki/File:Kanon_logo.svg).
- Hourglass of Summer / Natsuiro no Sunadokei: [published Japanese logo reproduced here](https://opinandoanime.wixsite.com/opinandoanime/natsuironosunadokei), retaining its blue artwork backdrop.
- Higurashi When They Cry: [logo reproduction](https://vectorseek.com/vector_logo/higurashi-when-they-cry-logo-vector/); the preview’s checkerboard background was removed and the outside trimmed.
- Corpse Party: [2010 English game logo at StrategyWiki](https://strategywiki.org/wiki/Corpse_Party:_BloodCovered_..._Repeated_Fear).

Local optimized copies are in `public/vn/logos/`. Logos and underlying designs remain the property of their respective rights holders; this attribution does not grant a reuse license.

## User-selected title banner

The Natsuiro no Sunadokei banner is loaded from the [image supplied by the user](https://files.catbox.moe/uhsqvs.png). Its original publication and rights holder have not been independently verified; rights remain with their respective holders and this note does not grant a reuse license.

## Sync editor fallback banner

`public/art/kitsu-default-cover.webp` is an optimized copy of Kitsu's [default cover image](https://github.com/hummingbird-me/kitsu-web/blob/df0f97cca3bc579002b50660922a81421ec6c3a1/public/images/default_cover.png), used by Kitsu when an anime has no cover. The image is resized by the browser and was converted from PNG to WebP without altering its composition. Kitsu's repository is distributed under the [Apache License 2.0](https://github.com/hummingbird-me/kitsu-web/blob/df0f97cca3bc579002b50660922a81421ec6c3a1/LICENSE); the origin and underlying rights of the artwork itself have not been independently verified. This note does not claim ownership or grant reuse rights to the underlying artwork.
