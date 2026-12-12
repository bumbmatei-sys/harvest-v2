# Bible reader screens (free personal app)

Founder decisions of 12 Dec 2026: Bible in the free app only; BSB, WEB and KJV in English; no audio; basic word search; the reader full screen, not in a card. Kit items approved 12 Dec 2026 ("Bible reader, approved 12 Dec with founder changes"; `kitApprovals` and `kitProvenance` in `src/lib/ui-provenance.ts`, `docs/ui-sources.md`).

## Built

- `/bible`: the reader. Version, chapter and optional verse in the address (`?v=KJV&ref=JHN.1&verse=5`); without them the last position, else John 1. Large chapter number, italic section headings, superscript verse numbers, KJV added words in italics. Search, More (Fonts & settings, Saved verses) and the translation pill top right; the chapter pill with previous and next above the free app's tabs; a sideways swipe changes chapter; continuous scrolling adds the next chapter at the end. Reading is open to visitors; saving needs sign-in.
- Fonts & settings sheet: text size down and up, line spacing, font (Geist Serif, Literata, Inter; all OFL), continuous scrolling, reading themes (App, White, Cream, Grey, Sepia, Dark, Navy, Black), All settings.
- Verse actions: highlight (five theme accent colours), bookmark, reflection, copy, share link.
- `/bible/books`: books (search, typed reference) then the chapter grid. `/bible/versions` and `/bible/versions/languages` (Suggested and All). `/bible/search`: word search with marked snippets, a typed reference opens it.
- `/account/bible/saved` (Bible > Bookmarks): search, All / Bookmarks / Highlights / Reflections, rows open the verse.
- Reader top row (founder, 12 Dec 2026): compact Read, Plans and Saved pills at the top left (32px pills in 44px links); scrolling down hides the top row and the tab bar and slides the chapter pill down to the bottom edge, scrolling up brings them back (`src/lib/bible/use-immersive.ts`; reduced motion drops the slide). TODO: switch to the shared phone-shell hide-on-scroll hook (branch claude/hide-nav-on-scroll) when it merges; the dock rule in globals.css is then removed.
- Navigation: the Bible tab opens the reader; Read and Bookmarks pills open the new pages; Plans stays Coming soon.

## Data adapter (pending the server)

The screens only use `BibleClient` (`src/lib/bible/types.ts`); `src/lib/bible/client.ts` returns the fixture (`fixture-client.ts`): a few KJV verses (John 1:1-14, Psalm 23) for tests and demos, and personal data in the browser's local storage under one key per person (`src/lib/bible/device-store.ts`): opening the Bible deletes other people's keys, sign-in deletes them too and sign-out deletes them all, so a shared device never shows one person's saved verses to the next. When the server's Bible routes merge, only the adapter changes. The pages are off in production (`bibleScreensEnabled`, like the free catalogue).

## Evidence

- Unit: `tests/unit/bible-reader.test.ts` (references, settings, themes, fixture adapter, chapter layout), `tests/unit/free-phone-navigation.test.ts`.
- Browser: `tests/e2e/bible-reader-phone.spec.ts` (390 and 360 light and dark, reading themes, axe, 44px targets, no sideways scroll, desktop 1440).
