# Cloudflare staging (CF-07c)

The permanent staging copy of the whole app on Cloudflare Workers. Founder approval 26 Nov 2026 (kept, synthetic data
only, separate from production). Nothing here deploys production: that is CF-08 and needs separate founder approval.

## What exists

| Resource | Name | Notes |
| --- | --- | --- |
| Worker (whole app) | `harvest-staging` | https://staging.theharvest.io (Custom Domain, since step 8 of `docs/plans/new-domain.md`; the old https://staging.theharvestos.com and https://harvest-staging.bumbmatei-bee.workers.dev answer with a 301 to the same path there, see `docs/runbooks/site-address.md`), `HARVEST_ENV=staging`, minified, no source maps |
| Worker (synthetic mailbox and seed helper) | `harvest-staging-mailbox` | `tests/cf03/harness-worker.ts`; the app's `MAILBOX` binding uses its `Mailbox` entrypoint, so sign-in codes for `<uuid>@example.invalid` users never leave Cloudflare; no real email (only allowlisted addresses get real sign-in codes, see below) |
| Neon branch | `cf-staging` | schema-only start, all migrations through 0114 applied by the owner; `harvest_app` login for Hyperdrive |
| Hyperdrive | `harvest-staging-app` | `harvest_app` on the `cf-staging` endpoint, **caching disabled** |
| R2 | `harvest-staging-files`, `harvest-staging-mailbox-codes` | private |

IDs and names live in `cloudflare/staging.json` (no secrets). Worker secrets (`BETTER_AUTH_SECRET`, `FILE_GRANT_SECRET`,
a synthetic `RESEND_API_KEY`, the helper's `HARNESS_TOKEN`) were generated for staging only and set on the Workers; deploys
keep them. Rotate by setting new values with `wrangler secret put` (and redeploying the helper for its token).

Optional secret `STAGING_REAL_EMAIL_ALLOWLIST` (founder approval 12 Dec 2026): comma-separated addresses whose sign-in
codes are sent for real through the `SEND_EMAIL` binding from `CF07_STAGING_REAL_EMAIL_FROM`. Unset by default; never
committed. Synthetic users keep the mailbox, everyone else is refused, and no other email kind can use it. Set it with
`cloudflare/tooling/node_modules/.bin/wrangler secret put STAGING_REAL_EMAIL_ALLOWLIST --name harvest-staging` (value at
the prompt: `<founder-email>`); turn it off with `wrangler secret delete STAGING_REAL_EMAIL_ALLOWLIST --name harvest-staging`.
Details, the API form and the check: `docs/runbooks/email-sending.md`, "Staging: real sign-in codes".

Test-only secrets for the screens staging shows (founder, 13 Dec: every section on; nothing is sent), each a fresh random value set with
`wrangler secret put <NAME> --name harvest-staging` and never committed:

| Secret | Value | Needed by |
| --- | --- | --- |
| `HARVEST_CONNECT_TEST_KEY` | 64 hex characters (`openssl rand -hex 32`) | Social: linking the in-memory test account (its credential is sealed under this key) |
| `HARVEST_NEWSLETTER_SUPPRESSION_KEYS` | JSON list with one 64-hex key, e.g. `["<openssl rand -hex 32>"]` | Newsletter recipients and statistics; without it every new isolate logs `newsletter_suppression_key_ring` missing |
| `HARVEST_NEWSLETTER_TOKEN_KEY` | 64 hex characters | Newsletter confirmation and preference links |

A deploy does not apply database migrations: apply each new migration to `cf-staging` (restore branch first) before deploying code that
reads it. To catch up many at once, use `docs/setup/production-migrations.md`, "Staging from 0256". On 14 Dec main had 0243 while `cf-staging` stopped at 0242, and the product page failed on the missing
`catalog_lessons.duration_minutes`.

## One-time GitHub setup (founder)

1. Cloudflare: My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers** (account: Bumbmatei@gmail.com's Account).
2. GitHub: Settings → Environments → `cloudflare-staging`. **Deployment branches: `main` only** (this, not the job's
   `if`, is what keeps the secrets off other branches). Optionally required reviewers.
   Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. The workflow exposes them only to its Deploy and Roll back steps.

## Deploy, roll back

Actions → **Cloudflare staging** → Run workflow (from `main`) → `deploy` or `rollback`.

- `deploy`: `npm ci`, `scripts/cf-build.sh` (pinned tools in `cloudflare/tooling`, OpenNext build, checked cookie patch, server handler split), `scripts/cf-check-startup.mjs` (startup budget), `tests/cf07/prepare-staging.ts`, `wrangler deploy` with static assets, then a smoke check (`/sign-in` and `/manifest.webmanifest` 200, `private, no-store`).
- `rollback`: `wrangler rollback` to the previous Worker version, then the same smoke check.

## Startup limit (12 Dec)

Cloudflare refuses a new Worker version whose startup exceeds its CPU limit (1 s, error 10021). Run 48985821330 (main
`28805619`) failed this way: the single ~44 MB module took about 1 s locally just to parse. `scripts/cf-split-server.mjs`
now bundles the OpenNext server handler (~40 MB) into `cloudflare/worker/server.mjs`, uploaded as a separate module
(`find_additional_modules`) and first loaded by the first page request; `src/worker/app.ts` loads its request runtime
the same way. Local startup profile: about 930 ms before, about 200 ms after (`wrangler check startup`, median of 3).
`scripts/cf-check-startup.mjs` fails the CI job **Worker startup** and both deploy workflows above 400 ms locally.

## Pages and size (12 Dec)

- **Every page answered 500 locally** (`tests/cf07/run-local.ts`, and so staging after a deploy): since `src/proxy.ts`
  started importing the site-address and origin helpers (4 to 11 Dec), Next compiles the proxy as a webpack *async*
  module, so `require` returns a Promise of its exports. OpenNext 1.20.18 wraps that Promise in esbuild's `__toESM`,
  which copies it into a plain object inheriting `Promise.prototype.then`; awaiting it threw `Method
  Promise.prototype.then called on incompatible receiver`. `scripts/cf-patch-opennext.mjs` now awaits the module
  itself (exact-match, fails if OpenNext changes). Re-check on each OpenNext upgrade.
- **Size:** the Worker was 9.95 MB compressed against Cloudflare's ~10 MB limit at the time. Webpack's default cap of 30 chunks per
  entry left modules shared by many routes copied into each of ~750 route files; the Worker build
  (`HARVEST_WORKER_BUILD=1`, set by `scripts/cf-build.sh`) lifts that cap and the 20 kB minimum chunk size, giving about
  6.96 MB compressed. `pdfjs-dist` is aliased away for server builds (browser only), and `/dev/ui` (always 404 in
  production) no longer bundles the showcase. Since 4 September 2026 Cloudflare counts the size before compression only, 64 MiB on every plan
  ([limits](https://developers.cloudflare.com/workers/platform/limits/)): `scripts/cf-check-startup.mjs` fails above 50 MiB in total, or 30 MiB for
  `server.mjs`, and prints the compressed size for information (32.6 MiB, 26.8 MiB and 7.6 MiB on 25 December).

## Hosted check

`tests/cf07/run-staging.ts` against the staging origin with the helper origin and token (see the script header). Passed on
26 Nov (and again after the rollback rehearsal below): OTP sign-in, signed-out redirect, 50 concurrent rendered pages from two users without cross-user leaks, private
cache, no edge cache hit.

## Browser smoke (26 Nov, `tests/cf07/browser-staging.ts`)

The local Playwright suite cannot target staging: it starts its own server and seeds the local database. This separate
script drives a real Chromium against staging (skips by default and in CI; refuses any app origin other than
`CF07_STAGING_ORIGIN` in `cloudflare/staging.json`; the mailbox helper stays on its `harvest-staging` `workers.dev` host). Same environment variables as the hosted check, plus optional
`CF07_SCREENSHOTS=<dir>`.

Passed 7 of 7 steps on main `9106d1b` (15:06 UTC) and again on main `8d15567` after the rehearsal (15:36 UTC):
sign-in page, OTP sign-in through the form with the synthetic mailbox, ministries page, CRM People module page, dark mode
(theme attribute, `dark` class and a different background from light), phone width 390 px with no horizontal scroll on
three pages, and a signed-out module page landing on sign-in. Every page 200, `private, no-store`, no edge cache hit, no
private material in the HTML, no uncaught page errors.

## Rollback rehearsal (26 Nov)

All three runs from `main` through **Cloudflare staging**; the job smoke check passed each time and the hosted check was
run by hand after each change of version.

| Step | Run | Result | Live version afterwards |
| --- | --- | --- | --- |
| `deploy` main `8d15567` | 45847100501 | success, 5 min 16 s | `5746daa3` (main 8d15567) |
| `rollback` | 45848077892 | success, 37 s | `c3117142` (main 9106d1b, the previous deploy) |
| `deploy` main `8d15567` again | 45848717246 | success, 4 min 20 s | `2039f864` (main 8d15567) |

After the rollback: `/sign-in` 200, `/manifest.webmanifest` 200, `cache-control: private, no-store`, and
`tests/cf07/run-staging.ts` passed (OTP sign-in, 50 concurrent pages, no cross-user leak). After the final deploy the
hosted check and the browser smoke both passed again. A rollback restores the previous Worker version only, never the
database: `wrangler rollback` takes under a minute, a fresh deploy about five.

Note: main `8d15567` includes migration 0115 (#280); the `cf-staging` branch is at 0114. Applying 0115 to staging needs the
owner's approval; the checked pages do not use it.

## Before any Cloudflare production resource exists (CF-08)

`cloudflare/staging.json` sets `CF07_PRODUCTION_ORIGIN` to the planned production app origin (`https://app.theharvest.io`,
12 Dec) and `CF07_PRODUCTION_HYPERDRIVE_ID` to a placeholder, so the staging guards refuse the production address but
compare against no real database yet. Replace the Hyperdrive ID with the real one before production is created, and give production its own token: the staging token can edit any Worker
on the account.

## Load profile (26 Nov, `tests/cf07/load-staging.ts`)

Run from Chicago against staging (Neon `cf-staging` at 0.25 CU, the smallest size), two synthetic users, a mix of
`/workspaces`, `/sign-in` and `/api/workspaces`. No 5xx in any run.

| Setup | Concurrency | Requests | p50 | p95 | p99 | Requests/s |
| --- | --- | --- | --- | --- | --- | --- |
| Worker in the visitor's colo (Chicago) | 1 | 60 | 1716 ms | 1849 ms | 1860 ms | 0.7 |
| Worker in the visitor's colo (Chicago) | 20 | 400 | 1777 ms | 3869 ms | 5012 ms | 11.1 |
| Placed next to the database (`aws:eu-central-1`), warm | 1 | 40 | 649 ms | 1018 ms | 1032 ms | 1.7 |
| Placed next to the database, warm | 20 | 400 | 627 ms | 5666 ms | 8296 ms | 13.0 |

Reading: each page makes several sequential queries, so distance to the database dominated; the placement hint cuts the
median by about two thirds. Under 20 concurrent requests the tail grows, consistent with the 0.25-CU staging compute and each
page holding its connection for the whole transfer (CF-07a). These are staging numbers, not production promises.

## Before CF-08 (production)

Done on staging: whole app on Workers, hosted check, browser smoke, load profile, deploy and rollback rehearsal. The
production workflow, the fail-closed config generator and the cut-over runbook are prepared separately in
`docs/setup/cloudflare-production.md` (draft PR #284); nothing there is activated. Remaining, in order:

- [ ] Approve the gates in cloudflare-production.md (HC-02 decisions, Cloudflare DPA and sub-processor review, production migrations, real email sender, founder go for the exact commit).
- [ ] Production migration job and run (`docs/setup/production-migrations.md`), Neon restore point first.
- [ ] Size the production Neon compute and Hyperdrive for the measured tail, then re-run the load profile against a production-sized throwaway branch.
- [ ] Create the production token (Workers Scripts Edit only), the `cloudflare-production` GitHub environment, Hyperdrive, R2 bucket and Worker secrets.
- [ ] Replace the placeholder production origin and Hyperdrive ID in `cloudflare/staging.json` and `cloudflare/production.json` (the generator refuses until both agree).
- [ ] Send one real sign-in email from Workers to a founder-controlled address (possible on staging since 12 Dec through `STAGING_REAL_EMAIL_ALLOWLIST`; production still needs its own test).
- [ ] Deploy with `smoke=false`, attach the custom domain at the cut-over, deploy or smoke again, watch logs for 30 minutes.

## Limits to watch

- **Startup:** 624 ms minified (unminified it failed the 1 s limit). Bundle growth moves this; check `Worker Startup Time` on every deploy.
- **Size:** see "Pages and size" above for the limit and the budgets.
- **Source maps** are not uploaded (62 MiB > 60 MiB limit).
