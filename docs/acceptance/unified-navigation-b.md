# Unified navigation, PR B: phone shell

Second of two PRs for the founder direction of 17 Dec 2026 (#586 phone, #587 desktop). It branches from PR A (shared registry, desktop sidebar, coverage
test) and uses the same switch, `HARVEST_UNIFIED_NAV` (on locally and on staging, off on the production Worker until the founder enables it).

## What changed

- **Bottom bar**: the five destinations (Home, Connect, Inbox, Publish, Manage) from the same registry, replacing the earlier four tabs. AI is not a tab (the assistant is
  the shell's own button, unchanged).
- **Top row**: the open destination's sections (Home: Today, Calendar, Activity; Connect: People, Projects, Communities, Connections; and so on). With four sections the
  names no longer fit beside the bell and search, so the row scrolls sideways with every name whole (the founder's reference design does the same).
- **No third persistent row**: the floating page pill row is not drawn. A section's other pages (Organizations, Pipelines, Tasks, Reports, Your access ...) are the
  dropdown on the screen's title ("People ▾", `SectionPageMenu`), which scrolls away with the content.
- **Kept as they were**: press-and-slide on the bar and its hold menu (now listing the destination's sections), sideways swipe between sections, hide-on-scroll of the
  bar, the + button (on Home's Today only), the search sheet (it lists every page, so each page also stays reachable by search), the notification bell, the Free app.
- `resolveUnifiedPhoneNavigation` adapts the PR A resolver to the shape the existing phone pieces draw (`PhoneNavigation`, `pagePills: false`); no second navigation system.
- The last section opened in a destination is where its bar tap opens next time (shared with the desktop, per ministry and person).
- Where the earlier phone menu put a page: Tasks and CRM Reports are pages of Connect > People and Projects; Social dashboard and Newsletter dashboard are pages of Publish >
  Analytics; Your access, Store dashboard and Store analytics are pages of Manage > Products; Scheduled (the Planner) is Publish > Calendar.

## Fixes found on the way (the first two are in PR A)

- Publish > Analytics listed two pages both named "Analytics" (and Dashboard twice on the phone): pages carry their own label and a unit test fails on a repeated name.
- `PillRow` scrolled the whole page to reveal the current chip. With the row inside the content, a hydration that finished after the reader scrolled pulled the page back up.
  It now moves only its own row, sideways.
- The title dropdown is a button (not a navigation), so role lookups of "Pages" and "Sections" are unaffected.

## Evidence

See the PR description for the exact results. Specs that asserted the earlier phone menu now branch on `unifiedNavOn` and keep the old assertions for the
`HARVEST_UNIFIED_NAV=disabled` run; `phone-menu.spec.ts`'s page pill test runs only there (the same ground for the unified menu is in `unified-nav-phone.spec.ts`).
The section swipe now releases the placeholder's finished fade-out (it kept its fill, so `document.getAnimations()` listed it for ever and colour checks never settled); the test helper is unchanged.

## Open questions (nothing built around them)

1. Inbox All and Team still have no page (see PR A). On the phone the Inbox top row shows Email and Social.
2. Four-section rows scroll sideways. If the founder prefers a fixed row, the section names must shorten (for example Communities to Groups) or the bell and search move out of
   the header; both are visual decisions for approval.
3. The + button is on Home's Today only, as before (founder, 4 Dec 2026). Contextual create on the other destinations is a separate decision.

## Differences from the founder's mockup (`mobile-reference.tsx`, removed in the docs clean-up; `git show cc3c7ed8:docs/design/mobile-unified-workspace/mobile-reference.tsx`)

Layout and order are followed; per the founder's later decision the phone reuses the existing approved pieces unchanged (bottom bar and press-and-slide, top pill switcher, search pill, list header, hide-on-scroll, themes, Home screens) and only the areas and sections they show changed.

- The mockup's section row is a plain scrolling chip row; here it is the existing top pill switcher, which now scrolls sideways when four names do not fit (no edge fade yet; deferred).
- The mockup has no in-screen row; a section's pages that are not sections (Organizations, Tasks, Reports, Your access ...) are the title's dropdown. Kept for reachability.
- Inbox: Email and Social only (All and Team have no page; Communities has no inbox list).
- Nothing visual is new beyond composing existing components; no new kit item.

## CI job for the earlier menus

`browser_earlier_menus` runs the specs that keep old-menu assertions with `HARVEST_UNIFIED_NAV=disabled` (desktop and phone). `phone-batch1.spec.ts` is **not** in it: in that mode its "phone list header on Communities, Docs, Files and Auto-DM" test fails its docs axe check with `document-title: html` (a missing page title on the Docs page at 390px). That is unrelated to the menus (the same test passes with the unified menu on); it needs its own fix before the spec can join the job.
