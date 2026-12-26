# UI rework R4: Projects (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (the Projects page). The Projects app opens Campaigns, so this is the campaign list.

## Delivered
- Each card: the blue project tile, the name, "type · status", a chevron, and the checklist progress bar with "NN% complete" (the list already sent `progress`; the card did not draw it).
- Chips: All, Active, Planning, Completed. Completed is a link to `?status=completed`: the campaigns that are archived (`archived_at`) or whose end date has passed. No product flow sets `archived_at` yet, so today it lists ended campaigns; archived ones have no checklist bar. Drafts stay behind •••.
- The count line is for screen readers only, and the "Private to this ministry" line is hidden on the unified phone (it stays on wider screens).

## Evidence
e2e `r4-projects` (390 px, axe light and dark, 44px targets, progress on each card, chip set, Drafts behind •••); `ministry-phone` keeps its campaign checks.

## Not delivered
Task projects (the `task_projects` records used by the Tasks board and the Home "Active projects" rows) have no list screen of their own; they are not part of this page.
