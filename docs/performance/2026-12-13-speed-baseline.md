# Speed baseline before any fix (Phase 8, step 1)

Measured 13 Dec 2026 on `main` at `1d274a4`, after the founder's 12 Dec staging test: the whole app feels laggy, opening any section takes
a few seconds, swiping the top section pills lags, and Create campaign takes seconds to open. This document only measures and names causes.
It changes nothing in the app. Raw tables: [bundle report](2026-12-13/bundle-report.md) and [server work per section change](2026-12-13/navigation.md).

## How it was measured (repeatable)

| What | Command | Where the numbers come from |
|---|---|---|
| Browser JavaScript per route | `npm run perf:bundles` | A webpack production build (the bundler staging ships) with webpack-bundle-analyzer on for the browser bundle only (`HARVEST_ANALYZE=json`). The script reads each page's client reference manifest and measures the built files raw, gzip and brotli. |
| Server work per section change | `npm run perf:navigation` (after a build) | `next start` on that build against a local, migrated Postgres with the demo ministry; a loopback-only probe (`tests/perf/pg-timeline.mjs`) counts every database query each request makes. Local only; it never touches staging. Set `TEST_DATABASE_URL` to a local `harvest_test*` admin URL when the embedded Postgres cannot run (for example as root). |
| Real users, from now on | `HARVEST_WEB_VITALS=enabled` | The new reporter (see "Web Vitals" below). |

## What could not be measured here

- **Anything on staging itself.** This machine's network blocks `staging.theharvestos.com`, so there is no staging time to first byte, no
  Hyperdrive or Neon time per query, and no Worker cold-start time. Every server number below is from a local database, so it shows how much work
  a request does, not how long the network adds. Turning on the Web Vitals reporter on staging is the way to get those (TTFB and NAV per route).
- **Phone frame rates and real tap-to-paint times.** Swipe smoothness and how long JavaScript takes to run on Matei's phones need the phones (or
  the reporter's INP and NAV numbers from them). No browser runs on this machine.
- **The Cloudflare Worker's size and cold start.** Not rebuilt here (it needs the separate OpenNext toolchain). The earlier staging work in
  the repo is the best evidence so far, below.

## Earlier staging numbers already in the repo

From `docs/setup/cloudflare-staging.md` (not re-measured here):

- **26 Nov load profile, warm, Worker placed next to the database:** p50 649 ms and p95 1,018 ms per request with one user; with 20 at once,
  p50 627 ms but p95 5,666 ms and p99 8,296 ms (Neon staging compute at its smallest size). The same file notes that each page makes several
  queries one after another, which is why distance to the database dominated. That was for `/workspaces`, `/sign-in` and `/api/workspaces`,
  before many of today's sections existed.
- **12 Dec startup:** the OpenNext server handler (about 40 MB) is now a separate module that "the first page request" of each new Worker
  instance loads; as one module it took about 1 s just to parse locally. So the first page a phone opens on a cold Worker pays that load on
  top of the page's own work. How often staging starts a cold Worker is not known here; the reporter's TTFB will show it as outliers.

## Top findings, in plain words

1. **Every section change runs its database work one query at a time, and most of it is access checks.** A section change made 7 to 45
   queries (median 21). 73% of them (341 of 465 across 26 sections) are the same plumbing repeated: start a transaction, set the user, read the
   membership, set the ministry, read the membership again, commit. On Cloudflare every query of a request waits for the previous one
   (`src/db/request.ts` queues all of a request's queries on one connection, so `Promise.all` in a page gives no parallelism there), and each
   request first opens a new database connection and runs a role check (`withDb`, `verifyRole`). So staging pays one network round trip per
   query: People is 31 in a row, Newsletter 45, Fundraising and Volunteers 24, the campaign wizard 23.
2. **A full page load (refresh, first open, or any link that is not an in-app navigation) does 41 to 99 queries, and its HTML is 718 to 992 kB.**
   The layouts add the same 34 queries to every page (the ministry list, shell settings twice, and the ministry row, which is read four times
   per load because the root layout, the ministry layout and the page each look it up and nothing is cached per request). The page data inside
   the home page's HTML is 633 kB, and it carries the whole English translation file (552 kB as a file; 721 of its 722 long strings are in
   that HTML), because the root layout hands every message to the browser on every full load.
3. **Every ministry page downloads and runs 520 kB of JavaScript (brotli) before anything else, 2.0 MB once unpacked.** The median ministry
   page needs 574 kB brotli, 2.26 MB raw. In that shared part: Next and React 469 kB, **the full translation file again, 435 kB**, because
   client code imports `src/i18n/messages.ts` (for example `components/ui/sidebar.tsx`, `lib/theme.ts`, `lib/contact-input.ts`), the app shell
   113 kB, zod 97 kB, `motion` 123 kB (in the shared part only because of the bell's animated dot, `components/ui/indicator.tsx` in `phone-nav/notifications-button.tsx`),
   the theme registry 74 kB (all 12 themes), and react-hook-form 39 kB. (`motion` is also used by a few pages, such as the home greeting, the
   social composer and check-in, which would keep it.) On a phone, unpacking and running 2 MB is what makes the first open of
   the app feel slow, before any server time.
4. **Nothing shows while a section loads.** 10 of the 115 ministry pages have a `loading.tsx` (all in CRM). Without one, Next cannot show
   anything or prefetch anything useful for these dynamic pages, so a tap keeps the old page on screen until the whole new page has come back
   from the server. Next 15+ also keeps no copy of dynamic pages in the browser (`staleTimes.dynamic` is 0), so going back to a section you just
   saw asks the server again.
5. **Create campaign is three server trips in a row before the wizard shows.** Tapping New campaign (7 queries), picking a type, which creates
   the draft (10 queries, a POST), then opening the wizard page (23 queries): 40 queries, plus a new connection and role check on each of the
   three requests. In the browser it adds 36.6 kB (New campaign page) and 69.9 kB (wizard) brotli on top of the shell. The wizard itself is light
   (`campaign-wizard` 31 kB, `editor-shell` 11 kB, `event-cover-picker` 7 kB unpacked); the wait is the three trips. While the draft is being
   created the type cards are only disabled, so the screen looks unchanged.
6. **Charts load on pages that may not show one.** recharts and its parts (about 400 kB unpacked, about 150 kB gzip) are in the first load of 29
   ministry pages, including Home, Pipelines, the campaign dashboard and Link in bio, instead of loading when a chart is drawn.
7. **The `radix-ui` all-in-one import ships primitives Harvest does not use.** One 99 kB chunk carries the whole `radix-ui` package
   (navigation menu, toast, slider, form, one-time password field, menubar, context menu and more) on 35 ministry pages, because components
   import from `"radix-ui"` instead of the single `@radix-ui/react-*` package they need.

## The section pills (swipe) and re-renders: findings from reading the code

- **A swipe or pill tap freezes the screen for up to 1.2 seconds.** `phone-nav/section-swipe.ts` starts a View Transition and waits inside it
  for the new section to arrive (`ARRIVAL_TIMEOUT_MS = 1200`). While a View Transition waits, the browser shows a still picture of the old page,
  so a section that takes a second on the server looks like a frozen app, then slides. The finger-following part itself is careful (transforms
  through refs in `requestAnimationFrame`, no React state while the finger is down), so the drag should be smooth; the lag is the wait after it.
- **Each section change asks the server for two more sections.** The swipe prefetches both neighbours (`router.prefetch`). With no
  `loading.tsx`, those prefetches cannot prepare the dynamic page, and on Cloudflare each one is a full Worker request that opens a database
  connection and runs the role check before doing anything (every request outside the few buffered API routes goes through
  `withWorkerRequest`, which connects first).
- **The whole shell re-renders on every page change.** `AppShell` is one client component that reads the path, so each navigation re-renders
  the sidebar, header, pills and dock. It resolves the navigation registry 3 to 4 times per render (`sectionLabel`, `resolveNavigation` for the
  home link and again for the sidebar, `resolvePhoneNavigation`, and again for the create menu when there is no phone menu), and renders the
  account menu twice. Not timed here (needs React's profiler on a phone).
- **The campaign wizard's Place step sorts all time zones on every keystroke.** `timeZoneOptions()` builds and sorts about 420 names with
  `localeCompare` on each render of that step. Small, but it runs while typing.
- **People writes an audit row on every view.** The People list reads protected contact details, which inserts into `audit_logs` each time the
  section opens (one of its 31 queries is a write).

## Candidates for the fix phase, with their measured size

These are named for planning only; nothing here is changed.

| Candidate | Measured cost today |
|---|---|
| Check membership once per request (or once per page) instead of per query group, and cache session and ministry reads per request | 73% of section-change queries; 34 layout queries on every full load |
| Let a request run independent queries without queueing them all on one connection on Cloudflare | 7 to 45 queries in a row per section change |
| `loading.tsx` for the ministry sections (shell-level skeleton) | 105 of 115 ministry pages show nothing while loading |
| Stop the translation file reaching the browser twice: pass only the namespaces client components use, and keep `src/i18n/messages.ts` server-side | 435 kB unpacked JS on every page, plus the 552 kB file inside every full page's HTML |
| Load recharts only where a chart is drawn | about 400 kB unpacked on 29 pages |
| Import single `@radix-ui/react-*` packages | 99 kB unpacked on 35 pages |
| Replace the `motion` dot on the bell with CSS | 123 kB unpacked in the shared part of every page |
| Load the theme registry's other themes on demand | 74 kB unpacked on every page |
| Swipe: show the new section's skeleton instead of freezing up to 1.2 s | up to 1.2 s frozen per swipe |
| Create campaign: one trip (create the draft and open the wizard together) | 3 trips, 40 queries |

## Web Vitals (real users, own endpoint)

Off unless `HARVEST_WEB_VITALS=enabled`. When on, the root layout renders `components/web-vitals-reporter.tsx`, which sends, in small
batches to `POST /api/vitals` on Harvest itself (no third party):

- **LCP, FCP and TTFB** of the page a visit starts on, and **INP and CLS for the whole visit**, all filed under that landing route (Next's
  reporter gives INP and CLS once per visit). Safari reports fewer of these. Browsers with soft-navigation entries file those under their own route.
- **NAV**, Harvest's own timing of an in-app page change: from the click (`src/instrumentation-client.ts`, `onRouterTransitionStart`) to the
  first paint after the new address has rendered. This is the number for "a section takes a few seconds to open". Limits: where a page has a
  `loading.tsx`, NAV ends at its skeleton, not its content (so adding skeletons will lower NAV without making content faster; compare TTFB and
  content timings then); a change of only the query string, or one that crossed a moment the tab was hidden, is not counted.

What a report holds: the metric, its value and rating, the route pattern, the navigation type, the device class from the viewport width (phone,
tablet, desktop; no user agent) and the app version (the server's own build: `HARVEST_APP_VERSION`, else the commit GitHub Actions builds, else `dev`). The reporter loads as its own chunk only while the flag is on, so with it off no page downloads any of it. A route pattern
contains only `[parameter]` placeholders and the fixed folder names under `src/app`, listed at build time by `next.config.ts`; any other segment
becomes `[other]`, in the browser and again on the server, so no id, slug, name or typed address can be logged. The request is sent without
cookies, and its referrer is only the site's origin (`strict-origin`; with `no-referrer` browsers send `Origin: null` on a POST, which the
same-origin rule refuses). The endpoint writes one log line per metric (`event: "web_vital"`) and stores nothing else; on Cloudflare these
land in Workers Logs (`observability.enabled` is already on for staging). No database table, so no migration.

Two costs to know: on Cloudflare every request, this one included, still opens the Worker's usual database connection before any route runs
(one per page hide, since reports are batched); and Cloudflare's own request logs record the usual request details for it, as for any request.
The endpoint needs no sign-in and checks only the same-origin rule, so before it is ever on in production it should get a rate-limit rule.

On staging it is on since 13 Dec 2026 (`HARVEST_WEB_VITALS: "enabled"` in the staging Worker's `vars`, `tests/cf07/prepare-staging.ts`;
the staging deploy's smoke check posts one report and expects 204). Production stays off. To read it: use the app for a day, then in Workers
Logs filter `event = web_vital` and compare the 75th percentile of `value` by `name`, `route` and `device`, mainly NAV and TTFB per section.
