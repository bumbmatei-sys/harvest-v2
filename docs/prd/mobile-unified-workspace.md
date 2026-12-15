# Harvest V2 — Unified Mobile Ministry Workspace

**Status:** Founder-endorsed product direction; detailed design proposal for review, not implementation authorization.  
**Scope:** Authenticated ministry workspace on mobile / installed PWA ONLY.  
**Date:** 15 December 2026  
**North star:** As simple as WhatsApp to navigate, as flexible as Notion to organize, and as powerful as ClickUp to operate — without feeling like three applications. Simple on the surface, powerful underneath.

## 1. Problem and outcome

Founder testing of staging beta exposed excessive compartmentalization: navigation groups and subgroups route users to separate tools even when those tools support the same ministry activity. A crusade requires campaigns, tasks, team, events, budget, Giving, Connect and promotion. Users should open the crusade and work there, not assemble software modules mentally. Keep the capabilities; unify records, interactions and context. This is not a request for more dashboards or a visual-only reskin.

Sources: [Harvest Mobile navigation](https://github.com/bumbmatei-sys/harvest-mobile/blob/main/src/harvest/base.html), [mobile routing](https://github.com/bumbmatei-sys/harvest-mobile/blob/main/src/harvest/integrate.js), [Campaign rework #571](https://github.com/bumbmatei-sys/harvest-v2/pull/571), [master design system](../design-system.md), [AGENTS](../../AGENTS.md). Mobile prototype and production V2 differ; inventory actual staging routes, capabilities, feature flags, dependencies and mobile shell before migration. Existing campaign rework already proposes sharing Tasks, Volunteers and ledger data. Extend, not duplicate it.

### Scope boundaries
- Mobile ministry navigation, screen composition and workflows; preserve desktop sidebar/navigation and personal/free account UX. Backend shared-service improvements may support both without altering desktop behavior.
- No deployment, integration enablement, destructive migrations, changes to live data or production routes in this design PR.
- Existing approved theme registry, Original blue default and optional Day/Night/System themes, Studio Admin/shadcn shared UI, typography, spacing and safe areas remain authoritative. Chat mockups are interaction/layout references, not pixel or palette approvals. No new UI library.
- Existing capability coverage, RBAC, feature flags, consent, tenancy, audit, i18n and data lifecycles must not regress. Advanced features may be contextual, not inaccessible.
- Proposed names, default sections, performance targets and template presets require review; founder agreed to the overall direction and five-tab bar.

## 2. Information architecture (MOB-01)

Five persistent bottom destinations. Two persistent navigation layers maximum: bottom bar + top section row; remove the extra floating secondary navigation row. Filters, segmented views, context tabs and record details belong inside the screen; no mandatory nested launcher. Preserve horizontal swipe between primary sections where appropriate; avoid gesture conflicts with boards, carousels, text, editors, map, edge-back. Tap always works. Long press offers optional shortcuts; not required for discovery. Respect reduced motion, native back, safe-area insets, 44px touch targets, accessibility, keyboard and screen readers. Hide or adapt bars in full-screen editors/chat/composers. Remember the last section, scroll, filter, search and view per destination/workspace during session; re-tap preserves current list; back restores source. Deep links and redirects survive old routes. Workspace switch clears unauthorized cached state.

| Bottom tab | Top sections | First visit | Main content |
|---|---|---|---|
| Home | Today, Calendar, Activity | Today | Action feed, tasks, schedule, continue working, then global analytics |
| Connect | People, Projects, Communities, Connections | People | Actual searchable contact directory, project list, community list, forms/link/follow-up queue |
| Inbox | All, Email, Social, Team (community messages available as filter/tab) | All | Actual conversation list with unread/assigned filters |
| Publish | Content, Calendar, Pages, Analytics | Content | Actual drafts/scheduled/published list, editorial calendar, website/public pages, performance |
| Manage | Finance, Products, Files, Automations; Reports/settings via contextual menus/profile | Finance | Transactions and balance; actual product/resource list; file library; workflow list |

Global: profile/workspace switch/settings, search, notifications, create (+), contextual AI. AI is no longer a bottom destination. Default Connect=People and Manage=Finance are reviewable choices. No screen opens a grid of links as its default. List-first with clear header, search, filters, immediate actions, empty/error/loading states. Keep specialized screens reachable through search, favorites, relevant sections and record context.

### Old-to-new coverage (verify against staging)
| Existing | Destination |
|---|---|
| Home Overview, dashboards, Activity | Home Today/Activity; contextual metrics in owning sections |
| Office Mail | Inbox Email |
| Office Calendar | Home Calendar |
| Office Tasks | Home My Tasks, Connect Projects (all tasks saved view also reachable) |
| Office Docs, Sheets, Files | Manage Files and contextual attachments; existing editors |
| Ministry Profile | Publish Pages / link-in-bio; workspace profile settings separate |
| Ministry Volunteers | Connect People/Teams and project Team; rota via calendar |
| Ministry Campaigns | Connect Projects / templates |
| Ministry Events | Home Calendar / event list, project and community event views |
| Livestream | Event/community live context and Publish distribution when supported |
| CRM Contacts, Companies, Pipelines, Reports, Imports | Connect People: directory, organization filter, pipeline view, contextual analytics, import action |
| Connect QR & Links, Forms, Responses, Follow-up | Connect Connections: one form/link engine, responses/cases, project filters |
| Giving Donations, Fundraising, Pledges, Donors, Funds, Giving page, Methods | Manage Finance: transactions, fundraising, commitments, funds, payment settings; donors saved view in People; giving page under Pages |
| Social Publish, Scheduled, Analytics, Inbox, Auto DM, Ads, Discover | Publish Content/Calendar/Analytics and contextual Ads/Discover; Inbox Social; Manage Automations |
| Newsletter Campaigns, Audience, Forms, Sender, Analytics, Automations | Publish Content type=Newsletter; People segments; Connections forms; sender settings; Analytics; Manage Automations |
| Website Links, Articles, Builder, Analytics | Publish Pages/Content/Analytics; shared links manager |
| Store Products, Orders, Customers, Coupons, Communities, Settings, Analytics | Manage Products/Finance; People customer view; Connect Communities; settings/coupons contextual; reports |
| Store Your access, Courses, Downloads | Keep entitlement-aware library reachable from profile / personal app; no personal navigation redesign |
| AI Chat | Global assistant, record-level AI actions, full chat accessible |
| Workspace admin, integrations | Profile/settings, permission-aware |

## 3. Screen contracts

### MOB-02 Home: command center
Today answers “what needs my attention?” first: personalized actionable feed (overdue tasks, follow-up, unanswered messages, approvals), today's schedule, My tasks, continue working/recent/favorites, then customizable ministry performance. Actions complete/assign/open underlying record in place. Calendar: agenda/week/month, filters for events, task due dates, volunteer shifts, content schedule, coaching appointments; distinguish types/time zones, reuse existing calendar services. Activity: chronological permission-filtered audit/activity stream with links. Home global analytics can show income/giving, projects, contacts, reach, follow-up, course completions and task completions. No duplicate vanity dashboards. Role presets: evangelist (new believers/follow-up/outreaches/funding), pastor (members/pastoral care/rotas/services), finance (income/expense/pledges/approvals), content manager (scheduled/drafts/reach/messages). User customizes widget order, visibility, default views and favorites; access controls always win.

### MOB-03 Connect People: single relationship profile
One canonical person per verified identity in a tenant, organizations remain separate records linked to people. Donor, partner, customer, volunteer, subscriber, student, community member are relationships/segments, not duplicated person databases. Preserve channel identities, source and consent; no automatic unsafe merging on name or unverified identifier. Provide reviewed merge, audit, undo/recovery strategy, manual association. Search, filters, saved segments, list/table/pipeline, import/export with existing permissions. Detail: identity, tags, relationship timeline, communications, donations/purchases, projects, courses, community membership, follow-up, notes and tasks as allowed. Quick actions email/message/call, create task, add to project, invite, schedule. Sensitive religious decisions, counseling and financial data require separate restricted visibility; no access broadening or unnecessary data collection. User-facing profile is unified; specialist records remain domain-owned.

### MOB-04 Connect Projects: campaigns become templates
Project is the contextual workspace, not a second copy of Tasks. Creation opens template gallery: Blank, Evangelistic crusade, Mission trip, Fundraising, Conference, Church operations, Content planning, Discipleship program, Local outreach (existing campaign types preserved). Template sets suggested tools, roles, tasks, milestones, forms, budget, views, and optional automations in draft. Confirm before creating records/enabling anything. Blank projects begin with minimal Overview/Tasks/Team; add tools when needed. Advanced crusade/mission project adds Events, Budget, People/Connect, Content, Files, optional milestones. Keep specialized campaign setup, lifecycle, registrations, follow-up teams and permissions; map to project identity or typed relation only after reviewing data/constraints. Do not equate email marketing campaigns with ministry campaigns.
- Project list: Active/Drafts/Completed (one Draft view for unfinished and inactive setups); search, progress, owner, dates, type; saved views; create/resume.
- Overview: progress, setup checklist when needed, next events/milestones, about, relevant metrics. Editable details, team/roles after creation.
- Tasks: shared tasks with project context; list, board/Kanban, calendar, table, optionally timeline; subtasks, owners, statuses, due dates, milestones (task subtype), attachments. Board view is not another data store. One task appears in My Tasks and project; changing it updates both.
- Team: existing volunteers/assignments and role-based roster; invitations, rota, leaders, linked departments; follow-up case access separate.
- Events: link/create shared event, tickets and RSVP, not project-only event.
- Budget: planned lines + filtered ledger spending + linked fundraiser, distinct access rules; no duplicate expenses.
- People/Connections: contacts, QR/links/forms, responses, registration and restricted follow-up case queue. One form/link/response record.
- Content: project-scoped drafts, approvals, scheduled posts, newsletter and pages from publishing engine.
- Files: filtered shared library; document, sheet, PDF, assets; permissions inherited only where explicitly allowed.
- All optional tabs can be enabled/reordered, hide irrelevant features, show only allowed capabilities. Preserve stable addressability. Project templates are configurable presets, not separately implemented apps.
- Reconcile with #571: migrate campaign_tasks/boards/milestones into existing shared crm_tasks/task_projects, department assignments into shared Volunteers, campaign_expenses into ministry ledger; retain planning budget lines and follow-up access rules. Existing shared campaign event links and fundraiser links remain. Do not create another generic task store. Decide project/campaign cardinality and backfill with backend owners; migrate incrementally, dual-read/compare then cutover, rollback and old route redirects.

### MOB-05 Communities and Connections
Communities list shows members, channels, activity; community detail retains chat/forum/events, discipleship, moderation, roles, permissions. Community is independent; can link to course/membership/project without duplication. Connections contains forms, QR/short links, responses and follow-up queue; unified form editor and link manager; filter by project/source/status/assignee. Link public registration, subscription, salvation response and feedback forms to shared submissions with consent. Follow-up specialized cases remain distinct from generic tasks where safeguarding demands it; tasks can reference cases without leaking restricted detail.

### MOB-06 Inbox: communication workspace
Default chronological conversation list; All/Email/Social/Team/Communities, Unread/Assigned/All filters, search, compose, archive/status, assignment. Conversation detail with channel-specific composer, thread, identity, related person/organization/project, context actions: create/contact association, create task, follow-up, add to project, invite to community, meeting, AI draft. Keep community forums/channels in community; surface relevant permitted messages in inbox, not every forum post. One normalized conversation index with channel-specific transport, thread identity, message capabilities, retention, authorization, consent and delivery rules. Never expose private team/community/CRM messages to unauthorized users. No invented provider support.

### MOB-07 Publish: one content workflow
Content default actual list: All/Drafts/Scheduled/Published, type/channel/project filters, approval status; shared editorial record/initiative links channel-specific renditions, each retains editor/limits, provider status, schedule, retries, media, idempotency, approvals and audit. Draft → review → schedule → publish → measure, with channel-specific exceptions. Write ministry update once, adapt to Instagram/Facebook/newsletter/journal/community. No forced identical format or automatic publishing. Calendar displays shared scheduling with filters; Pages includes website/blog/link-in-bio/project landing/giving pages, one shared page infrastructure where possible. Performance channel-specific metrics (reach, engagement, email opens, web visits) with dates and drilldowns; do not aggregate non-comparable metrics as unique people. Audience = CRM segments with consent and delivery snapshots. Forms = shared builder; social auto-DM/email sequences = common automation builder. Ads/discovery/sender/account settings remain accessible where implemented.

### MOB-08 Manage: finance, products, files, automation
Finance default: balance when reconciled, income/expense, recent transactions, filters by type/date/project/currency. Transactions, fundraisers, pledges, funds, budgets, payouts and reports. Donations, sales, memberships, ticket payments, fees/refunds and expenses linked in unified reporting while preserving distinct accounting/tax/legal treatment, restrictions and currencies. Don't represent pledges as cash or estimated as collected. Donors are people segments; giving page in Pages; payment methods settings. Existing payment permissions unchanged.
Products & Resources: course, digital resource (PDF/audio/video), membership, coaching, workshop, free resource; one typed creation wizard, shared pricing/access/entitlements, separate content vs offer, coupons/orders/fulfillment accessible. Course lessons/progress, booking schedules, event registration reuse where appropriate. Communities can stand alone or be granted as access, not duplicated as products. Personal library unchanged.
Files: one searchable library with folders, documents, sheets, PDFs/assets, existing editors; project/community attachments reference original file not copies; sharing and access explicit. Office dissolved as navigation only. Reports: contextual and global reporting on same metrics, settings in profile.
Automations: list and visual builder, shared triggers/actions/conditions/delays, templates, run history, failures/retry, draft/test/publish. Domain-specific constraints remain. Example outreach: submitted salvation form → verified contact association/create → consent-aware welcome → invite community → grant free course if allowed → assign follow-up → wait 3 days → permitted check-in. Preview/simulation first; require explicit enable, audit, idempotency, retries, opt-out, quotas and data minimization. No live actions in reference.

## 4. Cross-cutting experience
MOB-09 **Convert and link anything**: contextual actions replace copy/paste. Inbox message → contact/task/project/invitation/meeting/draft reply; document → lesson (link source; explicit conversion vs copying); task → project (preserve source/relations); ministry update → channel-specific content; registration → contact/case; attachments/links available in any relevant context. Preview changes, confirm consequential actions, retain provenance. Same record ID across views.
MOB-10 **Multiple views**: shared list/table/board/calendar renderer configured by typed record data; group/sort/filter, save personal/shared views, stable deep links. Task board/list/table/calendar demonstration; CRM pipeline may share board UI, not task statuses or domain schema. Saved views like Monthly Partners, Uncontacted Believers, Overdue Mission Tasks. Mutations update every authorized view; filters/scroll persist.
MOB-11 **Progressive disclosure**: small default project; add optional tools; advanced form options collapsed; role-specific presets, dashboards and shortcuts; consistent five destinations. No arbitrary hide of required controls. Role-based authorization is independent from user customization.
MOB-12 **Global create**: context-ranked actions with search; in Tanzania project show Task/Event/Expense/Contact, then Project/Content/Document/Community/Fundraiser/Course/Form/Automation. Prepopulate project/person, allow review/change, preserve origin and return. Existing global create engine extended rather than duplicate.
MOB-13 **AI everywhere**: global assistant accessible from all screens, plus context-aware actions on People (relationship summary), Projects (delays/tasks), Inbox (reply), Publish (adapt content), Finance (explain trends), Course (outlines/quizzes), Community (summaries), Home (briefing), Docs (write/edit/translate). Read only allowed data; show sources, confirm writes/sends/payment-related actions; no hidden cross-tenant context, disclose AI suggestions and errors. Keep full conversation screen.
MOB-14 **Workspace templates**: Church (rotas/groups/giving/services), Evangelistic ministry (crusades/QR/follow-up), Missionary (projects/partners/newsletters/budget), Christian educator (courses/coaching/memberships), Nonprofit (donors/fundraising/volunteers/reporting). Onboarding previews configuration, editable defaults, no destructive changes or live activation. Distinct from project templates; reuse shared wizard.
MOB-15 **Universal interactions**: tap opens record; long press quick actions; horizontal swipe only primary sections; scoped/global search, one filter UI, consistent EditorShell and save/discard/autosave, accessible bulk actions, sharing, back restoration, dates/analytics drilldown, permissions. Handle empty/loading/error/offline/permission states uniformly. No dead ends or hidden-only controls. Accessibility: focus restore, labels, contrast, keyboard, reduced motion, 44px target and no horizontal page overflow; horizontal pill/board scrolling explicitly bounded.
MOB-16 **Analytics**: global on Home (customizable, action-first); contextual inside section (People growth, Project completion, Publishing performance, Finance income/expense); individual inside record (project/course/community/fundraiser/post). Metric definitions, date/time zone, currency, access control, source freshness and unavailable vs zero; deduplicate reach only with evidence, otherwise label impressions/channel totals. Share metric definitions/services; never load all charts on every tab.
MOB-17 **Performance/offline**: persistent shell, retain state rather than mount everything; lazy-load/prefetch likely screens without fetching unauthorized/private data; bounded caches, optimistic updates with rollback, skeletons for cold load, no whole-page spinner on normal warm navigation; interruptible gesture-driven transitions, respect reduced motion. Consider existing swipe/perf infrastructure first; measure before adding libraries. Offline capture for approved tasks, notes and consented contact/outreach forms, explicit pending state, durable queue, idempotent retry, conflict resolution, encrypted/minimized storage where supported; no offline money movement, unrestricted sensitive case cache, or silent send. Clear tenant/user state at logout; show offline and sync errors. Proposed budgets on representative mid-range Android: warm interaction feedback under 100ms p95, 60fps target (16.7ms/frame), INP ≤200ms p75, no blank intermediate screens; baseline and validate on real hardware, throttled network and installed PWA. Targets not observed metrics.

## 5. Shared architecture and migration rules
UI → contextual views (project/profile/community/dashboard) → typed domain services (people, tasks, events, content, finance, messaging, forms, links, resources/access, automations, reporting) → shared auth/RLS, search, notifications, audit, AI, storage. One canonical record per domain; avoid a single giant polymorphic table or giant component. Use typed IDs, explicit link tables with tenant validation, existing domain schemas/services and event contracts. Standardize templates, editor, list/detail, form, board/calendar, dashboard, wizard and navigation reuse. Universal link manager, public pages, reports, team roster, form and automation engines require at least two real consumers and documented exceptions. Preserve permissions, consent, case access, payment lifecycle, audit, existing route behavior and rollback. Adopt mobile first behind feature flag, not parallel permanent SaaS engines.
Before build: read current CLAUDE/AGENTS, component registry, design-system, acceptance docs, campaign #571, settings #566, CRM #567 and link-in-bio #568; reconcile open PR conflicts and scope. No new theme or library without approval. Use existing primitives, kit approval list and provenance per UI PR; screenshot day/night and responsive evidence.

## 6. Delivery plan (proposed)
1. Audit route coverage, freeze mobile UX decisions, establish baseline and prototype; approve existing kit blocks; route aliases and flag.
2. Unify project/campaign/task/board and people identities/relationships; coordinate #571, migration/backfill, rollback and permission tests; mobile navigation shell and Home action feed.
3. Shared inbox and contextual actions/global create; unify publishing list/calendar/pages.
4. Shared calendars/forms/links; finance overview and files/access/product views.
5. Universal automation, templates, role presets, contextual AI; gradual enhancements.
Performance, accessibility, offline and state preservation are cross-cutting gates throughout, not a final polish sprint. Prototype first, migrate in small independently reviewed PRs; no merge/deploy in this PR.

## 7. Acceptance / QA gates
- On 360/390/398/430px and installed PWA, all five tabs open actual working surfaces directly, no third persistent nav row; preserve state/back/deep links, swipe and safe areas.
- Every legacy ministry capability listed in §2 has a reachable authorized destination; no desktop or /free regressions. Use route inventory to confirm gaps.
- One person shown across donor/volunteer/student/subscriber/customer views; verified identity merge and restricted case/financial tests. One task updated from project appears in Home/board/calendar; event, file, form, finance and content views reference same IDs.
- Create blank/crusade/mission project, add tools, resume draft, edit team, link existing records; no duplicate domain objects; old campaign deep links and permissions work.
- Inbox channel filters, assignment, conversion, compose, context and back; publishing workflow draft/approval/schedule/status, channel-specific editor; no sends in tests.
- Finance source reconciliation, permissions, currency/type distinctions; access/entitlement for courses and communities; forms opt-in, automation preview/run history; no unauthorized actions.
- Home role presets and widget customization; saved views; contextual creation and AI, clear confirmations; consistent filters, editors, sharing and bulk actions.
- Loading/empty/error/offline/conflict/permission-restricted states; no sensitive data in logs/caches across tenant switches. Performance baseline and target reporting, real device swipe, reduced motion, keyboard/axe, day/night and all theme contracts.
- Tests: unit (mapping, template config, view selectors, state, metric definition), integration/RLS (shared IDs, roles, consent, tenancy, migrations, rollback), Playwright (main mobile flows, old links, desktop/personal regression, screenshots), performance harness. Record actual test results in implementation PRs; no claim that design reference is production-ready.

## 8. Reference prototypes
[Interactive TypeScript reference and coverage](../design/mobile-unified-workspace/README.md). Sample data only; captures every mockup family from the discussion, not a pixel-perfect staging clone. Builders should use the existing shared production components rather than copy reference markup into the shell. No network calls, real data or deployment.
