# Server feature flags

Flags are read on the server at request time. Merging a slice never activates it; only the founder does. The full list of switches, with their value in each environment, is in [switches.md](switches.md).

| Variable | Module | Off when | On when |
|---|---|---|---|
| `HARVEST_PHONE_MENU` | Harvest Mobile phone menu (top bar with avatar, section pills and search; page pills with the + button; bottom tabs), below 1024px in the ministry app | `disabled` (emergency off switch: the earlier breadcrumb top bar and sidebar toggle come back) | Unset or any other value, in every environment: the default phone layout since the founder approved it on 4 Dec 2026 |
| `HARVEST_COMMUNITIES` | Communities (ADR 0013 §11) | `NODE_ENV=production` and the variable is unset or any other value | `enabled`, or any non-production `NODE_ENV` (local development, tests) |
| `HARVEST_PLAN_ENFORCEMENT` | Ministry plan limits and paid-feature gates (PR #589; `docs/setup/plan-enforcement.md`) | Unset or any value other than `enforced`: nothing is refused, in every environment | `enforced`. Staging may set it; production stays off until the founder approves |

## Staging: every screen on (founder, 13 Dec 2026)

The staging Worker is a production Next build (`NODE_ENV=production`) with `HARVEST_ENV=staging`. Screen gates use `screensOpen()` (`src/server/staging-screens.ts`): on in any non-production build and on the staging Worker, off on the production Worker (`HARVEST_ENV=production`) and on Vercel production. Communities, Discover, the catalog and Bible screens, Events, link in bio, Articles, Docs (and their read-only public links), the newsletter screens and automations, Ways to give, Fundraising, `/give`, the directory, Office, Social (fake provider), community chat, Live (comments and control room), member profiles and video thumbnail suggestions all show on staging. `tests/cf07/prepare-staging.ts` also sets `HARVEST_EVENT_CHECKINS=1`, `HARVEST_NEWSLETTER_AUTOMATIONS=1`, `HARVEST_COMMUNITY_LIVE_COMMENTS=enabled`, `HARVEST_COMMUNITY_LIVE_CONTROL_ROOM=enabled` and `HARVEST_DOCS_PUBLIC=synthetic`. Those five switches are optional on staging. Every response through the staging app Worker, including buffered APIs and redirects, carries `X-Robots-Tag: noindex, nofollow`. Uploads whose scan was skipped are released on staging, as in development.

Still off on staging: sending (email beyond the staging allowlist, social posts, invitations, newsletters, webhooks), public intake ("Message me", hosted forms, Connect intake, church referrals, public newsletter sign-up, the public giving reports), payments, AI model calls and the assistant panel, live prayer collection and every background job.

While Communities are off, the owner pages, the public pages (`/communities/:slug` and the member area: forum, posts, members, about), `/discover` and `/account/communities` return not found, the navigation entry and account links are hidden, and every Communities API (owner, join, Discover, invitations, applications, the applicant's own application, forum posts, replies, likes, moderation, member files, forum categories, reports and the moderation page) returns 404 before authentication. A staging deployment built with `NODE_ENV=production` also needs `HARVEST_COMMUNITIES=enabled` to show them.

## Member uploads (PR 4b)

Forum covers and attachments are released only when the file scanner returns `clean`. Outside production a `skipped` verdict is also released so the feature can be developed and tested. In production, uploads stay quarantined until a real malware scanner is wired: an activation gate for Communities.

The notification bell, its settings and the welcome card (C15a) sit behind the same flag, and their routes under `/api/communities/:slug/notifications` return 404 while it is off. Activation gate: schedule `npm run communities:purge-notifications` daily, next to `communities:purge-applications`, so read notifications are deleted 90 days after they were read. Email (C15b) is backend only and test-mode only: `npm run communities:send-email` refuses to run unless it connects as the dedicated `harvest_worker` role through `WORKER_DATABASE_URL` (`docs/setup/worker-role.md`), `HARVEST_COMMUNITY_EMAIL=test`, `HARVEST_COMMUNITY_TEST_MAILBOX` names a file and the site origin is localhost, and the live sender is hard-disabled in code. Activation gates: provision the worker role, choose and review an email provider, enable the sender in a separate change, schedule the worker every few minutes, and build the unsubscribe page and the frequency control. Until then no community email is sent.

## Community chat (C11)

`communityChatEnabled()` requires `NODE_ENV !== "production" && communitiesEnabled()`.
There is no production environment switch: chat routes return 404 before authentication/database creation even when `HARVEST_COMMUNITIES=enabled` in production. Services enforce the same gate; turning a community's chat off retains its data. A separate founder-approved activation PR is required to change this posture.

Before real chat: provision the restricted worker role and apply its migration grants, schedule and monitor purge/failure health (the executable loop is C11d), privacy/legal review (the `chat-erasure` hook is built: `public.account_delete`, migration 0136), and supply per-IP/global request limits/bot controls. Attachments stay deferred until the production scanner exists. C11a adds worker-only SQL functions, not a scheduler. HC-02 decisions remain UNAPPROVED; merging chat approves none of them.
