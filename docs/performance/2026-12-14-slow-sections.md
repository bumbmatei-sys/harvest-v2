# The slow sections from the founder's 14 Dec staging visits (Phase 8)

Matei's staging visits on 14 Dec 2026, 12:16 to 12:41 UTC (the Web Vitals reporter, 97 section changes), showed the sections turned on that
morning taking 0.6 to 1.2 s per tap, against about 0.1 s for CRM People and Courses: the community editor 1.2 s, the article editor 1.1 s, Home
0.86 s (6.6 s on a first open), a new course 0.8 s, link in bio, the Social and Newsletter dashboards about 0.6 s, Discover 1.9 s once, and the
Ministry page, Social accounts, newsletter automations, the giving ledger and Mail 0.8 to 1.0 s. This change finds and fixes the causes it can
measure here. Who may see what is unchanged: every read keeps its own access-checked transaction. Loading outlines were tried and taken out
again (below): they need a different approach in this app.

## Causes found

1. **Home's two giving figures grew with the square of the ledger.** Both the weekly giving line and the monthly totals join the ledger to
   itself to find each reversal's original gift. The ledger's row check (`giving_can`, a function that looks up the member's access) then ran
   once for every pair of rows: 30 demo gifts took 245 ms per query locally, and Home ran two such queries. With more gifts it grows fast, and
   staging's small database is slower than this machine.
2. **Nothing showed while a section loaded.** None of these sections has a `loading.tsx`, so a tap keeps the old page on screen until the whole
   new page (and its code) has arrived. CRM People reads as fast in the reporter partly because its outline shows at once (NAV ends there).
3. **The community editor read its data one transaction at a time**: 12 access-checked transactions in a row, 72 queries in 69 rounds.
   Link in bio (3 in a row), the giving ledger (3) and Discover (search, then saves) did the same on a smaller scale.
4. **Home read figures it never draws**: the dashboard read included the newsletter chart (one query per recent campaign), the social week
   and the people chart, which Home takes from elsewhere or does not show.
5. **The editors wait on their own code more than on the server.** The article editor makes one transaction (14 queries) and a new course two,
   but the article editor's page adds 303.5 kB (brotli) of code and the course editor 272.1 kB (13 Dec bundle report). That is the editor itself
   (rich text, drag and drop); this change does not shrink it.

## What changed

- `src/server/giving-ledger-once.ts`: the ledger is read once (`with ledger as materialized (...)`) and the self-join runs on rows already
  checked. Same table, same policy, same rows; the results are identical (checked side by side on the demo ministry, and the new integration
  test nets a reversal into the month of the gift it corrects). Used by Home's weekly line (`home-overview.ts`) and monthly totals
  (`dashboard-data.ts`).
- `workspaceHome` takes the parts the caller shows; Home asks for giving, events, communities and tasks only. The Home API still returns all.
- The community editor, link in bio, the giving ledger and Discover's grid and saves start their reads together. Where a read needs the role
  (the community roster, invites, applications, chat), it still waits for the role, as before. The ledger page's campaign list and the ledger
  itself run their own permission checks, which match the page's.

## Loading outlines: tried and taken out

A first version added a `loading.tsx` (the shared list skeleton) to these 15 sections. CI's browser tests failed in 8 tests, all for the same
reason: a `loading.tsx` streams the page behind a Suspense boundary, and on a full page load at phone width the shell switches to its phone layout
right after hydration (the sidebar's `isMobile` comes from `useSyncExternalStore`, false on the server). That synchronous update reaches the
boundary before its content has streamed in, so React renders the section again in the browser and the streamed copy stays in the page, hidden:
every element twice, ids included (Home's quick tiles counted 8 instead of 4, the ledger's rows, the course cover and the editors' controls twice).
A page-level not-found also answered 200 instead of 404. CRM's ten existing `loading.tsx` files may carry the same hidden copy on phones; worth a
check. An outline that shows only on in-app navigation (driven from the shell, as the phone swipe placeholder already is) avoids both problems
and is the next step.

## Before and after (local, same method as the baseline)

`npm run perf:navigation` on a production build, local Postgres 16, demo ministry, owner account, median of 3 runs. It now also measures the
community editor, an article, a new course and the sections above that the sidebar list leaves out, and Home as a change from the Ministry page.
"Rounds" are queries that had to wait for an earlier one; locally the database takes any number at once, on staging a request uses up to three
connections, so staging's chain is longer than the local rounds when more than three transactions start together. Local times have no network.

| Route | Section change: queries | rounds | server ms | Full load: server ms |
|---|---|---|---|---|
| `/home` | 53 → 51 | 14 → 14 | 344 → 73 | 418 → 109 |
| `/communities/[communityId]/edit` | 72 → 72 | 69 → 9 | 73 → 36 | 100 → 68 |
| `/link-in-bio` | 23 → 23 | 23 → 3 | 32 → 27 | 73 → 59 |
| `/giving/ledger` | 16 → 16 | 16 → 2 | 56 → 46 | 93 → 74 |
| `/discover` | 12 → 12 | 12 → 7 | 30 → 29 | 64 → 54 |
| `/blog/[postId]` | 14 → 14 | 14 → 14 | 19 → 20 | 56 → 52 |
| `/products/new/course` | 15 → 15 | 7 → 6 | 25 → 22 | 57 → 55 |
| `/newsletter/dashboard` | 35 → 35 | 8 → 9 | 45 → 50 | 111 → 88 |
| `/social/dashboard` | 5 → 5 | 5 → 5 | 23 → 23 | 61 → 69 |

The sections with little server work (Social dashboard and accounts, Mail, Calendar, the Ministry page) were slow on staging because of the
Worker's own start of each request and the page's code, not their queries; an in-app loading outline is what would help them.

## What is left

- The row check itself (`giving_can`) costs about 0.25 ms per ledger row locally. Reading the ledger once makes it linear; making the policy
  cheaper (for example a check Postgres can run once per query) needs a migration.
- The editors' code: the article editor and the course editor add about 300 kB each. Loading the editor's code while the person is on the list
  that opens it would hide that wait too.
- Each transaction still costs four round trips before its first read (begin, settings, membership, commit). A database function that sets the
  context and returns the membership in one call would save one, and needs a migration.
- The in-app loading outline (above).
- Re-measure on staging with the reporter after this is deployed (NAV and TTFB per section).
