# Project (campaign) screens with tabs: acceptance

18 Dec 2026, launch slice step 4. Draft; not merged, deployed or activated. Builds on merged #604 (campaign team on the Volunteers roster), #606 (campaign tasks and milestones in the shared Tasks), the existing Budget API and the unified navigation (#609, #611: the project opens from Connect > Projects).

## What changed

`/workspaces/[tenantId]/campaigns/[campaignId]` is one record screen: a summary card, then in-screen tab pills **Overview, Tasks, Team, Budget**. Events, People, Content and Files stay hidden. The open tab is kept in `?tab=`. No server, API or migration change.

| Part | Built from | Reuse |
| --- | --- | --- |
| Summary card (status, name as the h1, type, progress bar, "X of Y tasks completed", team avatars) | `todo-app4` (approved 18 Dec 2026) | shared Card, Badge, Progress, Avatar |
| Four figures, 2x2 on a phone (tasks completed, team members, funds raised, upcoming events) | `kpi-card2` (approved 17 Dec 2026) | same kit item as the plan screens' `UsageMeter` |
| Tab pills | `product-list5` `ChipRow` (the record pages' phone tabs) | shared `ChipRow` |
| Tasks tab | existing `CampaignBoards` (board and list over the shared tasks and milestones); opens on the first department that has tasks | no second task UI |
| Team tab | the Volunteers `TeamsView` with only this project's departments and the people the campaign team placed there; read only | shared Volunteers component |
| Budget tab | existing `CampaignBudget`; funds raised is a fourth figure beside planned, spent and remaining (owners and admins with Giving; the server omits it otherwise) | existing component |

Provenance: `docs/ui-sources.md` ("Project screens with tabs") and `src/lib/ui-provenance.ts`.

## Decisions to review

- **Overview keeps the blocks that have no tab yet** (setup checklist, charts, events, follow-up, fundraising card, details, QR codes and links) below the figures and milestones, so nothing the page did before disappears. The "Open boards" and "Open budget" link cards are gone (the tabs replace them). The old `/boards` and `/budget` pages still work.
- **Funds raised** shows "—" unless the campaign has a fundraiser and the viewer may see raised figures (owners and admins with Giving).
- **Upcoming events** shows "—" for people who cannot read the campaign's events (they need `campaigns:write`).
- **Team tab is read only.** Adding, removing and leader changes stay with the campaign team API; no UI was asked for in this slice.
- On a phone the shell header's back arrow and title pill carry the project name (the h1 is hidden there by the shell's phone rule); the summary card shows status, type and progress.

## Permissions

A tab shows when the server let the viewer read what is on it. Owner and admin: all four tabs; budget lines and expenses can be added. Member: all four tabs; the budget shows totals with no add or edit controls; no Activate button. Checked in the e2e spec at 390 and 1440.

## Evidence

`tests/e2e/project-tabs.spec.ts` (screenshots in `PROJECT_SHOTS` or `test-results/project-tabs`): owner at 390 and 1440, light and dark, every tab, axe (wcag2a, wcag2aa, wcag21aa) on every tab, 44px tap targets on the phone chips, the 2x2 grid on a phone, full-width shell, `?tab=` reload; then admin and member at both sizes. Runtime and visual evidence is author-executed; an independent review is still needed.

## Checks run (author, 18 Dec 2026)

`npm run lint` (eslint and source guards) and `tsc --noEmit` clean; unit tests 3052 (the provenance test needed the kit item recorded once, on its existing `kpi-card2` entry). `tests/e2e/project-tabs.spec.ts` passes on a production build (`E2E_SERVER=production`) and in dev; `tests/e2e/campaigns.spec.ts` and `tests/e2e/campaign-wizard.spec.ts` pass in dev (the wizard spec's "Open budget" link assertion now checks the Budget tab). `tests/e2e/home-dashboard-charts.spec.ts` fails at the Home "Last 4 weeks" toggle in dev mode both with and without this change (checked on untouched main), so it is not caused here and its campaign blocks were not reached; not rerun on a production build.

## Founder trim (18 Dec 2026)

The "Project setup" block (was "Campaign overview") lists only setup figures (departments, leaders assigned, tools on, setup done); tasks, progress, milestones, people placed, events, budget and funding figures and the "Not available yet" card are gone because the top cards and tabs show them. User-facing copy on these screens says "project" (Back to projects, Project setup, Project details and so on); routes, internal names and the stored board name "Whole campaign" are unchanged. project-tabs, campaigns and campaign-wizard pass on a production build; `ministry-phone.spec.ts` was edited for the new back-link text but not rerun.
