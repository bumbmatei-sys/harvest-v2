# Free monitoring (U01-12)

Founder decision, 19 Dec 2026: **nothing paid is set up now.** This runbook is the free baseline: alerts you switch on in dashboards you already have, plus one small check we own. It sets up no paid plan, adds no third-party service and puts no secret in the repository. Alerts go to `<founder-email>` (your own address, entered by you in each dashboard; never written in the repo).

**How sure each line is.** The vendor documentation sites (Cloudflare, GitHub, Neon) could not be opened from the session that wrote this, so menu names and plan limits below come from general knowledge, not from a page read today. Lines marked **(verified in repo)** come from this repository or from GitHub's API. Lines marked **(confirm)** must be looked at on screen the first time: if a menu is missing or says "Upgrade", stop and tell us; do not buy anything.

## What is already in place

- **(verified in repo)** Workers Logs are already switched on in the deploy config: `observability: { enabled: true }` is written into the staging Worker config (`tests/cf07/prepare-staging.ts`) and the production one (`scripts/cf-prepare-production.ts`). You only need to look at them (section 1.3).
- **(verified in repo)** Every deploy runs a smoke check on `/sign-in` and `/manifest.webmanifest` (`.github/workflows/cf-staging.yml`, step "Smoke check"). That runs only when someone deploys.
- **(verified in repo)** `/api/health` answers `{"ok":true}` (200) or `{"ok":false}` (503) and nothing else. It asks the database one trivial question and reuses the answer for a minute; on the Worker every request still opens a database connection first, so every call reaches and wakes the database, and with the database down the answer is a 503 with an empty body. The uptime check (section 2) does not call it yet.

## 1. Dashboard setup (you, about 20 minutes)

Each step ends with "Alert goes to". Nothing here asks for a card.

### 1.1 Cloudflare: Worker errors

Worker names: `harvest-staging` (https://staging.theharvestos.com) now, `harvest-production` later (`cloudflare/staging.json`, `docs/setup/cloudflare-production.md`).

1. Sign in at https://dash.cloudflare.com and choose the account that owns the Workers. **(confirm)**
2. Left menu, **Manage Account → Notifications** (on some accounts just **Notifications**), then **Add**. **(confirm)**
3. Look through the list of notification types for anything about Workers (errors, failures, usage). Create one for each that is offered on your plan, scoped to `harvest-staging`. Cloudflare's own list of types, and which plans have each, is at https://developers.cloudflare.com/notifications/notification-available/ **(not verified: which Workers types exist on the free plan)**.
4. Under **Notification email**, `<founder-email>` is pre-filled from the account; keep it, add no webhook or PagerDuty destination (those can cost money; confirm before adding any).
5. Do the same for `harvest-production` the day production is deployed.

Alert goes to: `<founder-email>` (the Cloudflare account email).

If no Worker error notification is offered on the free plan, rely on the uptime check below (it catches "the site is down") and on looking at the error graph in 1.3.

### 1.2 Cloudflare: health checks

Cloudflare's standalone **Health Checks** feature is, as far as we know, a Pro-and-above feature for a domain, and load-balancer monitors are paid. **(not verified: https://developers.cloudflare.com/health-checks/)**. Do not enable anything that asks for an upgrade. The free replacement is the uptime workflow in section 2.

### 1.3 Cloudflare: Workers Logs and request timings (free to look at)

1. **Workers & Pages →** `harvest-staging` **→ Observability** (older dashboards: **Logs** tab). **(confirm)**
2. Check **Workers Logs** says enabled. If it says off, the deploy config has been changed: tell us instead of turning it on by hand (the next deploy would overwrite your change).
3. **Workers & Pages →** `harvest-staging` **→ Metrics** shows requests, errors and CPU time. Use it when something feels slow: the staging load profile in `docs/setup/cloudflare-staging.md` is the baseline to compare against.
4. The free plan keeps a limited number of log events a day and for a few days only **(not verified: https://developers.cloudflare.com/workers/observability/logs/workers-logs/)**. If a page says logs were dropped for the day, that is the limit, not a fault.

Alert goes to: none (a place to look, not an alert).

### 1.4 GitHub: failed runs on main

1. https://github.com/settings/notifications **→ System → Actions** **(confirm)**.
2. Turn on email for **Failed workflows only** (or "Send notifications for failed workflows only"), and choose `<founder-email>` as the address for that. **(confirm the exact wording)**

Alert goes to: `<founder-email>` (the verified address on your GitHub account). Note that this covers every run you triggered or are watching, not only main; the uptime check relies on the same setting.

### 1.5 GitHub: Dependabot and security alerts

1. Repository **Settings → Advanced Security** (older name: **Code security and analysis**) **(confirm)**.
2. Turn on **Dependency graph**, **Dependabot alerts** and **Dependabot security updates**. For a public repository these are free **(not verified: https://docs.github.com/en/code-security/getting-started/github-security-features)**.
3. Do **not** turn on a paid add-on that shows a price (Secret Protection and Code Security for private repositories are paid products); the repository is public today, and the founder has said it goes private before any public launch, so re-check this screen then.

Alert goes to: `<founder-email>` through your GitHub notification settings (**Settings → Notifications → Dependabot alerts**) **(confirm)**. There is no `.github/dependabot.yml` in the repo; alerts work without it, and version-update pull requests would need one (not set up).

### 1.6 Vercel

**(verified via GitHub's API)** A Vercel project `harvest-v2` under `bumbmatei-sys-projects` is still connected: the `Vercel` status on the latest commit of `main` reads "Deployment has completed" (19 Dec 2026), and pull requests show a "Vercel Preview Comments" check. GitHub's deployments list shows only `cloudflare-staging`, so Vercel is building previews, not serving staging or production. `docs/decisions/hc-02-policy-pack.md` section 10 lists it as "Vercel (if still used), synthetic data only".

What to do: open https://vercel.com/bumbmatei-sys-projects/harvest-v2 **→ Settings → Notifications** and turn on email for **failed deployments** to `<founder-email>` **(confirm)**, or, if you no longer want it, **Settings → Git → Disconnect** (a decision for you; nothing in the repo depends on it).

Alert goes to: `<founder-email>` (the Vercel account email).

### 1.7 Neon (free plan)

Neon has no alert rules on the free plan that we know of **(not verified: https://neon.com/docs/introduction/plans)**. What you can do for free:

1. https://console.neon.tech **→** the project **→ Monitoring** or **Dashboard** for storage, compute hours and connections **(confirm; some of the metrics views may be paid-plan only)**.
2. **Settings → Notifications** (or your account **Profile → Notifications**) for any email Neon offers about usage limits **(confirm it exists)**.
3. Free-plan compute scales to zero after a few minutes idle, so the first request after quiet is slow; the uptime check's retries (below) allow for that. Our Neon sizing note is in `docs/setup/cloudflare-production.md`.

Alert goes to: `<founder-email>` (the Neon account email), if Neon sends anything at all.

## 2. The uptime check we own

`.github/workflows/uptime-staging.yml`:

- runs at minutes 7 and 37 of every hour (every 30 minutes; off the busy :00 and :30 marks) and by hand (**Actions → Uptime staging → Run workflow**);
- asks `https://staging.theharvestos.com/sign-in` and `/manifest.webmanifest` (origin read from `cloudflare/staging.json`), three tries each, 15 seconds apart, 20 seconds per try;
- **fails the run** if either does not answer HTTP 200; the failed-run email from 1.4 is the alert;
- sends nothing else, uses no secret, calls no third-party service, needs only read access to one file.

Behaviour to know (all **(confirm)** against GitHub's page on scheduled workflows, https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule):

- scheduled runs only run for the default branch, and can start several minutes late at busy times;
- GitHub switches scheduled workflows off after a long stretch with no activity in the repository (60 days is what we remember); if this repo ever goes quiet that long, re-enable it from the Actions tab;
- the person who last changed the cron line is the one GitHub notifies about scheduled failures. After merging, make sure the founder's account made that last change, or re-save the workflow from the founder's account.

It does not check the database, sign-in or production. Adding `/api/health` to it would check the database, and would also wake Neon's compute on every run (every 30 minutes): your choice, since it uses free compute hours. When production exists, add a second job with the production origin from `cloudflare/production.json`; that is a separate change.

## 2a. When something fails (U01-12)

**Who does what.** The founder receives every alert and is the support owner: reads it, decides whether people need to be told, and asks an engineer (or an engineering session) to look. The engineer looks in Workers Logs (1.3) for the lines below and reports what was found; nobody else has production access. There is no on-call rota and no paid paging.

| Log line | Means | First step |
| --- | --- | --- |
| `request_failed` with `route`, `code` | a request answered 500; `code` is the database's error code or `none` | same route and code repeating: check the last deploy, then the database |
| `health_check_failed` | the app cannot reach its database | Neon status and the Hyperdrive setting |
| `job_failed` with `kind`, `status` | a background job failed; `dead_letter` will not retry by itself | fix the cause, then replay the job |
| `outbox_flush_failed`, `jobs_command_failed` | queued work was not handed on | run the drain again; if it repeats, the database |
| `email_delivery_failed` with `provider`, `reason` | a message (sign-in codes included) was not sent | the mail provider's dashboard |
| `auth_error`, `auth_warn` | the sign-in library reported a problem | try signing in; check the mail line above |
| `account_delete_objects_pending` with `count` | stored files of a deleted account remain | delete them by hand; nothing retries |
| `*_webhook_store_failed`, `newsletter_callback_failed`, `community_email_feedback_failed` | a provider's notice was not stored | the provider retries; check it arrives |
| `Migration failed` with a code (in the migration run, not Workers Logs) | the database change did not apply | stop the deploy; restore plan in `database-backups.md` |

No line carries a name, address, id, message text or token.

**Not covered without an account or a paid service:** an alert raised by these log lines themselves (the free plan has no log alerts we know of, so they are read, not pushed), and error tracking with stack traces.

## 3. Cloudflare data processing agreement

See `docs/decisions/cloudflare-dpa-review.md`: what personal data Cloudflare handles, where its terms are published, and what you must accept in the dashboard.

## 4. What you must click (short list)

1. Cloudflare → **Notifications → Add**: every Workers error or failure notification your plan offers, for `harvest-staging` (1.1). Keep the email destination only.
2. Cloudflare → `harvest-staging` → **Observability**: confirm Workers Logs say enabled (1.3). Look, do not change.
3. GitHub → **Settings → Notifications → System → Actions**: email for failed workflows (1.4).
4. GitHub repository → **Settings → Advanced Security**: Dependency graph, Dependabot alerts, Dependabot security updates (1.5).
5. GitHub → **Actions → Uptime staging → Run workflow** once after the PR merges, to see it pass, and re-save the schedule from your account if GitHub says the wrong person is notified (section 2).
6. Vercel → project `harvest-v2` → **Settings → Notifications** (or **Git → Disconnect**) (1.6).
7. Neon → look at Monitoring and Notifications; change nothing (1.7).
8. Cloudflare → read and accept the data processing terms as described in `docs/decisions/cloudflare-dpa-review.md`, and tell us the date.

If any screen says **Upgrade**, **Add payment method** or shows a price, stop there and tell us.
