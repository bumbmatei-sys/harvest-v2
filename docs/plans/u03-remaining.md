# U03: what is still missing

Measured after #812, #846, #848, #852, #856 and #859.

From reading the code; each item is checked in the running app when it is built. S = small, H = half a day, B = bigger. P = phone, D = desktop.
The unified menu is off on production unless HARVEST_UNIFIED_NAV=enabled.

## Behaviour across the app
| Gap | Where | Size |
|---|---|---|
| Android/browser Back leaves the page instead of closing a sheet, drawer, dialog or state-held detail (file, event, gift, post, chat) | one shared history hook; ui/sheet, ui/dialog, phone-drawer | H hook, B all callers |
| Back from an open inbox or mail thread leaves the Inbox | social/inbox, office/mail | S |
| Search, filter and tab forgotten on return (gifts, fundraisers, files, forms, projects, communities, content, newsletter, volunteers, ads, links) | one shared hook (lib/remembered-view.ts) | H-1 day |
| Desktop "All people / organizations / pipeline" links drop filters and page | crm detail pages | S |
| Scroll not restored in inner panes or after "Load more" (D mostly) | scroll-memory.tsx | H |
| Still Save buttons: article, course, event, community, link in bio | those editors | H each |
| Still Save buttons: auto-DM rule, lead form, Connect page, social draft, receipt footer, newsletter sender, inbox hours, email frequency | those panels | S each (decide which stay) |
| No lost record actions found, except volunteer swap and self sign-up, removed on purpose | - | confirm only |

## People, pipeline, projects, inbox, publish, search (U03-03..09)
| Gap | P/D | Size |
|---|---|---|
| Partners, volunteers, students, customers not built-in People filters | P D | B |
| Pipeline: "CRM" line, desktop stage dropdown instead of chips, weighted values still shown, + not on the chip line with 2+ pipelines | P D | H |
| "Deal" not renamed to Journey card; Won/Lost, Owner, default stages, Partners pipeline | P D | H each |
| Money switch per pipeline | P D | H + migration |
| Desktop project list: no progress, status filter, search | D | H |
| No board view of projects | P D | B |
| Inbox: no team/community threads | P D | B |
| Mail: no "make a task" / "add to project"; no unread filter | P D | H each |
| Search misses projects, events, deals, forms, communities, posts | P D | H |
| Sidebar: no favorites, saved views, active projects | D | H each |
| Right preview only for people and projects | D | B |
| Ministry calendar lacks volunteer shifts | P D | H |
| Planner lacks newsletters; Auto-DM not inside Publish | D | H / S |
| Notifications only tasks and giving reminders | P D | B |

## Forms, QR, Files, Settings (U03-11, 12; #572)
| Gap | P/D | Size |
|---|---|---|
| Forms desktop header: Saved/Undo/Redo, no title, no count/Draft, view pills (#812 is phone only) | D | H |
| Forms Settings: cover and profile image upload | P D | B |
| Forms Settings: start page, end page (desktop), one open section, preview follows | P D | H + H |
| Forms: section depth in Build; Responses column in list | P D / D | H / S |
| QR guest page: two "Coming soon" cards still shown; no account/Contact block | P D | S / H |
| QR detail: state button, Share, More, Page section, counts, desktop two columns | P D | H |
| QR Download menu, wording/chips, publish sheet, create form, row menu | P D | S each |
| Campaign Connect page still big cards; Preview/Present return to campaign | P D | H / S |
| Connect > Pages builder | P D | B |
| Files breadcrumbs on desktop | D | S |
| Theme and mode not saved to the account | P D | H |
| Old /settings and /appearance pages not redirected | P D | S |
| Settings: active sessions, notification rows, modules "Coming soon", data export (only People/Organizations) | P D | H each, export B |
| Free account still has /account/preferences + /account/profile with Save | P D | H |
| Public directory with filters; creator page on the handle | P D | B / H |

## Larger PRD items (#586/#587), all B
Project Events/People/Content/Files tabs; task calendar and table views; more project templates; person record links (projects, courses, communities); cross-module automations; one Drafts/Scheduled/Published list across channels beyond #812; offline capture.

## Already covered by open PRs
#812 four-status content list, phone Forms header and pills; #846 Pages list and old profile/Ministry page retirement; #848 desktop search and Ctrl+K.

## Notes from building the first block
- Back handling covers every shared sheet, dialog, alert dialog and phone menu. Inbox and mail threads still replace the address; those files belong to the desktop frame work.
- The old /settings page stays: the Settings pop-up's ministry section is for owners and admins only, so viewers and Settings collaborators still need the page. Decide before redirecting it.
