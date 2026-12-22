# Bible text and search

The free app server exposes published translations to anonymous and signed-in readers. The version list is grouped by language and includes licence information and attribution. Books include available chapter numbers. The chapter response includes the adjacent chapter references, even across books. Verse ranges are inclusive and can span books. All formatted content is plain text, with headings and UTF-16 italic ranges carried separately.

Search runs in PostgreSQL for a single translation and orders results by reading order. English translations use the PostgreSQL English stemmer. Search returns a plain-text snippet and a cursor for the next page. The 500-verse range cap and search pagination bound the public responses.

Migration `0241_bible_text` forces RLS on the five Bible text tables. The migration owner imports reviewed translations in a transaction scoped to the selected language and version. The app role can read published text, without a ministry role or session. Edition text and metadata carry no account identifiers and do not enter the account export or erasure. The public endpoints are recorded in the launch-gate route inventory and covered in the Bible integration suite.

The source review, attribution and import contract are documented in [Bible translations](../decisions/bible-translations.md). Tests use an invented fixture; the King James Version is committed under `data/bible/` for non-production databases.
