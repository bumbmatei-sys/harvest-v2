# Unified navigation: phone layout (founder mockups, 18 Dec 2026)

Reuse only: the founder's HTML mockups (`docs/design/mobile-unified-workspace/people-reference.html` and `home-reference.html`) are approved sources (waiver recorded in `docs/ui-sources.md`, "Founder mockup, approved source, 18 Dec"); no new kit item and no kit code added. Project detail is PR #616 and is not touched here. Everything below applies to the unified menu only (`HARVEST_UNIFIED_NAV` on): with it off, the earlier header, pills, bottom bar, dock and Home are unchanged (`section-pills-earlier.tsx` is the earlier pill row).

## What changed
- **One-row header** (`app-shell.tsx`): profile menu (avatar), the open destination as the title ("Connect"), bell and search on the right. No row sits between the header and the section tabs.
- **Section tabs** (`section-pills.tsx`): plain underline tabs (45px, 13px; the open one 650 weight with a 2.5px bar), left aligned with a 24px gap when there are three or fewer, spread across the row with four or more. A tab with other pages is a "Title ▾" dropdown, centred under the tab (clamped to the 16px gutters), driven by the navigation registry (`unified-navigation.ts`): icons, a check on the current page, a divider before secondary pages (`toolsFrom`). No screen shows a second row of tabs under the section tabs. In-page filters (report periods, data-table tabs, field object) are chips like People's All and Starred.
- **Volunteers**: Rota, Teams, Requests and Availability are pages of the "Volunteers ▾" dropdown (phone-only registry entries `volunteersTeams`, `volunteersRequests`, `volunteersAvailability`, told apart by `?tab=`); the pill row is gone on the unified phone.
- **Floating button** (`phone-fab.tsx`): a blue rounded square, at the right above the bottom bar. On a list screen it runs that screen's own add and only shows when the list has items; an empty list shows no floating button (its empty state carries its own Add, or the header add returns when it has none). On other screens it opens the create menu. There is no assistant button in the floating area; the header shows the assistant icon only where the assistant is switched on (it is not launched).
- **List screens**: the filter button opens a "Sort & filter" sheet (sort, order, Starred only, then "More filters" opening the existing builder as a sheet page); the ••• opens a bottom sheet (`phone-more-sheet.tsx`, actions as data) on People, Organizations, Pipelines, Fundraising, Forms, Blog, Events, Ads, Docs, Ledger and newsletter Campaigns.
- **Home Today** (`home/page.tsx`, unified only): greeting and date with an Edit Home icon, Needs attention (count badge), Today's schedule (events), My tasks, Recently opened, Ministry analytics (a 2 x 2 with open tasks and upcoming events), Your communities, Quick actions. Rows open a bottom sheet (Open, Mark as read, Mark complete). Saved Home layouts keep their order; the default order is `defaultBlockOrder` (`homeBlockIds` keeps the database list, drizzle/0236). Flag off: the earlier single focus list, no greeting or schedule block.
- **Colours follow the theme** (`phoneChrome` in `theme-registry.ts`): the mockup values are the Original theme's default; every other theme (and Original dark) maps the same tokens onto its own semantic tokens.
- **Phone system font app-wide** (founder, 18 Dec 2026), recorded in `docs/design-system.md`.
- The bottom bar keeps a 44px tap row with the mockup's 39px pill drawn inside.

## Differences from the founder's mockups
- No Harvest logo in the header: the avatar stays the profile and ministry menu.
- My tasks has no done count: the server returns open items only.
- Today's schedule is not an editable Home block (the database lists six blocks; a seventh needs a migration).
- Home keeps underline tabs (founder decision), where the Home mockup draws pills.
- Link blue is `--hv-link` (contrast), caption and tab greys are darkened for contrast (accepted deviations).
- Inbox "All" stays hidden: no page exists for it.

## Deferred to a follow-up PR
- The Home Calendar tab as the mockup's date and schedule (it is the Office calendar with its connect flows today).
- Row-level ••• menus (Docs, campaigns, teams) stay menus; the report bar keeps its period and export bar.
- Detail-page back-header assertions beyond the spot check in `unified-nav-phone-tabrows.spec.ts` (contact, company, campaign, community).
