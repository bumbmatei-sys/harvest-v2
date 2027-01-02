# U03-10 Read-Only Visual Evidence: Actions Missing on a Phone

Captured from `origin/main` (`4b668c1b`) via the real `scripts/e2e-server.ts` with synthetic seeded data.
This branch (`screenshots/u03-10-phone-gaps`) is **read-only evidence** and must **not** be merged.

- Viewports: `390x844` (phone) and `1440x900` (desktop)
- Theme: light mode
- Density: `deviceScaleFactor: 3`

| # | Screen | Route | Phone (`390x844`) | Desktop (`1440x900`) | Observed differences |
| --- | --- | --- | --- | --- | --- |
| 1 | Tasks | `/workspaces/[tenantId]/crm/tasks` | `01-tasks-390-light.png` | `01-tasks-1440-light.png` | Phone hides `Task lists` button, inline filter dropdowns (`Anyone`, `Open`, `Any due date`, `Any link`, `Due soonest`), and per-row edit pencil buttons; phone search placeholder truncates to `"Search titles and deta"`. |
| 2 | Giving — Gifts | `/workspaces/[tenantId]/giving/gifts` | `02-giving-gifts-390-light.png` | `02-giving-gifts-1440-light.png` | Phone lacks `Givers` button, export button, KPI summary cards (`This month`, `This year`, `Every month`), `This month` / `Recurring` chips (only `All` / `Recent`), sort button, and per-row `•••` menu. |
| 3 | Giving — Ledger | `/workspaces/[tenantId]/giving/ledger?view=all` | `03-giving-ledger-390-light.png` | `03-giving-ledger-1440-light.png` | Phone hides labeled `Record gift` / `+ Add expense` header buttons (behind `•••`/`+`), `This month` metric, `Expenses by category` card, and per-row `•••` menus; phone KPI rounds `$845.50` to `$846`. |
| 4 | Giving — Fundraising | `/workspaces/[tenantId]/giving/fundraising` | `04-giving-fundraising-390-light.png` | `04-giving-fundraising-1440-light.png` | Phone hides `Pledges` button, `Open`/`Drafts`/`Closed` summary counts, `Status` filter button next to search, and per-row `•••` menu. |
| 5 | Ads Manager | `/workspaces/[tenantId]/social/ads` | `05-ads-manager-390-light.png` | `05-ads-manager-1440-light.png` | Phone hides bulk-select checkboxes, `Columns` menu, and header actions (`Refresh`, `Overview`, `Rules`, `Lead forms and leads`, `Boost a post`, `+ Create ad`). |
| 6 | Volunteers | `/workspaces/[tenantId]/volunteers` | `06-volunteers-390-light.png` | `06-volunteers-1440-light.png` | Phone hides `Search shifts` input, `+ New shift` header button, and `Volunteers` page title above tabs. |
| 7 | Connect — Follow-up Queue | `/workspaces/[tenantId]/connect/follow-up` | `07-connect-follow-up-390-light.png` | `07-connect-follow-up-1440-light.png` | Phone hides `Search people` input and assignee status text (`Nobody yet`). |
| 8 | Docs Editor | `/workspaces/[tenantId]/docs/[docId]` | `08-docs-editor-390-light.png` | `08-docs-editor-1440-light.png` | Phone hides page icon picker, favourite star, `Link a task, person or doc` control, author attribution, resting formatting toolbar, and right-hand tool rail. *(Note: the desktop shot shows a "Changed elsewhere" banner caused by the preceding phone viewport typing into the same doc.)* |
