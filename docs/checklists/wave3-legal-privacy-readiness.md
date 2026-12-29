# Wave 3 — Legal & Privacy Readiness Checklist

> **Disclaimer:** This checklist is an engineering readiness tracker only. It is **not legal advice** and **does not claim legal compliance** with GDPR, ePrivacy, CCPA, charity/tax law, or any other regulation. All legal determinations, policy documents, and external activations require review and explicit approval from the founder and qualified legal/privacy professionals.

---

## 1. Open PRs Kept Separate (Do Not Merge Here)

- **PR #1123** — Scheduled retention cleanup (destructive retention jobs remain gated and unactivated).
- **PR #1120** — Send-once guarantees for mail, posts, and comments.

These remain separate from Wave 3 Track A so each can be reviewed, tested, and approved independently.

---

## 2. Completed in Wave 3 Track A

- [x] `src/server/recent-open.ts`: Removed raw `error.message` logging; logs static event name `recent_item_not_recorded` and 5-character SQLSTATE code only (matching `src/server/http.ts`).
- [x] `drizzle/0433_auto_dm_opt_out.sql` + `src/server/social/auto-dm-worker.ts`:
  - Additive table `public.social_auto_dm_opt_outs` storing HMAC-SHA256 recipient hashes scoped per `(tenant_id, connection_id, recipient_hash)` with `created_at` (never raw handles or PII).
  - RLS enabled and forced; `SECURITY DEFINER` function `social_auto_dm_opt_out` with `SET search_path = pg_catalog, pg_temp`, `REVOKE ALL ... FROM PUBLIC, harvest_app`, and conditional `GRANT EXECUTE ... TO harvest_worker`.
  - Worker persists STOP keywords idempotently (`ON CONFLICT DO NOTHING`) inside a transaction and skips the job.
  - `social_auto_dm_begin` checks `social_auto_dm_opt_outs` under the same per-connection advisory lock (`hashtextextended(tenant_id || ':' || connection_id, 713)`) before dispatching, eliminating STOP-vs-send races.

---

## 3. Remaining Technical Gates

- [ ] **Managed KMS** (`src/server/connect-key-provider.ts`): Replace/verify production key management with a managed KMS provider before enabling live connected accounts.
- [ ] **Malware scanning** (`src/server/files/scan-gate.ts`): Wire and verify active malware scanning gate before allowing general production file uploads/serving.
- [ ] **CRM contact & consent visibility** (`drizzle/0006_contact_policies_erasure.sql`): Audit and verify contact/consent visibility and erasure propagation across all read/export/worker paths.
- [ ] **Serving invitation global suppression list**: Ensure global opt-out/suppression applies to serving/volunteer invitations across all tenants/channels as approved.
- [ ] **12-month log retention**: Configure and verify log retention lifecycle (max 12 months, no raw PII/message bodies in logs).
- [ ] **Repository-private gate** (`CLAUDE.md`): Confirm repository visibility remains private and no secrets/keys/internal operational data are exposed.

---

## 4. Legal & Privacy Items Requiring Founder & Qualified Professional Approval

- [ ] **DPIA (Data Protection Impact Assessment)**: Assess high-risk processing (automation, social inbox, ministry/prayer data, analytics) and sign off mitigations.
- [ ] **Breach-log owner & incident response**: Designate accountable breach-log owner, 72-hour supervisory authority notification workflow, and contact channel.
- [ ] **Lead supervisory authority**: Confirm applicable lead supervisory authority / establishment and any non-EU representative obligations.
- [ ] **Minors / children boundary**: Confirm minimum age policy, parental/guardian consent requirements, and safeguarding rules for youth/children ministries.
- [ ] **Prayer / religious special-category data**: Confirm GDPR Art. 9 explicit consent / nonprofit religious-body exemption basis, access restrictions, and retention rules.
- [ ] **DPAs & cross-border transfers**: Execute Data Processing Agreements with all subprocessors (hosting, DB, email, storage, AI/social APIs) and confirm transfer mechanisms (e.g., SCCs/adequacy).
- [ ] **Financial / tax receipt retention**: Confirm statutory retention periods for giving/donation receipts and ensure erasure workflows preserve required tax/accounting records without retaining unnecessary PII.
