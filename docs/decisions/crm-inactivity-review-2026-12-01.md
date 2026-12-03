# CRM inactivity review (founder decision, 1 December 2026)

Source: the founder's answer in the coordinating Claude session, 1 Dec 2026, 21:58 UTC.

**Question:** "CRM: the one rule left is how long to keep people who go inactive. I'd keep them until a ministry deletes them, and flag anyone with no activity for 2 years for review. OK?"

**Answer (founder, Matei):** "Yes to both"

## What it decides

- CRM people are kept until the ministry erases them. There is **no automatic deletion** of CRM contacts.
- **Every** live CRM contact with no activity for 24 months is flagged for review, and owners and admins can list the flagged people.

This widens the Gate 4 retention line approved on 27 Nov ([policy pack §5](hc-02-policy-pack.md#5-gate-4-retention-hc-dec4): "Verified CRM contacts and consents: while the relationship is active; flagged for review after 24 months without any activity") from Connect-verified contacts to every CRM contact. The 24-month period and the activity that counts are unchanged.

## What it does not decide

It activates nothing. The retention worker stays off (`RETENTION_JOBS_ENABLED=0`), no sweep is scheduled, no production migration is applied, and real data collection stays behind the HC-02 gates ([gate register](hc-02-activation-gates.md)). A flag only lists a person for review; erasing stays a deliberate owner or admin action.

## Where it is built

- `drizzle/0171_crm_inactivity_review.sql`: every live contact has a row in the existing `retention_contact_reviews` table (a statement trigger on new contacts plus a backfill); the existing `verified_contact_review` sweep flags and clears it with the same 24-month activity rule; `flagged_at` records when the flag went up; `crm_inactive_contacts` serves the owner/admin list.
- `GET /api/workspaces/[tenantId]/crm/inactive-contacts?page=`: 50 per page, oldest activity first, name and dates only, one count-only audit row (`contact.inactivity_review.read`) per read.
- Evidence: `docs/acceptance/retention-jobs.md`, `tests/integration/crm-inactivity-review.test.ts`.
