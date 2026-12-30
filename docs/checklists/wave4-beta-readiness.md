# Wave 4 — PR #1165 Reconciliation & Private Beta Readiness Pack

> **Status:** Engineering reconciliation and operational readiness pack based on `origin/main` @ `538b282e` (29 December 2026).
> **Disclaimer:** This document is **not legal advice** and **does not claim legal compliance** with GDPR, ePrivacy, CCPA, charity/tax law, or any other regulation. **Physical-device manual acceptance has NOT been completed** and must not be marked passed from browser emulation alone. Do not deploy to production, run live migrations, or activate gated external services without explicit founder approval.

See also: [wave3-production-readiness.md](wave3-production-readiness.md), [wave3-legal-privacy-readiness.md](wave3-legal-privacy-readiness.md), [wave4-founder-manual-acceptance.md](wave4-founder-manual-acceptance.md), [handoff-codex.md](../plans/handoff-codex.md), [when-something-breaks.md](../runbooks/when-something-breaks.md), [database-backups.md](../runbooks/database-backups.md).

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
- **Point 53 (Beta Readiness)** — Core app readiness pack, runbooks, and `wave3-production-readiness.md` / `wave3-legal-privacy-readiness.md` are merged (`#1192`, `#1196`), but external operational checks, staging migration verification (`0428–0434`), backup/restore drill, legal sign-off, and physical-device acceptance remain open.
- **Point 57L (Plan Allowances, Shared Connection & Usage Meters)** — Code and catalog updates merged across `#1193` and `#1194` (including `drizzle/0431_shared_connection_and_usage_meters.sql` — shared external connection pool, `autoDmRuns` & `managedAds` meters, single-query `ministryUsage`), with decision doc updated in `#1196` (`docs/decisions/2026-12-24-pricing-and-provider-strategy.md`). **Remaining:** founder decision on initial plan for the first 5–10 beta ministries, `HARVEST_PLAN_ENFORCEMENT=enforced` rollout approval, and post-beta Max margin re-evaluation (see Section 1.2 E).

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
| Real email, SMS & automated messages | **GATED (OFF)** | PR `#1120` (send-once), bounce isolation, SES/Resend production approval |
| Auto-DM / STOP-reply social automation | **GATED (OFF)** | `drizzle/0433` deployed + managed KMS + live social provider approval |
| Free public files & "Look inside" | **GATED (OFF)** | Active malware scanning (`src/server/files/scan-gate.ts`) approved & funded |
| Live payments / donation collection | **GATED (OFF)** | Founder approval + payment provider onboarding + webhook secret verification |
| Background jobs, CF-04 queues & cron triggers | **GATED (OFF)** | Separate founder approval (hosting move does not enable them) |
| Closed-ministry erasure & retention cleanup (`#1123`) | **GATED (OFF)** | Separate founder approval of `#1123` |
| Plan enforcement (`HARVEST_PLAN_ENFORCEMENT=enforced`) | **GATED (Pending)** | Founder decision on initial beta plan tier |
| Post-beta modules (connected drives, task board, quizzes, AI, visual automation, website builder, custom domains) | **OUT OF SCOPE** | Deferred post-beta |

### 3.5 Concise Founder Approval Checklist

- [ ] **Privacy & legal pack:** Counsel review of legal pages, company details, lead supervisory authority, minors/children boundary, GDPR Art. 9 prayer/religious data basis, DPAs & cross-border transfers, and statutory tax/receipt retention.
- [ ] **DPIA:** Signed off for high-risk processing (automation, social inbox, prayer/ministry data, analytics).
- [ ] **Breach-log owner:** Accountable owner named with 72-hour notification workflow.
- [ ] **Managed KMS:** Verified for `src/server/connect-key-provider.ts` before live connected accounts.
- [ ] **Malware scanning:** Funded and wired (`src/server/files/scan-gate.ts`) before enabling public file uploads / "Look inside".
- [ ] **12-month log retention:** Lifecycle configured (no raw PII or message bodies in logs).
- [ ] **Infrastructure provisioned:** Neon `prod` (≥1 CU), Hyperdrive `harvest-production-app` (caching disabled), private R2 `harvest-production-files`, unique Worker secrets (`BETTER_AUTH_SECRET`, `FILE_GRANT_SECRET`, `RESEND_API_KEY`), GitHub `cloudflare-production` environment with required reviewers, Cloudflare DPA & alerts.
- [ ] **Optional map file:** Decision on `CF07_STAGING_MAP_FILE` (and `CF07_STAGING_MAP_BUCKET`) for staging street map tiles.
- [ ] **Staging migrations & restore drill:** `0428–0434` verified on staging; Neon backup/restore drill & row-count compare passed.
- [ ] **Physical-device acceptance:** Completed on real hardware per [wave4-founder-manual-acceptance.md](wave4-founder-manual-acceptance.md).
- [ ] **Max margin decision:** Confirm deferred until private beta usage data is collected.
- [ ] **SES rate verification:** Confirm existing `pricing-reference.ts` assumptions stay until actual SES rates are verified.
- [ ] **Repository-private gate:** Confirm private repo visibility and plan for build memory (up to 8.2 GB vs 8 GB private runners).
- [ ] **Separate PRs kept distinct:** Confirm PR `#1120` (send-once), PR `#1123` (retention cleanup), and PR `#1189` remain tracked and reviewed separately.
