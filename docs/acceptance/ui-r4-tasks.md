# UI rework R4: Tasks (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (`taskPage`).

## Delivered
- Four count cards in two columns: Today, Overdue, Upcoming, Completed. Each is a link that opens the list with that chip (the page URL stays the state). The counts come from `taskBucketCounts`, which uses the list's own filter predicates and follows the assignee, link and project choice but not the search, so a card and the list it opens agree (integration test `task-bucket-counts`).
- Chips: All, Today, Overdue, Upcoming, Completed (Overdue is new on the phone; the server already supported `due=overdue`).
- The assignee choice and Reset moved from the round filter button to the ••• sheet, with the add first. The count line is for screen readers only on the unified phone.
- The round check and rows are unchanged apart from a 44px tap area; the whole row still opens the task.
- The ministry Home quick cards now use the same `PhoneQuickCards` component (no visual change).

## Evidence
e2e `r4-tasks` (390 px, axe light and dark, 44px targets, card counts, chip set, Overdue card, ••• row), `r2-ministry-home` and `phone-gaps` for the shared card extraction; integration `task-bucket-counts`.

## Not delivered
The wider-screen Tasks page is unchanged.
