# Harvest Mobile port plan: screen gap audit, high-fidelity spec and kit lists (approval)

Draft, 3 Dec 2026. Documentation only: **nothing is built, installed or copied**. No kit source, registry JSON, prototype code or screenshot is committed with this file. This plan follows the M0 screen map and kit list in `docs/plans/harvest-mobile-kit-item-list.md` (on the PR 375 branch, `claude/project-thread-4zg966`), whose rows 1 to 8 the founder approved on 1 Dec 2026.

Founder direction, 3 Dec 2026: "There are many screens that are not yet built in the mockup — for example forms, the link in bio editor, the course creation editor... For the social media composer, look at the Eden screenshots to know exactly how I want it. Follow with high fidelity everything I created in that repo."

Founder approval, 4 Dec 2026: the phone menu (top bar with the avatar, section pills and search; floating page pills with the round + button; bottom tabs) is the **default layout on every phone screen**, in the founder's words: "make sure that on the phone it's following the layout that I've sent you … just make it proper". `phoneMenuEnabled` (`src/server/phone-menu.ts`) is on in every environment; the earlier `harvest-phone-menu=on` preview cookie is gone, and `HARVEST_PHONE_MENU=disabled` stays only as the emergency off switch (it brings back the breadcrumb top bar and sidebar toggle). This changes the default in code only: nothing is deployed or activated by it.

Founder deviations from the prototype, 4 Dec 2026 (decided after the default-layout approval; later prototype checks must not undo them):

1. **The section pill always names the sections; no phone page shows its title** (founder decision, 4 Dec 2026, replacing the same day's "section pill names the open page" decision from PR #418). On a phone (below lg, phone menu on) the top pill shows the section names (Overview, Office, Ministry; CRM, Connect, Giving; and so on) on section home pages and feature pages alike, and the floating page pill names the open page, so the page's own title is not drawn: the h1 stays for screen readers only (visually hidden). List pages show no title text; since the founder rule of 5 Dec 2026 their header reads, top to bottom: the search with the round add and More buttons on its row, the filter chips, then the count line (section 9). Each segment starts from its own text width and the spare width is shared (the prototype's segments are equal), so the longest names fit at 360px with text never under 12px. Desktop is unchanged; the personal (free) app already showed section names. Pieces: the approved section pill (tabs7, `src/components/phone-nav/section-pills.tsx`) and the phone header rules in `src/app/globals.css`; no new kit item.
2. **The floating + shows only on the Home tab's section home pages** (Overview, Office, Ministry). In the founder's words: "that plus button should only be in the main screens, not when a section or a feature is opened." Every other page uses its own create control (Tasks' +, Add person, New doc, New event and so on); without the + the page pills centre in the dock. Pages that have no create control of their own on a phone today: Ads and Auto-DM (their create pages are reached from the + sheet or the desktop; with no connected social account they show only the connect state).

How the three sources combine (unchanged from M0):

- **Layout** comes from the founder's prototype, `bumbmatei-sys/harvest-mobile` (read-only clone; `src/harvest/*`). Where the prototype has no screen, the layout comes from the Eden reference screenshots in that repo's `docs/design-references/` (interaction and layout only: no Eden copy, branding or imagery), and otherwise from the desktop screen re-flowed with the same phone patterns.
- **Components** come from Harvest's shared components and the paid kit (`@shadcnuikit`), styled with Studio Admin tokens. No prototype code is ported.
- **Options** come from harvest-v2: every phone screen keeps every option the desktop screen has. Permissions, audiences and feature switches stay in the typed menu registry and the services.

Evidence used for this plan:

- 173 prototype screenshots rendered with the prototype's own preview build (`node scripts/build-harvest.mjs --preview … --mode ministry|personal`) and driven in Playwright (398 × 804, scale 2) by clicking its real controls: every bottom tab, section and page pill (89 shots), plus 84 detail, editor, sheet, menu and form states. Shots are in `/home/user/mobile-audit/prototype/` (not in the repo). The preview's `--screen` flag only accepts `home` and `appearance`, so other screens were reached by clicking. No `npm install` was needed; icons came from the `lucide@0.468.0` npm package.
- The 40 Eden references (all viewed for composer, scheduling, analytics, Home, store and community; the remaining ones read from the index).
- harvest-v2 `origin/main` at `e150e18d` (routes under `src/app/**`, components under `src/components/**`, `src/lib/navigation.ts` planned entries, `messages/en.json`), and the PR 375 branch at `9f52ff05`.
- The kit registry index (`/r/registry.json`, 1,923 items, 3 Dec 2026). Every item named in this plan was fetched as `/r/<item>.json` and returned HTTP 200 (87 items checked, none dropped), and every alternative name is in the registry index. The `REGISTRY_TOKEN` variable was not set in this session; the item JSON was nonetheless served without it, so premium status comes from the catalog map and the category pages, not from a token check.

Status words in the gap table:

- **BUILT-desktop-only**: the feature works in harvest-v2; it needs the phone layout only.
- **PARTIAL**: some pieces exist; the missing pieces are listed.
- **NOT BUILT**: no screen exists; the server work it also needs is named.

Launch-scope systems (`docs/prd/professional-v1-launch-scope.md`): CRM; Giving (donations and finances); Campaigns; Communities; Courses and products; Social (scheduler, inbox, Auto-DMs). "Scope exception (16 Nov)" marks items the 16 Nov exception names as direction only (newsletter, link in bio, articles, connected mail/calendar/files, docs/sheets, website builder, AI assistant); "Outside launch scope" marks the rest.

---

## 1. Gap table

### 1.1 Shell (both apps)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Bottom tabs, section pills, page pills, + button | `base.html` `renderHeader`/`renderBottom`, `navigation.css` | 01, 31 | PR 375 `src/components/phone-nav/*` (not merged) | PARTIAL: built in PR 375; the default phone layout since 4 Dec 2026 (`HARVEST_PHONE_MENU=disabled` is the emergency off switch); missing the section accent colours (section 5), search (row 7) and the profile sheet (row 8) | M1 | All |
| Create menu ("Create new", search, grouped two-column pills) | `integrate.js` `quickActions`, `create-menu.css` | – | PR 375 `create-menu.tsx` | PARTIAL: PR 375 offers 4 tiles (post, campaign, event, product). The prototype has a search field and 33 kinds in 7 groups (Office, Ministry, People, Giving, Publish, Store). Kinds with an existing create page that can be added now: contact, company, pipeline, CRM form, follow-up, fundraiser, social post, newsletter, automation, article, link in bio, ad campaign, course, digital product (download), community, event, campaign, task, document, file upload. Kinds with no create page: donation, pledge, fund, coupon, coaching, membership, workshop, volunteer, livestream, spreadsheet, QR & link outside a campaign | M1 | All |
| Hold a bottom tab for its sections | `navigation.js` | 01 (edit bar menu) | PR 375 `tab-bar.tsx` (DropdownMenu) | PARTIAL: built; icons need the accent colours | M1 | All |
| Search Harvest (recent content, go to a section) | `base.html` search page | – | none (`Command` primitive exists) | NOT BUILT: needs a cross-module search endpoint over contacts, posts, products, communities, mail and notifications, filtered by the same permissions | M1 (row 7) | All |
| Profile sheet ("Your workspace": ministry app / personal app, profile, workspace settings) | `core.js` | 36 | `MinistrySwitcher`, `/account/*`, `/settings` | PARTIAL: the pieces exist as pages; the phone sheet and the one-tap app switch do not | M1/M2 | All |
| Notifications page ("See all", mark all read) | `core.js` | – | community `notification-bell.tsx` only | NOT BUILT: a workspace notification feed (server: aggregate events from CRM, Connect, communities, mail, orders) | M3 | All |
| Personal tabs (Home, Discover, Library, Bible, Events) and personal create menu (Note, Community post, Prayer request, Bookmark) | `store.js` `freeNavs`, `integrate.js` | 31 | `/account/*` pages; no phone menu | NOT BUILT on phones: the personal phone menu, and a personal create sheet; "Prayer request" needs a target (community post type or CRM) | M2 | Communities, courses |

### 1.2 Home (ministry)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Overview › Dashboard (your communities, workspace analytics, notifications, today's focus, recent content) | `core.js` | 31, 01 | none (`/workspaces` is the ministry list) | NOT BUILT: a workspace home route and one aggregate query (contact count, giving total, unread notifications, tasks due, latest article and product) | M3 | Cross-system |
| Overview › Activity | `core.js` | – | per-record `activity-timeline.tsx` only | NOT BUILT: workspace activity feed (server) | M3 | CRM |
| Edit Home (choose and reorder blocks) | – (not in prototype) | 01 ("Edit Home") | none | NOT BUILT: per-user layout storage | M19 | Cross-system |

### 1.3 Office (Home tab)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Office › Dashboard (unread mail, tasks due, today's calendar, priority tasks) | `office.js` | – | none | NOT BUILT: aggregate over mail, calendar, tasks | M5 | Scope exception (16 Nov) |
| Mail (folders, search, filter, list, reader, compose) | `office.js` | – | `/mail`, `components/office/mail` | BUILT-desktop-only (it takes over the screen; phone needs list → reader → compose as three screens) | M5 | Scope exception |
| Calendar (day/week/month, filters, new event) | `office.js` | – | `/calendar` | BUILT-desktop-only | M5 | Scope exception |
| Tasks (filters, projects, new task) | `office.js` | – | `/crm/tasks` | BUILT-desktop-only; "projects" grouping is not in harvest-v2 (PARTIAL for that filter) | M5 | CRM |
| Documents | `office.js` | – | `/docs`, `/docs/[docId]` | BUILT-desktop-only | M5 | Scope exception |
| Sheets | `office.js` | – | planned `/sheets` | NOT BUILT: spreadsheet module (server and editor) | M5 | Scope exception |
| Files (folders, grid/list, filter) | `office.js` | – | `/files` | BUILT-desktop-only | M5 | Scope exception |

### 1.4 Ministry (Home tab)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Ministry › Dashboard (volunteers, upcoming events, next gathering, campaign progress, team this week) | `people.js` (`pm-*`) | – | none | NOT BUILT: aggregate route | M6 | Campaigns, communities |
| Profile (ministry page editor and preview) | `people.js` | – | planned `/church-profile`; server `src/server/ministry-profile.ts` | PARTIAL: server merged, no editor screen | M6 | CRM (ministry record) |
| Volunteers (teams, roster, new volunteer) | `people.js` | – | planned `/volunteers`; server `src/server/volunteer-roster.ts` | PARTIAL: server merged, no screen | M6 | Campaigns |
| Livestream (steps, schedule, preview) | `people.js` | – | planned `/livestream` (on hold); `community-live.ts` | NOT BUILT | M6 | Outside launch scope |
| Campaigns (list, new campaign) | `people.js` | – | `/campaigns`, `/campaigns/new` (wizard) | BUILT-desktop-only | M6 | Campaigns |
| Events (filter, new event, detail) | `people.js` | 22, 24 | `/events`, `/events/new`, `/events/[eventId]` | BUILT-desktop-only | M6 | Communities |

### 1.5 People (CRM, Connect, Giving)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| CRM › Dashboard (recent contacts, follow-ups due) | `people.js` | – | none (`/crm/reports` has the figures) | NOT BUILT: small aggregate route over existing tables | M4 | CRM |
| Contacts list (search, chips: All/Partner/Volunteer/Starred, star) | `people.js` | – | `/crm/people` (`list-page.tsx`, saved views, filter builder) | BUILT-desktop-only; the phone keeps the icon-only filter popover, saved views, columns become row lines, export and merge in a "More" menu | M4 | CRM |
| Contact detail (Email/Call/Note, Overview/Activity/Giving tabs) | `people.js` | – | `/crm/people/[contactId]` | PARTIAL: everything but the Giving tab, which needs the donations ledger (Giving rows below) | M4 | CRM |
| New contact form | `people.js` | – | `contact-form.tsx`, custom fields | BUILT-desktop-only | M4 | CRM |
| Organizations ("Companies" in the prototype) | `people.js` | – | `/crm/companies` | BUILT-desktop-only (label stays **Organizations**) | M4 | CRM |
| Pipelines (stage chips, columns, opportunity) | `people.js` | – | `/crm/pipelines`, `/crm/deals/[dealId]` | BUILT-desktop-only | M4 | CRM |
| Reports (range) | `people.js` | 03 | `/crm/reports` | BUILT-desktop-only | M4 | CRM |
| Imports (review) | `people.js` | – | `/crm/imports` | BUILT-desktop-only | M4 | CRM |
| **CRM forms builder** (prototype: "Form" from the create menu; Build / Preview / Responses tabs; fields with up, down, delete; add-field sheet; save draft; publish) | `people.js` | – | `/crm/forms`, `/crm/forms/new`, `form-editor.tsx`, `build-canvas.tsx`, `add-question-menu.tsx` | BUILT-desktop-only. Desktop has more than the prototype and the phone keeps all of it: 19 question types (short, long, date, dropdown, choice, checkbox, rating, yes/no, multiple choice, email, website, phone, location, files, number, money, signature, information, consent), pages, cover, logo, end screen, destination, consent block, templates, issues list, publish. The prototype only shows 5 types | M4 | CRM |
| Connect › Dashboard | `people.js` | – | none | NOT BUILT: aggregate over links, responses and follow-up | M4 | Campaigns |
| Connect › QR & Links (list, new, detail) | `people.js` | – | inside a campaign: `/campaigns/[id]/connect`, `create-link-dialog.tsx`, `landing-editor.tsx`; planned `/connect/links` | BUILT (M4b, 10 Dec): `/connect/links` list and `/connect/links/[linkId]` detail on phones and desktop; per-link visits are not stored, so the Visits pair and chart are left out | M4 | Campaigns |
| Connect › Responses (filter, detail) | `people.js` | – | planned `/connect/responses`; decrypt and export servers exist | BUILT (M4b, 10 Dec): `/connect/responses` list and full-screen detail, metadata only (owner/admin, audited, 0224); no Reviewed status; answers, Save as contact and Create follow-up need server work | M4 | Campaigns |
| **Connect response forms** (list with Published/Draft, fields, responses count) | `people.js` | – | `/campaigns/[id]/connect/forms`, `connect-admin/form-settings.tsx`; planned `/connect/forms` | PARTIAL: per campaign only; workspace list missing | M4 | Campaigns |
| Connect › Follow-up (filter, new, case) | `people.js` | – | `/connect/follow-up`, `/connect/follow-up/[caseId]` | BUILT (M4b, 10 Dec): phone list with PhoneListHead and task-style rows; the case page was already phone-ready | M4 | Campaigns |
| Giving › Dashboard (received, recurring partners, chart, active fundraiser, recent gifts) | `people.js` | – | planned `/giving` | NOT BUILT: needs the donations ledger, which waits for the undecided donation provider | M4 | Giving |
| Giving › Donations (filter, new donation, export) | `people.js` | – | planned `/giving/donations` | NOT BUILT: ledger + provider (or a manual-record decision) | M4 | Giving |
| Giving › Fundraising (list, new, detail) | `people.js` | – | `/giving/fundraising`, `/giving/fundraising/[id]` | BUILT-desktop-only | M4 | Giving |
| Giving › Pledges, Donors, Funds | `people.js` | – | planned `/giving/pledges`, `/donors`, `/funds` | NOT BUILT: ledger tables and screens | M4 | Giving |
| Giving › Giving page (editor, recurring, published, preview) | `people.js` | – | public `/give/[slug]`, `give-page-section.tsx`; planned `/giving/page` | PARTIAL: public page exists; editor missing | M4 | Giving |
| Giving › Methods (toggle methods) | `people.js` | – | `/giving/ways-to-give` | BUILT-desktop-only | M4 | Giving |

### 1.6 Publish (Social, Newsletter, Website)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Social › Publish home ("What do you want to post?", schedule menu, platform icons, New post, Pick up a draft, draft error with Dismiss) | `base.html` | 17, 28 | `/social/planner` + `drafts-panel.tsx` | PARTIAL: drafts and errors exist; the phone landing card with the schedule menu does not | M7 | Social |
| **Composer, shared tab** | `base.html` editor | 14 | `/social/compose`, `composer.tsx` | PARTIAL: see section 2.6; missing the chip row with "custom" dots, threads, dictation and the Eden sheets | M7 | Social |
| **Composer, per-platform tabs and text** | `base.html` | 05–10 | `destination-card.tsx` ("Custom" / "Same as all", counters, title, format, cover) | PARTIAL: per-platform text exists as cards under the shared text; the phone needs tabs with "Own text — edits stay on X / Reset to shared" | M7 | Social |
| **Thread editor** (1/3, 2/3, remove, "Add to thread") | `base.html` `add-thread` | 05, 06, 08, 12 | none (`composer-state.ts` has no thread) | NOT BUILT: thread items in the composer document, per-platform thread support in capabilities, and delivery of thread parts through the integration layer (server) | M17 | Social |
| Account selector sheet (connected, not connected rows) | `base.html` `accounts` | 15 | composer "Post to" ring + `/social/accounts` | BUILT-desktop-only | M7 | Social |
| **Attachment picker** (Photo or video, PDF document, Other files) | `base.html` `media` | 13 | `media-strip.tsx`, `media-upload.ts` (upload, progress, alt text, reorder) | BUILT-desktop-only | M7 | Social |
| **Post settings** (short title for video platforms, Made with AI, First comment, Auto repost) | `base.html` `post-settings` | 11 | `option-rows.tsx` (first comment, auto repost with interval and stop rule, Made with AI, link, TikTok privacy and consent, Auto-DM keyword) | BUILT-desktop-only (desktop has more; phone keeps all) | M7 | Social |
| **Schedule sheet** (posting schedule, next slot, date and time, save as draft, publish now) | `base.html` `open-schedule` | 16 | split button + `schedule-dialog.tsx` | BUILT-desktop-only | M7/M18 | Social |
| Schedule picker on Publish home (Default ✓, Short-form video, New schedule) | `base.html` `schedule-picker` | 16 | planner schedule menu | BUILT-desktop-only | M18 | Social |
| Scheduling settings (connected accounts, timezone, slots per weekday, natural times) | `base.html` `scheduling` | 02, 15 | `schedule-manager.tsx` | BUILT (M18): accounts, timezone, weekly slots, and the "Natural posting times" switch per schedule (`social_schedules.natural`, migration 0235; off by default, phone and desktop): a queue post goes out 1 to 15 minutes after the slot time, deterministic per schedule and slot, before the next slot that day (in real time, so also across a daylight-saving jump) and never before now | M18 | Social |
| **Scheduled queue** (schedule menu, filter, Drafts row, Upcoming, Sent) | `base.html` | 04 | `planner.tsx` (queue, week/month calendar, filters, reschedule, duplicate, cancel) | BUILT-desktop-only | M7 | Social |
| Post insights, view sent | `base.html` | 03 | `analytics/post-sheet.tsx` | BUILT-desktop-only | M7 | Social |
| **Analytics** (platform chips, 30 days, Followers, Views, views per day, best this period, top posts) | `base.html` | 03 | `/social/analytics` (stat cards, series, heatmap, posts) | BUILT-desktop-only; phone top posts show the server's "× usual" (M18: the post's exposure against the median of its account's posts in the period, at least 3 posts, shown from 1.5×) | M7/M18 | Social |
| Inbox (platform, filter, conversation) | `publish.js` | – | `/social/inbox` | BUILT-desktop-only | M7 | Social |
| Auto DM (list, toggle, new, edit) | `publish.js` | – | `/social/auto-dm`, `/auto-dm/new`, `/auto-dm/[ruleId]` | BUILT-desktop-only | M7 | Social |
| Ads (list, new ad) | `publish.js` | – | `/social/ads/*` | BUILT-desktop-only | M7 | Social |
| Social › Discover (post ideas) | `publish.js` | 32 | none (`/discover/manage` is the listing manager) | NOT BUILT | M7 | Outside launch scope |
| Social › Dashboard | `publish.js` | 17 | none | NOT BUILT: aggregate of analytics and inbox counts | M7 | Social |
| Newsletter › Dashboard, Campaigns + 4-step editor, Automations, Audience + new subscriber, Analytics, Sender | `publish.js` | – | `/newsletter/*` | BUILT-desktop-only | M7 | Scope exception (16 Nov) |
| **Newsletter sign-up forms** (heading, description, button label, first name, consent checkbox, preview) | `publish.js` | – | `/newsletter/forms`, `/newsletter/forms/[formId]`, `signup-form-panels.tsx`, `hosted-signup.tsx` | BUILT-desktop-only (desktop also has consent wording versions and embed) | M7 | Scope exception |
| Website › Dashboard | `publish.js` | – | none | NOT BUILT: aggregate | M7 | Scope exception |
| **Link in bio editor** (Profile → Content → Design → Review; tabs or single page; tabs up/hide/delete; blocks up/down/hide/delete; Add content sheet; cover; workspace logo; Day/Night/System page look; preview) | `publish.js` | – | `/link-in-bio`, `bio-editor.tsx` (Profile, Links and blocks, Design, Publish), `bio-tabs-editor.tsx`, `blocks/*`, messages | PARTIAL: the four steps, tabs, cover, preview and 13 block kinds exist. Missing against the prototype's 17: **Form** block (embed a CRM form), **Video** block, **Live now** block. Prototype "Products & courses" and "PDFs & ebooks" map to `bio-catalog` and `bio-file-list` | M7 | Scope exception |
| Link in bio public preview | `publish.js` | – | `/l/[handle]`, `bio-view.tsx` | BUILT-desktop-only | M7 | Scope exception |
| Articles (list, filter, 4-step editor) | `publish.js` | – | `/blog`, `/blog/[postId]` | BUILT-desktop-only | M7 | Scope exception |
| Website builder | `publish.js` | – | planned `/website` | NOT BUILT | M7 | Scope exception |
| Website analytics | `integrate.js` | – | none | NOT BUILT | M7 | Scope exception |

### 1.7 Store

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Selling › Dashboard (revenue, orders, sales chart, products) | `store.js` | 27, 33 | none | NOT BUILT: revenue and orders need the undecided commerce provider; a catalog-only version is possible now | M8 | Courses and products |
| Seller checklist ("start selling": claim name, connect payments, first product; tools grid) | – | 27, 33 | `/store` (phone Dashboard) | BUILT-phone (Payments greyed until paid selling) | M22 | Courses and products |
| Products list (search, All/Published/Draft) | `store.js` | 29 | `/products`, `/courses` (`catalog-list-page.tsx`) | BUILT on phones (phone list header and rows) | M8 | Courses and products |
| **Product and course editor** (prototype: 4 steps Details → Content → Pricing → Review; type select, name, description, cover colour; curriculum with Add lesson and an optional resource) | `store.js` | – | `/products/new/[kind]`, `/products/[itemId]`, `catalog-editor.tsx` (Details, Lessons, Files, Access, Publish, Sales page), `lesson-list-editor.tsx`, `sales-page-editor.tsx` | PARTIAL: course and download exist (with lesson bodies, video links, files, access and a sales page; the phone keeps all of them, the prototype has only the first two). Phones (M8, 11 Dec): form-layout21 numbered rail over the five steps, More menu, lessons as rows opening full screen. **Missing kinds**: coaching, membership, workshop (planned `/coaching`); prices need the commerce provider | M8 | Courses and products |
| Orders (filter, detail) | `store.js` | – | none | NOT BUILT: orders table, provider webhooks | M8 | Courses and products |
| Customers (detail) | `store.js` | 26 | none (CRM contacts hold buyers later) | NOT BUILT | M8 | Courses and products |
| Coupons (new, detail) | `store.js` | – | planned `/coupons` | NOT BUILT | M8 | Courses and products |
| Selling › Communities (new, open) | `store.js` | 26 | `/communities`, `create-community-dialog.tsx`, `/communities/[id]/edit` | BUILT (M8, 11 Dec): list-block29 rows, New community full screen, editor steps as pills with a More menu; no member counts on the rows (the list read has none) | M8 | Communities |
| Selling › Settings | `store.js` | 38 | none | NOT BUILT (store profile and payout settings wait for the provider) | M8 | Courses and products |
| Your access (All, Communities, Courses, Downloads; course page) | `store.js` | 26 | `/store/access` (phone-only Store section), `/courses/[slug]/learn`, `download-list.tsx` | BUILT (M8, 11 Dec) for the ministry's Store tab: chips, Eden 26 cover cards with the course's own progress, downloads; the personal app's version is M12 | M8/M12 | Courses, communities |
| Store analytics (Revenue, Sales, Customers) | `store.js` | – | `/store/analytics` (phone-only Store section) | PARTIAL (M8, 11 Dec): free parts only, last 30 days of enrolments and joins, per day and per item; no range menu (the read is fixed at 30 days); Revenue, Sales and Customers need the provider | M8 | Courses and products |

### 1.8 AI

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Assistant chat, tool menu (workspace context, attach, web results), history | `core.js` | 18, 19, 20, 35 | planned `/assistant` (AI-2a, AI-2b, AI-OS) | NOT BUILT: assistant service | M9 | Scope exception (16 Nov) |

### 1.9 Communities (both apps)

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Community home (welcome, Start here, channels with unread counts, next gathering) and its own bottom bar (Chat, Forum, Events, Messages) | `community.js`, `personal-connect.js` | 21, 30 | `/communities/[slug]/home`, `community-shell.tsx` | BUILT-desktop-only (the community's own phone bar is new) | M13 | Communities |
| Chat channels, replies, attachments, mute, report/block | `personal-connect.js` | 30, 23 | `/communities/[slug]/chat`, `components/communities/chat` | BUILT-desktop-only | M13/M20 | Communities |
| Forum (categories, pinned, post, comments, likes, save) | `personal-connect.js` | 25 | `/communities/[slug]/forum`, `/posts/[postId]` | BUILT-desktop-only | M13 | Communities |
| Events (upcoming/past, detail, RSVP, calendar sync) | `personal-connect.js` | 22, 24 | `/communities/[slug]/events`, `/events/[eventId]` | BUILT-desktop-only | M13 | Communities |
| Messages and people (DMs, member profile, Support) | `personal-connect.js` | 23, 42 | `/communities/[slug]/messages`, `/members`, `/members/[userId]` | BUILT-desktop-only | M13/M20 | Communities |
| Community menu (members, copy invite link, rules, your answers, leave) | `personal-connect.js` | 21 | `/about`, invites, rules, applications, `member-profile-settings.tsx` | BUILT-phone: More menu with Members, Copy link (page address), Rules, Your answers (M20); personal invite-link API available for the next screen pass; Leave not in the menu | M20 | Communities |
| Preview, rules and join | `personal-connect.js` | – | `/communities/[slug]`, `join-card.tsx`, `join-dialog.tsx` | BUILT-desktop-only | M13 | Communities |

### 1.10 Personal app

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Home › Dashboard (community shortcuts, greeting with bell, continue learning, daily Scripture, notifications, quick actions, next event) | `personal-account.js` | 31 | `/account/welcome`, `/account/communities` | NOT BUILT: personal home aggregate (memberships, course progress, notifications, events) | M10 | Communities, courses |
| Home › Activity (filters) | `personal-account.js` | – | none | NOT BUILT | M10 | Communities, courses |
| Home › Communities (Yours, Discover) | `personal-account.js` | – | `/account/communities`, `/discover` | BUILT-desktop-only | M10/M13 | Communities |
| Discover (search, saved, filters, sort; communities, courses, products) | `personal-account.js` | 32 | `/discover` (`discover-browser.tsx`, filter popover, quick look) | BUILT-desktop-only; "saved items" is NOT BUILT (server: saves table) | M11 | Communities, courses |
| Product page (Overview, Curriculum, Reviews, creator, access button) | `personal-account.js` | – | `/products/[slug]`, `/courses/[slug]` | BUILT-desktop-only; reviews are not in harvest-v2 (PARTIAL) | M11 | Courses and products |
| Checkout (order and code → payment → review and terms) | `personal-account.js` | – | `enrol-button.tsx` (free enrolment) | NOT BUILT: paid checkout waits for the commerce provider | M11 | Courses and products |
| Library › Learning (progress, filters, saved, expand course) | `personal-learning.js` | 40 | `progress-summary.tsx`, `course-learner.tsx` | PARTIAL: progress per course exists; no cross-course list | M12 | Courses and products |
| Lesson (video, transcript, notes, resources, previous/next, mark complete, finished screen) | `personal-learning.js` | – | `/courses/[slug]/learn`, `lesson-video.tsx`, `lesson-progress.tsx` | PARTIAL: transcript and per-lesson notes are not built | M12 | Courses and products |
| Notes (folders, pin, sort, editor, export, delete) | `personal-learning.js` | – | `/account/notes` | BUILT-desktop-only (folders and pinning: check on build) | M12 | Courses and products |
| Resources and Downloads (preview, save offline, remove) | `personal-learning.js` | – | `download-list.tsx` | PARTIAL: no library page; offline copies need the service worker cache | M12 | Courses and products |
| Bible (Read, Plans, Bookmarks; highlights, reflections) | `personal-bible.js` | – | none | NOT BUILT: needs the founder's OK and a translation licence | M14 | Outside launch scope |
| Events (Upcoming, Past; detail; registration; reminders; reflection; replay) | `personal-connect.js` | 22, 24 | community events per community | PARTIAL: no list across the member's communities; registration passes and replay transcript missing | M13 | Communities |
| Profile menu (profile, purchases, saved, notifications, preferences, help) | `personal-account.js` | 38 | `/account/profile`, `/profile`, `/account/delete` | PARTIAL: purchases, saved, help and the preferences page are missing | M2/M21 | Courses, communities |

### 1.11 Settings and appearance

| Area / screen | Prototype source | Eden ref | harvest-v2 equivalent | Status | M | System |
| --- | --- | --- | --- | --- | --- | --- |
| Workspace settings (Profile, General, Appearance, Notifications, Team, Connections, Privacy) | `core.js` | 38, 34 | `/settings` (sections), `/social/accounts` | BUILT-desktop-only; Notifications per area BUILT-phone (Settings list switches, M21; app icon not built, assistant language with M9) | M21 | All |
| Appearance (Day/Night/System minis; 12 themes + Original; search) | `appearance.js`, `appearance-palettes.js`, `appearance.css` | 38 | `/appearance`, `appearance-form.tsx`, `theme-registry.ts` (Harvest, Studio) | PARTIAL: see section 6 | M15 | All |

### Counts

Counting each row once (97 rows; a row whose note marks one missing sub-feature keeps its main status):

| Status | Rows |
| --- | ---: |
| BUILT-desktop-only | 42 |
| PARTIAL | 22 |
| NOT BUILT | 33 |

NOT BUILT inside the six launch systems (server work needed): search; notifications feed; workspace and personal Home aggregates; CRM, Connect, Social and Store dashboards; Connect responses list; Giving dashboard, donations, pledges, donors, funds (blocked on the donation provider); thread editor; orders, customers, coupons, store settings, store analytics and checkout (blocked on the commerce provider); seller checklist; personal activity.

---

## 2. High-fidelity spec per area

Phone layout applies below the existing desktop breakpoint (1024px, as in PR 375). Measurements are the prototype's CSS at 398px wide. Shapes are Studio Admin tokens: "pill" = fully rounded (`rounded-full`), "card" = `--ds-radius-card` (14px; the prototype uses 16px, within one step), "sheet" = top corners 25px.

### 2.1 Shared phone frame (all areas)

- **Header row** (min 40px, gap 9px): left a 38px round button (brand sprout for the profile sheet; a back arrow on detail pages); centre the section pills in one rounded track (padding 4px, radius 30px; the current pill filled); right a 38px round search button. Detail pages: back arrow, centred title, and one action on the right (Save draft as a filled pill, an edit pencil, an eye for preview, or a + for new).
- **Page title block** on list pages: 22px semibold title, a muted one-line subtitle ("5 contacts", "November 2026"), and a 44px round + or icon action at the right of the title.
- **Floating bottom area**: the page pills sit left above the tab bar in a rounded track (radius 28px, padding 4px, gap 3px, scrolling sideways); each pill has an icon and label, the current one filled. The 44px round + sits at the right of that row. The tab bar is a floating rounded bar (radius 40px, min 62px, padding 4px, a soft upward shadow) with five icon-over-label tabs; the open tab is a filled round shape. The area around both rows stays transparent; content scrolls behind them with end padding so the last item clears them.
- **Cards**: surface fill, 1px border, radius 16px, padding 14px. Stat cards come in pairs: label, a 28px value, a coloured one-line note, a sparkline at the bottom.
- **Section headers** inside a page: muted 13px label at the left, "See all →" at the right.
- **Lists inside cards**: rows divided by hairlines, a leading 20px icon or 36px avatar, a title and a muted second line, a trailing chevron, check or arrow-out icon.
- **Chips** (filters): 32px, radius 11px, outline; the selected chip filled. In harvest-v2 these are 44px tap targets with the same look (CLAUDE.md rule).
- **Bottom sheets**: scrim with a light blur, a 32 × 4px handle, a 17px semibold title with a round close button at the right, content, and one full-width filled pill action at the bottom (Done, Confirm schedule). Lists in sheets are a single card of divided rows.
- **Wizards and editors**: a 4-segment progress bar under the header; an uppercase step label ("STEP 2 OF 4 · CONTENT") in the accent colour; a 20px title and a one-line muted subtitle; the form; and a footer with "Save draft" (outline) | back arrow (outline) | "Continue →" (filled pill). The first step shows "Save draft" and "Continue" only; the product wizard shows "Back" and "Continue". Global navigation is hidden on every detail, editor, wizard and chat screen.
- **Desktop options**: every option of the desktop screen stays on the phone, moved into a "More" menu (three dots) in the header when it does not fit; nothing is dropped.

### 2.2 Shell (M1, M2)

- Bottom tabs as built in PR 375 (approved). Add: the **section accent colours** on page-pill icons, create-menu icons and hold-menu icons (section 5).
- **Create menu**: bottom sheet "Create new" with a close button, a search field ("What would you like to create?"), then groups with a muted 11px heading and a two-column grid of 44px outline pills (radius 24px, icon 15px in the accent colour, 12px label, 8px gaps). The group of the open tab comes first. Empty search shows one muted line. Every tile still needs the target page's permission (as in PR 375).
- **Hold menu**: a floating card above the held tab with the tab name as a muted heading and one row per section (icon + label). Prototype and PR 375 agree.
- **Search**: full page; back arrow, title "Search Harvest", a large field with a focus ring, "Recent content" rows (icon, title, muted type line, arrow-out), "Go to a section" rows.
- **Profile sheet**: "Your workspace" title; the person and ministry; a card with two radio rows "Ministry app — Manage your workspace" and "Personal app — Learn, connect, and grow"; then "Your profile" and "Workspace settings" rows with chevrons.

### 2.3 Home (M3, M19)

Prototype order, kept: "Your communities" (64px rounded-square tiles in accent fills with the label under, "See all →"), "Workspace analytics" (two stat cards: Contacts, Giving), "Notifications" (card with unread dots, "Mark all as read" at the bottom), "Today's focus" (tasks and calendar rows), recent content. Eden 31 adds a row of four square quick-action tiles under the shortcuts and an "Edit Home" link at the end; Eden 01 shows the hold menu on the Home tab with "Edit bar". Recommended: keep the prototype order and add Eden's "Edit Home" (M19) as the last row, opening a sheet that shows each block with a switch and a drag handle.

### 2.4 People (M4)

- **Contacts**: title "People" with the count and an add-person round button; a search field ("Search contacts, tags or company"); a chip row (All, Partner, Volunteer, Starred: in harvest-v2 these become the saved views plus the icon-only filter popover); rows with a 36px initials avatar, name, "role · organization" line, and a trailing star or chevron. Desktop options kept: filter builder, saved views, columns (as row lines), sort, export, merge, bulk select (long-press a row).
- **Contact detail**: back, title "Contact", edit pencil. Centred 72px avatar, name (22px), role line, tag chips. Three equal outline buttons (Email, Call, Note). Pill tabs Overview / Activity / Giving. Overview is a label-left, value-right list (Email, Phone, City, Owner); "Notes" with "Add note →" and note cards. Desktop extras kept: custom fields, associations, consent, possible duplicates, erase contact, merge.
- **New contact**: back, title, "Save" filled pill top right; stacked full-width fields (Full name, Email, Phone, Relationship select, Organization select, City, Owner select, Tags). No helper text under fields.
- **Pipelines**: title, count, two stat cards (Open value, Won), stage chips, then a horizontal snap list of stage columns (dot + stage name + count) with deal cards (name, contact, opportunity, owner avatar, date).
- **CRM forms builder** (the prototype's simple builder is the look; desktop's options are kept): header back, title "Form", "Save draft" pill; pill tabs Build / Preview / Responses; Form name, Description; one card per question with "FIELD 1 · type" label, up/down/delete icons, the question field and a "Required" checkbox; "+ Add field" full-width outline button opening a sheet with one row per type (icon, name, muted type, chevron). Desktop extras kept on the phone: all 19 types in that sheet (grouped: Text, Choice, Contact, Number and money, Files and signature, Layout, Consent), pages (a page chip row above the cards), cover and logo (a Design row), end screen, destination and newsletter link, templates (on "New form"), the issues list before Publish, drag reordering in addition to the arrows.
- **Connect response forms** and **newsletter sign-up forms** use the same builder frame. Newsletter sign-up keeps the prototype's short form (Heading, Description, Button label, "Ask for first name" and "Consent checkbox" switches in one card, "Save form" filled pill, eye button for preview) plus desktop's consent wording versions and embed code.
- **Giving dashboard**: title "Generosity overview" and month; two stat cards (Giving received, Recurring partners); "Giving over time" chart card; "Active fundraiser" card with a progress bar and "€3,200 of €5,000"; recent gifts. Built only when the ledger exists; until then Fundraising and Methods are the Giving pages.

### 2.5 Office (M5) and Ministry (M6)

- **Office dashboard**: "Your office" with the date; stat pair (Unread email, Tasks due); "Today's calendar" rows with start/end times left of a vertical accent bar; "Priority tasks" with round checkboxes, a meta line (date, project, subtasks, owner) and a flag.
- **Mail** on phones: list (folder menu, search toggle, filter, rows with star) → reader → compose sheet. **Calendar**: day/week/month toggle, prev/today/next, filters sheet.
- **Ministry dashboard**: "Ministry overview" with a subtitle; stat pair (Volunteers, Upcoming events); "Next gathering" card; "Campaign progress" cards with a progress bar; "Team serving this week".
- **Events** and **campaigns** keep the desktop wizard steps inside the shared wizard frame (2.1).

### 2.6 Publish (M7, M17, M18): the composer first

The composer follows **Eden 05–14 exactly in layout**, with Harvest's own copy, icons and tokens; the prototype (`base.html` editor) already follows it closely. Where they differ, Eden wins (founder, 3 Dec).

**Header** (Eden 14, prototype): 38px round close (×) at the left; flexible gap; muted "New post" (or "Edit post"); a filled pill "Schedule" at the right. Desktop's split button stays: tapping the pill opens the schedule sheet; "Publish now" and "Next free slot" are rows inside that sheet (they are the split menu's options on desktop).

**Platform chips** (Eden 05–10, 14): one sideways-scrolling row under the header, 7px gaps. Each chip is a small pill: a radio circle (filled when that tab is open), the platform glyph, and a **dot after the glyph when that platform has its own text** (Eden 05, 06, 08 show the dot). The first chip is "Shared" (the prototype's text pill). The prototype ends the row with a round "+" that opens the account sheet; keep it. Chips appear only for selected accounts; desktop's per-account availability reason ("This account needs attention", "does not support this post type") shows as a muted chip with a warning icon and the reason on tap.

**Shared tab** (Eden 14): an account line (32px avatar, ministry name, "Facebook, Instagram and 4 more ▾" opening the account sheet); a large borderless text area ("Write a post..."); at the right of the first line a 40px rounded-square **dictation** button (waveform icon; M17). Desktop's post type toggle (Post, Article, Story) sits in the account line's menu so the first screen stays clean; the emoji picker sits in the bottom toolbar.

**Per-platform tab** (Eden 05–10): a line "Own text — edits stay on X" with "Reset to shared" at the right when customised; when not customised the prototype's "Synced with shared post" with "Customize" at the right. Below it, a card per platform: for single posts the account header (avatar with the platform badge, display name, handle) then the text area "Write for Instagram..."; at the bottom of the card a counter "0/2,200 · Synced — follows your main post". For thread platforms (Threads, X, Substack, Bluesky) the card is labelled "Post 1 of 1 · Threads" and "+ Add to thread" sits under it. **YouTube** (Eden 07): "Short title" with a red "Required" tag and "0/100" counter, a field "Shows as the video title on YouTube" with a red border until filled, one line of fine print, then the description text area. Desktop per-platform options are kept inside that card under a "More for X" disclosure: media include/exclude and order, format (Standard, Reel, Short), title, community/board/channel, cover and cover frame, counters with "About" estimates, accepted/rejected reasons.

**Thread editor** (Eden 12, prototype): posts listed as "1/3", "2/3", "3/3" with a × at the right of each label, separated by hairlines; placeholder "Add to the thread..." on follow-on parts; "+ Add to thread" after the last; the focused part gets a thin accent ring. Each part counts separately; the footer counter shows the active part. Thread is NOT BUILT on the server (see the gap table) and ships as M17.

**Bottom toolbar** (Eden 14, prototype): a hairline; left three 40px icon buttons: attachment (image icon), add to thread (list-plus icon), post settings (sliders icon) with a small dot when any setting is on; right the counter ("0", "0 / 280", "24 · 0" for threads). Under it the prototype's status line "Changes kept while you edit" at the left and "Save draft" at the right (desktop's Save draft). On per-platform tabs only the settings icon and counter show (Eden 05–10).

**Attachment picker** (Eden 13): a small menu card anchored above the attachment icon with three rows: "Photo or video", "PDF document", "Files" (icon + label). The prototype uses a bottom sheet with chevrons; use **Eden's anchored menu**. Picked files show as a horizontal strip of 64px rounded thumbnails above the toolbar with upload progress, remove, reorder (long-press drag or earlier/later in a menu) and alt text (all existing in `MediaStrip`).

**Post settings** (Eden 11): a **full page** (back arrow, centred "Post settings"), not the prototype's sheet. Top: the per-platform required fields (YouTube short title, TikTok who can view and the consent tick). Then one rounded card per switch with icon, title, one-line note and a switch: "Made with AI" ("Adds the AI label on Instagram, X and YouTube. Can't be removed after posting."), a "First comment" section label then "First comment — Applies to Facebook, Instagram, Threads, X" (switch reveals the comment field), "Auto repost · X" (switch reveals Every (days), Stop rule: after copies / on a date). Desktop extras kept: Link (where supported), Auto-DM keyword rule (keyword, reply, the promotional-wording check, the attestation tick, "Rule starts off").

**Account sheet** (prototype `accounts`, Eden 15 rows): sheet "Select accounts" with one card of rows: platform icon, platform name, account name or "Not connected", a round check at the right; "Done" pill. Not-connected rows link to Social accounts.

**Schedule sheet** (prototype `open-schedule`, Eden 16): sheet "Schedule post"; "Posting schedule" with a menu button "Default schedule ▾" at the right; a card with two radio rows: "Next available slot — Sun, Nov 29 · 18:30" and "Choose a date and time — Schedule it exactly when you want" (opens date and time fields and the time zone); a muted line "Europe / Berlin · 5 accounts"; a card with "Save as draft" and "Publish now" rows (chevrons); a full-width "Confirm schedule" pill with a calendar icon.

**Schedule picker and new schedule** (Eden 16, 15, 02): the "Default schedule ▾" menu lists schedules with a check on the current one and "+ New schedule". New schedule (Eden 15) is a full sheet: name as a large title, Timezone row, "Accounts on this schedule" with each account's other schedules named ("also on Default schedule"), "Queue slots" rows (time + "Every day" or day chips), "Create schedule" pill. Scheduling settings (Eden 02, prototype): connected accounts with checks and a "…" per row, Manage accounts, Schedule row, Timezone row, Natural posting times switch (new server option), Queue slots with M T W T F S S day pills per time and a delete icon, "+ Add posting time", "Save changes".

Every desktop composer option the phone must keep: post type (Post, Article, Story) with its notes; account selection and "Connect another account"; per-account availability reasons; shared text with emoji; per-platform custom text and reset; per-platform media include/exclude and order; format; title; community/board/channel ID; cover and cover frame; counters and estimates; live preview per destination (`composer-preview.tsx`; on phones a "Preview" item in the header menu opening a sheet); first comment; auto repost with interval and stop rule; Made with AI; link; TikTok privacy and consent; Auto-DM rule; save draft; drafts list ("Drafts" in the header menu); schedule (pick time, next free slot, time zone); publish now through the review dialog (`review-dialog.tsx`); delivery results and retry; blocking reasons ("Wait for uploads", "Select at least one account", "Fix 2 issues"), shown as a one-line bar above the toolbar.

**Publish home** (Eden 17, 28; prototype): a card "What do you want to post?" (pencil icon) with "Default schedule ▾", the connected platform glyphs and a "New post" pill; "Pick up a draft — See all →"; draft cards (date · time, Draft badge, two lines of text, platform glyphs; an error variant with a red line and "Dismiss").

**Scheduled queue** (Eden 04, prototype): "Default schedule ▾" and a filter button; a "Drafts · 6 ›" row card; "Upcoming" (or the empty state: accent-coloured calendar tile, "Nothing scheduled yet", one line, "New post" pill, "Change posting times" link); "Sent" cards with date, "Sent" badge, text, a thumbnail at the right and platform glyphs. Desktop's week and month calendar views stay, as a "Calendar" toggle in the header menu.

**Analytics** (Eden 03, prototype): platform chips (All, each platform) and a "30 days ▾" range pill; stat pair (Followers, Views) with the change; "Views per day" area chart card with first and last dates; "Best this period" card (Most viewed, Most liked) and "Top posts" rows (title, views · likes · "2.5x usual" · age). Desktop's heatmap and series cards are kept further down.

**Inbox, Auto-DM, Ads, Newsletter, Articles**: list → detail as full screens in the shared frame; the inbox thread hides the bottom area and pins the reply composer.

**Link in bio editor** (prototype, 4 steps; harvest-v2 has the same four):
1. *Profile* — "Make it yours": 80px round photo with "Upload photo" and "Use workspace logo" beside it; Display name; Short bio with a "54/160 characters" counter; Photo position select; "Show a cover image" switch row; dashed "Choose cover image" drop area.
2. *Content* — "Build your page": layout chips "Pages with tabs" | "Single page"; a card of tab rows (name field, up, hide, delete) and "+ Add tab"; "Content blocks — Add block →"; one card per block (icon tile, title, "Link · Home", chevron; footer "Visible" with up, down, hide, delete). "Add block" opens the **Add content sheet**: a two-column grid of 52px outline tiles (icon + label) for Link, Message form, Event, Community, Newsletter signup, Ways to give, Products & courses, PDFs & ebooks, Form, Video, Contact details, Location, Live now, Testimonials, Photo gallery, Share & QR, Countdown.
3. *Design* — "Choose your appearance": three miniature tiles System | Light | Dark (selected with a ring and a check), one muted line that workspace colours carry through, "Preview your page" outline button, and a live preview card (cover band, round logo, name, bio, icons).
4. *Review/Publish* — summary and Publish (desktop's publish, unpublish, copy link, open page are kept).

**Product and course editor** (prototype, kept; desktop options added): header back, product name (or "New product") centred, "Save draft" text at the right; 4-segment bar. Step 1 *Details*: Product type select, name, description, a 16:9 cover tile in the type's accent colour with the type icon (colour swatches sage, blue, violet, sand, rose). Step 2 *Content*: "Build your curriculum" with a full-width "+ Add lesson" outline button, lesson rows (drag handle, title, type and minutes, chevron to the lesson editor), and a dashed "Optional course resource" card with "Add resource". Step 3 *Pricing*, step 4 *Review*. Footer "Back" | "Continue". Desktop steps kept and mapped: Details → step 1; Lessons and Files → step 2; Access → step 3 (with price when the provider exists); Publish and Sales page → step 4 plus a "Sales page" row that opens the sales page editor full-screen. The **lesson editor** (not in the prototype) is a full page in the same frame: title, type (video, reading), video link with the supported-site check, body (the shared rich text editor), draft/published switch.

### 2.7 Store (M8, M22)

- **Selling dashboard**: "Your store" with the subtitle; stat pair (Revenue, Orders) with sparklines; "Sales this month" chart card; "Products — See all" rows (accent icon tile, name, "Course · €49.00", Published badge, chevron).
- **Seller checklist** (Eden 27, 33; M22): a card "Start selling" with a coloured icon tile, title, one line, type chips (Courses, Coaching, Memberships, Downloads, Newsletters) in accent fills; a card of three steps (done steps struck through with a green check, the next step with a number); "Tools" as a three-column grid of square tiles (Products, Customers, Email, Calls, Links, View store).
- **Products list**: title, count, + button, search, All/Published/Draft chips, rows with a 52px accent tile.
- **Orders, customers, coupons**: list → detail; built only when the provider exists.

### 2.8 Personal app (M10–M13)

- **Home**: community shortcut tiles; greeting "Good to see you, Matei." with a round bell (dot when unread); "Continue learning" card (uppercase "PICK UP WHERE YOU LEFT OFF", course title, lesson line, progress bar, "1 of 3 lessons", "▷ Continue"); "For your day" Scripture card; notifications; next event.
- **Discover**: title, bookmark round button, search with a filters round button; "Find your people" community cards (icon tile, name, members · Joined, two-line description, arrow-out); "Made for your growth" product cards with a bookmark.
- **Product page**: back, "Discover" title; a 16:9 cover with type label; type, bookmark; title (24px); creator row; price and "3 lessons · Lifetime"; pill tabs Overview / Curriculum / Reviews; "What's inside" rows; a sticky footer with price and the access button.
- **Lesson**: back, "Lesson 2 of 3", list button; course · position; title; type · minutes and bookmark; video card with progress, rewind, forward, speed; pill tabs Lesson / Transcript / Notes / Resources; body; footer with previous, a "Mark complete" pill and next.
- **Community** (both apps): back, community name and member count, search, menu; the community's own bottom bar Chat / Forum / Events / Messages (Eden 21, 30).

### 2.9 Settings and appearance (M15, M21)

- Settings is a list of rows (Profile, General, Appearance, Notifications, Team, Connections, Privacy) opening full pages. Notifications per area as switch rows (desktop's communities notification settings are kept).
- Appearance: section 6.

---

## 3. Kit item lists (approval format)

For each area: the registry name, its preview link (`https://shadcnuikit.com` + the item's `href`; component and example pages show every variant on one page, so the variant is named), what it is used for, one or two alternatives, and the Harvest component reused instead or alongside. "Approved" means the item is already in `src/lib/ui-provenance.ts` (or rows 1–6 of the M0 list on PR 375) and needs no new approval. Every name was checked against the registry (section intro).

New packages that some items need (decide once, question 3 in section 7): `@ui-sdk/core` and `@ui-sdk/react` (`repeater5`, `time-picker9`, `sortable14`, `stepper3`, `qr-code1`, `video-player3`, `form-layout21`); `ai`, `motion`, `nanoid` (`prompt-input2`). Without them, the listed Harvest alternative is used.

### M7 Publish (composer first)

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Composer: platform chips | `toggle6` (approved, used by the tab bar) | https://shadcnuikit.com/components/toggle | Chip row: radio circle + glyph, one open at a time | `tabs8` | `PlatformRing`, `ToggleGroup` |
| 2 | Composer: "own text" dot on a chip | `indicator1` | https://shadcnuikit.com/components/indicator | Small dot after the glyph when a platform has its own text; dot on the settings icon | `badge` dot | `StatusBadge` |
| 3 | Composer: text areas and counters | none (no kit item needed) | – | Shared and per-platform text | `textarea4` | `Textarea`, `destination-card.tsx` counters |
| 4 | Composer: dictation (M17) | `prompt-input2` | https://shadcnuikit.com/components/prompt-input | Voice button beside the text; only the mic control is taken | own `Button` + Web Speech API | `Button` |
| 5 | Composer: thread editor (M17) | `repeater5` | https://shadcnuikit.com/components/repeater | Add, remove and reorder thread parts 1/3, 2/3 | Harvest list with `@dnd-kit/sortable` | `Composer` |
| 6 | Composer: attachment menu | `dropdown-menu3` | https://shadcnuikit.com/components/dropdown-menu | Anchored menu: Photo or video, PDF document, Files (Eden 13) | `sheet6` (approved) | `DropdownMenu` |
| 7 | Composer: attachment strip | `attachment4` | https://shadcnuikit.com/components/attachment | Thumbnails with upload state, remove | `file-upload2` | `MediaStrip`, `ui/attachment.tsx` |
| 8 | Composer: post settings page | `switch-card1` (approved) | https://shadcnuikit.com/examples/switch/cards | Made with AI, First comment, Auto repost cards | `list-block3` (approved) | `OptionRows` |
| 9 | Composer: account sheet | none new: `sheet6` (approved) | https://shadcnuikit.com/components/sheet | Select accounts sheet with check rows | `dashboard-modal3` (search + checks) | `Sheet`, `kit-checkbox-cards.tsx` |
| 10 | Composer: schedule sheet | `date-picker-example1` | https://shadcnuikit.com/examples/date-picker/use-cases | Date choice with presets (next slot, today, tomorrow) | `time-picker9` | `ScheduleDialog`, `ui/calendar.tsx`, `TimeZoneCombobox` |
| 11 | Schedule picker menu | `dashboard-dropdown7` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/dropdown-components | "Default schedule ▾" list with a check and "+ New schedule" | `dropdown-menu3` | `ScheduleManager`, `DropdownMenu` |
| 12 | New schedule / slots | `time-picker9` | https://shadcnuikit.com/components/time-picker | Slot times | `form-layout18` (premium; time comboboxes) | `ScheduleManager` time fields |
| 13 | Slot weekdays | `toggle5` | https://shadcnuikit.com/components/toggle | M T W T F S S day pills | `button-group4` | `ToggleGroup` |
| 14 | Queue | `event-calendar4` (premium) | https://shadcnuikit.com/blocks/application-ui/event-calendar | Upcoming list grouped by day; month view behind the toggle | `event-calendar1` (premium) | `planner.tsx` |
| 15 | Queue and draft cards | `social-media-post2` (approved) | https://shadcnuikit.com/examples/cards/social-media-post | Draft, upcoming and sent post cards | `social-media-post3` (approved) | `drafts-panel.tsx` |
| 16 | Analytics figures | `stat-card12` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/stat-cards | Followers, Views pair | `kpi-card1` (premium) | `analytics/stat-card.tsx` |
| 17 | Analytics chart | `chart69` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/charts | Views per day | `stat-card7` (approved) | `series-card.tsx`, `ui/chart.tsx` |
| 18 | Analytics best and top posts | `list-block5` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Best this period and top post rows | `list-block28` (premium) | `posts-card.tsx` |
| 19 | Inbox | `chat-ui1` (premium) | https://shadcnuikit.com/blocks/application-ui/chat-ui | Phone conversation list → thread | `chat-ui10` (premium, channel badges), `chat-ui4` (premium) | `social/inbox/*` |
| 20 | Newsletter, articles and link in bio wizards: step bar | `stepper3` | https://shadcnuikit.com/components/stepper | 4-segment bar with step label | Harvest `Stepper` as is | `stepper.tsx`, `EditorShell`, `editor-step-bar.tsx` |
| 21 | Link in bio: profile step | `form-layout14` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/form-layouts | Photo, name, bio counter, cover | `profile-block15` (premium, live preview) | `bio-profile-step.tsx` |
| 22 | Link in bio: Add content sheet | none new: `sheet6` (approved) | https://shadcnuikit.com/components/sheet | Two-column block grid | `dashboard-modal23` (premium) | `Sheet` |
| 23 | Link in bio: tab and block reorder | `list-block26` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/list | Drag handles, hide, delete | `sortable14` | `bio-tabs-editor.tsx`, `bio-block-row.tsx` |
| 24 | Link in bio: QR block | `qr-code1` | https://shadcnuikit.com/components/qr-code | Share & QR block | Harvest `qr-image.tsx` | `qr-image.tsx` |

### M4 People

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 25 | Contacts list | `list-block28` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Search + tag chips + rows on phones | `list-block16` (premium) | `list-page.tsx`, `filter-builder.tsx`, `view-menu.tsx` |
| 26 | Contact header | `profile-block2` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/profile | Centred avatar, name, role, actions | `profile-block11` (approved) | `record-layout.tsx`, `contact-actions.tsx` |
| 27 | Contact fields | `list-block4` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/list | Label-left value-right rows | `form-layout15` (approved) | `contact-fields.tsx`, `inline-field.tsx` |
| 28 | New contact | `dashboard-modal19` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs | Stacked fields page with Save | `form-layout15` (approved) | `contact-form.tsx` |
| 29 | Pipelines | `kanban-board3` (approved) | https://shadcnuikit.com/blocks/application-ui/kanban-board | Snap columns on phones | `list-block22` | `crm/deals/*` |
| 30 | Reports | `chart69`, `stat-card7` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/charts | Report charts | `kpi-card1` | `crm/reports/*` |
| 31 | Forms builder: question cards and add-field sheet | none new: `sheet6` (approved) | https://shadcnuikit.com/components/sheet | Add-field sheet with all 19 types | `dashboard-modal23` (premium, quiz builder) | `build-canvas.tsx`, `add-question-menu.tsx`, `question-list-editor.tsx` |
| 32 | Connect QR | `qr-code1` | https://shadcnuikit.com/components/qr-code | Link QR | Harvest `qr-image.tsx` | `qr-image.tsx`, `download-menu.tsx` |
| 33 | Connect responses | `tables12` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/tables | Responses list (rows on phones) | `list-block15` | `data-table.tsx` |
| 34 | Follow-up case | `todo-app6` (premium) | https://shadcnuikit.com/blocks/application-ui/todo-app | Case sheet with status steps and timeline | `timeline-block7` | `follow-up-queue.tsx`, `follow-up-timeline.tsx` |
| 35 | Donations feed (when the ledger exists) | `list-block7` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Gifts grouped by day | `tables22` (approved) | – |
| 36 | Ways to give | `payment-methods1` (approved) | https://shadcnuikit.com/examples/cards/payment-methods | Method toggles | `list-block8` | `ways-to-give-manager.tsx` |

### M3 Home

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 37 | Figures | `kpi-card1` (premium; M0 row 10) | https://shadcnuikit.com/blocks/dashboard-ui/kpi-cards | Contacts and Giving pair | `stat-card12` (approved) | `StatCard` |
| 38 | Community shortcuts | `avatar5` | https://shadcnuikit.com/components/avatar | Rounded-square tiles with label | own tile | `user-avatar.tsx` |
| 39 | Notifications | `dashboard-dropdown2` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/dropdown-components | Notification rows with unread dots and "mark all read" | `timeline-block13` (premium) | `notification-bell.tsx` |
| 40 | Getting started | `list-block30` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Today's focus and first steps | `welcome-card1` | `EmptyState` |

### M8 Store

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 41 | Products list | `product-list1` (approved) | https://shadcnuikit.com/blocks/ecommerce/product-list | Product rows with tile and status | `list-block29` (approved) | `catalog-list.tsx` |
| 42 | Product wizard | `form-layout21` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/form-layouts | Four-step listing wizard pattern | `form-layout13` (premium) | `catalog-editor.tsx`, `wizard-layout.tsx` |
| 43 | Curriculum | `list-block26` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/list | Lesson rows with drag handles | `sortable14` | `lesson-list-editor.tsx` |
| 44 | Sales figures | `kpi-card14` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/kpi-cards | Revenue and orders (after the provider) | `stat-card12` (approved) | – |
| 45 | Orders | `tables22` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/tables | Orders list (after the provider) | `list-block4` (approved, order detail) | `data-table.tsx` |
| 46 | Customers | `list-block16` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Buyer rows | `profile-block7` | – |
| 47 | Coupons | `form-layout12` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/form-layouts | Coupon form | `form-layout8` (approved) | `FormSection` |

### M5 Office (scope exception; listed for completeness)

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 48 | Mail | `mail-app4` (premium) | https://shadcnuikit.com/blocks/application-ui/mail-app | List → reader on phones | `chat-ui4` | `office/mail/*` |
| 49 | Calendar | `event-calendar4` (premium) | https://shadcnuikit.com/blocks/application-ui/event-calendar | Day list and month | `event-calendar1` | `office/calendar/*`, `month-calendar.tsx` |
| 50 | Tasks | `todo-app1` (tier to confirm: the todo-app category has 1 free item) | https://shadcnuikit.com/blocks/application-ui/todo-app | Checkbox task rows | `list-block28` | `crm/tasks/*` |
| 51 | Documents | `list-block13` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/list | Document rows | `empty-state3` | `/docs` list (`src/lib/docs-list.ts`) |

### M6 Ministry

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 52 | Volunteers | `list-block20` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Members grouped by team | `list-block16` | – (server `volunteer-roster.ts`) |
| 53 | Ministry profile | `form-layout14` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/form-layouts | Ministry page editor | `profile-block15` | `ministry-settings-form.tsx` |
| 54 | Events | `event-calendar4` (premium, as row 49) | https://shadcnuikit.com/blocks/application-ui/event-calendar | Upcoming and past events | `event-calendar1` | `events-board.tsx`, `event-card.tsx` |

### M10–M13 Personal

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 55 | Home: continue learning | `welcome-card1` | https://shadcnuikit.com/examples/cards/welcome | Greeting and continue card | `list-block30` | `progress-summary.tsx` |
| 56 | Discover cards | `product-cards8` (approved) | https://shadcnuikit.com/blocks/ecommerce/product-cards | Course and product cards | `product-cards5` (approved) | `listing-card.tsx`, `discover-card.tsx` |
| 57 | Product page | `product-details1` (approved) | https://shadcnuikit.com/blocks/ecommerce/product-details | Phone product page | `customer-reviews5` (approved, reviews) | `catalog-public-page.tsx` |
| 58 | Lesson video | `video-player3` | https://shadcnuikit.com/components/video-player | Player controls | Harvest `lesson-video.tsx` as is | `lesson-video.tsx` |
| 59 | Community chat and DMs | `chat-ui1` (premium; M0 row 16) | https://shadcnuikit.com/blocks/application-ui/chat-ui | Phone messenger | `chat-ui10` | `communities/chat/*` |
| 60 | Members | `list-block16` (premium; M0 row 17) | https://shadcnuikit.com/blocks/dashboard-ui/list | Members with presence | `list-block20` | `member-list.tsx` |
| 61 | Checkout (after the provider) | `checkout1` (premium) | https://shadcnuikit.com/blocks/ecommerce/checkout-page | One step per screen | `form-layout6` | `enrol-button.tsx` |

### M15 Appearance

No kit item: themes are colour tokens (section 6). The miniature previews are Harvest-written from the prototype's `appearance.css`. Alternative if the founder prefers a kit control for Day/Night/System: `theme-switcher3` (https://shadcnuikit.com/examples/switch/theme-switcher).

### M19–M22

| # | Screen / area | Kit item | Preview | What it is used for | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- | --- |
| 62 | M19 Edit Home | `onboarding-screen6` (premium; M0 row 9) | https://shadcnuikit.com/blocks/dashboard-ui/onboarding-screens | Choose and reorder Home blocks | `sortable14` | Home blocks |
| 63 | M20 Message actions | `dashboard-dropdown9` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/dropdown-components | Reply, pin, save, mark unread on a message | `context-menu1` | community chat message menu |
| 64 | M20 Report | `dashboard-modal14` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs | Report dialog | – | `report-dialog.tsx` |
| 65 | M21 Settings list | `list-block2` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list | Grouped settings rows with chevrons | `profile-block11` (approved) | `settings` sections |
| 66 | M21 Notification switches | `list-block3` (approved) | https://shadcnuikit.com/blocks/dashboard-ui/list | Per-area switches | `switch-card1` (approved) | `notification-settings-sheet.tsx` |
| 67 | M22 Seller checklist | `onboarding-screen8` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/onboarding-screens | Checklist with progress | `list-block30` (premium) | `EmptyState` |

M0 rows 7 (`dashboard-modal16`, search) and 8 (`dashboard-dropdown1`, profile menu) are already approved and are reused for search and the profile sheet.

---

### Founder approval, 3 Dec 2026

The founder approved these kit items by form on 3 Dec 2026, with no swaps:

- **M3 Home:** `kpi-card1`, `avatar5`, `dashboard-dropdown2`, `list-block30` (rows 37 to 40).
- **M4 People and M8 Store:** `dashboard-modal19`, `qr-code1`, `todo-app6`, `list-block7`, `form-layout21`, `kpi-card14`, `list-block16`, `form-layout12` (rows 28, 32, 34, 35, 42, 44, 46, 47).
- **M7 Publish:** `indicator1`, `prompt-input2`, `repeater5`, `dropdown-menu3`, `attachment4`, `date-picker-example1`, `time-picker9`, `stepper3` (rows 2, 4 to 7, 10, 12, 20).
- **Communities and settings:** `list-block16`, `onboarding-screen6`, `dashboard-dropdown9`, `list-block2`, `onboarding-screen8` (rows 60, 62, 63, 65, 67).

Rows marked "approved" above were already approved. Row 25 (`list-block28`) is not needed, because the phone contacts list in PR 401 is built from approved parts. Row 14 (`event-calendar4`) is no longer used on phones (PR 400). Every builder still records each item it uses in `src/lib/ui-provenance.ts` and `docs/ui-sources.md`.

## 4. Recommended build order (reviewable PRs)

Launch scope first. Sizes: S ≈ under 400 changed lines, M ≈ 400–1,000, L ≈ over 1,000 (split if it grows). Every UI PR follows the kit gate (rows above), records provenance, and carries phone and desktop screenshots in light and dark.

**Phase 0 (no kit gate: tokens and shell work)**

1. **Merge PR 375** (M1 phone menu). Dependency for everything below.
2. **Themes from Harvest Mobile** (section 6): the 12 themes plus Original as token sets, Day/Night/System, contrast rules, the picker with miniature previews, the workspace-theme migration. M. Depends on nothing; can run beside 1.
3. **Section accents** (section 5): four accent tokens and their use on page pills, create menu and hold menu. S. Depends on 1 and 2.
4. **Create menu, full**: search field, groups, every kind that has a create page today, permission per tile. S. Depends on 1.
5. **Search and profile sheet** (M1 rows 7 and 8): search endpoint (server) + sheet. M. Depends on 1.

**Phase 1 (launch systems)**

6. **Composer on phones** (M7): chips with the own-text dot, per-platform tabs, Eden post settings page, anchored attachment menu, account sheet, schedule sheet, toolbar, status line; all desktop options kept. L, split into 6a (frame, chips, tabs, toolbar) and 6b (sheets and settings page). Depends on 1, 3.
7. **Queue, schedules and analytics on phones** (M7, M18): Publish home, queue, schedule picker, new schedule, scheduling settings, analytics. M. Depends on 6a.
8. **Inbox and Auto-DM on phones** (M7). M. Depends on 1.
9. **Thread editor** (M17): server (document model, capabilities, delivery through the integration layer) then UI; dictation. L, two PRs. Depends on 6.
10. **People on phones** (M4): contacts, contact detail, new contact, Organizations, pipelines, reports, imports. M. Depends on 1.
11. **Forms builder on phones** (M4): CRM forms, Connect response forms, newsletter sign-up, one shared frame. M. Depends on 10.
12. **Connect workspace lists** (M4): QR & Links and response forms across campaigns, responses list with the decrypt audit (server), Connect dashboard. M. Depends on 10.
13. **Communities on phones** (M13, M20): community bar, chat, forum, events, messages, members, menu. L, two PRs. Depends on 1. M20 personal invite-link API is covered in [acceptance](../acceptance/m20-invite-links.md). M20 private calendar subscription API is covered in [acceptance](../acceptance/m20-calendar-feed.md). M20 Support conversation and inbox API is covered in [acceptance](../acceptance/m20-support-thread.md).
14. **Products and course editor on phones** (M8): list, wizard, lesson editor, sales page, communities. M. Depends on 1.
15. **Home** (M3): workspace home route and aggregate (server), notifications feed (server). M. Depends on 1, 10.
16. **Personal phone menu and Home** (M2, M10): personal tabs, create sheet, personal home aggregate. M. Depends on 1.
17. **Discover, Library, events** (M11–M13 personal): discover, product page, learning list, lesson tabs (transcript and notes need server), cross-community events. M. Depends on 16.
18. **Campaigns and events on phones** (M6). M. Depends on 1.
19. **Fundraising and ways to give on phones** (M4 Giving, the built part). S.

**Phase 2 (after decisions or providers)**

20. Link in bio phone editor plus the Form, Video and Live now blocks (scope exception). M.
21. Newsletter and articles on phones (scope exception). M.
22. Giving ledger screens (dashboard, donations, pledges, donors, funds, giving page editor): after the donation provider decision. L.
23. Store dashboard, orders, customers, coupons, settings, analytics, checkout, seller checklist (M8, M22): after the commerce provider. L.
24. Ministry profile and volunteers screens (servers merged). M.
25. Office on phones (M5). M. Sheets module separately.
26. Edit Home (M19), settings (M21), AI tab (M9), Bible (M14, needs the founder's OK).
27. **M16 final phone check** across every screen, last.

---

## 5. Section accent colours (founder request, 3 Dec)

**What the prototype does.** Four accents give each page pill, create item and section a colour: `--hv-sage #a3c8b5`, `--hv-blue #a6c1d8`, `--hv-violet #c0afd6`, `--hv-sand #d5bd9d` (`base.html` line 14). Page pills cycle them in order with `--pill-color` (sage, blue, violet, sand; `base.html` line 278); the create menu cycles them over all kinds with `--create-icon-color` (`create-menu.css`, `integrate.js`). A fifth, rose `#d8a6ab`, is used for some covers. For other themes `appearance.js` derives them: sage from the theme primary, blue/violet/sand/rose from the theme's `chart-2..5`, each lifted to at least 5.5:1 against every painted surface, with a `-soft` fill (surface blended 9% (light) or 16% (dark) toward the colour).

Measured from the prototype's appearance code (Original theme):

| Token | Original Night | Original Day |
| --- | --- | --- |
| `--accent-sage` | `#a3c8b5` | `#375244` |
| `--accent-blue` | `#a9c3d9` | `#354f64` |
| `--accent-violet` | `#c9badc` | `#59446a` |
| `--accent-sand` | `#d5bd9d` | `#5f492c` |
| `--accent-rose` (covers only) | `#dfb5b9` | `#6b4149` |
| `--accent-sage-soft` | `#2c3a33` | `#edf1ef` |
| `--accent-blue-soft` | `#2b3544` | `#eff3f6` |
| `--accent-violet-soft` | `#383647` | `#f4f1f6` |
| `--accent-sand-soft` | `#433a31` | `#f5f2ee` |
| `--accent-rose-soft` | `#462e36` | `#f7f1f2` |

(Night blue and violet are the contrast-lifted values the prototype actually paints; the base.html seed values are `#a6c1d8` and `#c0afd6`.)

**Port.**

- Add `--accent-sage`, `--accent-blue`, `--accent-violet`, `--accent-sand`, `--accent-rose` and their `-soft` fills to every theme in `src/lib/theme-registry.ts`, light and dark, and to `PALETTE_EXTENSION_TEMPLATE` so the theme contract test requires them. Values for the 12 themes are computed by the same rule as `appearance.js` (primary → sage; `chart-2..5` → blue, violet, sand, rose; lift to 5.5:1; soft blend) at build time of the registry, and the computed hex values are written into the registry (no runtime colour maths, so the source guard stays happy).
- Map them in `globals.css` to Tailwind colours (`text-accent-sage`, `bg-accent-sage-soft`, …). Components use tokens only; no hex in components (the source guard forbids it).
- One helper, `sectionAccent(index)` in `src/lib/navigation.ts`, returns the token name for a position (sage, blue, violet, sand, repeating), so every consumer cycles the same way.
- **Used by**: section pill icons (tab sections, PR 375 `section-pills.tsx`), page pill icons (`page-pills.tsx`), create menu icons (`create-menu.tsx`, cycled over all kinds in menu order), hold menu icons (`tab-bar.tsx` menu rows), Home community tiles (soft fill + accent icon), product cover tiles and the empty-state icon tiles. Text stays in the normal text colour; only icons and soft fills take the accent.
- Relation to the existing accents: `--accent-primary` and `--accent-support-1..3` (#248, #253) stay for the campaign wizard and artwork. The four new names are the "section" set; the founder may prefer to alias them (question 6).

---

## 6. Themes from Harvest Mobile (founder request, 3 Dec)

**Founder direction:** the final themes are the prototype's: `src/harvest/appearance-palettes.js`, `appearance.js` and `docs/appearance-themes.md`. That is **Original** (the mobile palette, the default) plus 12 themes (Claude, Sage Garden, Amber Slate, Supabase, Indigo Mono, Amber Hearth, Darkmatter, Meridian Blue, Discord Linen, Honey Glow, Honey Glow Gold, Taranom Emerald Gold) and the modes **Day, Night, System**. They replace the earlier list in `docs/design/theme-candidates.md` for desktop and phone.

**harvest-v2 today:**

- `src/lib/theme-registry.ts` is the only palette source, with two themes: `harvest` (the Harvest palette with the Desert Sun gold accents from #248 and #253: `--accent-primary #94692b`, `--action-fill #d3a265`, art families) and `studio` (Studio Admin neutral). Each has light and dark token sets (about 80 tokens: shell, surface, text, border, sidebar, radius, chart-1..5, accent and art tokens).
- `src/lib/theme.ts`: user preference in `localStorage` (`harvest-brand-theme`, `harvest-color-mode`) over the workspace default; mode follows the system when unset; `contrastRatio` helper; bootstrap before paint.
- `/workspaces/[tenantId]/appearance` with `appearance-form.tsx` and `theme-controls.tsx`; theme names under `ThemeNames` in `messages/en.json`.
- Database: `workspaces.brand_theme` has a check constraint `in ('harvest', 'studio')` (`drizzle/0005_contact_shell.sql`).
- Tests: `tests/unit/theme-contract.test.ts` (every token present, chart 3:1, key pairs 4.5:1) and the source guard (no raw colours outside the registry).
- `docs/design/theme-candidates.md` lists the 12 plus Petrol & Ember (founder-chosen 25 Nov, not implemented) as future themes.

**Port spec ("Themes from Harvest Mobile", one PR, Phase 0, M; no kit gate because colours are tokens):**

1. **Registry.** Add 13 entries: `original` plus the 12 ids used by the prototype (`claude`, `sage-garden`, `amber-slate`, `supabase`, `indigo-mono`, `amber-hearth`, `darkmatter`, `meridian-blue`, `discord-linen`, `honey-glow`, `honey-glow-gold`, `taranom-emerald-gold`). Each gets light and dark sets that fill every existing registry token (shell, surfaces, text, borders, sidebar, chart, action, accent and art tokens) plus the section accents (section 5). A small generator script, kept in `scripts/`, reads the source values (copied from `appearance-palettes.js`, with its source URLs) and applies the prototype's rules from `appearance.js`: body text at least 7:1 and supporting text at least 6:1 on every painted surface; coloured icon and link ink at least 5.5:1; the primary fill keeps a paired foreground at 4.5:1; selected fills at least 1.5:1 against their track, tinted toward the theme primary; outer control edges 1.5:1; success, warning and danger keep their meaning in every theme. Its output is the static registry file (no runtime colour maths).
2. **Original** is the default for new workspaces and users (`resolveBrandTheme` fallback). Its Night set is the prototype's exact dark palette (`#16181b` page, `#222427` card, `#292b2f` raised, `#373a3e` selected, `#32353a` border, `#f0f0f2` text, `#a2a4aa` muted, primary action `#eeefed` on `#24272a`); Day uses the prototype's light set (`#f6f7f7`, `#ffffff`, primary `#4c725e`).
3. **Modes.** Day, Night, System as three explicit choices (today "unset" means system; store `system` explicitly so the picker shows it). Labels Day/Night/System in the UI; code keeps `light`/`dark`.
4. **Picker** (Appearance page, desktop and phone): the prototype's design: mode row of three miniature tiles (light, dark, diagonal split); a theme search field; a two-column grid of miniature windows (page colour, card, two text lines, primary chip) with the selected outline and a check; "Original" to restore. Changes apply at once and save automatically. Keyboard and screen reader labels as the existing controls.
5. **Workspace default.** Additive migration widening `workspace_brand_theme` to the new ids (next free number at build time; 0052 is only the current candidate). Existing `harvest` and `studio` values stay valid (question 5).
6. **Provenance.** Add the 12 sources to `docs/ui-sources.md` with the retrieval note from the prototype's `docs/appearance-themes.md` (color tokens only; Discord Linen's broken ring value normalised to `#999999`; Amber Hearth and Darkmatter have identical colours). Update `docs/design/theme-candidates.md` to say these 12 are implemented and final.
7. **Tests.** Extend the theme contract test to all 13 × 2 sets, the contrast targets above, and the section accents; browser screenshots of one CRM list, the composer, a community and the public landing in each theme (both modes) for review; axe on the main screens.

**Conflicts for the founder** are questions 4–6 in section 7.

---

## 7. Open decisions for the founder

1. **Composer, where Eden and the prototype differ**: post settings as a full page (Eden 11) rather than a sheet, and the attachment picker as a small anchored menu (Eden 13) rather than a sheet. This plan follows Eden. Agreed?
2. **Threads and dictation**: thread posts need server work (M17). Ship the phone composer first without threads, then threads in their own PRs?
3. **New packages**: allow `@ui-sdk/core` and `@ui-sdk/react` (repeater, time picker, sortable, stepper, QR code, video player, one form layout), and `ai`, `motion`, `nanoid` (prompt input, for the dictation button)? If not, the Harvest alternatives are used.
4. **Harvest gold and Studio**: keep "Harvest" (Desert Sun gold, #248 and #253) and "Studio" as extra selectable themes next to the 13, or retire them and move saved choices to Original?
5. **Petrol & Ember**: it is not in the prototype. Keep it as a future 14th theme, or drop it?
6. **Accents**: use the four section accents only for icons and soft fills (this plan), or also replace the campaign wizard's `--accent-support-1..3` with sage, blue and violet so the app has one accent set?
7. **Create menu kinds without a page** (donation, pledge, fund, coupon, coaching, membership, workshop, volunteer, livestream, spreadsheet): hide them until built, or show them disabled with "Coming soon"?
8. **Link in bio**: add the Form, Video and Live now blocks from the prototype (Form embeds a CRM form; Live now needs livestream)?
9. **Giving and Store**: build the dashboards now with only what exists (fundraising and catalog counts), or wait for the providers?
10. **Bible** (M14): add it as an exception to the six launch systems, and which translation?
11. **Edit Home** (M19): adopt Eden's "Edit Home" (choose and reorder blocks) on the prototype's Home?
12. **Product kinds**: add coaching, membership and workshop as catalog kinds now (they appear in the prototype's type list), or keep course and download only for launch?

## 8. Founder decisions (3 Dec 2026)

- **M7 kit list approved in full** (rows 1 to 24 in section 3, M7 Publish), 3 Dec 2026. The approval date and items go into `src/lib/ui-provenance.ts` as each one is built.
- **New packages allowed:** `@ui-sdk/core`, `@ui-sdk/react` (repeater, time picker, sortable, stepper, QR code, video player) and `ai`, `motion`, `nanoid` (dictation mic only).
- **Question 1, composer:** follow Eden where it differs from the prototype: post settings as a full page (Eden 11), the attachment picker as a small anchored menu (Eden 13).
- **Question 2, threads:** ship the phone composer first without threads; threads (M17) follow in their own PRs after the server work.
- **Questions 4 and 5, themes:** drop Harvest gold, Studio and Petrol & Ember. The 12 harvest-mobile themes plus Original (the default) are the full list; saved choices of a dropped theme move to Original.
- **Question 7, create menu:** hide kinds that have no create path until they are built.
- Still open: questions 3 (answered above as allowed), 6, 8, 9, 10, 11 and 12, and the kit lists for M4, M3, M8, M5, M6, M10–M13, M15 and M19–M22.
- **Build rule (founder, 3 Dec, mandatory for every builder):** never build any screen, block or component from scratch. Use the paid UI kit's real code (registry `files[].content`) or the already-installed kit-derived Harvest components, after the item is approved. Follow the harvest-mobile prototype with high fidelity. The prototype covers both the ministry app and the free personal app (`personal-account`, `personal-learning`, `personal-bible`, `personal-connect`, and `docs/personal-experience.md`). A piece with no approved kit source is listed for the founder, not hand-built.
- **Founder answers, 3 Dec (second form):**
  - **Question 8, link in bio:** yes, add the Form, Video and Live now blocks on both phone and desktop. Live now waits for livestream to exist.
  - **Question 9, Giving and Store dashboards:** build them now with everything free. Giving works like fundraising: the ministry records and confirms pledges and gifts, and no money moves until a payment provider is chosen.
  - **Question 10, Bible:** undecided. The founder wants to know which translations are free (public domain) first, so M14 stays parked.
  - **Question 11, Edit Home:** yes, following the Eden references the founder sent on 3 Dec. Those are kept locally as /home/user/mobile-audit/eden-edit-home/, not in the repo. The design:
    - an "Edit Home" sheet listing every Home block with its icon, title, one-line description, an on/off switch and a drag handle;
    - "Drag to reorder" and "Reset to default";
    - opened from the profile menu (Name and picture, Edit Home, Settings) and from an "Edit Home" link at the bottom of Home.
  - **Question 12, product kinds:** yes, add coaching, membership and workshop as catalog kinds (free for now).
  - **Question 6, accents:** yes: the campaign wizard's three support colours switch to the section accents, so the app has one accent set (in the themes PR).
- **Bible translations research (3 Dec, for question 10):**
  - Free to use commercially, with no licence fee:
    - Berean Standard Bible: dedicated to the public domain on 30 Apr 2023. Attribution is requested; changed texts may not use the Berean name.
    - World English Bible: public domain; the name is trademarked, so an altered text can't be called WEB.
    - King James Version: public domain.
  - Romanian Cornilescu 1924: public domain in the US (published 1924). The British and Foreign Bible Society, through the Interconfessional Bible Society of Romania, claims copyright, and an EU life-plus-70 term would run to 2045, so permission is needed for use in Romania. The 2010/2014 revision is copyrighted.
  - Modern translations (NIV, ESV, NKJV and so on) need paid licences.
  - API.Bible's free plan and Crossway's free ESV API are non-commercial only, so they don't fit a paid product.
  - Recommendation: launch M14 with BSB, WEB and KJV stored in Harvest (no API costs, works offline). Add Romanian only with written permission or a paid licence.
- **Question 10, decided 3 Dec:** build the Bible (M14) with the Berean Standard Bible, the World English Bible and the King James Version only, stored in Harvest. No Romanian or licensed translations for now. M14 still needs its kit list approved before it is built.


## 9. Founder decisions (4 Dec 2026), phone gaps

- **Phone list pages:** no empty band at the top. The count line, the "…" menu and the round add button sit on one row; the title is not drawn (see deviation 1 at the top: the pills name the section and the page).
- **Phone list header order (5 Dec 2026, replaces the row above):** on every phone list, top to bottom: the search box with the round + and "…" buttons on its row, the filter chips, then the count line. No title, no helper text, 44px targets. A screen without a search keeps the rest of the order (Pipelines: its pipeline picker sits where the search would). Built once as `PhoneListHead` (`src/components/phone-nav/phone-list-head.tsx`); applied to People, Organizations, Tasks, Pipelines, Products and Courses, then the ledger, Gifts and Volunteers, and (phone batch 1, 10 Dec 2026) Fundraising, Recurring gifts, Ways to give, Communities, Docs, Files, Mail and Auto-DM. Social Publish and the social inbox keep their founder-reviewed prototype layouts.
- **People rows:** the subtitle is "role · organization" (the person's first tag and primary organization); consent stays on the person page. Each row has a star; stars are per member (migration 0194, `crm_contact_stars`).
- **People chips:** All, the ministry's two most used tags, Starred. Harvest has no built-in tags: a tag is an option of a select or multi-select person field. The consent filters stay in the filter popover; saved views move to the More menu on phones.
- **Home always shows its sections** (Your communities, Ministry analytics, Notifications, Today's focus) with a short empty line when there is no data; a section is hidden only without permission. The same rule applies to every phone section changed later.
- **Demo ministry** for screenshots: `npm run demo:seed` (docs/setup/demo-ministry.md), local test databases only.

## 10. Phone batch 1 (founder approval, 10 Dec 2026)

- **Phone header bell:** on pages with the section pills, a round bell (44px target, 18px icon, indicator1 dot when something is unread) sits between the pills and the search; it opens the member's notifications full screen (All and Unread pills, Mark all as read, the reminder switches in its settings menu). Only task and recurring-gift notices exist; the ministry-wide feed is still server work.
- **M4c Giving on phones:** Fundraising cards (list-block22) under the list header, the fundraiser detail full screen with a More menu, Ways to give and Recurring gifts under the list header. See `docs/ui-sources.md` "Phone batch 1".
