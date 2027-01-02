# Every server switch (U01-02)

Read from the repository on 22 Dec 2026; `tests/unit/switch-list.test.ts` fails when the code and this list differ. **This is what the code and the committed deploy configuration do.** Anything that can only be set in a hosting dashboard (Worker secrets and variables, GitHub environment settings) is marked *founder to confirm*. Nothing here turns anything on. The gates are in [the activation register](../decisions/hc-02-activation-gates.md); [feature-flags.md](feature-flags.md) keeps the longer notes.

## The four places code runs

| Name | What sets it | Where its values come from |
| --- | --- | --- |
| Local | `npm run dev`; browser tests use `scripts/e2e-server.ts` (`HARVEST_ENV=test`, a throwaway database) | your shell or `.env.local` |
| Staging | `HARVEST_ENV=staging`, a production Next build | `tests/cf07/prepare-staging.ts` (committed), plus Worker secrets |
| Production | `HARVEST_ENV=production`, a production Next build. **Not activated**: the Hyperdrive id and sender in `cloudflare/production.json` are placeholders that the deploy script refuses | `scripts/cf-prepare-production.ts` (committed), plus Worker secrets |
| Vercel | previews only | *founder to confirm* (project settings) |

Committed staging variables: `HARVEST_ENV`, `BETTER_AUTH_URL`, `HARVEST_PRODUCTION_ORIGIN`, site addresses, `EMAIL_*`, `HARVEST_WEB_VITALS=enabled`, `HARVEST_EVENT_CHECKINS=1`, `HARVEST_NEWSLETTER_AUTOMATIONS=1`, `HARVEST_COMMUNITY_LIVE_COMMENTS=enabled`, `HARVEST_COMMUNITY_LIVE_CONTROL_ROOM=enabled`, `HARVEST_DOCS_PUBLIC=synthetic`, `HARVEST_PUBLIC_REPORTS=enabled`.
Committed production variables: `HARVEST_ENV`, `BETTER_AUTH_URL`, `HARVEST_PRODUCTION_ORIGIN`, site addresses, `APP_DATABASE_NAME`, `EMAIL_FROM`, `EMAIL_PROVIDER`, `NEXT_TELEMETRY_DISABLED`, `HARVEST_PUBLIC_REPORTS` (from `CF08_PRODUCTION_PUBLIC_REPORTS` in `cloudflare/production.json`, today `disabled`), `HARVEST_TOTALS_REPORT` (from `CF08_PRODUCTION_TOTALS_REPORT`, `disabled`). **No `HARVEST_*` feature switch is turned on for production.** *Founder to confirm that none has been added by hand in the Cloudflare dashboard.*

"Screens rule" below means `screensOpen()`: on in a non-production build and on staging, off on production (`src/server/staging-screens.ts`).

## Screens and features

"Off" means the pages and their API answer "not found".

| Switch | Default | Local | Staging | Production | Opens | Waits for |
| --- | --- | --- | --- | --- | --- | --- |
| `HARVEST_COMMUNITIES` | unset | on | on | off unless `enabled` | Communities, Discover, and what needs them | founder activation (ADR 0013 §11); real uploads also need a malware scanner |
| none (screens rule) | – | on | on | off | Events, link in bio, Docs, free catalog and Bible, Office (test provider), Social (test provider), community chat, Live, member profiles, newsletter screens, Ways to give, give page, fundraising, blog, church directory, video thumbnail suggestions | each module's own gate; several also refuse `HARVEST_ENV=production` |
| `HARVEST_PUBLIC_REPORTS` | unset | on (`disabled` turns it off) | on | off (`disabled`; `enabled` turns it on) | "Report" on public pages (link in bio, give page, fundraiser page); off hides the link and the address answers 404 | activating those pages |
| `HARVEST_TOTALS_REPORT` | unset | off unless `enabled` | off | off (`disabled`; `CF08_PRODUCTION_TOTALS_REPORT`) | the first week totals page under `/platform` for Harvest staff (counts only) | **turn on only after the privacy review** |
| `HARVEST_DOCS_PUBLIC` | unset | off unless `synthetic` | on | off | public read-only Docs links | Docs activation |
| `HARVEST_EVENT_CHECKINS` | unset | off unless `1` | on | off | event check-in | Events activation |
| `HARVEST_SIGNUP_BY_INVITATION` | unset | off unless `enabled` | off (on for the beta, by hand) | off (on for the beta, by hand) | a new address gets a sign-in code and an account only if it is on Harvest's list (`scripts/signup-list.ts`) or an invitation waits for it; existing accounts are unaffected | the founder |
| `HARVEST_LEGAL_PAGES` | unset | off unless `enabled` | off | off (`LEGAL_PAGES_PUBLISHED = false`) | draft terms, privacy and community guidelines, their links, and the question to agree | finished texts and founder approval |
| `HARVEST_NEWSLETTER_AUTOMATIONS` | unset | off unless `1` | on (screens only) | off | automation screens | newsletter activation |
| `HARVEST_COMMUNITY_LIVE_COMMENTS` | unset | off unless `enabled` | on | off | live comments | Live activation |
| `HARVEST_COMMUNITY_LIVE_CONTROL_ROOM` | unset | off unless `enabled` | on | off | host control room | Live activation |
| `HARVEST_COMMUNITY_LIVE_PRAYER` | unset | off unless `enabled` (development or test only) | off | off (refused by the code) | collecting prayer requests | HC-DEC3/4/5, pack §12 |
| `HARVEST_FILE_SCAN` | unset | off unless `test` | off | off | with `test`, every upload is held ("being checked") until the **pretend** virus check releases or blocks it; refused on staging and production, whatever it says | a real scanner and the founder's go |
| `HARVEST_PUBLIC_FILE_SCAN` | unset | off unless `enabled` | off | off unless `enabled` | says a real malware check releases public uploads; without it the public "Public PDFs" block is not offered and serves nothing. Needs `HARVEST_FILE_SCAN` on as well | a wired malware scanner |
| `HARVEST_LINK_IN_BIO` | unset | on | on | off (the screens rule; no value opens it) | link in bio; `disabled` turns it off, which the earlier-editor CI job uses | link in bio activation |
| `HARVEST_UNIFIED_NAV` | unset | on | on | off unless `enabled` | the newer phone menu; `disabled` restores the old one | founder approval of the phone rework |
| `HARVEST_PHONE_MENU` | on | on | on | **on** | Harvest Mobile phone menu; `disabled` is the emergency off switch | approved 4 Dec |
| `HARVEST_SHELL_MODES` | on | on | on | **on** | shell modes; `disabled` turns them off | – |
| `HARVEST_PLAN_ENFORCEMENT` | unset | off | may be set (*founder to confirm*) | off (`enforced` turns it on) | refusing actions over plan limits (`enforced`) | founder approval |
| `HARVEST_ASSISTANT` | unset | off | off | off | the AI assistant (`enabled`) | AI activation |
| `HARVEST_ASSISTANT_PANEL` | unset | a browser cookie can show it | off | off unless `enabled` | the assistant panel only; no model calls | AI activation |
| `HARVEST_AI_LIVE_MODELS`, `HARVEST_AI_TOOL_EXECUTION` | unset | off | off | off | real model calls; the assistant acting (both also need `HARVEST_ASSISTANT`) | AI activation and budget |
| `HARVEST_UI_SHOWCASE` | unset | off unless `1` in development | off | off (refused by the code) | `/dev/ui` | – |
| `HARVEST_PEOPLE_FEATURES` | unset | off unless `all` | may be set (*founder to confirm*) | off (refused: the deploy script stops) | every People feature on in a newly made ministry | testing only |
| `NEXT_PUBLIC_MAP_TILES` (read at build) | unset | off; browser tests use a local file | the file named by `CF07_STAGING_MAP_FILE` in `cloudflare/staging.json` (whole world up to zoom 10) | off unless set in the build (*founder to confirm*) | street maps; without it the screens have no street layer | map tile hosting |
| `SUPPORT_EMAIL` | unset | unset; browser tests set a test address | from `CF07_STAGING_SUPPORT_EMAIL` | from `CF08_PRODUCTION_SUPPORT_EMAIL` | the help link; left out when unset or not an address | – |
| `HARVEST_WEB_VITALS` | unset | off | **on** | off | speed reports from real visits (`/api/vitals`) | a rate-limit rule before production |

## Uploads

| Switch | Local | Staging | Production | Effect |
| --- | --- | --- | --- | --- |
| `FILES_REQUIRE_SCAN_PRIVATE` | unset (tests set `false`) | unset (*founder to confirm*): private files whose scan was skipped are released | always required, whatever the variable says | when anything but `false`, a private file needs a clean scan before release. No malware scanner is wired |

Storage limit (migration 0397, no switch, the same everywhere): 10 GiB of files per ministry and 300 uploads per person per day, held by the database in `storage_limit_values()`. It wins over the 50 GB social upload total during the beta. **Before paid plans open it must follow the plan's file amount** (the Max plan includes 50 GB).

## Keys

| Name | Local | Staging | Production | Effect |
| --- | --- | --- | --- | --- |
| `HARVEST_STAFF_CHECK_KEY_V1` (and `HARVEST_STAFF_CHECK_KEY_V2` while rotating) | browser tests make one; else your `.env.local` | Worker secret, not set yet | Worker secret, not set | 32 random bytes in hex. Encrypts the Harvest team's authenticator secrets and hashes recovery codes. Without it nobody can set up or pass the second check by code, so the team area stays closed |

## Intake, sending, money

Where live work is kept off by a constant, so that no variable can open it, the constant is named: `CRM_FORMS_PRODUCTION_ENABLED`, `BIO_MESSAGES_PRODUCTION_ENABLED`, `COMMUNITY_EMAIL_LIVE_DELIVERY`, `BOOKING_EMAIL_LIVE_DELIVERY`, `CONNECT_INVITATION_LIVE_DELIVERY`, `CAMPAIGN_INVITATION_LIVE_DELIVERY`, `INVITATION_DELIVERY_LIVE`, `LIVE_NEWSLETTER_ENABLED`, `SOCIAL_INTEGRATION_ENABLED`, `ZERNIO_LIVE_NETWORK`, `LEGAL_PAGES_PUBLISHED` (all `false`).

| Switch | Local | Staging | Production | Opens | Waits for |
| --- | --- | --- | --- | --- | --- |
| `HARVEST_CONNECT_INTAKE` | `synthetic`, only with a loopback `harvest_test` database and a test key | off (refused) | off (refused) | Connect intake with fake people | HC-DEC1–5 |
| `HARVEST_CHURCH_REFERRALS` | as above, `synthetic` | off | off | church referrals | referral gate |
| `HARVEST_CRM_FORMS` | `synthetic`, as above | off (refused) | off (`CRM_FORMS_PRODUCTION_ENABLED = false`) | hosted forms | HC gates |
| `HARVEST_LINK_IN_BIO_MESSAGES` | `synthetic`, as above | off (refused) | off (`BIO_MESSAGES_PRODUCTION_ENABLED = false`) | "Message me" | HC gates |
| `HARVEST_BOOKING` | `synthetic`, as above, with `HARVEST_BOOKING_TEST_KEY` | off (refused) | off (`BOOKING_PRODUCTION_ENABLED = false`) | visitors booking a meeting | HC gates |
| `HARVEST_BOOKING_MAIL` | `synthetic`, as above | off | off | booking mails; off, the page says nothing was emailed | HC gates |
| `HARVEST_COMMUNITY_EMAIL` | `test` with a mailbox file, loopback | off | off (`COMMUNITY_EMAIL_LIVE_DELIVERY = false`) | community email job | provider choice |
| `HARVEST_NEWSLETTER_PROVIDER` | `synthetic` (default) | – | – | only the fake provider exists | provider choice |
| `HARVEST_NEWSLETTER_WORKER_ENABLED`, `HARVEST_NEWSLETTER_AUTOMATIONS_WORKER_ENABLED`, `HARVEST_NEWSLETTER_CALLBACK_ENABLED`, `HARVEST_NEWSLETTER_DOMAIN_RECHECK_ENABLED`, `HARVEST_NEWSLETTER_RETENTION_ENABLED` | `1` in development or test | off (refused) | off (refused) | newsletter background jobs | newsletter activation |
| `SES_DOMAIN_API_ENABLED` | unset (off) | off unless `1` | off unless `1` | SES v2 domain identity API calls | separated control-plane IAM credentials and founder approval |
| `SES_CONTROL_ACCESS_KEY_ID`, `SES_CONTROL_SECRET_ACCESS_KEY` | unset | Worker secret (separate from `SES_ACCESS_KEY_ID`) | Worker secret (separate from `SES_ACCESS_KEY_ID`) | control-plane IAM credentials for domain and tenant management (must differ from `SES_ACCESS_KEY_ID`; no `ses:SendEmail`) | AWS IAM setup and founder approval |
| `HARVEST_SOCIAL_PUBLISHER` | `test` | off | off | social publish, inbox and analytics jobs against the fake provider | provider activation |
| `HARVEST_SOCIAL_AUTO_DM_KEY` | 64 hex characters, local worker | unset | off | the automatic social messages job (fake provider only) | social activation |
| `HARVEST_WEBHOOK_DELIVERY` + `HARVEST_WEBHOOK_SIGNING_KEY` | off | off (refused) | off unless `enabled` with a key (*founder to confirm absent*) | outgoing CRM webhooks | founder approval |
| `HARVEST_SYNTHETIC_WEBHOOKS`, `HARVEST_SYNTHETIC_MINISTRY_PAYMENTS` | development or test only | off (refused) | off (refused) | fake callbacks and payments | payment provider choice |
| `STAGING_REAL_EMAIL_ALLOWLIST` with `STAGING_REAL_EMAIL_FROM` and the `SEND_EMAIL` binding | – | real sign-in codes to the listed addresses (*founder to confirm* the list) | ignored | staging sign-in mail through Cloudflare | approved 12 Dec |
| `EMAIL_LIVE_STAGING=1` with `EMAIL_STAGING_ALLOWLIST` | – | a second, separate transport to listed addresses (*founder to confirm* unset) | off (refused: staging only) | the staging email transport (`staging-email-transport.ts`) | founder approval |
| `EMAIL_PROVIDER` | mock in browser tests | `resend` into the test mailbox by default | `resend` until set to `cloudflare` | who sends sign-in codes | founder, at cut-over |

**Blocking before automatic DMs are ever switched on:** a STOP reply is not stored; only the one matching job is skipped. See [the activation register](../decisions/hc-02-activation-gates.md#activation-prerequisites-outside-the-five-decisions).

## Background jobs and clean-ups (all off; nothing is scheduled)

| Switch | Runs when | Waits for |
| --- | --- | --- |
| `RETENTION_JOBS_ENABLED=1` (with `WORKER_DATABASE_URL`) | `npm run retention:jobs` (also removes restore records after 30 days) | HC-DEC4 activation and a schedule; **real data only when this runs daily** |
| `RESTORE_JOURNAL_EXPORT_ENABLED=1` (with `WORKER_DATABASE_URL`, `RESTORE_JOURNAL_KEY`, `RESTORE_JOURNAL_S3_*` or `RESTORE_JOURNAL_DIR`) | `npm run restore-journal:export` | the founder's bucket, key and 5-minute schedule |
| `HARVEST_RIGHTS_RETENTION_ENABLED=1` | rights-register purge | same |
| `HARVEST_HELP_RETENTION_ENABLED=1` (with `WORKER_DATABASE_URL`) | `npm run retention:help`: fixed Help reports leave 12 months after the last message | a schedule; never in production until the collection gate |
| `HARVEST_CHAT_PURGE_WORKER_ENABLED=1`, `HARVEST_EVENT_COVER_CLEANUP_ENABLED=1` | their scripts | worker schedule |
| `HARVEST_BIO_GALLERY_CLEANUP_ENABLED=1`, `HARVEST_SOCIAL_UPLOAD_CLEANUP_ENABLED=1`, `HARVEST_COMMUNITY_LIVE_HEARTBEAT_PURGE=enabled` | their scripts, never in production | worker schedule |
| `HARVEST_BLOG_PUBLISH_ENABLED=1`, `HARVEST_EXTERNAL_BLOG_WORKER=test` | development, test or preview | blog activation |
| `HARVEST_CONTACT_ROTATION_ENABLED=1`, `HARVEST_CRM_IDENTIFIERS_ENABLED=1` | key maintenance scripts, never in production | key runbooks |

The Worker also has its own job schedule in `src/worker/jobs/dispatch.ts`. It is closed by constants (below) and no trigger is configured. Its `cleanup` job includes the retention rules and removing expired restore records; exporting those records is not in it. `npm run cleanup:check` (with `WORKER_DATABASE_URL`) only reads, and prints an alert line for each clean-up that failed or has not run for two days.

## Hard-off constants

These are `false` in the code. No variable or dashboard setting can turn one on: it takes a reviewed code change.

| Constant | Keeps off |
| --- | --- |
| `WORKER_CRON_ENABLED`, `WORKER_QUEUE_ENABLED` | the Worker's scheduled and queued jobs |
| `CLEANUP_ENABLED` | the one clean-up schedule: every retention limit the app promises ([what it runs](../acceptance/cleanup-schedule.md)) |
| `SOCIAL_PUBLISH_JOB_ENABLED`, `SOCIAL_INBOX_JOB_ENABLED`, `SOCIAL_ANALYTICS_JOB_ENABLED`, `SOCIAL_ANALYTICS_REFRESH_ENABLED`, `SOCIAL_AUTO_DM_SENDER_ENABLED`, `SOCIAL_HUMAN_REPLY_ENABLED`, `SOCIAL_AUTO_DM_JOB_ENABLED`, `SOCIAL_INTEGRATION_ENABLED`, `ZERNIO_LIVE_NETWORK` | social accounts, posting, inbox, replies and automatic messages |
| `NEWSLETTER_AUTOMATIONS_JOB_ENABLED` | the email series steps |
| `FILE_SCAN_JOB_ENABLED` | the virus check's retries and seven-day limit |
| `ADS_INTEGRATION_ENABLED`, `ADS_AUDIENCE_UPLOAD_ENABLED`, `ADS_CONVERSIONS_SEND_ENABLED`, `ADS_LEAD_FORM_PUBLISH_ENABLED`, `ADS_RESULTS_SYNC_ENABLED`, `ZERNIO_ADS_LIVE_NETWORK` | ads |
| `INTEGRATION_ENABLED`, `OFFICE_INTEGRATION_ENABLED`, `OFFICE_MAIL_SEND_ENABLED`, `OFFICE_CALENDAR_WRITE_ENABLED`, `OFFICE_FILE_EXPORT_ENABLED`, `OFFICE_LIVE_NETWORK` | connected mail, calendar and files |
| `COMMUNITY_EMAIL_LIVE_DELIVERY`, `COMMUNITY_EMAIL_FEEDBACK_ENABLED`, `BOOKING_EMAIL_LIVE_DELIVERY`, `CONNECT_INVITATION_LIVE_DELIVERY`, `CAMPAIGN_INVITATION_LIVE_DELIVERY`, `INVITATION_DELIVERY_LIVE`, `LIVE_NEWSLETTER_ENABLED`, `SES_TENANT_MANAGEMENT_ENABLED`, `CRM_NOTIFICATION_EMAIL_ENABLED`, `CRM_NOTIFICATION_PUSH_ENABLED` | sending to real people and AWS SES Native Tenant Management (hard-off until explicit founder approval) |
| `CRM_FORMS_PRODUCTION_ENABLED`, `BIO_MESSAGES_PRODUCTION_ENABLED`, `BOOKING_PRODUCTION_ENABLED` | collecting from real people |
| `SERVING_INVITATION_LIVE_DELIVERY` | mailing serving invitations; the leader shares the link |
| `CONNECT_LIVE_ENABLED` | real ministry payments |
| `MANAGED_KEY_SERVICE_ENABLED` | a managed key service |
| `DISCOVER_SERVER_ENABLED`, `COMMUNITY_ACQUISITION_COUNTING_ENABLED` | public Discover and visit counting |

## Test sign-in and fake data (must be impossible in production)

| Switch | Works only when | Production |
| --- | --- | --- |
| `QA_PREVIEW_TOKEN` (test sign-in shortcut) | local test server, or a preview or staging Worker | the production Worker refuses to start |
| `HARVEST_QA_SIGN_IN`, `QA_SIGN_IN_SECRET`, `QA_SIGN_IN_HELPER_SECRET` | a Vercel preview or a local test database | any Worker refuses to start; a production build answers 503 to sign-in |
| `HARVEST_E2E_MOCK_EMAIL`, `HARVEST_E2E_MAILBOX` | browser tests | diagnostics and direct-add are closed |
| `E2E_SKIP_BUILD=1` | opt-in skip of `npm run build` in `scripts/e2e-server.ts` when `E2E_SERVER=production` and a verified pre-built `.next/e2e` artifact is already present; fails closed if `BUILD_ID` or `build-manifest.json` is missing/invalid | never used (local test runner only) |
| `HARVEST_PEOPLE_FEATURES=all` (new ministries start with every People feature) | staging and tests | the production config refuses it |
| `HARVEST_DEMO_SEED` (`npm run demo:seed`; `HARVEST_DEMO_DEBUG` prints error detail) | a loopback `harvest_test*` database | refused |
| `npm run qa:preview-seed` (`QA_PREVIEW_MEDIA=1` also uploads pictures to a loopback store) | test, or the listed preview and staging database hosts | refused |
| `npm run qa:seed` | the listed preview database host | refused |

Synthetic webhooks are refused the same way. Proven by `tests/unit/u01-production-refusals.test.ts`. Keys and secrets are not switches and are not listed here (`docs/setup/cloudflare-production.md`).

## Migrations

The latest migrations are those at the end of `drizzle/meta/_journal.json`; numbers have gaps. `main` and `ui-rework` end at different migrations; `ui-rework` goes to `main` with the rework. A new migration must be above the base branch's last one in number and in time (`scripts/check-journal-order.ts`, run by CI on pull requests). Staging's applied journal can only be read from its database: *founder to confirm*. **No migration has been applied to production.**

## Sign-in limits

Numbers, not switches. Set them as **secrets** of the Worker (the values are not written in this public repository): a deploy keeps secrets, and removes a plain variable typed into the dashboard. After each deploy the workflow names, never shows, the limit settings that are missing. Left out, the built-in values apply and there is no hourly limit and no daily total.

| Setting | What it limits |
| --- | --- |
| `HARVEST_SIGNIN_SEND_PER_MINUTE` | Asking for a code, from one internet address, in a minute |
| `HARVEST_SIGNIN_SEND_PER_HOUR` | The same, in an hour |
| `HARVEST_SIGNIN_CHECK_PER_MINUTE` | Typing a code to sign in, from one address, in a minute |
| `HARVEST_SIGNIN_REQUESTS_PER_MINUTE` | Every other sign-in request from one address in a minute (reading the session is not counted) |
| `HARVEST_SIGNIN_MAIL` | `off`: no sign-in code is mailed, whatever the numbers say |
| `HARVEST_SIGNIN_MAILS_PER_DAY` | Sign-in code mails for the whole app in 24 hours; a `sign_in_mail_alert` log line is written at half |

The limits for one email address are fixed in code (`otpPolicy`) and are not settings.

## Read limits

Numbers, not switches (the values are not written in this public repository). Left out, there is no limit. One internet address may be a whole congregation, so set them well above what that many people do in a minute; members' pictures of their communities are counted too, so a congregation on one wifi shares that budget.

| Setting | What it limits |
| --- | --- |
| `HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE` | Public community, giving-page and product pictures, from one internet address, in a minute |
| `HARVEST_CALENDAR_FEED_READS_PER_MINUTE` | Reading one calendar link, from one internet address, in a minute |

## Download limit

A number, not a switch, set as a secret of the Worker (the value is not written in this public repository). Left out, there is no limit. The download buttons ask first and show the refusal's words with the time to wait; a link opened without script, or in a new tab, gets the refusal as a short file. Privacy request files are counted apart, with the same number.

| Setting | What it limits |
| --- | --- |
| `HARVEST_EXPORTS_PER_HOUR` | Data files one account downloads (CSV, document and rights exports) in an hour, across every ministry |

