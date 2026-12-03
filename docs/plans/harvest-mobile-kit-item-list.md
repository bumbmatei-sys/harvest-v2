# Harvest Mobile: screen map and kit item list (M0, approval gate)

Planning document, 1 Dec 2026. Documentation only: **nothing is built, installed or copied**, and no kit source or registry JSON is in this repository. Roadmap section "Mobile app screens (Harvest Mobile)", step M0.

Founder direction, 1 Dec 2026: "I want the layout of my prototype but real components and blocks." So:

- **Layout** (menu, page structure, flows, step contents) comes from the founder's phone prototype, `bumbmatei-sys/harvest-mobile` at `b0e3015` (30 Nov), plus the 40 reference screenshots in its `docs/design-references/` for screens the prototype lacks. The references are design input only: no copy, branding or imagery from the referenced app.
- **Components and blocks** come from the paid Shadcn UI Kit (`@shadcnuikit`) and Harvest's existing shared components, styled with Studio Admin tokens. The prototype is hand-written HTML and JavaScript; none of its code is ported.
- **Options** come from harvest-v2: every phone screen keeps every option its desktop screen already has. Permissions, feature switches and data stay in Harvest services and the typed menu registry (`src/lib/navigation.ts`).
- Desktop keeps the Studio Admin sidebar. The phone layout applies below the existing mobile breakpoint.

Method: item names, descriptions and dependencies come from the kit registry index (`https://shadcnuikit.com/r/registry.json`, 1,923 items, read 1 Dec 2026 without credentials into a scratch directory). Free component items were read in full; premium blocks only from their index description, because task environments cannot download premium items yet. Block preview link = category page + `#` + category name + number (anchors confirmed on the ai-chat, chat-ui, event-calendar, list, modal-dialogs, dropdown-components, onboarding-screens, stat-cards, kpi-cards, form-layouts, profile, product-list and social-media-post pages). Component pages have no per-variant anchor: the link opens the component page and the variant is named.

## Screen map: prototype to harvest-v2

| Prototype tab | Sections | harvest-v2 today |
| --- | --- | --- |
| Home | Overview (Dashboard, Activity) | Workspace home; Home dashboard rebuild is in the Studio Admin audit task |
| Home | Office (Mail, Calendar, Tasks, Documents, Sheets, Files) | `/mail`, `/calendar`, `/crm/tasks`, `/docs`, `/files`; Sheets planned |
| Home | Ministry (Profile, Volunteers, Livestream, Campaigns, Events) | `/campaigns`, `/events`; profile and volunteer screens not built (servers merged); livestream on hold |
| People | CRM (Contacts, Companies, Pipelines, Reports, Forms, Imports) | `/crm/*` |
| People | Connect (QR and Links, Responses, Forms, Follow-up) | `/connect/follow-up`; QR and links, responses and forms entries are planned in the registry |
| People | Giving (Donations, Fundraising, Pledges, Donors, Funds, Giving page, Methods) | `/giving/fundraising`, `/giving/ways-to-give`; the rest waits for a donation payment provider |
| AI | Assistant (Chat) | Planned (AI-2a, AI-2b, AI-OS) |
| Publish | Social (Publish, Scheduled, Analytics, Inbox, Auto DM, Ads, Discover, Dashboard) | `/social/*`, `/discover/manage` |
| Publish | Newsletter (Dashboard, Campaigns, Automations, Audience, Forms, Analytics, Sender) | `/newsletter/*` |
| Publish | Website (Dashboard, Links, Articles, Builder) | `/link-in-bio`, `/blog`; builder planned |
| Store | Selling (Dashboard, Products, Orders, Customers, Coupons, Communities, Settings) | `/products`, `/courses`, `/communities`; orders, customers and coupons after the LLC |
| Store | Your access, Analytics | Personal account pages; sales analytics after the LLC |
| Personal Home | Overview, Communities | `/account/*`, `/account/communities` |
| Personal Discover | All, Communities, Courses, Products | `/discover`, `/courses/[slug]`, `/products/[slug]`, `/communities/[slug]` |
| Personal Library | Learning, Notes, Resources, Downloads | Learner view, `/account/notes`; resources and downloads partly |
| Personal Bible | Read, Plans, Bookmarks | Not built; needs the founder's OK as an addition to the six launch systems and a translation choice |
| Personal Events | Upcoming, Past | Community events; personal list not built |

## Kit item list

Rows 1 to 8 are the phone menu (M1, M2) and are needed first; M1 starts after the Studio Admin audit's small-fixes PR merges, because both change the app shell. Rows 9 and 10 (Home) are shared with the audit task's Home dashboard kit list, so Home gets one list, not two. Rows 9 onward are each area's first pick, confirmed again with previews in that area's own PR.

| # | Area | Kit item (registry name) | Preview | Tier | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Phone menu: section pills at the top | `tabs7` (rounded pill tabs, scrollable) | https://shadcnuikit.com/components/tabs | Free | Primary sections (Overview, Office, Ministry) in the header | `tabs3`, `tabs8` (pills with count badges) | `Tabs`, `ModeSwitcher` pattern |
| 2 | Phone menu: page pills above the tabs | `scroll-shadow11` (horizontal chip row with edge fade) | https://shadcnuikit.com/components/scroll-shadow | Free | Secondary pages, scrolling sideways when they don't fit | `scroll-shadow9` | `ScrollArea`, `SwipeTabs` |
| 3 | Phone menu: bottom tabs | No kit block exists for a phone tab bar; composed from `toggle6` (icon toggle group) with `indicator1` (count dot) | https://shadcnuikit.com/components/toggle and https://shadcnuikit.com/components/indicator | Free | Home, People, AI, Publish, Store (personal: Home, Discover, Library, Bible, Events) with unread dots | `button-group4` (icon group) | `Tabs`, typed menu registry |
| 4 | Phone menu: + create button | `button-group15` (round button with tooltip) | https://shadcnuikit.com/components/button-group | Free | 44px create button beside the page pills | `button-group11` | `Button` |
| 5 | Create chooser | `sheet6` (bottom sheet with quick actions) | https://shadcnuikit.com/components/sheet | Free | Two-column create menu | `drawer1` (already approved as the bottom-sheet reference) | Existing bottom sheet on `Sheet` |
| 6 | Hold a tab for its sections | `context-menu1` | https://shadcnuikit.com/components/context-menu | Free | Long-press menu on a bottom tab; also right-click and arrow-up | `dropdown-menu` variant | `DropdownMenu` |
| 7 | Search (top right) | `dashboard-modal16` (command palette) | https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs#modal-dialogs-16 | Premium | Global search across sections and records | Harvest's own `Command` dialog | `Command` |
| 8 | Profile menu and switch between ministry and personal | `dashboard-dropdown1` (account menu with Light, Dark, System control) | https://shadcnuikit.com/blocks/dashboard-ui/dropdown-components#dropdown-components-1 | Premium | Profile, appearance, switch to personal app | `dashboard-dropdown7` (already approved, ministry switcher) | `MinistrySwitcher`, account menu |
| 9 | Home: edit Home | `onboarding-screen6` (personalize dashboard dialog) | https://shadcnuikit.com/blocks/dashboard-ui/onboarding-screens#onboarding-screens-6 | Premium | Edit Home: choose and reorder blocks (M19) | `sortable14` ("Edit layout", needs new package `@ui-sdk/core`) | Home blocks, `stat-card12` (approved) |
| 10 | Home: figures | `kpi-card1` | https://shadcnuikit.com/blocks/dashboard-ui/kpi-cards#kpi-cards-1 | Premium | Contacts, giving and community figures on Home | `stat-card7`, `stat-card12` (both approved) | `StatCard` |
| 11 | AI tab | `ai-chat2` (greeting, add-content menu, dictation, chat history) | https://shadcnuikit.com/blocks/application-ui/ai-chat#ai-chat-2 | Premium | Assistant home, tool menu, history drawer (with AI-2a) | `ai-chat17` (pill composer), `ai-chat21` | AI-OS side panel when built |
| 12 | Composer: attachments | `attachment4` | https://shadcnuikit.com/components/attachment | Free | Photo, video, PDF and file chips in the social composer | `attachment3` (upload states) | `MediaStrip` |
| 13 | Composer: post settings | `switch-card1` (already approved) | https://shadcnuikit.com/examples/switch/cards | Free | Made with AI, first comment, auto repost as a bottom sheet | `list-block3` (switch list) | `OptionRows`, bottom sheet |
| 14 | Composer: threads | `repeater5` (add and reorder items) | https://shadcnuikit.com/components/repeater | Free | "Add to thread" posts 1 of 3, 2 of 3 (M17; needs new package `@ui-sdk/core`) | Harvest's own list with `@dnd-kit/sortable` | `Composer` |
| 15 | Scheduling | `time-picker9` (schedule and publish) | https://shadcnuikit.com/components/time-picker | Free | Queue slot times per weekday (needs new package `@ui-sdk/core`) | Harvest's `ScheduleManager` time fields | `ScheduleManager`, `toggle5` weekdays |
| 16 | Community messages | `chat-ui1` (phone-friendly messenger with unread badges) | https://shadcnuikit.com/blocks/application-ui/chat-ui#chat-ui-1 | Premium | Chats and "people you can message" on phones (M13, M20) | `chat-ui4` (approved), `chat-ui3` | `CommunityShell` chat |
| 17 | Community members and "here now" | `list-block16` (members with presence dots) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-16 | Premium | Members list, online count | `indicator18` | `MemberList` |
| 18 | Events on phones | `event-calendar4` (big date, upcoming list, month markers) | https://shadcnuikit.com/blocks/application-ui/event-calendar#event-calendar-4 | Premium | Upcoming and past events, personal events tab | `event-calendar1` (agenda view) | `EventCard` |
| 19 | Store: seller start | `ai-chat4` onboarding progress card pattern | https://shadcnuikit.com/blocks/application-ui/ai-chat#ai-chat-4 | Premium | Seller checklist and tools grid (M22) | `onboarding-screen3` | `EmptyState`, product lists (`product-list1`, approved) |
| 20 | Settings on phones | `list-block3` (notification switches with count) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-3 | Premium | Notification switches per area (M21) | `profile-block11` | Settings pop-up, `switch-card1` |
| 21 | Personal Library and Bible | `toggle7` (star, heart, bookmark) | https://shadcnuikit.com/components/toggle | Free | Save, highlight and bookmark on lessons and verses | `toggle2` | `Button` |

Appearance (12 themes, Day, Night, System) needs no kit item: they are colour tokens in `src/lib/theme-registry.ts`, with their sources added to `docs/ui-sources.md`.

## New packages to approve

- `@ui-sdk/core` and `@ui-sdk/react`: needed by the kit's free `repeater`, `sortable` and `time-picker` items (rows 9, 14, 15). Without them, the same screens use Harvest's existing `@dnd-kit` and time fields.
- No drawer library: bottom sheets stay on the existing `Sheet` (vaul is not approved).

## Approval

- **Rows 1 to 8 (phone menu) approved by the founder on 1 Dec 2026** ("Yes I do", in reply to "Do you approve rows 1 to 8?"). Approving row 3 chooses the prototype's bottom tabs for the phone menu.
- Rows 9 to 21: not yet approved; each is confirmed with previews in its area's own PR.
- Phone section swipe (3 Dec 2026, stacked on PR 375): interaction only on the approved row 1 pills (`tabs7`), no new kit item; see the "Phone section swipe" note in `docs/ui-sources.md`.

## Open decisions for the founder

1. Whether the 28 Nov roadmap note (no top header, sidebar button left, 3-dot menu right) still applies anywhere, now that the bottom tabs are approved.
2. Bible as an addition to the six launch systems, and its translation.
3. `@ui-sdk/core` yes or no.

Recorded after approval: chosen items and approval date in `src/lib/ui-provenance.ts` and `docs/ui-sources.md`, per `shadcnuikit-adoption.md`.
