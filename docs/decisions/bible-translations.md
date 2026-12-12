# Bible translations

The 12 December 2026 founder decision names three English translations and limits Harvest to translations with a recorded licence check. The release entries below identify the source and licence to check before importing a full edition. No exact source artifact or digest has been reviewed for publication in this PR. Repository fixtures contain invented text.

| Code | Source | Licence and attribution | Publication review |
| --- | --- | --- | --- |
| BSB | [Berean Standard Bible publisher downloads](https://berean.bible/downloads.htm) | Public domain per the [publisher's terms](https://berean.bible/terms.htm). Record the edition's attribution as supplied. | Pending the exact edition and digest. |
| WEB | [World English Bible, Protestant edition](https://ebible.org/engwebp/) | Public domain per the [World English Bible publisher](https://worldenglish.bible/). Identify the edition as the World English Bible and preserve the publisher's name for unchanged text. | Pending the exact edition and digest. |
| KJV | [King James Version at eBible.org](https://ebible.org/eng-kjv/) | Public domain outside the United Kingdom. UK Crown rights apply in the UK. Review the [rights and permissions information](https://www.cambridge.org/bibles/about/rights-and-permissions) for the edition and record any required attribution. | Keep publication pending until the review clears the UK rights for global access. |

## Import from a local file

1. Record the exact source edition, release URL, applicable rights, attribution and licence review here. Preserve the locally obtained source. Normalize it to a UTF-8 JSON bundle of `{books: [{code, name, chapters: [{number, verses: [{number, text, headings?, italics?}]}]}]}`. Give the books in reading order. Chapters and verses use their original ascending numbers, including any gaps in versification. Section headings are strings attached before a verse. Each italic span is a zero-based, end-exclusive UTF-16 `{start, end}` offset into the plain verse text.
2. Create a local JSON manifest with `code`, `name`, `language: {code, name}`, `licenseName`, `licenseUrl`, `attributionText`, `sourceUrl`, `sourceEdition`, `sourceSha256`, and `licenseReview: {reference, globalPublicationApproved}`. Put the review record and date in `reference`. Use the lowercase SHA-256 hex digest of the normalized local file for `sourceSha256`. Set `globalPublicationApproved` only when the review covers public serving by Harvest.
3. With `DATABASE_URL_UNPOOLED` set to the migration-owner connection, run:

   ```sh
   npx tsx scripts/import-bible.ts /path/to/manifest.json /path/to/translation.json
   ```

   Add `--publish` to make the imported edition publicly readable after global publication approval. The importer validates the digest before writing and applies the entire edition in one transaction. Repeating the command with the same version code and source is safe. Use a new version code for a different source edition so references to an existing edition stay stable.

The importer reads the manifest and translation locally. Harvest serves the stored text from PostgreSQL.
