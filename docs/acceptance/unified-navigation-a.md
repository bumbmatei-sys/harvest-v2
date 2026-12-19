# Unified navigation, PR A: shared registry, desktop sidebar, coverage test

Founder direction of 17 Dec 2026 (design PRs #586 phone and #587 desktop): the ministry app has **five destinations, the same on both devices**.
This PR is the shared registry, the desktop presentation and the coverage test. The phone shell is PR B and branches from this one.

| Destination | Sections (first one opens by default) |
| --- | --- |
| Home | Today, My tasks (desktop only), Calendar, Activity |
| Connect | People, Projects (campaigns), Communities, Connections |
| Inbox | All and Team (reserved, no page yet), Email, Social |
| Publish | Content, Calendar, Pages, Analytics |
| Manage | Finance, Products, Files, Automations, Reports (desktop only) |

## What changed

- `src/lib/unified-navigation.ts`: the five destinations and their sections over the **existing** typed registry (`navEntries`). Each section lists registry
  entry ids; a screen-specific reference (`{ id, screen }`) is how My tasks and Reports are desktop-only and the phone-only pages (Dashboard, Your access) find a home.
  `resolveUnifiedNavigation` applies the registry's own rules (`visibleTo`: permission, area grant, audience, feature switch, planned), so it can never show a page the
  old menus hid. No second registry, no route change, no permission change.
- Desktop sidebar (`AppShell`, `DestinationGroup`, `UnifiedNavigationView`): Create, the Discover shortcut, Ministries, then the five destinations. A destination header
  is a link to its remembered (else first) section; the chevron folds it. Only the open destination is unfolded by default. The Operations / Public / Assistant mode
  switcher and its shortcuts are not rendered. The editor and Inbox contextual sidebars still take the list over as before (`useSidebarSwap`, extracted from the mode menu).
- Pages beyond a section's first are reached from a **dropdown on the page title** (founder decision, 18 Dec 2026; it replaced the first version's in-screen tab row, which
  broke the PRD's limit of two persistent layers). The title reads "People ▾"; the menu lists the section's pages with the current one checked; choosing one opens it and
  its title shows the same menu. One-page sections show the title with no chevron. Built from the shared `DropdownMenu` (`src/components/shell/section-page-menu.tsx`);
  on desktop it is the second part of the header breadcrumb, on phone the screen's title. Example: People | Organizations | Pipelines | Volunteers | Imports | Audience.
- Remember the last section per destination, per ministry and person (`unified-nav-memory.ts`, local storage with an in-memory fallback; section ids only, never URLs).
- Switch: `HARVEST_UNIFIED_NAV` (`src/server/unified-nav.ts`). **On** in local development, tests and the staging Worker (`screensOpen`); **off** on the production Worker
  until the founder approves, by setting `HARVEST_UNIFIED_NAV=enabled` there. `HARVEST_UNIFIED_NAV=disabled` is the emergency switch back to the earlier menus everywhere.
- Everything the earlier menus offered stays reachable at the same URLs. Settings and its sub-pages stay in the profile menu; the Discover browse page is the pinned shortcut.

## Evidence

- `tests/unit/unified-navigation.test.ts`: the mapping; **coverage**: every live registry entry either screen listed has a place (a failing mutation was checked), and for ten
  roles x five switch sets the new menu loses no page the old desktop or phone menu showed and shows nothing the old menu hid; resolver, remembered section, title dropdown, switch.
- `tests/e2e/unified-nav-desktop.spec.ts`: five destinations and no mode switcher; every destination opens a working screen; deep links to old pages open under their
  section; title dropdown (closed, open, keyboard); remembered section; icon rail flyout; viewer and member role gates; axe light and dark at 1440; the flag-off parity test.
- Existing specs that clicked the old sidebar now go through `tests/e2e/helpers/unified-nav.ts` (`openPage`, `pageLink`, `tabItem`, `openTab`), which keeps working with
  `HARVEST_UNIFIED_NAV=disabled`. The mode-switcher specs (`shell-slice2`, the old `sidebar-declutter` test) skip when the unified menu is on and run in that parity run.
- Screenshots (not committed): `test-results/unified-nav/`.

## Reuse

`AppShell`, the floating sidebar (`dashboard-shell8`), `SidebarMenuSub` dot lists, `PillRow` (`scroll-shadow11`, phone section pills), the create menu and the typed
registry. The page-title dropdown is the shared shadcn `DropdownMenu` (the one behind "All people" and the account menu) with the existing check mark pattern; no kit code
copied, so `dashboard-dropdown6` (approved 17 Dec) is not used here either. **No new kit item and no kit code added.**

## Open questions (nothing built around them)

1. **Inbox All and Team have no page.** The founder's table lists them; no unified message queue or team channel exists. They are reserved (`planned: true`) and never
   rendered, so Inbox shows Email and Social today. Which existing page should "All" open until the queue exists?
2. **Inbox pages take the whole sidebar** (Email and Social already swap in their own contextual sidebar with a back arrow). With the unified menu the five destinations
   are hidden while those two pages are open. Keeping the destinations visible there needs the page-owned panel to sit below them: a shell change for a separate review.
3. **Collaborator sidebars.** The shell is given the plain role id for a collaborator (`listWorkspaces` returns `roleId`), not the grant token, so a collaborator's
   sidebar shows only role-less pages. This predates this PR and is unchanged (role gates are unchanged); the target menu would benefit from fixing it.
4. **My tasks vs Projects on the phone.** Tasks is Home > My tasks on the desktop and, because the phone's Home has only three sections, a page of Connect > Projects there (PR B).
5. **Production switch and parity run.** CI runs the default (unified) configuration; the earlier menus are covered by `HARVEST_UNIFIED_NAV=disabled` runs only.

## Differences from the founder's mockup (`docs/design/desktop-unified-workspace/desktop-reference.tsx` (removed in the docs clean-up; `git show cc3c7ed8:docs/design/desktop-unified-workspace/desktop-reference.tsx`))

The mockup is followed for areas, sections, order and flow; its plain styling is not copied (existing shell, cards, header and create menu are reused).

| Mockup | This PR | Why |
| --- | --- | --- |
| Logo + collapse at the top | Logo at the top; the existing collapse button stays in the header and footer | Existing shell pieces reused, nothing restyled |
| Ministry switcher as a card ("My ministry", its type), replacing "Ministries" | Not built: the "Ministries" row and the profile-menu switcher stay | A new visual piece; kit items must be listed and approved first |
| Create, then the five destinations with sublinks | Same | |
| Favorites (starred projects) | **Deferred**: no favourites store exists yet | Needs its own data and review |
| Discover below the destinations | Same (moved below) | |
| Profile at the bottom | Same (existing footer) | |
| Header breadcrumb "Connect / Projects" | Same ("Destination / Section") on destination pages | |
| Header Search button with Ctrl K, bell, AI button | Bell and the shell's assistant button exist (the assistant shows only where its panel is enabled). **Search button deferred**: there is no command dialog yet | No new search backend here |
| Inbox: All, Email, Social, Team, Communities | Email and Social only. All and Team have no page and stay hidden; Communities messages have no inbox list to point to | Nothing is pointed at a page that does not do the job |
| No extra row above the page | No row: a section's other pages (Organizations, Pipelines, Imports, ...) are the page title's dropdown | Those pages have no sublink in the mockup either; needed for reachability |
| (not in mockup) | Remembers the last section per ministry **and person**; the open destination is unfolded by default. Fold state is **not** remembered (deferred) | |

CI: `browser_earlier_menus` runs the mode-switcher, earlier-sidebar and flag-off parity specs with `HARVEST_UNIFIED_NAV=disabled`, because production keeps the earlier menus until enabled.
