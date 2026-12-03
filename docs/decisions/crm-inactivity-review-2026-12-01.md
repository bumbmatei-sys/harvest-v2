# CRM inactivity review (founder decision, 1 December 2026)

Source: the founder's answer in the coordinating Claude session, 1 Dec 2026, 21:58 UTC. The coordinator asked a two-part question; its first part was exactly this CRM rule, and the founder answered both parts at once.

**Question (CRM part):** "CRM: the one rule left is how long to keep people who go inactive. I'd keep them until a ministry deletes them, and flag anyone with no activity for 2 years for review. OK?"

**Answer (founder, Matei):** "Yes to both"

## What the founder decided

- CRM people are kept until the ministry deletes them. There is **no automatic deletion** of CRM contacts.
- "Flag anyone with no activity for 2 years for review": every live CRM contact, not only Connect-verified ones.

This widens the Gate 4 retention line approved on 27 Nov ([policy pack §5](hc-02-policy-pack.md#5-gate-4-retention-hc-dec4): "Verified CRM contacts and consents: while the relationship is active; flagged for review after 24 months without any activity") from Connect-verified contacts to every CRM contact. The 24-month period is unchanged.

## What engineering defined (not the founder's words)

The founder did not list what counts as activity. Engineering defined it as any of these, whichever is latest:

- a change to the person's record or their Connect verification;
- consent recorded or withdrawn;
- a CRM note or task about them, or a CRM association or source event;
- a gift attributed to them, a pledge, or a deal linked to them;
- a volunteer role: an open role (no end date) is current activity; an ended role counts from its later date.

The first three are the activity sources already used for verified contacts since 27 Nov (migration 0160); gifts, pledges, deals and volunteer roles were added so an active donor or volunteer is never flagged. The founder can change this list.

## What it does not decide

It activates nothing. The retention worker stays off (`RETENTION_JOBS_ENABLED=0`), no sweep is scheduled, no production migration is applied, and real data collection stays behind the HC-02 gates ([gate register](hc-02-activation-gates.md)). A flag only lists a person for review; erasing stays a deliberate owner or admin action.

## Where it is built

- `drizzle/0171_crm_inactivity_review.sql`: every live contact has a row in the existing `retention_contact_reviews` table (a statement trigger on new contacts plus a backfill); one activity helper, `retention_contact_last_activity`, serves both the existing `verified_contact_review` sweep and the owner/admin list; `flagged_at` records when the sweep raised the flag; `crm_inactive_contacts` serves the list.
- `GET /api/workspaces/[tenantId]/crm/inactive-contacts?page=`: people due for review computed when read, 50 per page, oldest activity first, name and dates only, one count-only audit row (`contact.inactivity_review.read`) per read.
- Evidence: `docs/acceptance/retention-jobs.md`, `tests/integration/crm-inactivity-review.test.ts`, `tests/integration/crm-inactivity-upgrade.test.ts`.
