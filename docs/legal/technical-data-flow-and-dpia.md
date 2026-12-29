# Technical Data Flow, Art. 30 Addendum, DPIA Draft & TRA Template

> **Not legal advice — engineering technical reference only.** This document consolidates engineering facts from the Harvest repository as of 29 December 2026 to support review by the founder and qualified legal/privacy counsel. It does **not** claim regulatory compliance with the EU GDPR, UK GDPR, ePrivacy Directive, US state privacy laws, CAN-SPAM, COPPA, or charity/tax law. Every legal, contractual, or company-identity placeholder is marked `[FOUNDER/COUNSEL ACTION]`.

Cross-references:
- [HC-02 policy pack](../decisions/hc-02-policy-pack.md) (approved by founder 27 Nov 2026 as engineering-drafted policy, not legal advice)
- [Draft legal texts (U13-09)](draft-texts.md) (`src/content/legal/documents.ts`)
- [Wave 3 Legal & Privacy Readiness Checklist](../checklists/wave3-legal-privacy-readiness.md)
- [Database backups and restore](../runbooks/database-backups.md)
- [Staff handling of Connect rights requests](../runbooks/connect-rights-requests.md)
- [Every server switch](../setup/switches.md)

---

## 1. End-to-End Technical Data Flow Diagram

The diagram below shows active core hosting flows and gated external integrations (which remain hard-off by code constants or unset environment switches per [`docs/setup/switches.md`](../setup/switches.md)).

```mermaid
flowchart LR
  User["User / Browser / Mobile PWA"]

  subgraph Edge["Cloudflare Edge (Global edge; worker placement aws:eu-central-1)"]
    CFW["Cloudflare Workers (harvest-staging / harvest-production)"]
    R2["Cloudflare R2 (Private bucket: harvest-production-files; region to confirm)"]
    RJ["Restore Journal Bucket (separate encrypted bucket; not yet provisioned)"]
    CFEmail["Cloudflare Email Sending (optional sign-in transport; staging allowlist)"]
  end

  subgraph EUData["EU Primary Database (aws-eu-central-1 Frankfurt)"]
    Neon["Neon PostgreSQL 17 (RLS + SECURITY DEFINER + AES-256-GCM envelopes)"]
    HD["Hyperdrive Pooler (caching disabled)"]
  end

  subgraph USEmail["US Email Delivery"]
    Resend["Resend (US; sign-in OTP email; active default provider)"]
    SES["Amazon SES (us-east-1 N. Virginia; community & newsletter email; gated OFF)"]
  end

  subgraph Gated["Optional External Providers (GATED OFF)"]
    Zernio["Zernio (Social scheduler / inbox / Auto-DM / Ads; location to verify)"]
    Dodo["Dodo Payments (SaaS billing; location to verify)"]
    Stripe["Stripe (Donations & sales; EEA entity / US processing)"]
    Video["YouTube / Vimeo / VK (Embedded video; viewer IP/browser on load)"]
  end

  User -->|"HTTPS (TLS)"| CFW
  CFW -->|"SQL over TLS"| HD
  HD -->|"SQL over TLS"| Neon
  CFW -->|"Private object I/O"| R2
  Neon -.->|"5-min encrypted export (not active)"| RJ
  CFW -->|"Sign-in OTP (minimal payload)"| Resend
  CFW -.->|"Sign-in OTP (if EMAIL_PROVIDER=cloudflare)"| CFEmail
  CFW -.->|"Newsletter / community email (gated OFF)"| SES
  SES -.->|"Bounce / complaint callbacks (gated OFF)"| CFW
  CFW -.->|"Posts / DMs / ads (gated OFF)"| Zernio
  CFW -.->|"SaaS billing (gated OFF)"| Dodo
  CFW -.->|"Donations / sales (gated OFF)"| Stripe
  User -.->|"Direct load when viewing embed"| Video
```

**Notes on current state (verified in repo):**
- Primary application database: Neon project `harvest-v2` (`cool-wind-15257108`), region `aws-eu-central-1`, PostgreSQL 17 (`docs/runbooks/database-backups.md`). Production currently has no Harvest tables applied.
- Backup history retention on Neon is currently **6 hours** (`history_retention_seconds = 21600`); founder policy sets a **30-day maximum** for all backup copies and restore points (`docs/runbooks/database-backups.md`, `hc-02-policy-pack.md` §4a).
- Cloudflare R2 bucket location and signed DPA acceptance date are `[FOUNDER/COUNSEL ACTION]` (`hc-02-policy-pack.md` §10).
- All outbound marketing/newsletter/community email, social publishing, Auto-DM, ads, connected Office mail/calendar/files, and live payment processing remain hard-off in code (`docs/setup/switches.md`, "Hard-off constants").
- Video embeds (`YouTube`, `Vimeo`, `VK`) expose viewer IP and browser directly to the embed host when loaded (`draft-texts.md`, `hc-02-policy-pack.md` §10).

---

## 2. Art. 30 Table / Module Addendum (Migrations `0428–0434`)

This addendum supplements the baseline Records of Processing table in [`hc-02-policy-pack.md` §13](../decisions/hc-02-policy-pack.md#13-records-of-processing-art-30) with schema and function changes introduced in migrations `drizzle/0428` through `drizzle/0434`.

| Migration | Table / Function Touched | Data Handled & Purpose | Technical Safeguards / Privacy Impact | Controller / Role & Retention Ref |
| --- | --- | --- | --- | --- |
| `0428_blog_posts_body_blocks.sql` | `blog_posts` (`blog_posts_body` check constraint) | Extends allowed JSONB blog body shape to accept `harvest-blocks-v1` block arrays alongside legacy `doc` objects, capped at 524,288 bytes (`pg_column_size`). | Schema validation & payload size bound; no new personal data categories collected. Authors may voluntarily include text in posts. | Ministry (controller), Harvest (processor). Public posts follow ministry publishing/unpublishing lifecycle. |
| `0429_event_rsvp_checkin_idempotency.sql` | `public.event_public_rsvp`, `public.event_checkin_perform` | Prevents duplicate `"going"` RSVPs from bumping `event_rsvps.version` (avoiding QR pass invalidation) and makes door `"Mark as going"` idempotent for already-seated guests. | Preserves existing function signatures, `SECURITY DEFINER`, `search_path`, and grants. Reads attendee `users.name` only for the returned check-in record within tenant/event scope. | Ministry (controller), Harvest (processor). Follows event / CRM retention policy (`hc-02-policy-pack.md` §5). |
| `0430_volunteer_double_booked_service_gone.sql` | `public.volunteer_change` | Excludes volunteer shifts linked to archived services (`public.service_gone`) when evaluating double-booking warnings. | Patched in place via `pg_get_functiondef` with strict single-anchor check, preserving `SECURITY DEFINER`, `search_path`, and grants. No new personal data stored. | Ministry (controller), Harvest (processor). Follows workspace volunteer/service records. |
| `0431_shared_connection_and_usage_meters.sql` | `office_connections`, `ads_accounts`, `social_auto_dm_jobs`, `ads_campaigns`; `public.ministry_plan_count`; `public.ministry_auto_dm_plan_status` | Counts shared external connections (social + external blogs + distinct `(provider, external_account_ref)` in `office_connections` + active `ads_accounts`), monthly `autoDmRuns` (UTC month), and non-archived/non-deleted `managedAds`. | Adds tenant-scoped RLS `SELECT` policy (`ministry_plan_count_read`) gated by `app.ministry_plan_count = 'on'` and `app.tenant_id`. `ministry_auto_dm_plan_status` is `SECURITY DEFINER` with `SET search_path = pg_catalog, pg_temp`, saves/restores prior session GUCs, revokes execute from `PUBLIC` and `harvest_app`, and grants conditionally only to `harvest_worker`. Returns aggregate plan/usage counts only (no message bodies or handles). | Harvest (controller for SaaS billing/plan metering). Current UTC month window for `autoDmRuns`; active rows for connections/ads. |
| `0432_campaign_budget_totals_currency.sql` | `public.campaign_budget_totals_scoped` | Resolves campaign budget total currency from `campaign_drafts`, falling back to `campaign_budget_lines.currency`, then `'USD'`. | Patched in place with single-anchor check preserving signature, `search_path`, and grants. Financial metadata only; no personal data added. | Ministry (controller), Harvest (processor). Financial/campaign records; statutory tax/receipt retention is `[FOUNDER/COUNSEL ACTION]`. |
| `0433_auto_dm_opt_out.sql` | `public.social_auto_dm_opt_outs`, `public.social_auto_dm_opt_out`, `public.social_auto_dm_begin` | Stores persistent STOP-keyword opt-outs for Auto-DM using **HMAC-SHA256 recipient hashes** (`^[0-9a-f]{64}$`) scoped to `(tenant_id, connection_id, recipient_hash)` plus `created_at`. Never stores raw social handles or PII. | RLS enabled **and forced** (`FORCE ROW LEVEL SECURITY`). `harvest_app` gets `SELECT` only via `social_inbox_can(tenant_id, 'social:auto_dm')`. `social_auto_dm_opt_out` is `SECURITY DEFINER` with `SET search_path = pg_catalog, pg_temp`, clears 12 cross-feature `app.*` GUCs before setting `app.social_auto_dm_worker = 'on'`, revokes execute from `PUBLIC`/`harvest_app`, grants only to `harvest_worker`. Both opt-out insert and `social_auto_dm_begin` share per-connection advisory lock `hashtextextended(tenant_id || ':' || connection_id, 713)` so STOP and send cannot race. **Feature remains gated OFF.** | Ministry (controller), Harvest (processor). Retained while needed to honour opt-out; retention period & erasure exception criteria `[FOUNDER/COUNSEL ACTION]` (compare newsletter suppression rule in `connect-rights-requests.md`). |
| `0434_managed_ads_inflight_quota.sql` | `public.ads_launch_requests`; `public.ministry_plan_count` | Counts in-flight managed ad launch requests (`launching` / `ambiguous`, not yet linked to a counted active campaign) toward the `managedAds` plan meter to prevent concurrent quota bypass. | Adds tenant-scoped RLS `SELECT` policy (`ministry_plan_count_read`) gated by `app.ministry_plan_count = 'on'` and `app.tenant_id`. Patched with single-anchor check. Returns aggregate count only. **Ads integration remains gated OFF.** | Harvest (controller for plan metering). |

---

## 3. Structured Technical DPIA Draft (Art. 35 — Expanding `hc-02-policy-pack.md` §14)

> **Status:** Technical draft prepared by engineering to expand [`hc-02-policy-pack.md` §14](../decisions/hc-02-policy-pack.md#14-dpia-outline-art-35). Formal necessity/proportionality conclusions, residual-risk acceptance, and any Art. 36 prior-consultation determination require `[FOUNDER/COUNSEL ACTION]`.

### 3.1 Context & Threshold Criteria

Harvest processes data that can trigger a DPIA under GDPR Art. 35(3) criteria:
- **Special-category data (Art. 9):** Religious belief / pastoral follow-up interest, prayer requests (which may also include health/family details).
- **One-off / public intake:** QR Connect guests and hosted form respondents met once at an outreach event.
- **Multi-tenant SaaS scale:** Multiple ministries sharing one database cluster and edge runtime.
- **Automated messaging (future, gated OFF):** Auto-DM triggers and newsletter automation series.

### 3.2 Technical Risk Matrix

Likelihood and severity are scored **Low / Medium / High** *after considering existing technical controls*. Residual risk sign-off is `[FOUNDER/COUNSEL ACTION]`.

| ID | Risk Scenario | Likelihood | Severity | Existing Technical Controls (Repo Evidence) | Gaps / Remaining Mitigations | Residual Sign-Off |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | **Cross-tenant data leak** (one ministry reads/modifies another ministry's contacts, posts, or opt-outs) | Low | High | PostgreSQL Row-Level Security (RLS) with tenant predicates; `FORCE ROW LEVEL SECURITY` on sensitive tables (e.g., `drizzle/0433_auto_dm_opt_out.sql`); `SECURITY DEFINER` helpers clear cross-feature `app.*` GUCs before elevating (e.g., `0433`); strict `SET search_path = pg_catalog, pg_temp`; conditional `harvest_worker` execute grants. | Maintain integration tests verifying tenant isolation; audit any new `SECURITY DEFINER` functions before merge. | `[FOUNDER/COUNSEL ACTION]` |
| R2 | **Exposure of unverified guest identity or faith interest** (Connect pending responses) | Low | High | Owner/admin-only column grants on `campaign_responses`; no app read grant on contact methods for pending responses; audited reads (`drizzle/0045`, `0046`); counselor access restricted by assignment via RLS (`drizzle/0048`). | **CRM contact visibility gap** still open: every ministry role currently reads CRM contacts & consent rows (`hc-02-policy-pack.md` §9, `wave3-legal-privacy-readiness.md`). | `[FOUNDER/COUNSEL ACTION]` |
| R3 | **Database snapshot or storage leak exposing contact details / prayer requests** | Low–Med | High | Application-level **AES-256-GCM envelopes** with row-bound associated data (`src/server/connect-intake-crypto.ts`), separate keys per purpose, single audited opener with static import guard (`tests/unit/connect-crypto-guard.test.ts`), CRM envelope/lookup keys (`CRM_CONTACT_KEK_V<n>`, `CRM_LOOKUP_KEY_V<n>`). | **Managed KMS** (`src/server/connect-key-provider.ts`) not yet wired in production; key recovery rehearsal & independent security review pending (`hc-02-policy-pack.md` §6). Prayer feature (`HARVEST_COMMUNITY_LIVE_PRAYER`) stays hard-off. | `[FOUNDER/COUNSEL ACTION]` |
| R4 | **Unwanted contact or STOP-vs-send race in Auto-DM / messaging** | Low | Medium | **HMAC-SHA256 hashed opt-out table** (`drizzle/0433_auto_dm_opt_outs`) — never stores raw handles; advisory lock `hashtextextended(tenant_id || ':' || connection_id, 713)` serializes STOP persistence against `social_auto_dm_begin`; CRM restriction mark (`PUT .../restriction`) checked by shared send-time gate (`connect-rights-requests.md`). | All live Auto-DM, newsletter, community, and booking sending remain **hard-off by constants** (`switches.md`). PR `#1120` (send-once) still open. | `[FOUNDER/COUNSEL ACTION]` |
| R5 | **Erased person reappearing after a database restore** | Medium | High | `restore_journal` records internal IDs, kind, and day only (`drizzle/0305–0307`); `scripts/restore-journal-replay.ts` refuses live DB targets and replays deletions in one transaction before reopening; 30-day maximum backup retention policy (`database-backups.md`). | Export job (`RESTORE_JOURNAL_EXPORT_ENABLED`) and separate encrypted bucket not provisioned yet; 30-day branch deletion is manual today. | `[FOUNDER/COUNSEL ACTION]` |
| R6 | **Over-retention of unverified responses, logs, or closed cases** | Medium | Medium | Daily retention sweep & tombstone expiry code built (`drizzle/0043`, `0160`, `0175`); SQLSTATE-only error logging in `src/server/recent-open.ts` and `src/server/http.ts`; Workers observability logs avoid names/addresses/tokens (`monitoring-free.md` §2a). | Destructive retention jobs (`PR #1123`, `RETENTION_JOBS_ENABLED`) are **not scheduled/active**. 12-month log retention lifecycle and denial (403) logging are not configured yet (`wave3-legal-privacy-readiness.md`). | `[FOUNDER/COUNSEL ACTION]` |
| R7 | **Malicious file upload served to ministry staff or public** | Medium | High | `FILES_REQUIRE_SCAN_PRIVATE` is always required in production (`switches.md`); `HARVEST_PUBLIC_FILE_SCAN` keeps public PDFs blocked without a real scanner; storage caps enforced in DB (`storage_limit_values()`, migration `0397`). | Active malware scanner (`src/server/files/scan-gate.ts`) is **not wired yet**; public file uploads / "Look inside" must remain OFF until wired. | `[FOUNDER/COUNSEL ACTION]` |
| R8 | **Accidental activation of gated live features, billing, or test sign-in in production** | Low | High | **Fail-closed hard-off constants** (`WORKER_CRON_ENABLED`, `LIVE_NEWSLETTER_ENABLED`, `SOCIAL_INTEGRATION_ENABLED`, `ADS_INTEGRATION_ENABLED`, `CONNECT_LIVE_ENABLED`, `LEGAL_PAGES_PUBLISHED`, etc.) and production startup refusals verified by `tests/unit/u01-production-refusals.test.ts` and `tests/unit/switch-list.test.ts`. | Verify dashboard variables match committed config before real data (`switches.md`). | `[FOUNDER/COUNSEL ACTION]` |
| R9 | **Under-18 / children's data collected unintentionally** | Low–Med | High | Policy is adults-only (18+) at launch; community join requires 18+ confirmation (`hc-02-policy-pack.md` §8). | Connect forms do not yet display an adults-only notice (`hc-02-policy-pack.md` §8). Formal age/COPPA/Art. 8 safeguarding policy is `[FOUNDER/COUNSEL ACTION]`. | `[FOUNDER/COUNSEL ACTION]` |
| R10 | **Small-group re-identification in aggregate campaign reports** | Low | Medium | Erasure tombstones drop name/contact/exact timestamp, expire after 90 days, and suppress counts below 5 (`drizzle/0043`, `0054`, `hc-02-policy-pack.md` §4). | Ensure any new analytics endpoints reuse the `< 5` suppression helper. | `[FOUNDER/COUNSEL ACTION]` |

### 3.3 Review Triggers

Re-run and update this DPIA before:
1. Moving from synthetic internal testing to real ministry data (private beta).
2. Enabling live email sending, Auto-DM/social inbox, malware-scanned public uploads, prayer requests (`HARVEST_COMMUNITY_LIVE_PRAYER`), referrals, or live payments.
3. Introducing any youth/minors feature or AI live-model processing.

---

## 4. Transfer Risk Assessment (TRA) Technical Template

> **Template only — not a legal adequacy conclusion.** Pre-filled with verified technical facts from `hc-02-policy-pack.md` §10 and repository code. Legal reliance on DPF, SCCs, UK IDTA/Addendum, and government-access assessments must be completed by `[FOUNDER/COUNSEL ACTION]`.

| Field | Amazon SES (Email Delivery — Gated OFF) | Resend (Sign-In OTP Email) | Cloudflare (Workers & R2) | Neon (Primary Database) |
| --- | --- | --- | --- | --- |
| **Role / Relationship** | Sub-processor (community & newsletter mail) | Sub-processor (transactional sign-in OTP) | Sub-processor (edge compute, object storage) | Sub-processor (primary DB) |
| **Data Location / Region** | `us-east-1` (N. Virginia, US) | US | Global edge; Worker placement `aws:eu-central-1`; **R2 bucket region:** `[FOUNDER/COUNSEL ACTION]` | `aws-eu-central-1` (Frankfurt, EU) |
| **Categories of Personal Data** | Recipient email address, subject, message body, unsubscribe headers, delivery tag | Email address, one-time sign-in code | HTTP requests in transit, uploaded files in R2 | All application data (contact details encrypted with app-level AES-256-GCM where implemented) |
| **Payload Minimization (Technical)** | **Minimal payload:** no CRM notes, consent evidence, or pastoral data beyond what recipient requested; unsubscribe headers included (`hc-02-policy-pack.md` §10) | **Minimal payload:** email + short-lived OTP code only | No raw PII or message bodies in Workers error logs (`monitoring-free.md` §2a) | Row-level security per tenant; HMAC-SHA256 hashes for Auto-DM opt-outs (`0433`); day-level tombstones after erasure |
| **Encryption in Transit** | TLS (SMTP/API over HTTPS) | HTTPS / TLS | HTTPS / TLS | TLS (Worker/Hyperdrive to Neon) |
| **Encryption at Rest / App-Layer** | Provider-managed (confirm AWS settings: `[FOUNDER/COUNSEL ACTION]`) | Provider-managed (confirm: `[FOUNDER/COUNSEL ACTION]`) | R2 provider-managed; restore journal bucket planned with app-level 32-byte key (`database-backups.md`) | Provider-managed + app-level AES-256-GCM envelopes for Connect/CRM secrets (managed KMS pending) |
| **Transfer Mechanism** | `[FOUNDER/COUNSEL ACTION]` (verify EU-US DPF coverage, AWS DPA SCCs Module 2/3, UK Addendum/IDTA) | `[FOUNDER/COUNSEL ACTION]` (verify DPF or SCCs + UK Addendum) | `[FOUNDER/COUNSEL ACTION]` (verify Cloudflare DPA acceptance date, SCCs, DPF) | `[FOUNDER/COUNSEL ACTION]` (EU hosting; verify Neon DPA, US-parent DPF/SCCs, UK Addendum) |
| **Signed DPA & Effective Date** | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` |
| **Public Authority Access / Law Assessment** | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` | `[FOUNDER/COUNSEL ACTION]` |
| **Current Activation State** | **Gated OFF** (`LIVE_NEWSLETTER_ENABLED=false`, `COMMUNITY_EMAIL_LIVE_DELIVERY=false`) | Active default for sign-in OTP | Staging active (synthetic); production not yet provisioned | Staging active (synthetic); production DB empty |

*Optional gated providers not yet activated (complete full TRA row before enabling):* **Zernio** (location & DPA: `[FOUNDER/COUNSEL ACTION]`), **Dodo Payments** (location & DPA: `[FOUNDER/COUNSEL ACTION]`), **Stripe** (EEA entity / US processing & DPA: `[FOUNDER/COUNSEL ACTION]`), **YouTube / Vimeo / VK** (viewer IP/browser on embed load; click-to-load consent notice: `[FOUNDER/COUNSEL ACTION]`).

---

## 5. Consolidated Open Legal Placeholders Index

Every item below requires `[FOUNDER/COUNSEL ACTION]` before collecting real personal data from ministries (Tier 2 Private Beta) or publishing legal pages (`HARVEST_LEGAL_PAGES` / `LEGAL_PAGES_PUBLISHED`).

| # | Placeholder / Open Decision | Source Reference | Status |
| --- | --- | --- | --- |
| 1 | Legal entity / company name, registration number, and registered postal address (Terms, Privacy Policy, contact footer) | `draft-texts.md` lines 9, 79, 86, 186 | `[FOUNDER/COUNSEL ACTION]` |
| 2 | Governing law, dispute jurisdiction, and limits of liability | `draft-texts.md` line 72 | `[FOUNDER/COUNSEL ACTION]` |
| 3 | Lead supervisory authority / establishment and EU/UK representative requirement | `hc-02-policy-pack.md` §15; `wave3-legal-privacy-readiness.md` §4; `draft-texts.md` line 186 | `[FOUNDER/COUNSEL ACTION]` |
| 4 | Designated **breach-log owner** and 72-hour notification workflow (plus US state breach notification routes) | `hc-02-policy-pack.md` §10a, §15; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
| 5 | Sub-processor **DPA acceptance dates**, named public sub-processor list, and cross-border transfer mechanisms (Neon, Cloudflare/R2, Resend, Amazon SES, Zernio, Dodo, Stripe) | `hc-02-policy-pack.md` §10; `draft-texts.md` lines 44, 133; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
| 6 | Ministry DPA template and electronic acceptance mechanism (incl. Art. 91 church law flag for KDG / DSG-EKD) | `hc-02-policy-pack.md` §0; `draft-texts.md` line 44 | `[FOUNDER/COUNSEL ACTION]` |
| 7 | **GDPR Art. 9 prayer & religious belief consent wording** (confirm whether religious data needs its own separate checkbox; Art. 9(2)(a) vs ministry 9(2)(d); US health-data laws for prayer requests) | `draft-texts.md` line 107; `hc-02-policy-pack.md` §1, §10a, §12; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
| 8 | **Minors / children boundary & notice** (adults-only 18+ confirmation on Connect forms, COPPA / Art. 8 safeguarding policy) | `hc-02-policy-pack.md` §8, §10a; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
| 9 | **Statutory financial / tax / gift receipt retention** (reconcile 10-year policy note with local tax law and Art. 17 erasure carve-outs) | `hc-02-policy-pack.md` §5; `draft-texts.md` line 148; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
| 10 | **Auto-DM & newsletter suppression retention / exceptional erasure criteria** | `drizzle/0433_auto_dm_opt_out.sql`; `connect-rights-requests.md` | `[FOUNDER/COUNSEL ACTION]` |
| 11 | **Sending ministry physical postal address in email footers** (CAN-SPAM) and 10-business-day unsubscribe verification | `hc-02-policy-pack.md` §10a | `[FOUNDER/COUNSEL ACTION]` |
| 12 | **Scheduled cleanup jobs confirmation** before publishing retention claims in Privacy Policy | `draft-texts.md` line 155; `hc-02-policy-pack.md` §5 | `[FOUNDER/COUNSEL ACTION]` |
| 13 | **DPIA formal sign-off** (and Art. 36 check if high residual risk remains) | `hc-02-policy-pack.md` §14; `wave3-legal-privacy-readiness.md` §4 | `[FOUNDER/COUNSEL ACTION]` |
