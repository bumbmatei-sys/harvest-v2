# Site address: one setting, and moving staging to staging.theharvestos.com

> The primary domain is `theharvest.io` since 24 Dec 2026: app `app.theharvest.io`, website `theharvest.io`. Staging runs on
> `staging.theharvest.io` since 26 Dec 2026. The "Moving staging (12 Dec 2026)" section is a record of that move. Order and approvals for the new
> domain: `docs/plans/new-domain.md`.

## The one setting

The app's address is `BETTER_AUTH_URL` (a full origin: scheme and host, no path). Only `src/lib/site-address.ts`
reads it; everything else asks that module. `tests/unit/site-address.test.ts` fails if other code reads the setting,
builds an address from the request host, or writes a Harvest domain name into code, messages or static files.

On Cloudflare Workers the setting is written by the deploy scripts from one key per environment:

| Environment | Key (deploy file) | Becomes |
| --- | --- | --- |
| Staging | `CF07_STAGING_ORIGIN` in `cloudflare/staging.json` | `BETTER_AUTH_URL` on the `harvest-staging` Worker |
| Production | `CF08_PRODUCTION_ORIGIN` in `cloudflare/production.json` (repeated as `CF07_PRODUCTION_ORIGIN` in `staging.json`, which staging refuses to use) | `BETTER_AUTH_URL` and `HARVEST_PRODUCTION_ORIGIN` on `harvest-production` |
| Local and e2e | `.env.local` / `scripts/e2e-server.ts` | `BETTER_AUTH_URL` (loopback HTTP allowed) |

Optional companions, each defaulting to "same as the app" or "none": `<prefix>_MARKETING_ORIGIN`,
`<prefix>_LEGACY_ORIGINS` (old addresses: pages get a 301 to the same path on the app, registered callbacks and
one-click unsubscribe POSTs are still served there, every other request on them is refused),
`<prefix>_AUTH_COOKIE_DOMAIN` (empty means host-only sign-in cookies). A Worker with a missing or invalid address
refuses every request (503); the Node server cannot start auth without it.

## What derives from it

| Place | Derives from |
| --- | --- |
| Sign-in: auth base URL, trusted origins, cookie domain (`src/server/auth-instance.ts`) | `siteAddresses()` app, `trustedOrigins` (app only), `cookieDomain` |
| Sign-in cookie name | `harvest-<stage>` prefix, host-only unless `AUTH_COOKIE_DOMAIN` is set |
| Allowed request hosts on the Worker (`src/worker/app.ts`, `src/worker/buffered-api.ts`) | `servesRequestOrigin`: the app origin, plus old origins for callbacks only; `legacyRedirect` first |
| API write Origin check (`src/lib/api-mutation-origin.ts`) | `appOriginIfConfigured()` / the Worker's app origin |
| File transfer grants (`src/server/storage/r2.ts`) | the Worker's app origin |
| Email links: sign-in, ministry and campaign invitations, Connect claim, community posts, invites and unsubscribe, newsletter unsubscribe, files and signup | `signInLink`, `workspaceInvitationLink`, `campaignInvitationLink`, `connectClaimLink`, `community*Link(s)`, `newsletter*Link` |
| Email sender | `EMAIL_FROM` (separate, existing setting; unchanged) |
| Harvest Connect QR codes and short links (`/c/…`, `/s/…`) and their exports | `connectLinks`, `connectExportLink` |
| Link-in-bio address and its QR (`/l/<handle>`) | `bioLink`, `src/server/link-in-bio-qr.ts` |
| Blog pages, RSS (`/blog/<handle>/rss.xml`), images, external blog callbacks | `blogLink`, `blogRssLink`, `blogImageLink`, `appOriginIfConfigured()` |
| Calendar feeds: social and community `.ics` URLs, `webcal://` buttons, event calendar links | `appLink` in `src/server/social/calendar-feed.ts`, `src/server/community-calendar-feed.ts`; `webcal://` is the same address with the scheme swapped; `eventCalendarLink` |
| Discover, creator, catalogue, community share links, giving pages | `creatorLink`, `catalogLink`, `communityShareLink`, `communityLink`, `giveLink` |
| Social preview and canonical metadata | `metadataBase()` |
| PWA manifest `start_url` and `scope` | relative (`/`), so they follow the host automatically |
| Staging deploy smoke check (`.github/workflows/cf-staging.yml`) | `CF07_STAGING_ORIGIN`, and `CF07_STAGING_LEGACY_ORIGINS` for the 301 check |
| Production deploy check (`.github/workflows/cf-production.yml`) | `CF08_PRODUCTION_*` in `production.json` |
| Manual staging scripts (`tests/cf07/browser-staging.ts`, `load-staging.ts`) | refuse any app origin other than `CF07_STAGING_ORIGIN` |

There is no sitemap, robots file or Content-Security-Policy host list in the app today, so nothing there to move.

## Moving staging (12 Dec 2026)

Done in the repository by the site-address change (no deploy):

```
cloudflare/staging.json
  CF07_STAGING_ORIGIN          https://harvest-staging.bumbmatei-bee.workers.dev  ->  https://staging.theharvestos.com
  CF07_STAGING_LEGACY_ORIGINS  ""                                               ->  https://harvest-staging.bumbmatei-bee.workers.dev
  CF07_PRODUCTION_ORIGIN       https://production.example.invalid               ->  https://app.theharvestos.com
  CF07_STAGING_WORKERS_DEV     "1"  (unchanged: keeps the old workers.dev host answering, now with redirects)
cloudflare/production.json
  CF08_PRODUCTION_ORIGIN           -> https://app.theharvestos.com
  CF08_PRODUCTION_MARKETING_ORIGIN -> https://theharvestos.com
  (Hyperdrive and sender stay placeholders, so production still cannot be built or deployed)
```

The staging Worker then gets these vars on its next deploy (nothing else changes; secrets are kept):

```
BETTER_AUTH_URL=https://staging.theharvestos.com
LEGACY_ORIGINS=https://harvest-staging.bumbmatei-bee.workers.dev
HARVEST_PRODUCTION_ORIGIN=https://app.theharvestos.com
```

Founder steps (after the PR is approved and merged; nothing is deployed by the PR):

1. Confirm `staging.theharvestos.com` is attached to the `harvest-staging` Worker as a Custom Domain (Workers and Pages,
   `harvest-staging`, Settings, Domains and Routes) and serves a valid certificate. The generated Wrangler config
   declares no routes, so a deploy leaves the dashboard-attached domain in place.
2. Run GitHub Actions **Cloudflare staging** from `main` with action `deploy`. Its smoke check now requires
   `https://staging.theharvestos.com/sign-in` and `/manifest.webmanifest` to answer 200 with `private, no-store`, and
   `https://harvest-staging.bumbmatei-bee.workers.dev/sign-in?check=1` to answer `301` to
   `https://staging.theharvestos.com/sign-in?check=1`.
3. Check by hand: sign in on the new host (staging cookies are host-only, so anyone signed in on the old host signs in
   again); a QR or invitation link generated before the move still lands on the new host; a newly generated link, RSS
   address, calendar feed and link-in-bio address uses `staging.theharvestos.com`.
4. For the manual scripts, set `CF07_STAGING_ORIGIN=https://staging.theharvestos.com` (the mailbox helper keeps its
   workers.dev address).

Rollback: `wrangler rollback` (the workflow's `rollback` action) restores the previous Worker version and its vars, so
staging answers on the workers.dev address again and the new host returns 421. The smoke check of that rollback run
fails, because `staging.json` on `main` still names the new host; revert the `staging.json` change on `main` as well.
Browsers may keep the cached 301 from the old host; clearing it or using a private window fixes that.

To end the transition, set `CF07_STAGING_LEGACY_ORIGINS` to `""` and, if the old address should stop answering at all,
`CF07_STAGING_WORKERS_DEV` to `"0"`, then deploy.

## Left for go-live (not part of this change)

- Production: real Hyperdrive ID and a verified sender in `production.json` (and the same Hyperdrive in `staging.json`),
  the `app.theharvest.io` Custom Domain on `harvest-production`, and the separate production deploy approval.
- Marketing site on `theharvest.io` with `/app` redirecting to `https://app.theharvest.io` (hosted separately).
- Email: verify the new From domain with the sending provider and set `EMAIL_FROM` when sending is authorized
  (`docs/runbooks/email-sending.md`, `docs/setup/domain-move.md` step 4).
- Re-register provider callback URLs (sign-in providers, social and blog integrations, webhooks) on the new host as a
  separately authorized step.
