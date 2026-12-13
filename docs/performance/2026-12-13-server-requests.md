# Server requests: fewer and side by side (Phase 8, step 2)

Follows the [speed baseline](2026-12-13-speed-baseline.md). Real staging visits on 13 Dec (Workers Logs, `web_vital`) showed the wait is on the
server: the first open of `/workspaces` waited 9.7 s for the first byte, a second open 2.1 s, and a section change about 0.66 s (median; slowest
CRM Organizations 2.4 s, a campaign 1.5 s, Home 1.2 s). Taps (INP) were fine. This change cuts the database round trips behind those waits.
Nothing about who may see what changes: every access check still runs in the transaction that reads the data, and row-level security is untouched.

## What changed

1. **The access check takes two round trips instead of four** (`src/server/tenancy.ts`, `withTenant`). Before: set the user, read the membership,
   set the ministry, read the membership again with a lock. Now: one statement sets both the user and the ministry (both `SET LOCAL`), then one
   locked read of the person's own membership row proves they belong (row-level security shows that row only once `app.tenant_id` is that
   ministry, and the query also filters by the verified user id). Nothing else runs before that check; a refused check throws and rolls the
   transaction back, settings included. An id that is not a ministry id is refused before any database work.
2. **The page reuses what it already looked up in the same request** (React's request cache): the session (`requestSession`, used by
   `pageSession`, `optionalSession`, the root layout and `/workspaces`), the ministry and role (`getWorkspace`), the ministry list
   (`listWorkspaces`) and the joined communities for the Settings menu. On a full load the root layout, the ministry layout and the page each looked the ministry up (three access-checked transactions); now once. Route handlers and
   jobs are outside that cache and look everything up each call. The session is still read from the database on every request (the cookie cache
   stays off), so a signed-out or revoked session is refused on the next request as before.
3. **On Cloudflare, one request may use up to three database connections** (`src/db/request.ts`, `withDb`'s `connections`; the Worker's
   requests ask for `MAX_REQUEST_CONNECTIONS`, 3). Before, every query of a request waited for the previous one on a single connection, so
   `Promise.all` in a page gave no parallelism on staging. Now work a page starts together can run side by side. An extra connection opens only
   when work is waiting for one, and passes the same principal check (`verifyRole`) as the first before it runs anything; a failed check fails
   the whole request. Each connection still carries one transaction at a time. Three keeps the request well under Cloudflare's six open
   connections per invocation. Background jobs keep one connection (the default), and the raw connection handle is refused when more than one is
   allowed, because statements sent through it could land on different connections.
4. **Independent reads start together**: the ministry layout loads the ministry list, the Settings menu and the ministry at once; People and
   Organizations load the role and the saved views at once (`resolveListView` accepts the write check as a promise and marks views editable
   exactly as before).

## Before and after (local, same method as the baseline)

`npm run perf:navigation` on a production build, local Postgres 16, demo ministry, owner account, median of 3 runs. Queries are the database
statements a request makes. "Rounds" are statements that had to wait for an earlier one (the depth of the chain). Before this change every
query was its own round on Cloudflare; after it, a request can overlap up to three chains there. Local times have no network, so they show work,
not staging time.

| Route | Section change: queries | rounds | Full load: queries |
|---|---|---|---|
| `/crm/people` | 31 → 25 | 31 → 16 | 65 → 39 |
| `/crm/companies` (Organizations) | 23 → 17 | 23 → 8 | 57 → 31 |
| `/crm/pipelines` | 22 → 18 | 22 → 18 | 56 → 32 |
| `/crm/tasks` | 21 → 17 | 21 → 17 | 55 → 31 |
| `/crm/reports` | 22 → 18 | 22 → 18 | 56 → 32 |
| `/crm/forms` | 24 → 18 | 8 → 7 | 58 → 32 |
| `/crm/imports` | 14 → 10 | 14 → 10 | 48 → 24 |
| `/church-profile` | 14 → 10 | 14 → 10 | 48 → 24 |
| `/volunteers` | 24 → 18 | 24 → 18 | 58 → 32 |
| `/campaigns` | 15 → 11 | 15 → 11 | 49 → 25 |
| `/connect/follow-up` | 21 → 15 | 21 → 15 | 55 → 29 |
| `/events` | 12 → 10 | 12 → 10 | 46 → 24 |
| `/files` | 13 → 9 | 2 → 2 | 47 → 28 |
| `/communities` | 14 → 10 | 14 → 10 | 48 → 24 |
| `/home` | (start page) | | 99 → 67 |
| `/calendar` | 7 → 5 | 7 → 5 | 41 → 19 |
| `/connect/links` | 10 → 8 | 10 → 8 | 44 → 27 |
| `/giving/fundraising` | 24 → 18 | 24 → 18 | 58 → 32 |
| `/social/dashboard` | 7 → 5 | 7 → 5 | 41 → 19 |
| `/newsletter/dashboard` | 45 → 35 | 11 → 9 | 79 → 49 |
| `/link-in-bio` | 29 → 23 | 29 → 23 | 63 → 37 |
| `/store` | 21 → 15 | 9 → 6 | 55 → 29 |
| `/store/access` | 15 → 13 | 9 → 7 | 49 → 27 |
| `/store/analytics` | 7 → 5 | 7 → 5 | 41 → 24 |
| `/campaigns/new` | 7 → 5 | 7 → 5 | 41 → 19 |
| `/campaigns/drafts/[draftId]` | 23 → 17 | 23 → 17 | 57 → 31 |
| **All 26** | **465 → 355 (−24%)** | **386 → 278 (−28%)** | **1,414 → 787 (−44%)** |

## Why the first open took 9.7 seconds

Three costs stack on the first visit after a quiet spell; the second open (2.1 s) shows what is left once they are paid:

1. **The staging database sleeps.** Staging's Neon compute is 0.25 CU on the account's default suspend interval (`docs/setup/neon.md`: the
   account refused a custom interval), so after a few idle minutes the first query waits for the compute to start.
2. **A new Worker loads the 40 MB server module** before it can render (`docs/setup/cloudflare-staging.md`, 12 Dec).
3. **The first page then ran its 99 queries one after another** (Home, full load). This change brings that to 67, up to three at a time.

The first two are settings, not code: keeping the staging (and later production) compute awake (a paid Neon plan without scale-to-zero, as
`docs/setup/cloudflare-production.md` already recommends for production) removes the database wake-up. Nothing here changes them.

## What is left (next steps)

- Each section still runs 2 to 3 access-checked transactions in a row (page role lookup, then the section's own loaders). Starting a page's
  loaders together, page by page, would cut the remaining chains (Link in bio 23, Fundraising 18, Volunteers 18, the campaign wizard 17).
- A database function that sets the context and returns the locked membership and grants in one call would save one more round trip per
  transaction, but needs a migration.
- Re-measure on staging with the Web Vitals reporter (TTFB and NAV per route) after this is deployed there.
