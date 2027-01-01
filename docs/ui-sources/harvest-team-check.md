# Harvest team: second check, join

Drawing: `docs/design/reference/harvest-team/team.html` (`setup`, `lock`, `dlock`), approved by the founder on 25 December 2026.

`src/components/platform/second-check-screen.tsx` and `team-join-screen.tsx` compose existing pieces only: `Button`, `Input`, `Label` from `src/components/ui`, `Illustration` and `HarvestLogo`. No kit code was copied.

Differences from the drawing:
- The pictures are the drawing's: `ministryLock` (the same drawing, already in the app) at setup and the new `teamCheck` (`art/team-check.tsx`) at the check and join.
- The passkey button says "Use a passkey": what the device offers isn't known.
- Added, because the decision asks for them and they aren't drawn: "Use an authenticator app" at setup, the code and recovery code entry, the ten recovery codes, the fresh sign-in step and the join screen.
- With one method there is one button; "Use a code instead" shows when both a passkey and an app are set up.

## Frame (part 2)

The staff pages stand beside the shared staff side menu (`staff-shell`, package 14): Ways to give, Reading plans, Directory reports and First week totals joined it, and `/platform` opens its first page. Empty lists use the app's empty pictures. The setup screen shows a QR code on a computer (`qrcode`, already a dependency).

## Home, Ministries, Team, History (part 3)

Drawn screens `home`, `dhome`, `mins`, `dmins`, `min`, `team`, `dteam`, `add`, `person`, `hist`. Built only from the app's own pieces: `staff-rows.tsx` (white soft card, rows, initials, tiles), `PhoneDetailHeader` (button-group15's round back button), `Sheet`, `Dialog`, `RadioGroup`, `Input`, `Button` from `src/components/ui`; the hero uses the drawing's own pictures (`public/onboarding/plan-pro.webp`, `plan-max.webp`). No kit code was copied.

Differences from the drawing:
- The phone header's back button leads to Home; on a phone the staff pages are reached from Home, not from a menu button.
- Pages the drawing has no row for (Listings, Directory reports, First week totals) are rows under "Harvest" on the phone.
- Team: the role cards also offer Owner, and a member's sheet has "Set up the second check again" (the server has both and there is no other screen for them); inviting shows the link to copy, since no email is sent.
- Ministries: 50 at a time with "Show more"; a search is sent with Enter, so each search is one line in History. The words searched for are not put in the address.
- Team: choosing a role only marks it; "Change role" asks before anything changes, and taking an invitation back asks first (the shared confirm window). On a phone the header's button on this page is "+", as drawn.
- "Page hidden" means Harvest has hidden the ministry's giving details.
- History is for Owners and Admins; loading a list and passing the second check are kept but not listed.
