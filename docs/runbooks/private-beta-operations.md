# Private Beta Operations Runbook (5–10 Ministries)

> **Scope:** Operational playbook for running the **Tier 2 Private Beta** (first 5–10 invited ministries) once all Tier 2 blockers in [`wave4-beta-readiness.md`](../checklists/wave4-beta-readiness.md) are cleared. It does **not** authorize production deployment, live migrations, or activation of gated external services.

Cross-references:
- [Wave 4 — Private Beta Readiness Pack](../checklists/wave4-beta-readiness.md)
- [When something breaks](when-something-breaks.md)
- [Free monitoring (U01-12)](monitoring-free.md)
- [Every server switch (U01-02)](../setup/switches.md)
- [Database backups and restore](database-backups.md)
- [Wave 4 Performance Report](../checklists/wave4-performance-report.md)
- [Technical Data Flow & DPIA](../legal/technical-data-flow-and-dpia.md)

---

## 1. Beta Usage & Cost Monitoring (Weekly Checklist)

Run every Monday (about 15 minutes) while the 5–10 ministry private beta is active. Record figures in a private founder sheet (never commit tenant PII or billing credentials to the repo). Follow the free-baseline dashboard locations in [`monitoring-free.md`](monitoring-free.md).

- [ ] **Neon PostgreSQL (`aws-eu-central-1`, project `harvest-v2`):**
  - Check **compute hours (CU-hours)**, **storage (GiB)**, **active connections**, and **history retention window** (currently 6 hours on free tier; raise to ≥ 7 days before real data per [`database-backups.md`](database-backups.md)).
  - Verify no leftover restore/preview branches exceed the **30-day maximum** (`npm run restore-drill:branch-ages -- <branch-list.json>`).
- [ ] **Cloudflare Workers (`harvest-production` / `harvest-staging`):**
  - Review **requests**, **error rate (5xx)**, **CPU time**, and **Worker Startup Time** in Workers & Pages → Observability / Metrics ([`monitoring-free.md`](monitoring-free.md) §1.3).
  - Scan Workers Logs for repeating structured events (`request_failed`, `health_check_failed`, `job_failed`, `email_delivery_failed`, `auth_error`, `sign_in_mail_alert`).
- [ ] **Cloudflare R2 (`harvest-production-files`):**
  - Check **stored objects (GiB)** and **Class A / Class B operations** against the per-ministry DB cap (10 GiB per ministry, 300 uploads/person/day via `storage_limit_values()`, migration `0397` per [`switches.md`](../setup/switches.md)).
- [ ] **Email Volume (Resend / Cloudflare Email Sending; SES remains OFF during beta):**
  - Check weekly **sign-in OTP emails sent**, bounce/failure count, and whether `HARVEST_SIGNIN_MAILS_PER_DAY` triggered `sign_in_mail_alert` (fires at 50% of daily cap).
  - Verify **no** unexpected newsletter, community, booking, or serving-invitation email left the system.
- [ ] **In-App Help & Uptime:**
  - Confirm GitHub Actions uptime check (`.github/workflows/uptime-staging.yml`, plus production job once added) had zero unexplained outages.
  - Check **Help** queue for open P0/P1/P2 reports and note oldest unresolved ticket age.

### Budget-Alert Thresholds to Configure `[FOUNDER ACTION]`

Exact dollar amounts depend on the chosen paid plans once leaving free tier. Configure email-only alerts to `<founder-email>` (no paid PagerDuty/SMS routing unless explicitly approved):

| Resource | Recommended Alert Thresholds (Configure in Provider Console) | Action on Breach |
| --- | --- | --- |
| **Neon** (compute + storage) | `[FOUNDER ACTION]` e.g. 50% / 80% / 100% of monthly budget cap | Check for runaway queries, unclosed connections, or forgotten branches |
| **Cloudflare Workers** | `[FOUNDER ACTION]` e.g. 50% / 80% of monthly request/CPU budget + error-rate spike | Check Observability for hot route or bot traffic; confirm `HARVEST_SIGNIN_SEND_PER_MINUTE` limits |
| **Cloudflare R2** | `[FOUNDER ACTION]` e.g. 50% / 80% of storage & egress budget | Audit largest ministry tenants against the 10 GiB cap (`0397`) |
| **Sign-in Email** (`Resend` / CF) | `HARVEST_SIGNIN_MAILS_PER_DAY` set in deployment (logs `sign_in_mail_alert` at 50%) | Check for OTP abuse or retry loop; set `HARVEST_SIGNIN_MAIL=off` if abused |
| **Amazon SES** *(post-beta)* | Verify real SES unit rates before activating; set AWS Budget alert at `[FOUNDER ACTION]` | Keep `LIVE_NEWSLETTER_ENABLED=false` until verified |

---

## 2. Feature Pause Quick-Reference

**Switch off first, investigate after.** For full incident procedures, who decides, and who is notified, see [`when-something-breaks.md`](when-something-breaks.md). For the exhaustive list of every flag and constant, see [`switches.md`](../setup/switches.md).

| Symptom / Area | Immediate Pause Control | Reference |
| --- | --- | --- |
| **Communities / Discover** exposing unintended content | Remove `HARVEST_COMMUNITIES=enabled` and redeploy | [`when-something-breaks.md`](when-something-breaks.md), [`switches.md`](../setup/switches.md) |
| **Public page / Report abuse** | Set `HARVEST_PUBLIC_REPORTS=disabled` and unpublish the page | [`when-something-breaks.md`](when-something-breaks.md) |
| **Public Docs link** leaking private content | Remove `HARVEST_DOCS_PUBLIC` and withdraw the link | [`when-something-breaks.md`](when-something-breaks.md) |
| **Sign-in OTP mail** abused or misbehaving | Set `HARVEST_SIGNIN_MAIL=off` (stops all OTP mail) or switch `EMAIL_PROVIDER` back to the last working provider | [`switches.md`](../setup/switches.md), [`when-something-breaks.md`](when-something-breaks.md) |
| **New sign-ups** need to be frozen | Enable `HARVEST_SIGNUP_BY_INVITATION=enabled` (restricts new accounts to allowlist / invitations; existing accounts keep working) | [`switches.md`](../setup/switches.md) |
| **Assistant / AI** (must stay OFF in beta) | Remove `HARVEST_ASSISTANT`, `HARVEST_ASSISTANT_PANEL`, `HARVEST_AI_LIVE_MODELS`, `HARVEST_AI_TOOL_EXECUTION` | [`when-something-breaks.md`](when-something-breaks.md) |
| **Outgoing webhooks** (must stay OFF in beta) | Remove `HARVEST_WEBHOOK_DELIVERY` | [`when-something-breaks.md`](when-something-breaks.md) |
| **Bad deployment / regression** | Roll back via `.github/workflows/cf-production.yml` (`action=rollback`, same `expected_sha`) — **never** hand-edit production DB | [`wave4-beta-readiness.md`](../checklists/wave4-beta-readiness.md) §3.3, [`database-backups.md`](database-backups.md) |
| **Hard-off gated systems** (live mail, social, Auto-DM, ads, Office, payments, cron/queues) | Already `false` in code constants (`LIVE_NEWSLETTER_ENABLED`, `SOCIAL_INTEGRATION_ENABLED`, `CONNECT_LIVE_ENABLED`, `WORKER_CRON_ENABLED`, etc.). If ever turned on later, pause via reviewed PR flipping constant back to `false` | [`switches.md`](../setup/switches.md) "Hard-off constants" |

---

## 3. Private Beta Exit / Success Criteria (Graduating 5–10 Ministries → Next Phase)

Do **not** expand beyond the 5–10 ministry private beta or open paid public sign-ups until all criteria below are met and recorded with founder sign-off. *(Paid public launch also requires clearing all Tier 3 gates in [`wave4-beta-readiness.md`](../checklists/wave4-beta-readiness.md) §2.)*

| Criterion | Target / Measurable Threshold | How Measured / Evidence | Status |
| --- | --- | --- | --- |
| **Security & Tenant Isolation** | **0** uncontained P0 incidents, **0** cross-tenant data leaks, **0** unauthorized live outbound messages or charges | Incident / breach log + Help P0 count + Workers observability logs | `[ ]` |
| **Physical-Device Acceptance** | **100%** of core paths signed off on real hardware (S22 Ultra, Tab S9+, Desktop; iPhone noted if available) | Signed [`wave4-founder-manual-acceptance.md`](../checklists/wave4-founder-manual-acceptance.md) | `[ ]` |
| **Ministry Activation / Completion** | At least **70%** of invited beta ministries complete core onboarding (workspace + time zone/currency, first project/event, QR Connect test, and Help test) within 14 days *(adjust if cohort is smaller)* | Founder onboarding tracker (counts only, no PII in repo) | `[ ]` |
| **Help Triage SLA** | **P0:** contained immediately / founder alerted; **P1:** acknowledged ≤ 24 h with hotfix plan; **P2:** triaged ≤ 5 business days | In-app Help queue timestamps | `[ ]` |
| **Live Staging / Beta Latency** | Measured end-to-end against seeded staging/beta DB: **warm navigation p75 < 500 ms**, **main content (LCP proxy) ≤ 2.5 s**, **CLS < 0.1**, **INP p75 < 200 ms** (see [`wave4-performance-report.md`](../checklists/wave4-performance-report.md) §1) | Live measurement run (`tests/perf/*` on staging/beta) + Cloudflare Metrics | `[ ]` |
| **Backup & Restore Drill** | Neon `prod` history retention raised to ≥ 7 days, 30-day branch cap verified, and at least **one full restore + row-count compare** completed | Drill log in [`database-backups.md`](database-backups.md) | `[ ]` |
| **Max-Margin & Cost Telemetry** | Sufficient measured weekly usage data (storage GiB, active connections, requests, OTP mail volume per ministry) to evaluate **Max plan margins** and verify **SES unit-cost assumptions** before turning on paid plans | Weekly checklists from §1 above + deferred pricing review in [`wave4-beta-readiness.md`](../checklists/wave4-beta-readiness.md) §1.2 E | `[ ]` |
| **Legal / Operational Sign-Off** | All `[FOUNDER/COUNSEL ACTION]` items in [`technical-data-flow-and-dpia.md`](../legal/technical-data-flow-and-dpia.md) §5 resolved or formally risk-accepted by counsel before expanding cohort | Signed checklist / legal review record | `[ ]` |
