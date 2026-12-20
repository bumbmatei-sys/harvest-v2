# UI rework R4: People (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (`peoplePage`).

## Delivered
- Chips: All, the ministry's tags, Follow-ups, Starred. Follow-ups is the real `follow_up` person filter (no migration): an open follow-up case (requested, awaiting assignment, assigned, attempted) the caller can see; owners and admins see every open case, a member only theirs, a viewer cannot list people. The chip is shown to members who work follow-ups (`followup:work`).
- The filter lives behind •••: "Sort & filter" row; no filter button beside the search. Advanced filters, saved views, import, export stay in the same sheet.
- Flat avatar rows with name and caption; the star toggle is kept (founder decision of 4 Dec 2026); the count is for screen readers only.

## Evidence
e2e `r4-people` (390 px, axe light and dark, 44 px targets, Follow-ups chip with two seeded cases, ••• row); `m4-people-phone` and `phone-gaps` updated for the filter behind •••; unit `people-chips`; integration `people-follow-up-filter`.
