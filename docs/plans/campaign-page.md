# Campaign page plan

13 December 2026. Direction only: this plan approves no build, migration or deployment; each PR below still needs its kit approval list, independent review and desktop, phone, day and night screenshots. Founder decisions behind it: [13 Dec 2026](../decisions/2026-12-13-campaign-page-founder-decisions.md). Read from main at `1d274a4`, against the [campaign wizard PRD](../prd/harvest-campaign-wizard.md) (CW-01 to CW-11) and open plan PRs #566 (Settings), #567 (CRM) and #568 (ministry page is link in bio).

The campaign page becomes six tabs (Overview, Tasks, Team, Events, Budget, Connect) under one header. Five blocks go, the team becomes editable after setup, the wizard's Draft, Saved and Discard move into the top header, and Drafts gets one home.

## Today's page, block by block

`src/app/workspaces/[tenantId]/campaigns/[campaignId]/page.tsx` renders one column of 16 blocks. Owners and admins see all of them; a member who can only read campaigns sees the cover, title, charts and the link cards, plus an empty box that says setup "will arrive in later releases".

| # | Block (as it reads on screen) | Code | Verdict | Goes to | Why |
| --- | --- | --- | --- | --- | --- |
| 1 | Back to campaigns link | page.tsx | Move | App header breadcrumb | Phones already have the header back arrow; desktop gets Ministry › Campaigns › name, like the editors |
| 2 | Cover image | `campaign-cover.tsx` | Keep | Header, shorter banner | It identifies the campaign; full height pushes everything down |
| 3 | Name, type and status badges, description | page.tsx | Keep | Header (description to About) | The page's title |
| 4 | Activate / Return to draft, with "Nothing is published yet." | `campaign-status-action.tsx` | Move | Header: Activate as the main button, Return to draft in the ⋯ menu | It is the one action on the page; the extra line repeats the confirm dialog |
| 5a | Campaign overview tiles (up to 12) | `campaign-dashboard.tsx` | Fix | Overview: 4 tiles | Too many; Departments, People placed, Tools enabled and Departments with a leader move to Team or go; Milestones and overdue move to Tasks |
| 5b | Teams card | `campaign-dashboard.tsx` | Fix | Team tab | Wrong figures, see below |
| 5c | Tools card ("Tools enabled 7 of 18") | `campaign-dashboard.tsx` | Drop | — | Lists wizard choices that switch nothing on the page; 18 counts the AI copilot, which can't be turned on |
| 5d | Budget & fundraising settings card | `campaign-dashboard.tsx` | Drop | One line in Budget | Shows the wizard's guesses forever; "Online donations: On" reads as if money is collected when nothing is |
| 5e | Registration & follow-up card | `campaign-dashboard.tsx` | Drop | Its two buttons go to Connect | Lists wizard choices; its QR button repeats block 14 |
| 5f | Overdue tasks line | `campaign-dashboard.tsx` | Move | Tasks tab, Progress tile | Belongs with the tasks |
| 5g | Not tracked yet ("Not available yet") | `campaign-dashboard.tsx` | Drop | — | Tells people about figures that aren't there; Events is real now and funding simply shows when a fundraiser is linked |
| 6 | Campaign charts (4) | `campaign-charts.tsx` | Keep, split | Each chart on its own tab | Scans and responses to Connect, Budget to Budget, Event sign-ups to Events, Tasks by department to Overview and Tasks |
| 7 | Events card | `campaign-events.tsx` | Keep | Events tab; next 3 on Overview | Works as is |
| 8 | Follow-up card (counts, follow-up team) | `campaign-follow-up.tsx` | Keep, split | Counts to Connect, team to Team | Owners and admins only, unchanged |
| 9 | Fundraising card (goal, raised) | `fundraising/campaign-fundraising-card.tsx` | Keep | Budget tab | Money in one place |
| 10 | Setup checklist | `campaign-checklist.tsx` | Keep, fix | Overview, until all 9 are done | Its "Assign department leaders" ticks itself from the frozen setup list (see Team) |
| 11 | Campaign details (place, dates, time zone, how it runs, owner, mission) | page.tsx | Keep | Overview: About card | Read-only members need it too |
| 12 | Boards link card | page.tsx | Fix | Becomes the Tasks tab | A card that only opens another page |
| 13 | Budget link card | page.tsx | Fix | Becomes the Budget tab | Same |
| 14 | QR codes and short links card | page.tsx | Fix | Becomes the Connect tab | Same |
| 15 | "Your campaign starts here" empty box | page.tsx | Drop | — | Out of date; read-only members get real tabs instead |
| 16 | "This campaign is a private, unpublished draft." | page.tsx | Drop | — | The Draft badge and the Activate button already say it |

## What is wrong with assigned people

The Teams card and the People placed tile read the people chosen in wizard step 4, stored in `campaign_draft_assignments` on the finished draft (`src/server/campaign-overview.ts`). Five things follow:

1. **Frozen at Finish.** Nobody can add, remove or change a leader after the campaign is created; there is no screen and no server route for it.
2. **Pending invitations can't be handled.** The card counts them, but they can't be resent or cancelled from the campaign.
3. **People counted twice.** People placed adds up places, not people: someone in Counseling and Follow-up counts as 2.
4. **Two lists for one job.** The Counseling and Discipleship & follow-up departments are a separate list from the follow-up team (`campaign_followup_team`) that actually receives response cases, so the same people are set up twice.
5. **Hidden from most of the team.** The overview read needs `campaigns:write`, so only people who can edit campaigns see the team at all.

The fix (decision 3) is a team that lives on the campaign, copied from the draft at Finish and backfilled for existing campaigns, each person once. Following the founder's reuse principle (next section), that team is the shared Volunteers roster linked to the campaign, not a new campaign-only table. It needs a server change and a migration (next candidate after main's latest, 0244 on 13 Dec; not reserved, renumber at merge). The setup checklist then ticks "Assign department leaders" from the live team. The follow-up team stays its own list (decision 4), because being on it grants access to response cases; the Team tab shows it as its own section for owners and admins.

## Tabs

Each tab is its own address under one shared header (decision 2), through a shared `layout.tsx` for `campaigns/[campaignId]`: `/campaigns/[id]` (Overview), `/tasks`, `/team`, `/events`, `/budget`, `/connect`. The old `/boards` address keeps working and opens Tasks. Back and shared links land on the right tab, and each tab loads only its own figures. A tab shows when the person may see something on it. Every tab shows regardless of the tools chosen in the wizard (decision 5).

| Tab | What it holds | Who sees it |
| --- | --- | --- |
| Overview | 4 tiles: Progress (tasks done of total, overdue count), Setup done, Budget spent of planned, Funding raised of goal (Events count when no fundraiser is linked). Setup checklist while open. Next 3 events. Tasks by department. About card | Everyone who can read the campaign; tiles they may not see are left out |
| Tasks | The shared Tasks screen filtered to the campaign, one project per department (today's Boards & tasks page until the move), Tasks by department chart, overdue count | Everyone who reads campaigns; editors change them |
| Team | The shared Volunteers team view filtered to the campaign: departments with leader first, then members, each person once; invitations with resend and cancel; follow-up team as its own section | Everyone reads; owners and admins change; follow-up team owners and admins only |
| Events | Linked events, add or remove, Event sign-ups chart | As today |
| Budget | Budget chart, budget lines, spending from the shared ministry ledger filtered to the campaign, Fundraising card; the wizard's starting estimate as one line until a budget line exists (decision 8) | Planned and spent for readers; expenses for owners and admins; fundraising with Giving access |
| Connect | QR codes and short links (whatever the Connect QR plan decides; its decision 10 is the shared list filtered to this campaign), registration form link, Scans and responses chart, follow-up counts with Open follow-up list | Owners and admins, plus Connect access |

## Built once, reused everywhere

Founder principle (13 Dec 2026): one feature is built once and reused in every section, "not to reinvent the wheel". A campaign tab is a filtered view of the ministry's shared feature, never a campaign-only copy. Read in the code on main `1d274a4`, three campaign pieces today are copies of a shared feature; the plan folds them back.

| Tab or block | Shared feature it uses | Today | Plan |
| --- | --- | --- | --- |
| Tasks | Tasks in depth: `crm_tasks` with `task_projects`, board and calendar views (`src/server/task-projects.ts`, `crm-tasks.ts`, `src/components/board/kanban-board.tsx`) | **Copy:** its own `campaign_boards`, `campaign_tasks` and `campaign_milestones`; only the Kanban component is shared | One task project per campaign department, linked to the campaign; the Tasks tab is the shared Tasks screen filtered to that campaign. Milestones become tasks marked as milestones, or a shared milestone field. Existing campaign tasks are moved across. Needs a migration |
| Team | Volunteers: `volunteer_roles` (already keyed by the campaign department list), `volunteers` (a member or a CRM contact), slots and assignments (`src/server/volunteer-roster.ts`, `src/components/volunteers/teams.tsx`) | **Copy:** people live in `campaign_draft_assignments` on the wizard draft | The campaign's departments become volunteer roles linked to the campaign, with a leader flag; the Team tab is the shared Volunteers team view filtered to that campaign. Replaces the new campaign team table in decision 3. Needs a migration |
| Budget: spending | Ministry ledger: `ministry_expenses`, which already takes a campaign (`src/server/ministry-ledger.ts`, decision record `ministry-ledger-campaign-budgets.md`) | **Copy:** `campaign_expenses` holds the same kind of spend, kept apart from the ledger | Spending is recorded once, in the ministry ledger, with the campaign set; the Budget tab lists the ledger filtered to the campaign. `campaign_expenses` rows are moved into the ledger and the table retired. `campaign_budget_lines` stay as the plan. Needs a migration |
| Budget: fundraising | Giving fundraisers (`campaignFundraising`, `fundraising/campaign-fundraising-card.tsx`) | Shared | Unchanged |
| Events | Events: one event model, linked through `campaign_event_links`, shown with the shared `EventCard` | Shared | Unchanged |
| Connect | Connect QR codes and short links; the follow-up queue with its `?campaign=` filter | Shared | The shared list filtered to the campaign (Connect QR plan, decision 10) |
| Follow-up team | Follow-up cases (`campaign_followup_team`) | Shared with Connect | Shown in the Team tab (decision 4) |
| Registration form | Forms builder (`crm/forms`) | Shared | Link from Connect |
| Cover | `EventCoverPicker` | Shared | Unchanged |
| Charts and tiles | Kit dashboard blocks used across Home and reports | Shared | Unchanged |
| Setup checklist | Campaign only | Campaign only | Stays; a checklist is not a task list, and its items tick from the shared features (team leaders, events, budget lines) |

The three moves (tasks, team, spending) change stored data, so each waits for the founder's yes before its build PR (questions below).

## Layout on a phone

Full-screen and native: no breadcrumb, no helper lines, 44px targets.

```text
[‹]        Bangkok Crusade        [⋯]   header: back, title pill, menu
┌──────────── cover, 3:1 ────────────┐
└────────────────────────────────────┘
Bangkok Crusade
Evangelistic crusade · Draft
[        Activate        ]              owners/admins, while Draft
(Overview)(Tasks)(Team)(Events)(Budg…   pill row, scrolls sideways
────────────────────────────────────
Overview, one column:
[Progress 42%] [Setup 3 of 9]           tiles 2 across
[Budget €2k of €8k] [Raised €1k]
Setup checklist
Next events
About
```

The ⋯ menu holds Return to draft (when active) and Edit details (decision 7, once built).

## Layout on desktop

Full width, Studio Admin style.

```text
Header bar:  Ministry › Campaigns › Bangkok Crusade  [Draft]      [Activate] [⋯]
┌────────────────── cover banner, max 160px ──────────────────┐
Bangkok Crusade   Evangelistic crusade
Overview   Tasks   Team   Events   Budget   Connect             line tabs
──────────────────────────────────────────────────────────────
[Progress] [Setup done] [Budget spent] [Funding raised]          4 tiles
┌ Setup checklist ──────────────┐ ┌ About ──────────────┐
├ Next events ──────────────────┤ │ place, dates, time  │
└ Tasks by department ──────────┘ └ zone, owner, mission┘
   two thirds                        one third
```

## Wizard header

Today the wizard's own header row holds the title, the Draft badge, the save state (Saved, Saving, Not saved) and Discard, and it scrolls away with the page. The shared `EditorShell` already has `headerInShell`, which puts these in the app header bar through `ShellHeaderTrail` (`src/components/blog/blog-editor.tsx` uses it). The fix is for `src/components/campaigns/campaign-wizard.tsx` to pass it too, which it does not today.

- **Desktop:** the header bar reads Campaigns › campaign name, then Draft and Saved beside it, and Discard at the right end. The page starts with the step's form.
- **Phone:** the title stays in the header pill, Saved shows as a small icon (tick, spinner or warning, named for screen readers), and Discard moves into the header ⋯ menu.
- **Back** from the wizard goes to the campaigns list's Draft view (next section), not the separate Drafts page.

This also follows the 13 Dec Settings decision that save bars go in every editor: the wizard already saves on its own.

## One Draft view

Two different things are both called Draft today:

1. **Unfinished setups:** wizard drafts not yet finished (`/campaigns/drafts`). Reached from the phone ⋯ menu (its only item), the desktop Drafts button, the Drafts button on the New campaign page and the wizard's back link.
2. **Campaigns not yet active:** finished campaigns with status Draft, shown by the Draft chip in `campaign-phone-list.tsx`.

Fix (decision 6): one Draft view. The Draft chip on phones, and a matching All, Active, Draft tab row on desktop, show unfinished setups first (marked "Setup not finished, step 4 of 8" with Continue), then campaigns not yet active. The ⋯ button, the desktop Drafts button and the New campaign page's Drafts button go. The old `/campaigns/drafts` address opens the Draft view. Discard stays inside each unfinished setup. The list read returns the open wizard drafts the person may see, under the same `campaigns:write` rule as today's Drafts page.

## Edit details after creation

Today a campaign's name, dates, place, time zone, cover and description can't be changed once it exists: `api/workspaces/[tenantId]/campaigns/[campaignId]` has GET only, although the PRD says "All settings can be modified afterward". Decision 7 adds Edit details to the ⋯ menu, reusing the wizard's Basics and Place steps in `EditorShell`, with a server PATCH, version check and audit log. Its own PR.

## Speed note (Phase 8, separate work)

Opening Create a campaign makes three trips: the type page, a server call that starts the draft, then the wizard page with every step's code. That is the speed work's to measure. This plan helps the campaign page itself: today it runs about 12 server reads one after another, and reads the checklist and the fundraiser twice each (page.tsx and `getCampaignOverview`). With tabs, each tab reads only its own.

## Kit approval list (before any build)

Every visual piece reuses an item already approved; nothing new is drawn. The build PR still sends this list to the founder for approval, with a preview link per item, and records the approval in the provenance record.

| Piece | Proposed (approved before) | Alternatives |
| --- | --- | --- |
| Desktop tabs | shadcn Tabs, line style (official, `src/components/ui/tabs.tsx`) | `tabs8` pills (approved 11 Dec) |
| Phone tab row | `ChipRow` pills from `tabs7` (approved 1 Dec) | `SwipeTabs` (swipe between tabs) |
| Overview tiles | `stat-card12` (approved 16 Nov) | Today's plain card tiles |
| Charts | `dashboards-block5` cards, as today | — |
| Team list | `tables9` member list (approved 16 Nov, community members) | `list-block22` rows |
| Header actions and ⋯ menu | Shared `ShellHeaderTrail`, `dashboard-dropdown2` | — |
| Draft view on desktop | `DataTable` status tabs from `tables14` | shadcn Tabs |

## Build order

1. Wizard header and one Draft view. Small, no migration.
2. Campaign header and tabs: shared layout, move blocks, drop the five, Overview tiles, budget estimate line. No migration.
3. Campaign team on the shared Volunteers roster: server, migration, Team tab, checklist reads the live team.
4. Edit details after creation.
5. Campaign tasks into the shared Tasks in depth (projects per department), with the data move.
6. Campaign spending into the shared ministry ledger, with the data move.

Each PR gets its kit list, independent review and desktop, phone, day and night screenshots.

## Decisions (13 Dec 2026)

All eight suggested picks accepted, and the reuse principle recorded; see [the decision record](../decisions/2026-12-13-campaign-page-founder-decisions.md).

## Questions still open

1. **Team on Volunteers:** the campaign team is the shared Volunteers roster linked to the campaign, instead of the new campaign team table in decision 3. Suggested: yes.
2. **Tasks on Tasks in depth:** campaign boards move into the shared Tasks (a project per department), ending the separate campaign task store. This also settles the 5 Dec open question on unifying `campaign_tasks` and CRM tasks. Suggested: yes.
3. **Spending in the ledger:** campaign spending is recorded once in the ministry ledger and `campaign_expenses` is retired. Suggested: yes.
