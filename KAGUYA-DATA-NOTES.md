# Kaguya data-source assessment

Reviewed the public Kaguya source on 2026-11-13. This is a feasibility assessment, not a live integration or legal opinion. No dump, user data, images, or Kaguya application code has been imported.

## Findings

- Kaguya documents a public PostgreSQL COPY/TSV database export, with an `import.sql` schema loader.
- Its router exposes `/dumps` and `/dumps.json` for the download page and published-archive listing. The reviewed router does not document a general-purpose external VN JSON API; VN pages are Phoenix LiveView pages, not stable API contracts.
- The export includes catalogue metadata, tags, image references, screenshots, VN relations, and community `vn_similarities` scores. This is not necessarily the complete personalized recommendation model used by the site.
- `visual_novels.vndb_id` provides a cross-reference to VNDB. Kaguya's internal IDs and slugs must not be treated as VNDB IDs.
- The export README states ODbL for the database and DbCL for individual database contents, with VNDB attribution. Source code has a separate AGPL-3.0 licence. Review the applicable attribution/share-alike/source-offer obligations before importing or copying anything; image copyrights need separate consideration.
- The dump page source describes weekly publication. Live archive availability, sizes, and current deployed API behavior were not verified here.

## Recommended approach if adopted later

1. Use the published archive listing, not HTML scraping or undocumented LiveView calls.
2. Import only the catalogue, moderation fields, cross-reference IDs and similarity tables needed for the app. Do not import public user/profile tables just to recommend titles.
3. Store imported datasets outside Git in a persistent database, with bounded downloads, schema validation and an atomic refresh process.
4. Map entries by `vndb_id`, retaining source identifiers and provenance separately.
5. Preserve strict adult/nudity and image filtering; inspect Kaguya's `has_ero`, `is_image_nsfw`, `is_image_suggestive`, screenshot `is_nsfw` and related fields without assuming missing flags mean safe.
6. Keep source attribution and notices, handle the applicable database licence requirements, and sync deletions/hidden records regularly.
7. Evaluate recommendation quality with the same Beloved profiles before replacing the current VNDB-only system.

## Sources

- Repository and application licence: https://github.com/KaguyaHQ/kaguya
- Export format, contents and licensing: https://github.com/KaguyaHQ/kaguya/blob/main/priv/dump/README.txt
- Public routes: https://github.com/KaguyaHQ/kaguya/blob/main/lib/kaguya_web/router.ex
- Archive listing: https://github.com/KaguyaHQ/kaguya/blob/main/lib/kaguya_web/controllers/dumps_controller.ex
- Export schema and moderation/cross-reference fields: https://github.com/KaguyaHQ/kaguya/blob/main/lib/kaguya/public_dump/tables.ex
- Publication information: https://github.com/KaguyaHQ/kaguya/blob/main/lib/kaguya_web/live/dumps_live/index.ex
