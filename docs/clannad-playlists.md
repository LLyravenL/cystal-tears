# CLANNAD walkthrough scope

Checked the supplied YouTube playlist titles and route/ending entries, including
both Fuko ending lists, the Tomoyo boundary and the end of Nagisa's list.
These are **18 supplied route playlists**, not a claim to include the whole VN.

| Choice | Playlist ID | Original-game entries |
|---|---|---:|
| Baseball | PL7xO0C2OoVxsQ7VjJirfmsAWBXkYfwoNh | 28 |
| Misae | PL7xO0C2OoVxv1ALE8Mt-vsNZIX_IgHlPN | 16 |
| Fuko Ending 1 | PL7xO0C2OoVxslm0AvfaLVG-x-OFBsL-0d | 46 |
| Fuko Ending 2 | PL7xO0C2OoVxsO-4G7wcJPSSJ6gRbNIOVt | 46 |
| Koumura | PL7xO0C2OoVxuOkct0dvK_AQtb4uaa24CT | 30 |
| Tomoyo | PL7xO0C2OoVxtHalfFp9HaO9MWUM370KjL | **34 only** |
| Yukine | PL7xO0C2OoVxtlQyX2m5Rj0XGofnAf1nPI | 24 |
| Kotomi | PL7xO0C2OoVxumtFaNPIogkUN0s3moKbWC | 38 |
| Kyou | PL7xO0C2OoVxuhfl_zJD5Jx1NrqybdCBOs | 37 |
| Ryou | PL7xO0C2OoVxvRZYtZg3VanQuQI4x83lF9 | 25 |
| Kappei | PL7xO0C2OoVxsE2SqXZB-7dYtlz7b1Mezp | 22 |
| Mei | PL7xO0C2OoVxva6D5Pc91dV_58ImT8ceGM | 33 |
| Nagisa | PL7xO0C2OoVxslxdIUC6RoFsOQBGyrY7MT | 47 |
| After Story 1 | PL7xO0C2OoVxuY5ktx9FR3QWN9-8Q9qdLs | 42 |
| After Story 2 | PL7xO0C2OoVxvLie_9GnFQLFISY-nUoTt- | 14 |
| After Story 3 | PL7xO0C2OoVxuoZf_jpx0wsxpQkCF_mzjY | 31 |
| Sunohara | PL7xO0C2OoVxtQcKGBoqRjnJ7qG-dukMG2 | 21 |
| Jet Saito | PL7xO0C2OoVxt9HhNnoD99cJvObZOYs0s8 | 19 |

Each source URL is `https://www.youtube.com/playlist?list=<playlist ID>`.

## Mixed Tomoyo playlist: explicit exclusion

The source reports 77 entries, with one unavailable video hidden. Entries 1–34
are the intro and CLANNAD Tomoyo route (route parts 1–33). Entry 34 is
`g5wkOkIvLRw`, **Clannad Pt. 152 (Tomoyo Route Pt. 33)**.
Entry 35 is `HlriG5HmKsA`, **Tomoyo After ~It's a Wonderful Life~: Pt. 1**.
The latter belongs to a separate VN and is not included.

The frontend bundles the 34-entry original-game prefix with inspected durations.
It never sends the mixed playlist ID to YouTube: single-video embeds prevent
playlist controls or autoplay from advancing into Tomoyo After.

## Fuko and After Story

Fuko lists share the intro and route parts 1–43. Their last two videos are
**Fuko Ending 1** (Clannad Pt. 87–88) and **Fuko Ending 2** (Pt. 89–90),
not separate games. Keep neutral ending labels rather than guessing good/bad.
Nagisa ends at **Clannad Pt. 356 (Nagisa Route Pt. 46)**, not After Story.
After Story belongs to the original CLANNAD VN. All three subsequently supplied
After Story playlists are now included as separate choices. Each begins with the
same four-video After Story introduction (`ehfbRT6Ribw`, `t1VAfpROdqs`,
`4fLXKD6qbbs`, `FLWAh1V2yEw`), not the school-life intro. This shared introduction
is deduplicated by video ID in the collection runtime and completion tracking.
After Story 2 ends at `YN8uH-UFko0` (Pt. 407); After Story 3 ends at `P-zy4Nk4wqo`
(Pt. 432). Jet Saito ends at `I5a2c4E2nko` (Pt. 471, Final), and Sunohara ends
at `8q5NCoGiWvk` (Pt. 453). Source numbering has gaps/repeated part numbers;
list order and video IDs, not arithmetic on titles, determine episode identity.
These counts describe supplied playlists, not an assertion that no upload is missing.
Background reference:
https://gaming.stackexchange.com/questions/322247/what-is-the-minimum-number-and-order-of-routes-to-take-to-get-the-true-ending

## Metadata, failure behaviour and runtime

The allowlisted server endpoint loads each remaining playlist from YouTube's
public metadata, with public metadata mirror fallback. Only complete expected
counts, unique valid video IDs, valid durations, and CLANNAD episode titles are
accepted. Metadata is cached server-side for six hours and client-side for a day.
A failed list leaves route selection and official playlist playback usable,
shows a retry control in Episodes, and disables misleading per-video tools until
metadata identifies the current video. Tomoyo works from its audited bundle.

The title's approximation is calculated only after all supplied route lists have
loaded, deduplicating shared video IDs. It is labelled *Supplied routes* and
excludes Tomoyo After. No whole-game numeric total is invented when upstream
metadata is unavailable. Tests use synthetic fixtures, not a verified live total.
Deploy both server and frontend for the new endpoint.
