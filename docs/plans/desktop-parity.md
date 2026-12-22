# Desktop parity

Founder rule, 22 Dec 2026: everything new in `ui-rework` also works on desktop (1280 and 1440). See `ui-rework-session-brief.md`.

## How this was checked

In the running app (dev server), 1440 and 1280, light, owner, synthetic data.
- **Ministry build:** `ui-rework` `1974e335` + #808, #820, #821 (calendar page conflict resolved for #808's screen). Demo ministry (40 people, gifts, tasks, events, communities) and an empty ministry.
- **Personal build:** `ui-rework` + #822 (which carries #827). The demo owner and an empty account.
- **Not in either build:** #817, #818 (phone drawers and header).

**Not checked:** dark mode; member, viewer and other roles in the app; public detail pages (course, product, community, church, creator: nothing was listed); community member pages (forum, chat, classroom, members); detail pages of pipelines, forms, docs, projects and products (the demo has none); filled states of Social, Ads, Newsletter sends, Store sales, Courses, Products, Docs, Files, Volunteers, Notes, Prayer, Saved, Library and Learning (no demo data). Nothing below says those are right.

## On every page

| What | Owner |
|---|---|
| The approved frame is not there yet: the sidebar is a boxed panel and the content has a line around it (`dashboard-page-layout1`, inset, no lines) | Builder 1 |
| The "Create" button in the ministry sidebar is a full-width blue block | Builder 1 |
| On Forms, a form, an event, a community, Link in bio and the social Inbox, the main menu is replaced by that page's own side menu; the new sidebar has to keep a way back and a way across | Builder 1 |

No page scrolled sideways at 1440 or 1280. At 1280 People says "2 columns don't fit at this width".

## Ministry (`/workspaces/[tenantId]/…`)

| Page | What is wrong or missing | Owner | Size |
|---|---|---|---|
| `giving/ledger`, `giving/ledger/budget` | the phone layout on desktop: a narrow middle column with the phone's avatar header and tabs | Builder 5 | M |
| `giving/ways-to-give` | a narrow card stuck left, empty space beside it | Builder 5 | S |
| `giving/fundraising`, `giving/recurring` | an outer card around the whole page; recurring has a box inside the box | Builder 5 | S |
| `giving/gifts` | fine: full-width table | — | — |
| `calendar` | #808's month view is right when empty; the filled capture was still loading after about 10 s on the dev server: re-check | Builder 5 | check |
| `events/[eventId]` | the form and preview leave the right edge uneven; side menu as above | Builder 5 | S |
| `crm/people`, `crm/companies`, `newsletter/audience` | an outer card around the whole page | Builder 4 (People, Organizations), Builder 6 (Audience) | S |
| `crm/people/[contactId]`, `crm/companies/[companyId]` | two columns of cards with uneven heights (holes) | Builder 4 | M |
| `crm/tasks` | fine; at 1280 the filters wrap to a second row | Builder 4 | — |
| `campaigns` | titled "Campaigns" while the menu says Projects; "No campaigns yet" although the demo has two projects | Builder 12 | S |
| `home` | fine; the two columns end at different heights when empty | Builder 1 | S |
| `home/activity` | fine | — | — |
| `volunteers` | box inside a box in the empty state | Builder 12 (#801) | S |
| `crm/forms`, `connect/links`, `connect/responses`, `connect/follow-up`, `connect/referrals`, `files` | box inside a box in the empty state | Builder 6 (Forms, Files), Builder 9 or orchestrator (Connect) | S |
| `store` | the five "Tools" tiles are tall and nearly empty, and end short of the right edge | Builder 6 | S |
| `communities/[communityId]/edit` | a "1 Issue" dev badge (console error) | Builder 6 | check |
| `discover/manage`, `courses`, `products`, `communities`, `website`, `blog`, `appearance`, `newsletter/*`, `store/analytics`, `store/access` | no fault seen | — | — |
| `social/dashboard`, `social/publish`, `social/auto-dm`, `social/ads` | still loading when captured in the filled demo (dev server); publish and auto-dm loaded in the empty ministry: re-check | Builder 6 | check |
| `social/ads/rules`, `social/ads/leads` | fine; the title row starts a few pixels left of the other pages | Builder 6 | S |
| `settings` | only Ministry type and Time zone on this page; the other sections are not reachable from it | Builder 7 | M |

From the earlier UI review, still open and not re-checked here: search across Harvest on desktop; Create entries (Note, Follow-up, Reminder, Invite, QR code; Gift and Expense apart); Home favorites and customize (Builder 1); star on the People table (Builder 4); Forms Published/Draft filter and sidebar entries for Docs and Forms (Builder 6).

## Personal (`/account`, `/bible`, `/discover`)

The rail is icon-only, as the founder wants.

| Page | What is wrong or missing | Owner | Size |
|---|---|---|---|
| `/account/welcome` | still the old "Welcome to Harvest" page with no rail | Builder 2 | L |
| `/account/profile` | outside the shell: no rail, its own top bar | Builder 7 | M |
| `/account/saved`, `/account/resources` (and Downloads), `/account/notifications`, `/account/preferences`, `/account/help` | a narrow column stuck left with half the width empty | Builder 3 (Saved, Library), Builder 7 (Preferences), Builder 2 (Notifications, Help) | S each |
| `/account/connect` | full-width chat rows, no conversation pane | Builder 2 | M |
| `/account/events` | each card has phone-style full-width Going / Not going pills under it | Builder 3 | S |
| `/account/communities` | four cards with boxes inside them | Builder 3 | S |
| `/account/calendar` | the phone's week strip stretched; no month view | Builder 3 | M |
| `/account/churches` | list only; the map and a profile could not be seen (no listed church) | Builder 11 | check |
| `/bible` | centred and readable; the top row is the phone's pills and round buttons | Builder 3 | S |
| `/bible/search`, `/bible/books`, `/account/notes`, `/account/prayer`, `/account/learning`, `/account/purchases`, `/account/serving`, `/account/activity`, `/account/bible/saved`, `/discover` | no fault seen (empty states) | — | — |

## For the new sidebar: what it must reach

### Ministry, by role (church, every feature on; from `resolveUnifiedNavigation`, before per-person feature grants)

| Menu | Pages | Owner, Admin | Member | Viewer | Collaborator | Guest |
|---|---|---|---|---|---|---|
| Home: Today | Overview | ✓ | ✓ | ✓ | ✓ | ✓ |
| Home: My tasks | Tasks | ✓ | ✓ | ✓ | – | – |
| Home: Calendar | Calendar, Events | ✓ | – | – | – | – |
| Home: Activity | Activity | ✓ | ✓ | ✓ | ✓ | ✓ |
| Connect: People | People, Organizations, Pipelines, Volunteers, Imports, Audience | ✓ | ✓ | Organizations, Pipelines only | – | – |
| Connect: Projects | Projects | ✓ | ✓ | ✓ | – | – |
| Connect: Communities | Communities | ✓ | ✓ | ✓ | – | – |
| Connect: Connections | QR links, Responses, Forms, Sign-up forms, Follow-up, Referrals | ✓ | QR links, Follow-up, Referrals | QR links | – | – |
| Inbox | Email, Social | ✓ | – | – | – | – |
| Publish: Content | Campaigns, Articles, Ads, Sender | ✓ | – | – | – | – |
| Publish: Calendar | Planner | ✓ | – | – | – | – |
| Publish: Pages | Ministry page, Link in bio | ✓ | – | – | – | – |
| Publish: Analytics | Social, Newsletter | ✓ | – | – | – | – |
| Manage: Finance | Fundraising, Ledger, Budget, Gifts, Recurring, Import, Receipts, Ways to give | ✓ | – | – | – | – |
| Manage: Products | Courses, Products | ✓ | ✓ | ✓ | – | – |
| Manage: Files | Files, Docs, Browser | ✓ | Files, Docs | Files, Docs | – | Docs |
| Manage: Automations | Auto-DM, Email automations | ✓ | – | – | – | – |
| Manage: Reports | Reports | ✓ | ✓ | – | – | – |
| Discover shortcut | Discover | ✓ | ✓ | ✓ | ✓ | ✓ |

Also from the sidebar today: Create, Ministries (switch), account, theme, collapse.

### Personal rail (icon-only; `freeRail` in `src/lib/navigation.ts`)

Home (`/account/welcome`), Discover (`/discover`), Library (`/account/learning`), Bible (`/bible`), Events (`/account/events`), Communities (`/account/communities`), and Profile at the bottom (`/account/profile`). Not reachable from the rail today: Chats, Churches, Notes, Prayer, Saved, Serving, Calendar, Resources, Purchases, Notifications, Preferences, Help.
