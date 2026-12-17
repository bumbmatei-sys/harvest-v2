# Harvest V2 — Unified Desktop Ministry Workspace

**Status:** Founder-endorsed direction; design PRD for review, not production implementation authorization.  
**Scope:** Authenticated ministry workspace on desktop / large-screen PWA (tablet and mobile retain responsive behavior; phone changes governed by companion PRD).  
**Date:** 15 December 2026  
**Companion:** [Mobile unified workspace PR #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586).  
**North star:** As simple as WhatsApp to navigate, as flexible as Notion to organize, and as powerful as ClickUp to operate, without feeling like three applications. Desktop adds the clarity of Linear, communication ergonomics of Slack and keyboard-first access of Raycast. These are interaction references, not licenses to copy UI or replace the approved design system.

## 1. Context and objective

Mobile staging feedback identified excessive compartmentalization. The same issue exists on desktop: operations, public and assistant modes organize work by tools rather than the user's objective. The user must change modes and sections to manage one outreach. Unify the information architecture on both devices, not merely the labels. Desktop should be more productive, not more complicated.

Current foundations inspected: [AppShell](../../src/components/app-shell.tsx), [navigation registry](../../src/lib/navigation.ts), [design system](../design-system.md), [Studio Admin adoption](../plans/studio-admin-adoption.md), [Campaign rework #571](https://github.com/bumbmatei-sys/harvest-v2/pull/571). AppShell already includes a floating collapsible sidebar, section groups with dot-and-line pages, mode navigation, role-filtered create menu, editor/contextual sidebar infrastructure, and a shared registry. Preserve and evolve these. Audit current staging feature flags and actual routes before implementation; code registry includes planned as well as shipped features.

### Scope and non-goals
- This PRD changes desktop ministry UX, not the mobile implementation or personal/free app. Mobile #586 and desktop are coordinated design tracks, not independent domain implementations.
- Keep Studio Admin/shadcn shared components, existing floating sidebar, Original default and optional themes, appearance, workspace/profile switching, existing editors and permission-aware navigation. Mockups are layout/interaction references, not palette or pixel approvals.
- Do not implement new parallel CRM, campaigns, finance, messaging or task engines. No live integrations, deploy, migration or production route change in this design PR.
- Do not force browser-like complexity on casual users. Advanced productivity features are optional, progressively disclosed and subject to separate acceptance.
- Preserve all current authorized features, settings, Discover, personal library and workspace switching. No feature or route removed before its replacement and compatibility path are approved and tested.
- All specific defaults, density, panel sizing, shortcuts and advanced feature details below are proposed design decisions.

## 2. DESK-01 — Shared information architecture and floating sidebar

Use five primary destinations from mobile #586. Desktop renders them in the existing floating sidebar, not a bottom bar. Remove the need to manually switch among Operations, Public and Assistant when in a ministry. Retain mode compatibility internally until routes/permissions are safely remapped. Top-level area click opens a real working surface (or last permitted subsection), not a launcher grid.

| Destination | Subsections (desktop) | First visit / purpose |
|---|---|---|
| Home | Today, My tasks, Calendar, Activity | Today: action-first command center |
| Connect | People, Projects, Communities, Connections | People: searchable person/organization directory |
| Inbox | All messages, Email, Social, Team, Communities | All messages: communication queue |
| Publish | Content, Calendar, Pages, Analytics | Content: real editorial records |
| Manage | Finance, Products, Files, Automations, Reports | Finance: financial workspace, subject to permission fallback |

- Sidebar header: Harvest identity, collapse, workspace switch; prominent existing Create button uses shared role-filtered action registry. Global search, notifications, AI, account/settings in shell/header as appropriate.
- Use current section icon and indented dot/line page styling where compatible. A single level of sublinks; don't render every feature or record as an independent module.
- Expand/collapse groups; remember choices, selected subsection, list filters/view/scroll per workspace and user. A click on a destination never unexpectedly discards unsaved work. Collapsed icon rail retains tooltips and accessible menu.
- Favorites beneath main sections: pin projects, communities, documents and saved views; reorder/remove; only current tenant and authorized records. Discover remains a clearly labeled shortcut; personal/free and workspace switching remain available; settings via profile. Do not lose existing pinned Home/Discover/Communities capabilities; map Communities into Connect and permit pin.
- Existing routes, bookmarks, breadcrumbs, feature flags, i18n labels, permissions, keyboard/focus, native back/forward and redirects continue. If default view unavailable, choose first allowed view or a useful no-access state; never show an unauthorized link. Planned routes are not treated as live.
- Maintain floating sidebar, collapse/expand, and context-owned editor sidebars; review the current Inbox sidebar replacement and return behavior to keep one coherent shell. Avoid competing navigation bars. Desktop nav may expose My Tasks and Reports directly while mobile uses contextual access; labels and canonical entities remain shared.

### Legacy coverage map (validate against live staging inventory)
Operations: Office Mail → Inbox Email; Calendar → Home Calendar; tasks → Home My tasks / Connect Projects; docs/sheets/files → Manage Files and attachments; browser (if available) → global/tool or contextual entry. CRM people/companies/pipelines → Connect People with views; reports → contextual analytics/Manage Reports; forms/import → Connections/People actions. Ministry campaigns → Projects templates; volunteers/rota → People/Project Team and Calendar; events → Calendar/event view and community/project; ministry page → Publish Pages; livestream → event/community and publishing context. Connect links/responses/forms/follow-up/referrals → Connections with restricted case workflows. Giving → Manage Finance; donors → People segment; giving pages → Pages; receipt settings/import/ways to give remain contextual.
Public: social planner/publish → Publish Content/Calendar; social inbox → Inbox Social; auto-DM and newsletter automation → Manage Automations; ads/discover remain reachable via contextual publishing tools and Discover shortcut. Newsletter campaigns → Content type Newsletter (not ministry projects); audience → People consented segments; forms → Connections; sender → contextual settings; analytics → Publish Analytics. Website/blog/link in bio → Publish Pages/Content. Community admin → Connect Communities; commerce/catalog/products/courses/booking/coupons/orders → Manage Products and Finance; customers → People; entitlement-aware personal library remains accessible. Assistant chat → global AI panel/full conversation. Settings, permissions and integrations → profile/settings.
Every shipped route in navigation.ts must be inventoried with legacy URL, new canonical destination, role/feature constraints and regression test. The map is a proposal, not proof all these routes are currently shipped.

## 3. DESK-02 — Actual working surfaces, not more dashboards

Home: action feed (follow-up, tasks, approvals, messages), schedule, recent work, favorites and role-specific customizable multi-column widgets. Analytics second. My Tasks is the shared task list with saved filters, due/owner/status and project context. Calendar merges permitted events, deadlines, content, volunteer shifts and bookings with agenda/week/month filters. Activity links to underlying records.

Connect People: canonical tenant person + separate organization records, relationship segments (partner/donor/customer/volunteer/student/subscriber/member), verified association and merge, consent/source and restricted case/financial data. Actual list/table, search, columns, saved views, pipelines, import/export. Projects: list/table/board, status/owner/type/dates/progress, one Draft view, template create. Communities: list and actual channels/forum/events/admin. Connections: forms, QR/short links, responses, follow-up, referrals; distinct privacy controls. Reuse shared engines in #586.

Inbox: desktop master/detail with conversation list, channel/assignment/unread filters, thread, channel-specific composer and contextual relationship panel. All/Email/Social/Team/Communities. Do not conflate forums with direct messages; only permitted messages surfaced. Quick create/contact association/task/follow-up/project/invitation/meeting/AI draft. Keep transport-specific constraints and permissions.

Publish: content list/table (draft/review/scheduled/published), channel/type/project filters, editorial calendar, pages/blog/link in bio/giving and project pages, performance. One content initiative with channel-specific renditions, editor, approval, schedule and provider state. Audience uses consent-aware CRM segments, form builder shared; channel-specific ads/sender settings accessible.

Manage: finance default with reconciled balance, income/expenses, actual transactions, pledges/fundraisers/funds/budgets/payouts/reports and accounting distinctions; Products with typed course/resource/membership/coaching/workshop/free product and access/entitlement; Files with original references and existing editors; Automations with common visual engine, test/draft/publish/run history; Reports with shared definitions. No claim that all providers or financial functions are available yet.

## 4. DESK-03 — Shared split-view record inspector

Desktop list row opens optional right inspector while preserving list filters, selection, scroll and view. Same underlying detail contract as mobile full-screen. Full-page expansion available for editing, complex records and deep linking. Use shared contextual/sidebar/drawer primitives, not per-module implementations. Proposed width 360–440px, resizable when enough space, collapses to overlay or full detail at narrow desktop/tablet sizes; never crush main table. Header includes record title/status, close, open full page, actions. Esc closes current transient layer; focus returns to originating row; keyboard row navigation and focus visible. URL/record identifier restore deep links and browser history without duplicating state. Concurrent edits use existing versioning and unsaved guards.

Representative consumers: People contact (identity/roles, timeline, permitted giving, tasks and messages); task (status, owner, dates, subtasks, comments, attachments); content (status, channel, approvals, analytics); event, transaction, course and file. Inspector read/write permissions same as full detail, no unauthorized prefetch. Sensitive follow-up/case data never exposed just because a generic inspector is open. Analytics scoped to record and allowed fields. Keep editor-owned sidebar, inbox thread and AI from competing for space: one optional right panel by default; switch modes, expand or close.

## 5. DESK-04 — Projects as flexible workspaces

Same Project identity/template and domain services as mobile. Campaigns become a specialized project type; blank, crusade, mission trip, fundraising, conference, local outreach, church operations, content planning, discipleship presets. Preserve campaign-specific setup, lifecycle and follow-up access. #571 already plans shared Tasks, Volunteers and ledger. Coordinate project/campaign cardinality, old route redirects and migration with #586 and #571; never create a second task system.

Project full page: shared header/cover/title/status/favorite, configurable tabs Overview, Tasks, Team, Events, Budget, People/Connections, Content, Files. Optional tools depend on template, user choices and permissions. Overview shows progress, setup, milestones, schedule and about. Tasks uses shared records in list, board, table, calendar; desktop additionally supports timeline when ready. Team uses shared volunteers/assignments/rota; Events shared records; Budget planned lines + filtered ledger + fundraiser; People shared forms/QR/response and restricted case queue; Content shared editorial records; Files shared storage references. A simple project starts with Overview/Tasks/Team. Advanced options added explicitly.

Desktop advanced productivity (phase later, separate review): subtasks and dependencies, milestone subtype, custom fields, grouping/sorting/saved views, drag-and-drop with keyboard equivalent, bulk edit, recurring tasks, timelines, workload capacity and nested projects. These must extend existing task/project services, preserve domain invariants and permission constraints. Define dependency cycles, recurrence timezone, custom field validation, hierarchy depth, deletion/archiving, bulk failure reporting and workload semantics before build. Do not turn every project into a complex PM app. Board drag-and-drop is a view operation, not duplicate storage.

## 6. DESK-05 — Universal command palette

Global Ctrl+K / Cmd+K, visible search button and accessible keyboard navigation. Search authorized people, projects, tasks, communities, files, conversations, content/pages, events, navigation and actions. Group results (recent/favorites, records, actions, navigation); type-to-filter, arrows, Enter, Esc, focus restoration; show loading, empty, error; debounce/abort; avoid prefetching restricted records. Current workspace context and current project influence ranking; explicit cross-workspace search only if supported and authorized. Use shared search index and create/action registry, existing shadcn Command/Dialog or equivalent approved component. Never execute destructive, financial, publishing or invitation actions without required confirmation. Shortcuts don't interfere with text inputs/editors or assistive technology; configurable where possible.

## 7. DESK-06 — Contextual AI as right panel

AI available from global header and command palette; optional right sidebar beside actual work, rather than a separate required Assistant mode. Show current context (project/contact/document/conversation) and allow explicit context change/clear. Ask about current project, summarize delays or relationship history, draft tasks/team updates/replies, repurpose content, explain trends, generate course outline or document draft. Full-screen chat still reachable. Reuse existing assistant, conversation history, permissions and shared actions. Show referenced records/source context, distinguish suggestions from changes, confirm consequential writes/sends, handle failures, no unauthorized or cross-tenant context. User controls context retention; do not silently transmit restricted counseling, financial or religious response data. Coordinate with record inspector: one right panel by default, close/expand/switch. Mobile uses sheet/full-screen; same service contract.

## 8. DESK-07 — Desktop productivity without a separate product

| Capability | Mobile #586 | Desktop proposal |
|---|---|---|
| Navigation | Five bottom tabs + contextual top sections | Floating sidebar with same five areas, favorites and sublinks |
| Detail | Full-screen | Inspector or full-screen |
| Tasks | Touch-friendly views | Dense tables, boards, timelines, keyboard/bulk actions |
| Search | Global search screen | Command palette |
| AI | Sheet/full-screen | Contextual right panel or full chat |
| Dashboard | Stacked widgets | Configurable multi-column widgets |
| Editing | Focused editor | Shared editor with contextual panels |
| Selection | Long press/context actions | Checkbox multi-select, shift range where appropriate, keyboard |
| Favorites | Home shortcuts | Persistent sidebar shortcuts |
| Multitasking | One focused screen | Split views, optional record tabs |

- Optional record tabs (later): open project, contact and document concurrently; close/reorder, preserve scroll and filters, pin, navigate with keyboard. Default off or progressive; cap number/memory; no background subscriptions/fetches without need; preserve unsaved changes; no cross-tenant tabs; restore only allowed records. Browser history and URLs remain canonical. Tabs not a required new navigation layer.
- Shared list/table controls: selectable density, column visibility/order where justified, saved filters, bulk select, clear selected count, confirmation for consequential bulk actions; report partial failures; keyboard accessibility.
- Universal interactions shared with mobile: contextual creation, convert/link existing records, one form/link builder, same task/board views, automation engine, role presets, workspace/project templates, shared editors and save behavior, global/contextual/record analytics. Desktop adds real estate and shortcuts, not duplicate feature definitions.
- Role dashboards should use consistent widgets/metric definitions and allow layout customization. No permission expansion via customization. Charts load only when visible or requested.

## 9. DESK-08 — One responsive architecture

Desktop and mobile are presentations of one navigation/route registry, capability metadata, record model, shared typed services and domain permissions. Build canonical area/section configuration and adapters for sidebar vs bottom tabs; avoid two independent hardcoded menus. Reuse AppShell, SectionGroup, shared create menu, ContextualSidebar/EditingSidebar, resource-list/detail, view selector, EditorShell, forms, dashboard, wizard and semantic theme tokens. Add abstractions only with real consumers; follow design-system and AGENTS. Preserve current approved visual language. Existing desktop and mobile flags may be independent rollout controls, not permanent separate products. Do not duplicate backend migrations in both PR tracks; one owner per schema change and shared acceptance suite.

Cross-device example: create Tanzania project on laptop, update tasks on phone, collect consented registrations offline when supported, sync idempotently, view same project/people/metrics on laptop. Shared identifiers, optimistic versioning, audit, tenant isolation, consent and conflict resolution. Same reporting definitions and permissions. Device-specific layout preferences may be local; saved views and records synchronize according to ownership/permissions.

Performance: persistent shell, route intent prefetch where permitted, lazy-load inspector/AI/editor/chart modules, bounded caches and virtualization for long lists, avoid mounting inactive panels/tabs and duplicated reads. Optimistic reversible updates, skeleton on cold load, no whole-app spinner on warm navigation, safe reduced motion. Measure p95 warm interaction feedback target <100ms and INP p75 ≤200ms as proposed budgets, not observed values. Benchmark current desktop first; measure CPU/memory with tabs and inspectors. Offline and privacy constraints from mobile #586 apply to same shared services; no sensitive background cache or hidden live sends.

## 10. Delivery sequence
1. Coordinate mobile #586 and desktop decisions; inventory current routes, flags, roles, shell patterns and all affected open PRs; confirm common IA and defaults. Review existing approved kit blocks, local preview, desktop and responsive screenshots.
2. Build shared navigation registry adapter and feature-flagged desktop presentation; aliases/fallbacks, favorites, preserve existing layout. Keep desktop personal/free untouched. Mobile implementation is separate.
3. Coordinate shared project/person/task migrations with #571/#586; integrate desktop working surfaces; no duplicate schema. Rollback and dual-read comparison as appropriate.
4. Introduce reusable split inspector with People and Tasks as first two real consumers; Inbox/publishing contextual workspace integration.
5. Command palette and contextual AI panel with existing search/action/AI services. Add shared analytics and finance/product/file flows as domain capabilities mature.
6. Optional advanced project tools, workload, nested projects, and record tabs after validating core simplicity and performance. Every phase independently reviewed; no deploy authorized here.

## 11. Acceptance criteria
- At 1280/1440/1920 and tablet boundary, floating sidebar retains approved styling, collapses, shows role/flag-aware groups and actual lists; no mode switch needed for authorized ministry workflows; old links, native back and breadcrumbs work. Verify 360/390px mobile behavior unchanged by desktop-only rollout and personal/free regression.
- Every legacy feature has an authorized destination or clearly identified unavailable/planned state; no hidden-only discovery. Favorites survive reload, do not cross tenant and remove inaccessible items.
- Default pages display actionable content, not links dashboard. Shared records edited on desktop visible on phone after sync; task board/list/calendar/table and Home same identity; no duplicated contact/volunteer/donor records; project uses shared linked data and permissions.
- Open People/Task from list into inspector, select next row without losing list, close via Esc, restore focus, expand to full detail, deep link, handle missing/forbidden record, avoid unsaved loss. Responsive panel layout and keyboard equivalent.
- Command palette opens with keyboard and visible trigger, searches authorized records/actions, keyboard navigation and focus restoration; no side effects without confirmation. AI panel context follows explicit record selection; close/expand/full chat, permission-filtered context, clear errors and confirmation.
- Optional advanced features do not block simple workflow; bulk operations validate each record; drag/drop keyboard alternative; tabs preserve allowed state and bounded memory.
- Use approved components/theme tokens, light/night and theme contract checks, screenshots at desktop widths and responsive boundary, axe/keyboard/reduced-motion, no unintended overflow. Test unit navigation mapping, feature/role matrix, saved views, keyboard and context state; integration/RLS shared identities, migration, consent, audit and isolation; e2e cross-device/desktop and existing mobile/personal regressions; performance baseline and budgets.
- No implementation PR claims completion without actual evidence and independent review. This PRD is design-only.

## 12. Design references
[Interactive desktop TypeScript reference and coverage](../design/desktop-unified-workspace/README.md). Sample records and illustrative interactions only; not staging screenshots, production-ready code or new palette approval. The existing app is not changed by the reference.
