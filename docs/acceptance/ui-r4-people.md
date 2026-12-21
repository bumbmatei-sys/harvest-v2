# UI rework R4: People (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (`peoplePage`).

## Delivered
- Chips: All, the ministry's tags, Follow-ups, Starred. Follow-ups is the real `follow_up` person filter (no migration): an open follow-up case (requested, awaiting assignment, assigned, attempted) the caller can see; owners and admins see every open case, a member only theirs, a viewer cannot list people. The chip is shown to members who work follow-ups (`followup:work`).
- The filter lives behind •••: "Sort & filter" row; no filter button beside the search. Advanced filters, saved views, import, export stay in the same sheet.
- Flat rows: a 32px gradient avatar, name and caption, and a chevron. **No star on the unified phone** (not approved by the founder for this pattern); the earlier menu keeps its star toggle (founder decision of 4 Dec 2026) and the Starred chip stays on both. The count is for screen readers only.
- The page strip is gone: the title opens the app's pages. The title row and search are one band; the ••• is a 45px square secondary button on the 16px gutter; chips are outlined pills and the row keeps its start in view.
- Avatar gradients (`--hv-avatar-1..4`) are darkened so the 12px initials reach 4.5:1 (light about 10–20%, dark about 20–30% because its initials are cream).

## Evidence
e2e `r4-people` (390 px, axe light and dark, 44 px targets, Follow-ups chip with two seeded cases, ••• row); `m4-people-phone` and `phone-gaps` updated for the filter behind •••; unit `people-chips`; integration `people-follow-up-filter`.
