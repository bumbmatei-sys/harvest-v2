# Retention jobs: audit retention classes and the CRM inactivity review

Runner: `retention_rule_batch('audit_logs')` in `drizzle/0160_retention_jobs.sql`. Operations: `docs/runbooks/retention-jobs.md`. `RETENTION_JOBS_ENABLED` stays off; nothing here schedules or activates a sweep.

## Founder decision 28 Nov 2026

Gift, payment and consent audit records are kept **10 years**. Every other audit row is deleted after **12 months**. The rule covers both `audit_logs` and `platform_staff_audit`.

The 10-year class is an explicit allow-list of `action` values, derived from the actions the code writes today (`src/` and `drizzle/`). An action not on the list falls into the 12-month class, so a new gift, payment or consent action must be added to the SQL array and to this list.

### Exact actions

| Action | Record |
| --- | --- |
| `contact.consent_record` | CRM consent grant or withdrawal |
| `association.record` | Verified Connect claim linked to a CRM person |
| `followup.case.withdraw` | Follow-up consent withdrawal applied to a case |
| `newsletter.signup.confirmed` | Double opt-in confirmation |
| `newsletter.subscription.set` | List subscribe or unsubscribe, with its consent reference |
| `newsletter.subscriber.create` | Subscriber source |
| `newsletter.subscriber.update` | Suppression change |
| `newsletter.withdrawal.propagated` | Newsletter withdrawal applied to CRM consent |
| `community.email_unsubscribe` | Community email withdrawal |
| `community.email_prefs` | Community email preferences |

### Prefixes

| Prefix | Records |
| --- | --- |
| `giving.` | Gift confirmations and corrections, pledges, ways to give, donor list reads, giving standing and giving reports (staff audit) |
| `fundraising.` | Fundraising campaigns and give pages |
| `ministry.payments.` | Ministry payment account connect, sync, disconnect and pricing |
| `connect.response.` | Connect consent withdrawal, erasure and purge |
| `newsletter.unsubscribe.` | One-click unsubscribe (all lists or one list) |

### For founder review

- Not in the class: `followup.case.revoke` (a case reassigned after a member lost access, not a consent event), `connect.pending.read` (an access log), Connect link, form and landing publication, and in-app community notification preferences.
- No code writes `privacy.*` or `consent.*` actions today, so no such prefix is listed.

## Evidence

`tests/integration/retention-jobs.test.ts` seeds rows 11 months, 13 months and 11 years old for a gift, a payment, a consent action, an ordinary action and a near-miss action, in both tables, and checks that only the 13-month and 11-year ordinary rows and the 11-year class rows are deleted.

## Founder decision 1 Dec 2026: CRM inactivity review

[Decision record](../decisions/crm-inactivity-review-2026-12-01.md). CRM people are kept until the ministry erases them; nothing deletes a contact automatically. Every live CRM contact (not only Connect-verified ones) with no activity for 24 months is flagged for review. Migration `drizzle/0171_crm_inactivity_review.sql` widens the existing `verified_contact_review` rule in place.

- **One review row per live contact.** `retention_contact_reviews` keeps its 0160 shape and machinery. A statement-level trigger on `contacts` inserts a row for every new live contact (one scope reset per statement, so imports stay cheap), and the migration backfills existing live contacts. `verified_at` is now null for a contact that was never Connect-verified. The sweep's candidate source, threshold, two-way flip and row locking are unchanged, so the rule name, run records and health check are the same.
- **Same activity rule.** Contact changes, Connect verification, consent activity, CRM notes, tasks, associations and source events, as in 0160. It now lives in one helper, `retention_contact_last_activity`, which the sweep and the review list both call so they cannot disagree.
- **Un-flagging.** The next sweep clears a flag after any new activity (it already flipped both ways). The list also re-checks activity when it is read, so a person with fresh activity drops out at once, before the sweep runs.
- **Flagged since.** `flagged_at` is set by a trigger on `retention_contact_reviews` whenever `review_due` goes up, kept while it stays up and cleared when it drops, on every write path (the sweep, Connect verification and the 0160 merge hook) without changing those functions. A check constraint keeps the two in step. Flags raised before 0171 take the migration time.
- **Erased contacts.** Never flagged: the 0160 erasure trigger removes the row, the insert trigger skips erased rows, and the sweep and list require `erased_at is null`.
- **Owner/admin list.** `GET /api/workspaces/[tenantId]/crm/inactive-contacts?page=` through `listInactiveContacts` (`src/server/crm-inactivity.ts`) and the definer `crm_inactive_contacts`. 50 per page, oldest activity first (the people dormant longest are the strongest erasure candidates, and the order is stable while nobody acts). Returns id, name, last activity date and flagged-since date, plus the total; no email, phone or other detail. Gated by the owner/admin-only erasure capability; members, viewers, collaborators (any area) and outsiders get the same 404. The definer re-checks the stored owner/admin role and the caller's own tenant. The app role still has no grant on the review table.
- **Audit.** One `contact.inactivity_review.read` row per list read, with `page`, `returned` and `total` counts only (no names or ids). It falls in the 12-month audit class.
- **Still off.** `RETENTION_JOBS_ENABLED` stays off; nothing schedules the sweep. No screen yet.

Evidence: `tests/integration/crm-inactivity-review.test.ts` (new contacts tracked from the app, direct and bulk inserts; non-verified contacts inactive 24 months flagged, nothing deleted; oldest-first list for owner and admin; activity drops a person from the list at once and the next sweep clears the flag; erased contacts never flagged or listed; member, viewer, collaborator and outsider get the same 404 and the definer refuses them and other tenants; tenant isolation; paging by 50; one count-only audit row per read). `tests/integration/retention-jobs.test.ts` now expects the unverified contact to be flagged too.
