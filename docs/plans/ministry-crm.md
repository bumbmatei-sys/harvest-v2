# Ministry-focused CRM: plan

Date: 13 December 2026. Plan only: nothing here is built yet. Founder decisions are recorded in [2026-12-13 CRM founder decisions](../decisions/2026-12-13-crm-founder-decisions.md). Source: the Phase 7 "Rework from your staging test, 12 Dec" CRM rows of the roadmap. Read from `main` at `1d274a4`.

## Summary

Keep the CRM's core (People, follow-up, history, privacy) and hide the sales-shaped parts behind a per-ministry switch, rather than deleting code. Almost nothing is safe to delete: Organizations and deals are wired into imports, custom fields, tasks, notes, reports, the AI tools and the event log.

- **Keep (19):** People, person page, history, notes, tasks, custom fields, saved lists, filters, import/export, merge and duplicates, stars, forms, consent and privacy tools, sources, inactivity review, reports, notifications, plus three with no screen (recorded activities, event log, import status).
- **Hide, switchable (4):** Organizations, Pipelines, money fields on pipeline cards, the outbound API/webhooks.
- **Remove (3):** weighted value, probability, and the sales default stages (New, Contacted, Qualified, Proposal, Won, Lost).
- **Renames:** sales words become ministry words. "Organizations" stays (CLAUDE.md fixes that name). Routes, code and database names keep their current names.

There is no per-ministry switch today: `enabledNavFeatures()` (`src/server/nav-features.ts`) is platform-wide. Hiding needs one new ministry setting, **People features**, flipped by owners and admins.

## Every CRM feature: keep, hide or remove

| Feature | Call | Why, for a church or ministry | Used elsewhere in Harvest | If removed |
| --- | --- | --- | --- | --- |
| People list and person page | Keep | Every visitor, member, donor and volunteer lives here | Connect sign-ups, Giving donors and statements, ad leads, forms, newsletter audience, AI, Home | Nearly every module breaks |
| History (timeline) | Keep | The visit, gift, form and follow-up in one place | Giving, forms, social inbox, recorded activities | Pastors lose the story of a person |
| Notes | Keep | Pastoral notes after a visit or call | Person, organization and deal pages; activity log | Notes scatter into Docs |
| Tasks (now in Office) | Keep | Follow-up calls and visits are the main CRM job | Home, dashboard, reports, Docs links, AI `crm_create_task` | Follow-up stops working |
| Custom fields | Keep | Ministries track their own details (baptised, small group, team) | Phone People tags (chips) and filters | Phone tags and filters go too |
| Saved views | Keep, rename | Lists like "First-time guests" or "Volunteers" | Newsletter audience and ad audiences (`crmSavedViews`) | Newsletter and ad audiences break |
| Filters | Keep | Find people by tag, source, date | Newsletter audience, export | Export and audiences lose filtering |
| Import and export | Keep | Moving off spreadsheets or another church system | Import status, reports export | No way to bring members in |
| Merge and possible duplicates | Keep | The same family signs up twice | Stars, pledges and gift links move with a merge (migration 0117) | Double records, split giving history |
| Stars | Keep | A staff member's own shortlist | Phone People chips | Small loss |
| Forms builder | Keep | Connection cards, event sign-ups, prayer and volunteer forms | Newsletter signup forms share it | Newsletter forms break |
| Consent, privacy requests, restriction, erase | Keep | Required by law and the approved policy pack | Connect, newsletter, ads, retention jobs | Not allowed: activation gates depend on it |
| Sources | Keep, rename | Shows which outreach brought people | Connect campaigns, ads, forms, reports | Source reports and audience rules break |
| Inactivity review | Keep | Founder decision of 1 Dec (flag after 2 years) | Retention jobs | Breaks the approved retention rule |
| Reports | Keep, rename | Growth, follow-up done, where people came from | Uses deals for one card and stage moves | Leaders lose their picture |
| CRM notifications | Keep | "You were assigned a follow-up" | Notification centre | Assigned tasks go unseen |
| Recorded activities (associations) | Keep, no screen | Links a social message or form answer to a person | Social inbox, forms | Inbox and forms vanish from History |
| Event log (CRM-08 events) | Keep, no screen | Plumbing; no workflow designer exists | Webhooks, future automations and AI | Future automations need it back |
| Import status (diagnostics) | Keep | Support screen for a stuck import | Imports | Harder support |
| Organizations | Hide, switchable; off by default | Most churches track people, not companies; some ministries track supporting churches, schools, foundations | Deals, tasks, notes, custom fields and saved views (object type `company`), import/export, AI tools `crm_search_organizations` / `crm_get_organization`, 5 event types, side pane, phone create menu, contact form | See below |
| Pipelines and deals | Hide, switchable; hidden by default for churches | Useful for a visitor-to-member path or partner support | Reports, AI `crm_move_deal`, tasks and notes on a deal, person page panel | Reports lose a card; AI loses a tool |
| Money on a pipeline card (amount, expected close) | Hide per pipeline | Fits a partner pledge, not a baptism class | Reports and stage moves | Nothing else |
| Outbound API and webhooks | Hide (already API-only, delivery off) | Churches will not run integrations at launch | Event log | Nothing a ministry sees |
| Weighted value and probability | Remove from screens; data stays | Sales forecasting has no meaning for people | Deals page header | Nothing else |
| Sales default stages | Remove | "Qualified" and "Proposal" read as selling people | New pipelines only | Nothing; existing pipelines keep their names |

**Why Organizations is hidden, not removed.** Deals, tasks and notes can point at an organization; custom fields and saved views have an organization type; imports and exports carry organization rows; two AI tools and five event types name them. Deleting it means a migration across those tables and rewriting each part. Hiding keeps the data and lets a ministry switch it on.

**Staging and test ministries** have every People feature switched on, so every screen can be tested.

## Names

User-facing words only (`messages/en.json`).

| Today | New name |
| --- | --- |
| CRM (small label above page titles) | People |
| Pipelines | Pipelines (unchanged) |
| Deal | Journey card |
| New deal | Add journey card |
| Owner | Assigned to |
| Won / Lost | Completed / Stopped |
| Close reason | Outcome note |
| Stale deals | Needs attention |
| Expected close | Target date |
| Saved views | Saved lists |
| Custom fields (settings) | People fields |
| Source, First source | How they found us |
| Ad lead (source) | From an ad |
| Reports: Pipeline conversion | Journey cards completed |
| Reports: Contacts with a deal | People with a journey card |
| Organizations | Organizations (unchanged) |

**Default pipeline for new ministries:** New, Contacted, Visited, Next step, Completed, Stopped. A second ready-made pipeline, "Partners", with amounts switched on, fits evangelists and missionaries raising support.

## People screen layout

One card: a header row, one toolbar row, then the table with the empty state inside it. Today it is five separate pieces (header, search row, filter row, count line, empty card).

Desktop:

1. Header row: "People" with the count badge; Import, Export and **Add person** on the right. The small "CRM" label and the description line go.
2. Toolbar row inside the card: saved lists as tabs (All, Starred, then the ministry's lists), then search, filter icon, columns and sort. Active filters show as removable chips under the toolbar only when there are some.
3. Table columns: name (with avatar), email, phone, tags, how they found us, last activity, assigned to. Sticky header, row hover, page controls in the card footer.
4. Empty state inside the table frame with Add person and Import a spreadsheet. The privacy line moves into the footer.

Phone keeps the 5 Dec order (search with More and add, chips, count, list), with the count moved into the chip row.

Reuse the shared `ListPage`, `RecordGrid` and `ListToolbar` (`src/components/crm/`) so Organizations and the newsletter Audience get the same layout. Studio Admin's users table is the reference. Kit items approved for CRM on 16 Nov (`tables19`, `tables21`) are the starting point; any other kit item goes to the founder for approval first (kit item approval gate in CLAUDE.md).

## Pipeline header fix

Drop the small pipeline-name line and put everything on one row (`src/components/crm/deals/deals-page.tsx`, `deal-toolbar.tsx`, `deal-phone-filters.tsx`).

- One row: stage chips (All, then each stage), the filter button, then the round **+**, on phone and desktop.
- Pipeline switcher only with two or more pipelines, as a small menu at the start of that row.
- The open value and weighted value line goes. "Needs attention" stays, as a chip.
- Desktop gets the phone's stage chips and filter button in place of the stage drop-down; from 1024px the filters open as a dialog.

No data change.

## Work order

Each is its own PR with independent review.

1. Pipeline header fix (no migration).
2. Renames and the new default stages for new ministries (copy and seed only; existing pipelines keep their names).
3. People screen layout, after the founder approves the kit item list.
4. People features setting (owners and admins) for Organizations, Pipelines, pipeline money fields and API; staging and test ministries all on.
5. Remove weighted value and probability from the screens.
