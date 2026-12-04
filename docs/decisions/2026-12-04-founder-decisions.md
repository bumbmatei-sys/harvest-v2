# Founder decisions, 4 December 2026

These are the founder's decisions of 4 December 2026, with one decision from 3 December that belongs with them. A decision here is direction only. It does not activate anything, approve a deployment or apply a production migration. Each one still goes through its own PR and review.

## Staff-assisted sign-up

- A person can give consent in person or by phone, and a staff member can record it for them. This stays allowed.
- The record says the choice is the person's own. The staff member is recorded as the witness.
- The staff member's id stays on the record after the staff member deletes their account (decided 3 December).

## Guest course access

- A guest can read the lessons of the ministry's free beginner course with only the link in their email receipt. No account is needed.
- Each ministry has one beginner course.

## Home giving

- The giving figures on the ministry Home page, and the comparison with the previous month, are shown only to owners and admins.
- The amounts are exact, not rounded.

## Cards

- Course and product cards show the price in the ministry's currency format, for example "49 lei", "€49" or "Free".
- When an item is on sale, the card shows the sale price and "Sale ends" with the date, for example "Sale ends 12 Dec".

## Church directory

- Harvest staff verify a church only with proof: an uploaded document, or a match between the church's website and its email domain.
- Each church's owner or admins choose the church's referral contacts.
- A referral shares the person's name and their email or phone, and only with the person's consent.
- The shared details are deleted after 90 days unless the person joins the church.

## Discover

- When a community's picture changes, its listing goes back to review.
- A member count is shown only once a community has at least 5 active members.
- The + button in the free app stays hidden until free accounts can create something.

## Where the code stands (checked 4 December)

Checked against `main` at `05ce2d8`. The cards decision is built in the PR that adds this record, for the community Classroom and Products shelves; the Discover card is left to the open Discover PR. The other gaps are follow-ups and are not built here:

- **Home giving:** owners and admins only is already true (the block needs `giving:record`). The Home figure rounds to whole units (`maximumFractionDigits: 0` in `src/app/workspaces/[tenantId]/home/page.tsx`), so it is not exact. A month comparison is not built.
- **Guest course access:** receipt-only guest reading exists, but as a per-ministry Connect setting that is off by default (`connect_course_settings.guest_lessons`, migration 0173). The decision says guests can read; whether the setting goes away or defaults to on still needs a PR.
- **Church directory:** staff verification exists (migration 0181) but records no proof (document or domain match). Referral contacts, consented referrals and the 90-day deletion are not built.
- **Staff-assisted sign-up:** consistent. The witness is stored as `assisted_evidence.recordedBy` (migration 0180), text with no foreign key, and no account-deletion step clears it.
- **Discover:** a new community picture already sends an approved listing back to review (migration 0189). Discover shows no member counts yet, so the threshold has nothing to apply to. The free-app + button belongs to the open Discover PR.
