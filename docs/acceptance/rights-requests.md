# Rights requests: register gaps, restriction and per-person access export

Backend only. Migration `drizzle/0176_rights_restriction.sql`. Builds on the register from PR #345 (`drizzle/0159_before_real_data.sql`). Policy: [policy pack §7](../decisions/hc-02-policy-pack.md#7-rights-requests-all-gates) (founder-approved 27 Nov 2026 as engineering-drafted policy, not legal advice). Operations: [staff rights-request runbook](../runbooks/connect-rights-requests.md).

**Nothing is activated.** No real data, no outbound message, no production migration. The endpoints below have no screen yet.

## What it adds

| Item | Where | Notes |
| --- | --- | --- |
| Request types `restriction` (Art. 18), `objection` (Art. 21), `portability` (Art. 20) | `crm_rights_requests.kind` | Alongside access, erasure and correction |
| Deadline set by the database | trigger `crm_rights_deadline_guard` | One calendar month (UTC) from receipt; receipt and type are fixed once recorded. Create takes an optional past `receivedAt` (no later than now, no earlier than 365 days back) so a request logged late, such as a letter, keeps its legal deadline and extension window |
| One deadline extension (Art. 12(3)) | `extension_reason` (`complexity`, `number_of_requests`), `extended_at`; API field `extension: { reason, deadline }` | Only while open, only before the original one-month deadline, later than the current deadline and no later than receipt + 3 months. Any other deadline move is refused by the API (409) and by the trigger (23514). The old free `deadline` field is gone from PATCH |
| Refusal reason (Art. 12(4)) | `refusal_reason` (`manifestly_unfounded`, `excessive`, `identity_not_verified`, `legal_exemption`) | Required when the outcome is `refused`, null otherwise (API 400, database check) |
| Link to the person | `contact_id`, FK `(tenant_id, contact_id)` | Optional; must be a non-erased person of the same ministry. Follows contact erasure's re-key to the tombstone (`ON UPDATE CASCADE`) and moves to the survivor on merge. Import rollback keeps a person a request names, so the link is not lost; `ON DELETE SET NULL` is only a fallback. Kept with the request for its 3-year retention |
| Audit codes | `crm_audit_rights_change` | Adds `contact` (`linked`/`none`), `extension` and `refusal` codes. Never the person's id or any text. System re-links (erasure, rollback, merge) write no fresh row |
| Restriction mark (Art. 18) | table `crm_contact_restrictions`; `GET`/`PUT /api/workspaces/:tenantId/contacts/:contactId/restriction` `{ restricted }` | Owner/admin only (`connect:privacy` and RLS). Audited as `contact.restrict` / `contact.unrestrict` (actor and person only). Idempotent. The restriction date is the database clock (trigger `crm_restriction_stamp`); merge carries the mark, with its earlier date, to the survivor. Import rollback leaves a restricted person, and a person a rights request names, untouched: an import-created person is not deleted and fields an import filled on an existing person are not reverted (`rollback_crm_import` patched in place). The rollback's aggregate `kept` count includes people kept for such a rights hold |
| Send-time gate | `mayContact` in `src/server/consent-gate.ts` | Restricted person: `{ allowed: false, reason: "contact_restricted" }` for every purpose and channel. Every ministry member can read the mark, so a caller who sees the person also sees the restriction |
| SQL send paths | `crm_contact_restricted()` (invoker helper) patched into `newsletter_consent_allowed`, `social_auto_dm_consent`, `social_auto_dm_begin` and `followup_consent_effective`, each with an exact-once anchor | Campaign delivery and automation workers, the subscription guard, nl02 grants and eligibility counts, Auto-DM (promotional through the consent function, service-only where the linked person is locked) and follow-up cases (no new case, no assignment, no attempt). Lifting the mark restores each. In an owner definer the helper names the tenant in `app.crm_restriction_read` for its one read (owner policy `crm_restriction_check`); called by the app it reads through the member policy |
| Per-person access export (Art. 15/20) | `POST /api/workspaces/:tenantId/rights-requests/:requestId/export`, `src/server/crm-rights-export.ts` | Owner/admin only. Only for an open request of type access or portability, verification `verified`, linked to a non-erased person. JSON attachment, `no-store`. One `privacy.rights_export` audit row: request id, type and row counts only |
| Account deletion and the contact-decrypt audit (Codex v22 finding 1, deletion part) | `account_delete()` patched in place | A deleted user's id on `invitation_claim` rows becomes the fixed marker `former-member` (the 0157 check still holds). Church network `*_by` columns are out of scope (owned by the "_by" columns task) |

### Rows written before 0176

The deadline-window and refusal-reason checks are added `NOT VALID` and validated only when no existing row breaks them. A pre-0176 row that breaks one (a free deadline more than three months after receipt, or a refusal without a reason code) cannot be updated until it is corrected, because every update is checked. Only synthetic data exists today.

### Why a separate restriction table

A column on `contacts` would be writable by every role that may edit a person, would appear in every list and export row through `getTableColumns(contacts)`, and would need a user id for "who set it". A separate table gets its own owner/admin write policy, a member-wide read policy (so the send-time gate fails closed), no user id (the audit row names the actor) and the same erasure, rollback and merge behaviour as other person-linked rows.

### Export contents

Person fields (name, notes, form labels, dates, restriction date), email/phone/social identifiers, the consent ledger with each row's own source and evidence, CRM notes, tasks, deals (with stage name), company links, custom field values (a relation to another person is shown as `omitted: "third_party"`), source history (first source, events, forms), follow-up cases (state and dates) and newsletter subscriptions. No staff user ids. Each collection, identifiers and custom fields included, stops at 1,000 rows and is then named in `notes.truncated` (the first source is one row per person).

`notes.notIncluded` lists, by fixed code, the person-linked records this export does not cover, so the handler checks them before answering (runbook step 6): Connect responses (use the Connect subject-rights path), hosted form responses, CRM associations, ad leads, fundraising pledges, giving links, volunteer records, link-in-bio messages, social inbox items, mail and calendar references, newsletter deliveries and automation runs, and import rows.

Identifiers are read through the existing `contact_identifiers` select, marked in the code: a parallel change encrypts that table and this read moves to its accessor then. `account_export()` and the personal data download are unchanged (another task owns their staff-column fix).

## Still to do (not in this PR)

- **Consent displays still show a restricted person as consented.** `purposeConsent` (CRM associations), the CRM consent filters and columns, and the consent shown on the person's permission card read the ledger only. No send gets through (every send path refuses), but those views do not yet say "restricted".
- **Screens.** A rights register page (list, create, verify, extend, close with reason), a "Restricted" control and badge on the person page, and an export button on a verified access or portability request.
- **Audit retention class.** `privacy.rights_*`, `privacy.rights_export` and `contact.restrict`/`contact.unrestrict` are in the 12-month audit class today (`docs/acceptance/retention-jobs.md`), while the register itself is kept 3 years. Founder decision whether they join the 10-year class.
- **Fixed reason lists.** A restricted person's skipped campaign delivery is recorded as `consent_missing`, and a stopped automation run as `consent_withdrawn`: both lists are fixed in the database and owned by the newsletter code. A restriction pauses sending only; the person stays subscribed, so later campaigns go out once it is lifted, but an automation run it stopped does not resume (the person enters new automations normally).

## Connect invitations

No change is needed in `connect_invitation_reserve_scoped`. `connect_invitation_eligible` sends only for a `pending` response, and the `campaign_response_state` check makes a pending response carry no person link, so an invitation never goes to a person known to the CRM, restricted or not. `tests/integration/hc07-invitations.test.ts` locks this: a queued invitation whose response is then linked to a restricted person is not sent and is failed.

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
- [x] Restriction also stops the newsletter, automation, Auto-DM and follow-up SQL paths; lifting it restores them
- [ ] Screens

## Evidence

Local Postgres 16, `TEST_DATABASE_URL` on a `harvest_test_*` database:

- `tests/integration/rights-requests.test.ts` (migration-owner fixture): register types, person link and audit codes; refusal reason (API and direct SQL 23514); extension rules (API 409, direct SQL 23514 for deadline, receipt and future receipt, late extension); restriction roles, RLS, audit, idempotence and `mayContact` for owner and member; merge and erasure behaviour; export gate, contents, leak checks and audit; account deletion of the decrypt-audit actor.
- Review fixes in `tests/integration/rights-requests.test.ts`: a member's import rollback leaves the email and notes an import filled on a restricted person and on a request-linked person (kept 2, reverted 1 for an unheld person); the app role setting the merge flag still gets a database-clock restriction date; a receipt date ahead of the database clock returns the same 400; a member's import rollback keeps an imported restricted person (restriction intact) and an imported person named by a rights request (link intact) while deleting an untouched one; a past receipt date sets the deadline and extension window from the real receipt and is refused in the future or more than a year back; the restriction date ignores a supplied value.
- `tests/integration/before-real-data.test.ts` updated for the PATCH shape (no free `deadline`).
- `tests/unit/rights-requests.test.ts`: input validation before any database work, route templates, export coverage list.
- `tests/integration/crm-imports.test.ts`: the restricted-owner merge fixture grants the new merge helper and its two tables, like the 0160 retention helper.
- Restriction at the SQL send paths, each with restrict and lift: `newsletter-sending.test.ts` (restricted before queueing: skipped, nothing submitted; lifted: sent; and `restrict` added to the claim-to-authorization race), `newsletter-automations.test.ts` (run stopped without a send; lifted: a new automation sends), `social-auto-dm.test.ts` (service and promotional rules both suppressed; lifted: both sent), `hc13-follow-up-cases.test.ts` (no case opened, direct insert refused, assigned case cannot be attempted; lifted: case opens and the attempt succeeds), `hc07-invitations.test.ts` (above).

Results after the review fixes (3 Dec 2026, on main `e150e18`, migration 0172): `npm run lint` and `npm run typecheck` clean; unit suite 191 files, 2,131 tests passed; migrations applied twice on a fresh database. Integration files run one at a time on the shared Postgres (28P01 reruns allowed): rights-requests 12/12, crm-imports 18/18 (including the restricted-owner merge and rollback), crm06-upgrade, audit-unlinking, contacts, erasure, hc06b-foundation, hc07-invitations 21/21, hc13-follow-up-cases 36/36, newsletter-sending 21/21, newsletter-nl02, newsletter-consent-v2, link-in-bio, blog, cf04-lease, crm-fields-views, crm-hosted-forms, qa-preview-seed, your-data-export, and in a second pass account-profile, before-real-data, community-c23-hardening, consent-gate, crm-forms, feature-access, feature-access-routes, hc13-owner, hc14-rights-upgrade, hc14-withdrawal, all 16 newsletter files, social-auto-dm 15/15 and the three your-data files: all passed. In the second pass `hc13-follow-up-cases` was 35/36; the one failure is the two-connection race test, which opens fresh connections and fails only when another suite re-passwords the shared role (it passed 36/36 in the first pass on the same code). The six embedded-Postgres upgrade files cannot start their own Postgres in this sandbox (`initdb: Permission denied`) and need CI.

## A correction asked from Settings (U10-07, 26 December 2026)

Settings > Privacy > Personal data > "Request a correction": the person picks a ministry they belong to (on its team, or an active member of one of its communities), writes what is wrong and what it should be, and sends it. It lands in that ministry's Privacy requests as a correction with the usual one-month deadline. The register still holds codes and dates only; the words, name and email sit beside it in `crm_correction_notes` (migration 0427), readable by that ministry's owners and admins, only while the request is open: they are removed when it is closed or the account is deleted, and are in "Download my data" until then. At most five open requests per person and ministry. No email.
