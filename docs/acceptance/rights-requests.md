# Rights requests: register gaps, restriction and per-person access export

Backend only. Migration `drizzle/0172_rights_restriction.sql`. Builds on the register from PR #345 (`drizzle/0159_before_real_data.sql`). Policy: [policy pack §7](../decisions/hc-02-policy-pack.md#7-rights-requests-all-gates) (founder-approved 27 Nov 2026 as engineering-drafted policy, not legal advice). Operations: [staff rights-request runbook](../runbooks/connect-rights-requests.md).

**Nothing is activated.** No real data, no outbound message, no production migration. The endpoints below have no screen yet.

## What it adds

| Item | Where | Notes |
| --- | --- | --- |
| Request types `restriction` (Art. 18), `objection` (Art. 21), `portability` (Art. 20) | `crm_rights_requests.kind` | Alongside access, erasure and correction |
| Deadline set by the database | trigger `crm_rights_deadline_guard` | One calendar month (UTC) from receipt; receipt and type are fixed once recorded |
| One deadline extension (Art. 12(3)) | `extension_reason` (`complexity`, `number_of_requests`), `extended_at`; API field `extension: { reason, deadline }` | Only while open, only before the original one-month deadline, later than the current deadline and no later than receipt + 3 months. Any other deadline move is refused by the API (409) and by the trigger (23514). The old free `deadline` field is gone from PATCH |
| Refusal reason (Art. 12(4)) | `refusal_reason` (`manifestly_unfounded`, `excessive`, `identity_not_verified`, `legal_exemption`) | Required when the outcome is `refused`, null otherwise (API 400, database check) |
| Link to the person | `contact_id`, FK `(tenant_id, contact_id)` | Optional; must be a non-erased person of the same ministry. Follows contact erasure's re-key to the tombstone (`ON UPDATE CASCADE`), is nulled if an import rollback deletes the person, and moves to the survivor on merge. Kept with the request for its 3-year retention |
| Audit codes | `crm_audit_rights_change` | Adds `contact` (`linked`/`none`), `extension` and `refusal` codes. Never the person's id or any text. System re-links (erasure, rollback, merge) write no fresh row |
| Restriction mark (Art. 18) | table `crm_contact_restrictions`; `GET`/`PUT /api/workspaces/:tenantId/contacts/:contactId/restriction` `{ restricted }` | Owner/admin only (`connect:privacy` and RLS). Audited as `contact.restrict` / `contact.unrestrict` (actor and person only). Idempotent. Merge carries it to the survivor |
| Send-time gate | `mayContact` in `src/server/consent-gate.ts` | Restricted person: `{ allowed: false, reason: "contact_restricted" }` for every purpose and channel. Every ministry member can read the mark, so a caller who sees the person also sees the restriction |
| Per-person access export (Art. 15/20) | `POST /api/workspaces/:tenantId/rights-requests/:requestId/export`, `src/server/crm-rights-export.ts` | Owner/admin only. Only for an open request of type access or portability, verification `verified`, linked to a non-erased person. JSON attachment, `no-store`. One `privacy.rights_export` audit row: request id, type and row counts only |
| Account deletion and the contact-decrypt audit (Codex v22 finding 1, deletion part) | `account_delete()` patched in place | A deleted user's id on `invitation_claim` rows becomes the fixed marker `former-member` (the 0157 check still holds). Church network `*_by` columns are out of scope (owned by the "_by" columns task) |

### Why a separate restriction table

A column on `contacts` would be writable by every role that may edit a person, would appear in every list and export row through `getTableColumns(contacts)`, and would need a user id for "who set it". A separate table gets its own owner/admin write policy, a member-wide read policy (so the send-time gate fails closed), no user id (the audit row names the actor) and the same erasure, rollback and merge behaviour as other person-linked rows.

### Export contents

Person fields (name, notes, form labels, dates, restriction date), email/phone/social identifiers, the consent ledger with each row's own source and evidence, CRM notes, tasks, deals (with stage name), company links, custom field values (a relation to another person is shown as `omitted: "third_party"`), source history (first source, events, forms), follow-up cases (state and dates) and newsletter subscriptions. No staff user ids. Each collection stops at 1,000 rows and is then named in `notes.truncated`.

`notes.notIncluded` lists, by fixed code, the person-linked records this export does not cover, so the handler checks them before answering (runbook step 6): Connect responses (use the Connect subject-rights path), hosted form responses, CRM associations, ad leads, fundraising pledges, giving links, volunteer records, link-in-bio messages, social inbox items, mail and calendar references, newsletter deliveries and automation runs, and import rows.

Identifiers are read through the existing `contact_identifiers` select, marked in the code: a parallel change encrypts that table and this read moves to its accessor then. `account_export()` and the personal data download are unchanged (another task owns their staff-column fix).

## Still to do (not in this PR)

- **SQL send paths without the restriction check.** `mayContact` covers the TypeScript callers (newsletter subscribe/list/recipient resolution, ads conversions and audience uploads). These SQL paths decide at send time without it and need the check after the newsletter rewrite merges:
  - `newsletter_consent_allowed(uuid,uuid,uuid)`: the shared newsletter consent check; reached from `newsletter_delivery_authorize` (campaign delivery worker), `newsletter_automation_authorize` (automation worker), `newsletter_subscription_guard()` (trigger) and `nl02_grant_list(...)`, and `newsletter_current_eligibility(...)` (analytics counts).
  - `newsletter_delivery_authorize(uuid,uuid,uuid,text)` and `newsletter_automation_authorize(uuid,uuid,uuid,text)` directly, if the check is placed at the send boundary rather than in the shared helper.
  - `social_auto_dm_consent(uuid,uuid,text)` / `social_auto_dm_begin(...)`: Auto-DM send.
  - `followup_consent_effective(uuid,uuid)`, used by `open_eligible_followup_cases`, `transition_followup_case`, `assign_followup_case` and `guard_followup_case()`: follow-up outreach work (not a message, but outreach).
  - `connect_invitation_reserve_scoped(uuid)`: Connect invitation dispatch, where the response is already associated with a restricted person.
- **Screens.** A rights register page (list, create, verify, extend, close with reason), a "Restricted" control and badge on the person page, and an export button on a verified access or portability request.
- **Audit retention class.** `privacy.rights_*`, `privacy.rights_export` and `contact.restrict`/`contact.unrestrict` are in the 12-month audit class today (`docs/acceptance/retention-jobs.md`), while the register itself is kept 3 years. Founder decision whether they join the 10-year class.
- **Restriction on newsletter campaign estimates** shows as `consent_missing` (the newsletter skip reasons are a fixed database list owned by the newsletter rewrite).

## Checklist

- [x] New request types, extension and refusal codes, person link; codes only, never text
- [x] Deadline moves only through one timely extension (API and database)
- [x] Refusal reason exactly when refused (API and database)
- [x] Audit metadata codes; no person id; no fresh row on system re-links
- [x] Restriction mark, owner/admin only, audited, idempotent; mayContact refuses every purpose and channel; members see it
- [x] Restriction and request link survive merge (to the survivor) and erasure (to the tombstone)
- [x] Per-person export gated on an open, verified access/portability request; no staff ids; third-party relation omitted; one counts-only audit row
- [x] Account deletion replaces the user id in the contact-decrypt audit; the app cannot rewrite audit rows
- [x] Migration replays (applied twice)
- [ ] Independent review (fresh session)
- [ ] SQL send paths above
- [ ] Screens

## Evidence

Local Postgres 16, `TEST_DATABASE_URL` on a `harvest_test_*` database:

- `tests/integration/rights-requests.test.ts` (migration-owner fixture): register types, person link and audit codes; refusal reason (API and direct SQL 23514); extension rules (API 409, direct SQL 23514 for deadline, receipt and future receipt, late extension); restriction roles, RLS, audit, idempotence and `mayContact` for owner and member; merge and erasure behaviour; export gate, contents, leak checks and audit; account deletion of the decrypt-audit actor.
- `tests/integration/before-real-data.test.ts` updated for the PATCH shape (no free `deadline`).
- `tests/unit/rights-requests.test.ts`: input validation before any database work, route templates, export coverage list.
- `tests/integration/crm-imports.test.ts`: the restricted-owner merge fixture grants the new merge helper and its two tables, like the 0160 retention helper.

Results (3 Dec 2026): `npm run lint` and `npm run typecheck` clean; unit suite 190 files, 2,113 tests passed; `CI=true npm run db:migrate` twice on a fresh database succeeded. Each integration file was run on its own (every fixture re-passwords the shared cluster roles): rights-requests 9/9, before-real-data 2/2, contacts 14/14, erasure 12/12, your-data-delete 7/7, your-data-export 5/5, your-data-coverage 1/1, account-profile 7/7, consent-gate 10/10, crm-imports 18/18, feature-access 16/16, hc07-invitations 20/20, hc06b-foundation 27/27, retention-jobs 6/6, community-c23-hardening 15/15. A full pass over all 206 integration files found two real failures, both fixed and re-run above (crm-imports fixture grants; feature-access saw the new owner/admin policies, now written with `access_role` like the other post-0113 migrations). `blog` and `cf02-database` failed only on a shared-role password race (28P01) and pass alone (20/20, 22/22). Six files that start their own embedded Postgres (`campaign-wizard-migration-owner`, `connect-landing-upgrade`, `docs-migration-owner-upgrade`, `hc03/hc05/hc07-migration-owner-upgrade`) could not run in this sandbox (`initdb: Permission denied` under `/tmp`, before any project code runs); CI must cover them.
