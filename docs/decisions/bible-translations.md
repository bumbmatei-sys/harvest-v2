# Bible translations

The 12 December 2026 founder decision names three English translations and limits Harvest to translations with a recorded licence check. The release entries below identify the source and licence to check before importing a full edition. The King James Version is committed under `data/bible/` (see below); no edition is approved for global publication yet. Test fixtures contain invented text.

| Code | Source | Licence and attribution | Publication review |
| --- | --- | --- | --- |
| BSB | [Berean Standard Bible publisher downloads](https://berean.bible/downloads.htm) | Public domain per the [publisher's terms](https://berean.bible/terms.htm). Record the edition's attribution as supplied. | Pending the exact edition and digest. |
| WEB | [World English Bible, Protestant edition](https://ebible.org/engwebp/) | Public domain per the [World English Bible publisher](https://worldenglish.bible/). Identify the edition as the World English Bible and preserve the publisher's name for unchanged text. | Pending the exact edition and digest. |
| KJV | [King James Version at eBible.org](https://ebible.org/eng-kjv/) | Public domain outside the United Kingdom. UK Crown rights apply in the UK. Review the [rights and permissions information](https://www.cambridge.org/bibles/about/rights-and-permissions) for the edition and record any required attribution. | Global publication pending until the review clears the UK rights. Approved by the founder on 22 December 2026 for development, CI, preview and staging only. |

## King James Version (committed edition)

- Source: <https://ebible.org/Scriptures/eng-kjv2006_usfm.zip> (zip SHA-256 `78f16ccdd16a03866285e103a0bb147480efaab6466d345e6de26a6cf0486d92`), source files dated 15 November 2026, downloaded 22 December 2026. The edition describes itself as the standardized text of 1769, protocanon only, public domain.
- Chosen over `eng-kjv_usfm.zip`, which adds the Apocrypha and front matter; `eng-kjv2006` holds exactly the 66 books (1,189 chapters, 31,102 verses).
- Conversion: `npx tsx scripts/bible/convert-usfm.ts <unzipped-folder> data/bible/kjv.json.gz`. Added words become italics; psalm titles and the Psalm 119 letters become headings. Footnotes, Strong's numbers, paragraph marks and the closing notes printed after some letters are left out.
- Manifest and attribution: `data/bible/kjv.manifest.json` (digest of the uncompressed text).
- Load into a development, preview or staging database, never production.

### Loading a preview or staging database

`--publish-preview` fails closed. `HARVEST_ENV` must be `test`, `local`, `preview` or `staging`; nothing in `NODE_ENV`, `VERCEL_ENV` or `VERCEL_TARGET_ENV` may say `production`; and the database must be on this machine or be the address recorded for that environment in `docs/setup/neon-project.json` (pooled or direct). The check uses the host the database driver will connect to, and the address may carry no option but `sslmode` and `channel_binding`.

```sh
HARVEST_ENV=staging DATABASE_URL_UNPOOLED='<migration-owner connection>' npx tsx scripts/import-bible.ts data/bible/kjv.manifest.json data/bible/kjv.json.gz --publish-preview
```

- Needs migration `0241_bible_text` (tables `bible_languages`, `bible_versions`, `bible_books`, `bible_chapters`, `bible_verses`). No new migration.
- Takes about 5 seconds against a local database; expect up to a few minutes over a network. It is one transaction, so an interrupted run leaves nothing behind, and running it again changes nothing.
- Adds about 20 MB, search indexes included.
- Check, as the migration owner (row-level security needs the two settings); expect `66 | 1189 | 31102 | published`:

```sql
BEGIN;
SELECT set_config('app.bible_import_version', 'KJV', true), set_config('app.bible_import_language', 'en', true);
SELECT (SELECT count(*) FROM bible_books WHERE version_code = 'KJV') AS books, (SELECT count(*) FROM bible_chapters WHERE version_code = 'KJV') AS chapters,
  (SELECT count(*) FROM bible_verses WHERE version_code = 'KJV') AS verses, (SELECT status FROM bible_versions WHERE code = 'KJV') AS status;
ROLLBACK;
```

- Undo, as the migration owner (the `en` language row stays; it shows nothing on its own):

```sql
BEGIN;
SELECT set_config('app.bible_import_version', 'KJV', true), set_config('app.bible_import_language', 'en', true);
DELETE FROM bible_verses WHERE version_code = 'KJV';
DELETE FROM bible_chapters WHERE version_code = 'KJV';
DELETE FROM bible_books WHERE version_code = 'KJV';
DELETE FROM bible_versions WHERE code = 'KJV';
COMMIT;
```

### Gate before production

- A preview publication looks the same as a global one in the database (`status = 'published'`). Before production is ever created from a copy of staging, check that row and remove it unless global publication is approved.
- The edition's attribution must be shown on a Bible screen.
- A later global approval must also update the stored review note (`bible_versions.license_review`).

## Import from a local file

1. Record the exact source edition, release URL, applicable rights, attribution and licence review here. Preserve the locally obtained source. Normalize it to a UTF-8 JSON bundle of `{books: [{code, name, chapters: [{number, verses: [{number, text, headings?, italics?}]}]}]}`. Give the books in reading order. Chapters and verses use their original ascending numbers, including any gaps in versification. Section headings are strings attached before a verse. Each italic span is a zero-based, end-exclusive UTF-16 `{start, end}` offset into the plain verse text.
2. Create a local JSON manifest with `code`, `name`, `language: {code, name}`, `licenseName`, `licenseUrl`, `attributionText`, `sourceUrl`, `sourceEdition`, `sourceSha256`, and `licenseReview: {reference, globalPublicationApproved}`. Put the review record and date in `reference`. Use the lowercase SHA-256 hex digest of the normalized local file for `sourceSha256`. Set `globalPublicationApproved` only when the review covers public serving by Harvest.
3. With `DATABASE_URL_UNPOOLED` set to the migration-owner connection, run:

   ```sh
   npx tsx scripts/import-bible.ts /path/to/manifest.json /path/to/translation.json
   ```

   Add `--publish` to make the imported edition publicly readable after global publication approval, or `--publish-preview` for a non-production database when the manifest records `previewPublicationApproved`. The source file may be gzipped; the digest is of its text. The importer validates the digest before writing and applies the entire edition in one transaction. Repeating the command with the same version code and source is safe. Use a new version code for a different source edition so references to an existing edition stay stable.

The importer reads the manifest and translation locally. Harvest serves the stored text from PostgreSQL.
