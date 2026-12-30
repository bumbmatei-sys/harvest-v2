# Wave 4 — PR #1165 Reconciliation & Private Beta Readiness Pack

> **Status:** Engineering reconciliation and operational readiness pack based on `origin/main` @ `538b282e` (29 December 2026).
> **Disclaimer:** This document is **not legal advice** and **does not claim legal compliance** with GDPR, ePrivacy, CCPA, charity/tax law, or any other regulation. **Physical-device manual acceptance has NOT been completed** and must not be marked passed from browser emulation alone. Do not deploy to production, run live migrations, or activate gated external services without explicit founder approval.

See also: [wave3-production-readiness.md](wave3-production-readiness.md), [wave3-legal-privacy-readiness.md](wave3-legal-privacy-readiness.md), [wave4-founder-manual-acceptance.md](wave4-founder-manual-acceptance.md), [handoff-codex.md](../plans/handoff-codex.md), [when-something-breaks.md](../runbooks/when-something-breaks.md), [database-backups.md](../runbooks/database-backups.md).

---

## Current private-beta readiness — 30 December 2026

**Internal testing: GO (synthetic data only). Real-data private beta: NO-GO until the remaining gates below are signed off. Paid public launch: NO-GO.** This section supersedes earlier operational-status statements in the historical Wave 4 reconciliation; it does not change the 57-point scope.

### Completed / verified

- [x] Waves 1–5 and PRs #1212, #1213, #1216, #1217, #1218 merged; send-once #1120 scope ported by #1212. No live bulk email or paid integrations enabled.
- [x] Staging migrations 0428–0434 applied: read-only Neon journal check on `cf-staging` returned 403 rows, latest timestamp `1798490832000` (0434). Pre-migration snapshot retained. [Restore drill evidence](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8215766752): point-in-time database restore matched 449 tables, 2 sequences and 15,742 schema objects. External file recovery and restore-journal replay are still outstanding; do not mark the full recovery runbook passed.
- [x] Production Neon branch exists in Frankfurt; restricted DB roles provisioned with worker login disabled (recorded in #1165). Current compute is 0.25 CU min/max, not the previously planned ≥1 CU.
- [x] Production Hyperdrive `harvest-production-app` exists, caching disabled; guard configuration is in open PR #1219. R2 `harvest-production-files` created (private per #1165 evidence); confirm access policy at final deploy.
- [x] Cloudflare Email primary and Resend backup on `mail.theharvest.io`: DNS ready/verified, Resend sending-only domain (EU West, receiving and tracking off), free plan retained, root Spacemail unchanged. Both one-time direct provider test messages reached `hello@theharvest.io` (founder confirmed). Primary limit at verification: 200/day.
- [x] Production-only Resend credential `Harvest production backup` created with sending access restricted to `mail.theharvest.io`; `RESEND_API_KEY` stored in encrypted Cloudflare `harvest-secrets`, Workers scope, API status active. No key in repo, logs, or comments. Not bound to any Worker and the newly created key has not been used for a runtime test. No production Worker deployed.
- [x] Founder decision recorded in #1165: first 5–10 ministries receive complimentary Pro with usage limits enforced and paid integrations disabled. Max margin review deferred until beta telemetry.

### Remaining before real-data private beta (in order)

- [ ] Finish and independently review #1219: production Cloudflare sender/provider/reply-to, actual `RESEND_API_KEY` Secrets Store binding and async retrieval (or equivalent secure mechanism) compatible with Worker validation, manual backup switch/failover behavior and no duplicate sends on ambiguous outcomes. Test config/guard and controlled synthetic auth/OTP workflow; both direct-provider tests are complete but do not prove application routing. Do not bind to staging or deploy production without approval.
- [ ] Finish #1214 merge-disabled after exact-head CI/review (founder previously approved merge-disabled); 0435 has not been applied to staging. Keep cleanup, cron and queues OFF. If merged, rehearse and verify 0435 in staging before production migration.
- [ ] Decide whether to retain 0.25 CU for invite-only beta after measured load or provision the previously planned ≥1 CU with explicit cost approval; no compute upgrade assumed. Finalize restricted production roles/permissions and DB migration baseline.
- [ ] Create restricted `cloudflare-production` GitHub deployment environment with production approval protections; provision unique `BETTER_AUTH_SECRET`, `FILE_GRANT_SECRET` and any required runtime secrets; configure production alerts, DPA and an approved deploy token. Verify R2 private access.
- [ ] Provision write-only restore-journal storage and key, daily expiry/export/alerts; pass external-file recovery and deletion-journal replay in isolation. Keep destructive cleanup disabled; distinguish approved non-destructive recovery operations from general background jobs.
- [ ] Apply invite-only signup and complimentary Pro/plan enforcement configuration; verify tenant isolation, gated features and real auth delivery using synthetic test accounts. Keep live newsletter campaigns, automated comms, payments, ads, external integrations, public uploads and unapproved jobs disabled.
- [ ] Qualified legal/privacy review: complete DPIA/DPAs/transfer and tax/receipt retention decisions, company/legal page details, special-category/minors handling, and name breach-notification owner. No compliance claim on technical readiness alone.
- [ ] Physical acceptance on Galaxy S22 Ultra, Tab S9+, desktop and iPhone Safari if available using the [manual guide](wave4-founder-manual-acceptance.md); fix confirmed blockers. Re-baseline seeded staging performance if not already evidenced.
- [ ] Founder approval of exact release SHA, production migrations and deploy; no automatic production cutover. Verify /api/health, sign-in/invite gating, email, R2 access, monitoring and rollback before inviting real ministries.

**Not beta blockers if kept disabled:** optional directory map file; Amazon SES newsletter delivery, managed KMS for connected integrations, public-upload malware scan, live billing, paid-provider activation, Max margin and marketing/affiliate work. Verify log-retention/privacy needs with counsel before real data; paid launch requires the full policy. SES recommended setup later: dedicated `newsletter.theharvest.io` identity, Frankfurt (verify repo/provider region first), Easy DKIM DNS, SES production access, consent and list-unsubscribe, event publishing for bounces/complaints, scoped IAM and secure credentials. AWS public advertised rates: à la carte $0.10/1,000 recipients vs Essentials $0.16/1,000 (plus applicable extras); confirm actual account/region selection before changing pricing assumptions. [AWS pricing](https://aws.amazon.com/ses/pricing/) · [SES production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). No SES subscription or sending activation authorized.

---

## 1. Evidence-Based Reconciliation of PR #1165 (57 Points Total)

Summary across `origin/main` (`538b282e`):
- **42 points merged** across 12 pull requests: `#1172`, `#1182`, `#1183`, `#1187`, `#1188`, `#1190`, `#1191`, `#1192`, `#1193`, `#1194`, `#1195`, `#1196`.
- **2 points declined / parked:** `#6`, `#35`.
- **13 points tracked as open / partial / queued:** `#3`, `#26`, `#30`, `#39`, `#46`, `#48`, `#49`, `#50`, `#51`, `#53`, `#55`, `#56`, `#57L`.

### 1.1 Merged PR Evidence (`#1172`–`#1196`)

| PR | Commit | Scope merged into `main` |
| --- | --- | --- |
| `#1172` | `30cb560d` | Empty directories cleanup |
| `#1182` | `15e44694` | Editor fixes pack (forms, link-in-bio visibility, community preview, newsletter blocks, newsletter stability) |
| `#1183` | `9987b69a` | Pack Wave 1: stale lists, calendar speed, phone header/help/logo fixes (`#1167`, `#1168`, `#1170`, `#1171`) |
| `#1187` | `61b3380e` | Pack Wave 2: plain buttons, Forum icon, valid image uploads, Discover status (`#1184`, `#1185`, `#1186`) |
| `#1188` | `705d8162` | Wave 3 — Point 55: route skeleton, scroll memory, sheet/dialog overlays |
| `#1190` | `01aed54d` | Pack Wave 4, Point 40 & Wave 5: nav/chrome, Writing editor, personal directory & launch cleanup |
| `#1191` | `feabb37b` | Pack Wave 6: bottom bar glide, context `+` menu, church page, shared calendar (points 5, 22, 29, 37, 38) |
| `#1192` | `bba61b35` | Pack Wave 7: Point 56 fixes/UI, bank import & QR check-in fixes, beta docs (points 50, 51, 53, 56) |
| `#1193` | `9a54ec42` | Pack Wave 8: Point 57L plan allowances + onboarding & Point 52 Unicode PDF receipts |
| `#1194` | `75932116` | Wave 1: functional reliability (points 46, 48, 49, 50, 51, 57L) — includes `drizzle/0430`–`0432` |
| `#1195` | `1078f4a9` | Wave 2: UX, stability and performance (points 3, 26, 30, 39, 55, 56) |
| `#1196` | `538b282e` | Wave 3: security, production readiness, billing hygiene, animation polish — includes `drizzle/0433`–`0434` |

### 1.2 Classification of All 57 PR #1165 Points

#### A. Implemented & Verified (Code + Unit/Integration Evidence on `main`)
- **42 baseline merged points** from `#1172`, `#1182`, `#1183`, `#1187`, `#1190`, `#1191`, and `#1193` (including Point 52 Unicode PDF receipts, Points 5, 22, 29, 37, 38, Point 40, editor/form/link-in-bio/community/newsletter-block fixes, nav/chrome, personal directory, and launch cleanup). *(Totals across Section 1.2: `42` baseline merged + `5` of the `13` tracked items verified below + `5` in Section B + `2` in Section C + `1` in Section D + `2` declined/parked in Section E = **57 points**.)*
- **5 of the 13 tracked items now verified on `main`:**
  - **Point 46** — Discover refresh & workspace host metadata reliability landed in `#1194` (`75932116`, no migration).
  - **Point 48** — Volunteer reliability (ignore cancelled shifts in `hasServing` and archived services in `double_booked`) landed in `#1194` (`drizzle/0430_volunteer_double_booked_service_gone.sql`).
  - **Point 49** — Service sharing serialization with advisory lock and desktop retry button landed in `#1194` (no migration).
  - **Point 50** — Event RSVP & QR check-in idempotency and offline queue fixes landed across `#1192` and `#1194` (`drizzle/0429_event_rsvp_checkin_idempotency.sql`, `src/lib/event-checkin/queue.ts`, `tests/unit/event-checkin-queue.test.ts`).
  - **Point 51** — Finance reliability (campaign budget/money currency separation, giving statement CSV / bank import and export) landed across `#1192` and `#1194` (`drizzle/0432_campaign_budget_totals_currency.sql`, `src/server/campaign-budget.ts`, `src/server/campaign-money.ts`, `tests/unit/finance-reliability.test.ts`, `src/server/giving-statements.ts`, `src/server/giving-export.ts`, `src/server/giving-recurrences.ts`, `tests/integration/giving-statements.test.ts`).
- **Wave 3 Security / Readiness Additions (`#1196`)** — `drizzle/0433_auto_dm_opt_out.sql` + `src/server/social/auto-dm-worker.ts` (HMAC-hashed STOP opt-out storage & race-free check), `drizzle/0434_managed_ads_inflight_quota.sql` (in-flight quota guard), `src/server/recent-open.ts` (SQLSTATE-only error logging), `.github/dependabot.yml`, observability config in `scripts/cf-prepare-production.ts` & `tests/cf07/prepare-staging.ts`.

#### B. Implemented, Awaiting Manual Physical-Device Acceptance (5 tracked points)
All items below have merged code/tests on `main` (`#1188`, `#1192`, `#1195`, `#1196`) but **cannot be signed off until tested on physical hardware** via [wave4-founder-manual-acceptance.md](wave4-founder-manual-acceptance.md):
- **Point 3** — UX/navigation stability updates landed in `#1195` (`1078f4a9`).
- **Point 26** — Settings/dialog/sheet & editor interactions landed in `#1195` (`1078f4a9`).
- **Point 39** — Tablet/desktop/phone layout & report/campaign updates landed in `#1195` (`1078f4a9`).
- **Point 55** — Route skeleton, scroll memory, and sheet/dialog overlay stability landed across `#1182`, `#1188`, and `#1195` (`src/components/scroll-memory.tsx`, `src/components/newsletter/editor/canvas.tsx`, `src/components/blog/blog-editor.tsx`).
- **Point 56** — UI polish, Discover/phone navigation, and newsletter analytics batching landed across `#1192` and `#1195` (`src/server/newsletter-campaigns/analytics-overview.ts`, `tests/unit/newsletter-analytics-batch.test.ts`).
- **Wave 3 Animation Polish (`#1196`)** — Kanban drag, lesson progress, report stat cards (`tests/unit/wave3-animations.test.ts`) require touch/drag and reduced-motion spot-check on real devices.

#### C. Partially Completed (Code Present, Operational/Verification Work Remaining — 2 tracked points)
- **Point 53 (Beta Readiness)** — Core app readiness pack, runbooks, and `wave3-production-readiness.md` / `wave3-legal-privacy-readiness.md` are merged (`#1192`, `#1196`), but remaining operational, recovery-journal, legal and physical-device checks are listed in the current readiness section above. Staging 0428–0434 and the DB-only restore drill are verified.
- **Point 57L (Plan Allowances, Shared Connection & Usage Meters)** — Code and catalog updates merged across `#1193` and `#1194` (including `drizzle/0431_shared_connection_and_usage_meters.sql` — shared external connection pool, `autoDmRuns` & `managedAds` meters, single-query `ministryUsage`), with decision doc updated in `#1196` (`docs/decisions/2026-12-24-pricing-and-provider-strategy.md`). **Founder decision recorded:** complimentary Pro with enforced usage limits for the first 5–10 beta ministries. Remaining: configure/verify enforcement and re-evaluate Max margins after beta (see current readiness section).

#### D. Blocked by External Requirement (1 tracked point + external gates)
These items cannot be completed purely in code and block real-data beta and/or public launch (see [wave3-legal-privacy-readiness.md](wave3-legal-privacy-readiness.md) and [wave3-production-readiness.md](wave3-production-readiness.md)):
- **Point 30 — Blocked (External / Infra)** — Graceful no-map fallback code is merged in `#1195` (`1078f4a9`), but staging street map tiles are not configured yet (`cloudflare/staging.json` has `"CF07_STAGING_MAP_FILE": ""`). Needs a decision/asset uploaded to `CF07_STAGING_MAP_BUCKET` and configured in `CF07_STAGING_MAP_FILE` before acceptance.
- **Legal & Privacy Review** — DPIA, breach-log owner & 72-hour notification workflow, lead supervisory authority, minors/children boundary, GDPR Art. 9 prayer/religious data basis, DPAs & cross-border transfers, statutory tax/receipt retention, published company details & counsel-reviewed legal pages.
- **Security Controls** — Managed KMS (`src/server/connect-key-provider.ts`) before live connected accounts; active malware scanning (`src/server/files/scan-gate.ts`) before general public file uploads/"Look inside"; 12-month log retention lifecycle; repository-private gate & private runner memory sizing (build up to 8.2 GB vs 8 GB private runners).
- **Infrastructure & Secrets** — Neon `prod` compute (`br-twilight-dust-bak1tfvb`), Hyperdrive `harvest-production-app` (caching disabled), private R2 bucket `harvest-production-files`, unique production Worker secrets (`BETTER_AUTH_SECRET`, `FILE_GRANT_SECRET`, `RESEND_API_KEY`), GitHub `cloudflare-production` environment with required reviewers, optional `CF07_STAGING_MAP_FILE` / `CF07_STAGING_MAP_BUCKET`, Cloudflare DPA & alerts.
- **Separate Open PRs (Not Merged Here)** — **PR #1120** (send-once guarantees for mail/posts/comments), **PR #1123** (scheduled retention cleanup — stays OFF until approved), **PR #1189** (marketing positioning, pricing calculator, paywalls & partner/affiliate docs — kept separate from Wave 4 docs/reconciliation).

#### E. Deferred by Founder Approval
- **Point 6** — Declined / parked by founder.
- **Point 35** — Declined / parked by founder.
- **Max Plan Margin Decision** — Deferred until measured private beta usage data (do not alter Max allowances or `docs/design/freemium-pricing/unit-economics.md` margin math beforehand).
- **SES Cost Rate Verification** — Existing assumptions in `pricing-reference.ts` remain unchanged until actual SES rates are verified.
- **Post-Beta Modules** — Connected drives, task board, quizzes, ads, AI features, visual automation builder, website builder, and custom domains remain out of beta scope per [handoff-codex.md](../plans/handoff-codex.md).

---

## 2. Three-Tier Readiness Matrix & GO / NO-GO Recommendations

| Tier | Description | Recommendation | Blocking Conditions / Caveats |
| --- | --- | --- | --- |
| **1. Internal Testing** | Founder & team testing with **synthetic accounts and synthetic data only** on staging/preview. | **GO** (synthetic data only) | Keep all gated integrations, live payments, real email/SMS, background cron/queues, and destructive retention jobs **OFF**. Physical-device manual acceptance is still pending and is the next step. |
| **2. Private Beta** | First **5–10 real ministries** with real personal data. | **NO-GO (Blocked)** | Blocked until: (1) legal/privacy sign-off, DPIA, breach-log owner & published legal pages; (2) staging migrations `0428–0434` verified and Neon backup/restore drill passed; (3) production infra, Hyperdrive, R2, secrets & GitHub environment provisioned; (4) physical-device acceptance completed; (5) founder decision on initial beta plan & PR #1120/#1123 status; (6) malware scanning enabled **or** public file uploads/"Look inside" explicitly kept hidden. |
| **3. Paid Public Launch & Gated Integrations** | General availability, paid billing, live payments, social/email automation, cron/queues, public uploads. | **NO-GO (Blocked)** | Blocked by all Tier 2 items **plus**: (1) Max margin re-evaluation using private beta telemetry; (2) verified SES rate assumptions; (3) `HARVEST_PLAN_ENFORCEMENT=enforced` sign-off; (4) managed KMS verified for live connected accounts; (5) active malware scanning gate; (6) PR #1120 (send-once) merged & verified; (7) separate founder approval for CF-04 queues, cron triggers, live payment collection, and `#1123` retention cleanup; (8) 12-month log retention & repo-private gate (runner memory check). |

---

## 3. Private Beta Operations Pack

### 3.1 Short Onboarding Guide (First 5–10 Ministries)

Use **synthetic test data first** during internal onboarding dry runs, then repeat for each invited ministry once Tier 2 blockers are cleared:

1. **Create Owner & Ministry Workspace:** Invite the ministry lead, have them sign in via OTP, complete onboarding (ministry name, **time zone**, and **primary currency**), and confirm Home loads cleanly on phone and desktop.
2. **Set Up First Project & Event:** Create one active project and one upcoming event; verify time zone, currency, and visibility settings.
3. **Run QR Connect & Consent Check:** Open the public event/connect page from a second personal account, submit a response with an explicit consent choice, and confirm follow-up respects the recorded consent.
4. **Optional Beta Workflows:**
   - **Volunteers:** Create one team and shift, assign a volunteer, confirm in-app notification.
   - **Manual Giving:** Record a synthetic/test gift and pledge; confirm currency-separated totals and receipt preview (Unicode PDF).
   - **Community / Beginner Course:** Enroll one test member and confirm access.
5. **Confirm Gated Features Stay Hidden:** Verify live payments, real outbound email/SMS automation, free public file uploads/"Look inside", and ministry erasure are clearly unavailable.
6. **Confirm Support Channel:** Show the ministry owner where **Help** lives and run one test Help submission.

### 3.2 Feedback & Bug-Reporting Process

- **Primary intake:** In-app **Help** report form (captures screenshot when attached and preserves draft state on mobile and desktop).
- **Required fields for triage:** Ministry ID/name (never paste donor PII into GitHub issues), device + OS + browser, screen/route, light or dark mode, exact steps to reproduce, expected vs actual result, screenshot if safe (redact personal data).
- **Severity tiers:**
  - **P0 (Critical):** Data loss, cross-tenant exposure, auth bypass, unexpected live send/charge, or site-wide outage → freeze affected feature/deploy immediately and escalate to founder.
  - **P1 (High):** Broken core flow (sign-in, RSVP/check-in, giving ledger, editor save failure) with no workaround → fix in hotfix PR with independent review before next batch.
  - **P2 (Normal):** Visual bug, slow load (> 2.5 s target on phone), minor copy issue → queue for next wave.
- **No PII in repo:** Redact all real names, emails, addresses, and prayer requests before creating any GitHub issue or PR note.

### 3.3 Support & Incident Response Checklist

Follow [when-something-breaks.md](../runbooks/when-something-breaks.md) and [database-backups.md](../runbooks/database-backups.md):

1. **Triage & Contain:** Check `GET /api/health` and Cloudflare Workers observability logs (invocation logs off; inspect error rates and `Worker Startup Time`). If a recent deploy caused it, roll back immediately via `.github/workflows/cf-production.yml` (`action=rollback`, same `expected_sha`).
2. **Database Safety:** Do **not** run destructive SQL or restore Neon branches without explicit founder sign-off (post-restore-point writes are lost).
3. **Privacy / Security Incident:** Notify the designated **breach-log owner** immediately. Log timestamp, affected tenants (IDs only), scope, and containment steps to preserve the 72-hour regulatory assessment window.
4. **Affected Ministries Notice:** Communicate plainly via approved email channel (only after email sending is approved) — state what happened, what was paused, and when the next update arrives.
5. **Post-Incident Closeout:** Record root cause, permanent fix PR, regression test added, and any updated runbook step.

### 3.4 Enabled in Private Beta vs Gated Integrations

| Feature / Area | Private Beta Status | Activation Requirement |
| --- | --- | --- |
| Core app (Home, People, Projects, Events, Communities, Services, Volunteers, Writing, Help) | **Planned Enabled** (post Tier-2 gates) | Tier 2 sign-off + physical-device acceptance |
| QR connect, RSVP & offline door check-in | **Planned Enabled** (post Tier-2 gates) | Migrations `0428–0434` verified on staging |
| Manual giving, expenses, pledges, Unicode PDF receipts | **Planned Enabled** (post Tier-2 gates) | Counsel-approved tax/receipt retention policy |
| Real email, SMS & automated messages | **GATED (OFF)** | Send-once port merged via #1212; application email-routing acceptance, bounce isolation, separate approval for real newsletter/SMS/automated messages |
| Auto-DM / STOP-reply social automation | **GATED (OFF)** | `drizzle/0433` deployed + managed KMS + live social provider approval |
| Free public files & "Look inside" | **GATED (OFF)** | Active malware scanning (`src/server/files/scan-gate.ts`) approved & funded |
| Live payments / donation collection | **GATED (OFF)** | Founder approval + payment provider onboarding + webhook secret verification |
| Background jobs, CF-04 queues & cron triggers | **GATED (OFF)** | Separate founder approval (hosting move does not enable them) |
| Closed-ministry erasure & retention cleanup (`#1123`) | **GATED (OFF)** | Separate founder approval of `#1123` |
| Plan enforcement (`HARVEST_PLAN_ENFORCEMENT=enforced`) | **GATED (Pending)** | Complimentary Pro with usage limits approved; configure and verify enforcement |
| Post-beta modules (connected drives, task board, quizzes, AI, visual automation, website builder, custom domains) | **OUT OF SCOPE** | Deferred post-beta |

### 3.5 Concise Founder Approval Checklist

- [ ] **Privacy & legal pack:** Counsel review of legal pages, company details, lead supervisory authority, minors/children boundary, GDPR Art. 9 prayer/religious data basis, DPAs & cross-border transfers, and statutory tax/receipt retention.
- [ ] **DPIA:** Signed off for high-risk processing (automation, social inbox, prayer/ministry data, analytics).
- [ ] **Breach-log owner:** Accountable owner named with 72-hour notification workflow.
- [ ] **Managed KMS:** Verified for `src/server/connect-key-provider.ts` before live connected accounts.
- [ ] **Malware scanning:** Funded and wired (`src/server/files/scan-gate.ts`) before enabling public file uploads / "Look inside".
- [ ] **12-month log retention:** Lifecycle configured (no raw PII or message bodies in logs).
- [x] **Infrastructure partially provisioned:** Neon `prod` branch; Hyperdrive `harvest-production-app` (caching disabled); private R2 `harvest-production-files`; encrypted, active `RESEND_API_KEY` in Cloudflare Secrets Store; both email providers delivered direct tests.
- [ ] **Infrastructure remaining:** compute sizing decision (current 0.25 CU), final config PR #1219, runtime binding and OTP test, unique `BETTER_AUTH_SECRET` / `FILE_GRANT_SECRET`, GitHub `cloudflare-production` environment with required reviewers, Cloudflare DPA & alerts, private R2 access verification.
- [ ] **Optional map file:** Decision on `CF07_STAGING_MAP_FILE` (and `CF07_STAGING_MAP_BUCKET`) for staging street map tiles.
- [x] **Staging migrations & DB restore drill:** `0428–0434` verified on staging; Neon point-in-time restore matched database objects per #1165.
- [ ] **Full restore readiness:** external file recovery and restore-journal replay, storage/key, expiry/export/alerts.
- [ ] **Physical-device acceptance:** Completed on real hardware per [wave4-founder-manual-acceptance.md](wave4-founder-manual-acceptance.md).
- [x] **Max margin decision:** Deferred until private beta usage data is collected.
- [ ] **SES rate verification:** Confirm existing `pricing-reference.ts` assumptions stay until actual SES rates are verified.
- [ ] **Repository-private gate:** Confirm private repo visibility and plan for build memory (up to 8.2 GB vs 8 GB private runners).
- [ ] **Separate PRs kept distinct:** #1120 port merged as #1212; #1123 replacement #1214 awaits merge-disabled and staging migration rehearsal; #1189 stays separate.
