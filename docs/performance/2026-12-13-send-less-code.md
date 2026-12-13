# Send less code (Phase 8, step 2)

Follows the [speed baseline](2026-12-13-speed-baseline.md): every ministry page downloaded and ran 520 kB of JavaScript (brotli) before
anything else, 2 MB once unpacked, and the whole English translation file reached the browser twice, once inside that JavaScript and once
inside every full page's HTML. This change sends the translations once, only the parts each screen uses, and loads heavy parts only on a
page or in a window that draws them. Nothing changes on screen: every split part still renders on the server.

Raw table: [bundle report after this change](2026-12-13/bundle-report-send-less-code.md) (before: [baseline](2026-12-13/bundle-report.md),
re-measured on `709e9b3` with the same script). Method: `npm run perf:bundles`, a webpack production build (the bundler staging ships).

## What changed

1. **The translation file is no longer in the browser's JavaScript.** Client code imported `src/i18n/messages.ts`, which carries the whole
   catalogue (435 kB unpacked in the shared shell). Browser code now reads `src/i18n/errors.ts`, which uses only the `Errors` and
   `NewsletterEmail` namespaces; webpack keeps just those two (18 kB, JSON tree shaking). The request helpers (`useRequest`, `request`), the
   upload control, the sign-in page and the shared validation (`contact-input`, `crm-input`, `files`, `theme`, the email renderer used by the
   newsletter preview) give the same English text as before. Server code keeps `src/i18n/messages.ts` and the whole catalogue.
2. **Each part of the app hands the browser only the messages it uses.** The root layout used to pass the whole catalogue (434 kB as JSON) to
   `NextIntlClientProvider` on every full load. Now it passes the paths the shell's client components read (53 kB), and each scope folder
   (each section under `/workspaces/[tenantId]/`, and each top-level route such as `/communities` or `/sign-in`) has a layout that adds its
   own (`src/i18n/scoped-messages.tsx`, merged in the browser by `src/i18n/messages-scope.tsx`). Server components keep the whole catalogue.
   - `scripts/i18n/client-messages.ts` finds the paths: it walks the import graph from each scope's route files, treats everything from the
     first `"use client"` module on as browser code (type-only imports and server actions excluded, `import()` included), and counts every
     string literal that starts with a catalogue path (`useTranslations("Crm")`, `namespace="LinkInBio.banner"`, literal types of a
     `namespace` prop). It writes `src/i18n/client-namespaces.generated.ts` and the scope layouts. Counting too much only sends a little more;
     to avoid counting too little it refuses what it cannot read in browser code: `useTranslations()` without a namespace, a namespace from a
     variable (outside two components whose allowed namespaces are literal types), `useMessages()`, `createTranslator()`, and imports of the
     whole catalogue.
   - `tests/unit/client-messages.test.ts` fails when the map or a layout is out of date (run `npx tsx scripts/i18n/client-messages.ts`).
   - The browser suite now fails any spec in which next-intl logs `MISSING_MESSAGE` (`tests/e2e/helpers/test.ts`), across all pages it visits.
3. **Heavy parts load where they are drawn.**
   - Chart cards (recharts with its d3, redux and decimal parts, about 400 kB unpacked) come from `src/components/charts/lazy-charts.tsx` as
     their own chunk. They were in the first load of 29 ministry pages (Home, Pipelines, every campaign page, Link in bio, the ledger, the
     newsletter and social dashboards); now a page downloads them only when it draws one, and Next preloads that chunk for charts rendered on
     the server.
   - Every split part passes `loading: () => null`, which gives it its own Suspense boundary: without it, next/dynamic with server rendering
     adds none, and a part mounting in the browser before its chunk arrived held up the update around it (the newsletter's "Pick a time"
     radio did not change until the picker's code came).
   - The rich-text editor (tiptap and ProseMirror, about 400 kB unpacked) splits off the forum's post window, newsletter text blocks and course
     lessons (`src/components/rich-text/lazy-rich-text-editor.tsx`); it was in the first load of 10 pages, now 4 (the pages that are an editor:
     a doc, a blog post, a product's sales page). The date picker (react-day-picker and date-fns) splits off the three forms that show it only in
     a popover opened by a click (consent, a gift's date, a calendar event; `src/components/lazy-calendar.tsx`). Pickers drawn inline as soon as
     a step or sheet shows (newsletter scheduling, the ledger filters, the phone schedule sheet) keep loading with the page, so they never
     appear a moment after the rest. Both are fetched when the page is idle (`useIdlePreload`), so opening the
     window does not wait for the download.
   - The ministry shell no longer carries the Settings pop-up's sections (profile, members, church network, appearance, connections; drawn from
     the first opening, fetched when idle) or the phone bell's animated dot (motion, about 120 kB unpacked; `notifications-bell.tsx`).
   - `next.config.ts` sets `optimizePackageImports: ["radix-ui"]`: kit components import primitives from the all-in-one `radix-ui` package, and
     webpack kept every primitive it re-exports (navigation menu, toast, one-time password field, menubar and more, about 99 kB unpacked) on
     101 pages. Each import now resolves to the one `@radix-ui/react-*` package it names. Kit component files are unchanged.

## Before and after: JavaScript a page needs before it runs (first load)

| Page | Before (brotli) | After (brotli) | Change | Before → after (unpacked) |
|---|---|---|---|---|
| `…/home` | 655.2 kB | 354.2 kB | −46% | 2586.7 → 1365.4 kB |
| `…/crm/people` | 571.1 kB | 375.2 kB | −34% | 2251.2 → 1450.1 kB |
| `…/crm/pipelines` | 671.1 kB | 382.2 kB | −43% | 2647.7 → 1462.5 kB |
| `…/campaigns` | 548.0 kB | 347.7 kB | −37% | 2159.4 → 1343.0 kB |
| `…/campaigns/new` | 553.6 kB | 353.3 kB | −36% | 2176.3 → 1359.9 kB |
| `…/campaigns/drafts/[draftId]` (campaign wizard) | 587.0 kB | 395.1 kB | −33% | 2302.4 → 1517.5 kB |
| `…/campaigns/[campaignId]` | 667.0 kB | 369.1 kB | −45% | 2633.6 → 1420.9 kB |
| `…/communities` | 532.7 kB | 361.7 kB | −32% | 2092.5 → 1397.2 kB |
| `…/courses` | 538.8 kB | 368.4 kB | −32% | 2105.2 → 1410.2 kB |
| `…/social/planner` | 574.2 kB | 408.5 kB | −29% | 2234.2 → 1549.6 kB |
| `…/social/inbox` | 558.7 kB | 383.2 kB | −31% | 2198.0 → 1479.1 kB |
| `…/social/analytics` | 660.9 kB | 370.4 kB | −44% | 2589.5 → 1417.7 kB |
| `…/newsletter` | 516.7 kB | 340.6 kB | −34% | 2033.4 → 1316.2 kB |
| `…/newsletter/campaigns/[campaignId]` | 734.5 kB | 452.3 kB | −38% | 2812.8 → 1724.4 kB |
| `…/calendar` | 583.8 kB | 395.7 kB | −32% | 2277.0 → 1513.0 kB |
| `…/events` | 539.7 kB | 362.9 kB | −33% | 2116.5 → 1396.6 kB |
| `…/settings` | 529.9 kB | 356.0 kB | −33% | 2078.6 → 1369.8 kB |
| `…/docs` | 558.6 kB | 389.1 kB | −30% | 2184.0 → 1495.7 kB |
| `…/docs/[docId]` | 839.5 kB | 667.1 kB | −21% | 3255.9 → 2549.2 kB |
| `…/link-in-bio` | 717.8 kB | 453.7 kB | −37% | 2796.9 → 1716.3 kB |
| `…/giving/ledger` | 682.4 kB | 405.1 kB | −41% | 2682.4 → 1558.0 kB |
| `…/discover/communities/[slug]/[[...path]]` | 837.9 kB | 569.8 kB | −32% | 3230.7 → 2151.8 kB |
| `/communities/[slug]/(member)/forum` | 594.7 kB | 369.4 kB | −38% | 2291.2 → 1373.3 kB |
| `/workspaces` | 514.1 kB | 337.4 kB | −34% | 2026.7 → 1308.5 kB |
| `/sign-in` | 315.4 kB | 220.5 kB | −30% | 1285.1 → 865.4 kB |

- **Ministry shell** (what every ministry page shares): 516.7 → **340.1 kB** brotli (−34%), 2033 → 1315 kB unpacked.
- **Median ministry page**: 571.1 → **376.5 kB** brotli (−34%), 2229 → 1454 kB unpacked. Heaviest: 839.5 → 667.1 kB (a doc, which is an editor).
- Across all 195 routes the first loads add up to 97.1 MB → 65.2 MB brotli (−33%); the raw report lists every route.

## Before and after: translations inside the HTML and the page data

Computed from the generated map (minified JSON, as the page data carries it; the HTML escapes it, so the real bytes are a little higher):

| Section | Full load before | Full load after | Entering the section, before | Entering the section, after |
|---|---|---|---|---|
| Home | 434.4 kB (126.1 gzip) | 57.3 kB (18.1 gzip) | 0 | 4.1 kB (1.7 gzip) |
| CRM | 434.4 kB (126.1 gzip) | 109.9 kB (33.4 gzip) | 0 | 56.7 kB (17.7 gzip) |
| Campaigns | 434.4 kB (126.1 gzip) | 114.6 kB (34.4 gzip) | 0 | 61.4 kB (18.5 gzip) |
| Communities | 434.4 kB (126.1 gzip) | 125.0 kB (36.0 gzip) | 0 | 71.8 kB (20.0 gzip) |
| Social | 434.4 kB (126.1 gzip) | 133.4 kB (40.7 gzip) | 0 | 80.3 kB (24.6 gzip) |
| Newsletter | 434.4 kB (126.1 gzip) | 106.5 kB (32.2 gzip) | 0 | 53.3 kB (16.4 gzip) |
| Calendar | 434.4 kB (126.1 gzip) | 67.3 kB (20.7 gzip) | 0 | 14.1 kB (4.5 gzip) |
| Events | 434.4 kB (126.1 gzip) | 69.8 kB (20.3 gzip) | 0 | 16.6 kB (4.0 gzip) |
| Settings | 434.4 kB (126.1 gzip) | 53.2 kB (16.8 gzip) | 0 | 0 |
| Sign in | 434.4 kB (126.1 gzip) | 53.9 kB (17.0 gzip) | 0 | 0.7 kB (0.4 gzip) |

The trade-off: before, a full load carried every message and a section change carried none. Now a full load carries 69 to 88% less, and
moving into another section carries that section's messages (0 to 25 kB gzip), again each time the section is entered; moving between pages of
the same section carries none (the section layout stays). A later step could cache sections the browser already has, if staging shows the
section change payload matters.

## What is left

- The campaign wizard's own code is small (`campaign-wizard` 7 kB, its steps under 8 kB each, unpacked); its extra weight was the unused Radix
  primitives, now gone. Opening Create campaign still takes three server trips in a row (baseline finding 5); that is server work, not code
  size, and stays for a later step.
- In the shell: zod (97 kB unpacked) for the shell's forms, the theme registry (74 kB; the shell's theme menu reads every theme's name from it),
  and the app shell itself (59 kB). Pages that are an editor (a doc, a blog post, a product) still load the editor with the page, as they show it.
- Cloudflare allows six outgoing connections per Worker request (flagged on PR 575; the request already uses up to three database connections).
  Nothing here adds an outside call: the split chunks and the idle preloads are static files the browser fetches, not Worker work.
