# Implementation plan — End-to-end ministry workflows

**Companion:** [Product PRD](../prd/end-to-end-ministry-workflows.md). Proposed technical design, not approval to build, merge, migrate production or enable real-world effects. Read AGENTS.md, CLAUDE.md, current design system, acceptance records and latest PRs before each slice. Prefer existing contracts and small independently reviewed PRs over a rewrite. Resolve conflict with #571/#586–591 and current main before touching schemas.

## 1. Start with a source-backed inventory

Verified anchors on main (15 Dec 2026 review; recheck exact head before work):
| Area | Existing implementation anchor | Implication |
|---|---|---|
| Tasks and task containers | [src/server/task-projects.ts](../../src/server/task-projects.ts), [src/server/crm-tasks.ts](../../src/server/crm-tasks.ts) | taskProjects and crmTasks already have projectId, ordering, recurrence, subtasks, relations, versions and tenant-checked helpers. Do not add a second task system. Existing task project is a board/container, not necessarily the new umbrella initiative. |
| Project/campaign | [#571 campaign plan](https://github.com/bumbmatei-sys/harvest-v2/blob/refs/pull/571/head/docs/plans/campaign-page.md) | Proposed consolidation of campaign_tasks/boards/milestones, frozen draft assignments and campaign_expenses. Coordinate with plan; do not perform duplicate migrations. Its one-task-project-per-department proposal must coexist with unified top-level Project concept. |
| Finance | [src/server/ministry-ledger.ts](../../src/server/ministry-ledger.ts) | ministryExpenses already links campaignId, checks campaign tenant, fingerprints idempotency key and groups totals by campaign/currency; reuse ledger and corrections. |
| Team | [src/server/volunteer-roster.ts](../../src/server/volunteer-roster.ts) | Existing roster read/change/notification services; use shared volunteer roles/slots/assignments; separate privileged follow-up team. |
| Auth/RLS and grants | src/server/tenancy.ts, [feature access acceptance](../acceptance/feature-access-server.md) | withTenant, existing role/area capabilities, named guest sharing. No permission based only on navigation or relationship. |
| Connect | [Connect PRD](../prd/harvest-connect-qr-to-discipleship.md), [HC-02 gates](../decisions/hc-02-activation-gates.md) | Policy approved 27 Nov; actual intake, protection, retention and other activation gates still off. Existing queues, form versions, match/consent/referral services must be audited. |
| Learning | [Communities PRD](../prd/harvest-communities.md) | Community memberships, catalogs and entitlements distinct from tenant membership. Actual shipped service/routes need audit. |
| Public/publishing | [#591](https://github.com/bumbmatei-sys/harvest-v2/pull/591), [public-mode PRD](../prd/public-mode-social-discover-navigation.md) | One public projection, canonical content and provider adapter. Distinct draft/approval/publish. |
| Pricing and entry | [#589](https://github.com/bumbmatei-sys/harvest-v2/pull/589), [#590](https://github.com/bumbmatei-sys/harvest-v2/pull/590) | Quota-aware existing actions; no duplicate workspace/account. Proposed plan limits not live entitlements. |

Phase zero inventory deliverable: table with workflow ID, actual route/service/table/permission/feature flag, existing test/commit, status (implemented / partial / missing / hard-off / superseded), current duplication, dependency and exact smallest proposed PR. Include existing jobs/queues/outbox/retry infrastructure, recurring event support, reports, content drafts, directory/referral contracts, audit and export paths, signed provider/webhook behavior. Verify current code; do not assume naming in this design exists. Record conflicts and founder resolution, not silent scope changes.

## 2. Target architecture: compose, don't replace domains

Logical layers (names illustrative; choose names only after audit):
1. Canonical domain services: Projects/initiatives, Tasks, People/CRM, Volunteer roster, Events, Giving/Ledger, Forms/Connect/Follow-up, Communities, Catalog/Entitlements, Content/Media, Inbox, public identity.
2. Typed relationships: tenant-scoped FK or explicit join for each supported association; source-specific permission and lifecycle. Use existing foreign keys/join tables first. Cross-tenant handoffs only via existing separately consented scoped protocols.
3. Application commands: validated, authorized orchestrators call domain services (or existing in-transaction primitives) for requested links/creates. Same commands used from project tabs, global create, contextual action menus and automation workers. No client-only write or duplicate server business logic.
4. Context registry: available actions from source type/status, actor grants, readiness and plan; existing create/edit UI receives typed source refs, validates server-side and returns canonical ID + safe return context. Read projections are query/filter wrappers over canonical services, not new copies.
5. Event/job infrastructure (reuse if exists): committed domain events, durable outbox, policy-aware job execution and notifications. Domain invariants stay transactional; asynchronous nonessential work through retry-safe worker; user-configurable workflows are optional and paid only when approved.
6. UI: shared lists/record details/editor, project contextual tabs, Home next-action views, universal manual action menu, template preview, Manage → Automations; same mobile/desktop data contracts. No sixth nav. Public pages use #591 approved projections, not private internal APIs.

### 2.1 Project identity decision (first architecture review)

Do NOT introduce another generic projects table blindly. Existing campaign and taskProjects have different semantics. Audit current relationships and choose either generalize existing campaign into typed umbrella initiative or introduce one canonical umbrella project with an explicit one-to-one legacy campaign mapping, depending on actual schema and migration risk. Present tradeoffs, FK/tenant constraints, quota mapping, migration/downgrade and founder decision. One business initiative = one top-level Project identity; campaign is an outreach template/type, not duplicate operational record. Existing taskProjects remain shared task containers/department boards if required (#571). An umbrella project may contain multiple task containers; container is not counted as another billable active ministry project. Map old URLs/bookmarks/campaignId to new canonical context without exposing unauthorized records. Preserve campaign-specific setup/checklist, eligibility and restricted follow-up as specialized extensions. Do not conflate general team with case access. Resolve #571 six tabs vs #586 configurable overview/tasks/team/events/budget/people/content/files/Connect before UI work: keep approved shared data and permission-filtered contextual tabs, no conflicting independent navigation implementation.

### 2.2 Relationship contracts

Examples to verify against current schema, not a migration specification:
- initiative → taskProjects (one or many department boards) → crmTasks; optional existing contact association; one task row regardless of Home/Calendar/project.
- initiative → volunteer roles/slots/assignments; separate campaign follow-up team scope. Volunteer invited/accepted states in existing invitation service.
- initiative ↔ event (reuse campaign_event_links or approved successor); event series/occurrence separate from project. Attach existing event, do not clone.
- initiative → planned budget lines; ledger expense campaignId or reviewed successor, existing fundraiser relation and gifts. Currency/version/idempotency and void rules intact.
- initiative ↔ forms/QR attribution and case query; published form version immutable where required, consent purpose separate, no generic direct link to raw response or personal private identity.
- community ↔ course entitlement/catalog; public blocks reference eligible resource, no separate copy.
- source content → derivative draft + source version and authorized media refs. No silent update of published child. 
- public minister inquiry → explicit accepted conversation → separately confirmed assignment. No automatic CRM or role linkage.

Every write verifies same tenant (unless approved cross-tenant protocol), existence, source and destination permissions, lifecycle, entitlement and readiness. Prefer typed FK with tenant composite constraints where possible; avoid unvalidated polymorphic ID or generic graph exposing sensitive refs. Read path authorizes both source and target; no aggregate count leakage. Unlink action only deletes association. Delete or archive canonical record checks dependent links and shows consequence; preserve entitlements and required retention.

## 3. Concrete initial vertical slice (before new automation builder)

**Slice A: Plan outreach → shared tasks → event → one ledger expense.** Synthetic fixture only, no intake, payment, invites or sending required. This tests the fundamental architecture with existing services.

1. Audit #571 and migrations, settle initiative identity and explicit links. Seed synthetic tenant and separate unrelated tenant. Use existing task board and expense API; inspect current schemas and endpoint validation.
2. Create draft outreach project from basic template using existing project/campaign wizard. On confirmation create or link one allowed task container; add task using canonical task service, source context project prefilled.
3. Show same task ID in Project → Tasks and authorized Home/My tasks. Update status from Home, assert project board reflects it; update date and verify Calendar. Test stale version/retry and other tenant denied.
4. Link existing draft event through shared event service/link table, view in Project → Events and Calendar. Edit same event, assert no second event. Unlink does not delete original.
5. Record a synthetic expense once through createMinistryExpense using an idempotency key; attach canonical campaign/project reference. Assert identical source ID and exact cents/currency in finance/project budget, retry same key yields one record, correction/void reconciles both views. No payment/provider call.
6. Verify owner, appropriate delegated task/event/finance grants and guest denied where needed. A project-visible role without Giving cannot read expense details or confidential totals. Plan caps enforced on actual create, not on link; no new records on preview.
7. Mobile/desktop shared surfaces with approved existing components, deep link/back and error recovery. Tests unit/integration/RLS/E2E, screenshots exact head. Independent reviewer checks data duplication, migration, permissions and performance. Stop if canonical identity or permissions unresolved.

This provides a working proof of shared workflows, not a simulated all-features dashboard. No big-bang conversion. Keep old routes compatible while migrating.

## 4. Dependency-ordered PR slices

| Slice | Implement | Exit evidence / dependencies |
|---|---|---|
| WF-A0 audit + ADR | Actual source inventory, initiative identity, links/permissions, current scope and gates, approved UI kit selections | Founder-reviewed ADR and coverage matrix, no code activation |
| WF-A1 shared project records | #571 coordinated migrations for tasks, volunteer roster, actual ledger; shared event/form/fundraiser links, legacy route compatibility | Data parity + tenant checks; initial vertical slice tests; no production migration |
| WF-A2 context and navigation | Typed context/action registry, shared project list/detail/tab projections and return paths, Home next actions, same desktop/mobile | Manual task/event/expense flow, correct permission/plan/readiness; #586/#587 reconciliation |
| WF-A3 templates | Versioned template definition, preview/draft plan, idempotent application manifest, quotas, resume/partial retry | Basic outreach/mission project presets; zero outbound side effects; free caps tests |
| WF-B1 church/team rhythm | Canonical recurrence/occurrences and shared team assignments as needed, event registration and permitted manual visitor follow-up | E2E-WF-02; DST, cancel, invite accepted/declined; no live invites |
| WF-B2 funding/partner/report | Shared donor/partner relations, budget/currency summaries, source-derived report drafts and update repurpose actions | E2E-WF-03/05; ledger reconciliation, safe content review; no live commerce |
| WF-B3 learning/community/public | Canonical course/community/event links, publication and personal access per #588/#591 | E2E-WF-04/06; privacy, unlink, entitlement; free only until gate |
| WF-C1 Connect safe handoff | Existing consented synthetic intake/case assignment and revocation path, contextual case queue, scoped referral/invitation | E2E-WF-01/07 synthetic; all HC-02 gate evidence; no real collection |
| WF-C2 internal automation | Audit/reuse existing job infra, transactional outbox if missing, safe internal action registry, dry run and execution history | E2E-WF-08 retries/revocation/kill switch; no external effects; feature gate |
| WF-C3 external and advanced | Individually approved delivery adapters, directory referral/minister inquiry, optional secure offline and advanced user workflows | Separate privacy/security/legal/provider gates, activation approvals; not default launch blocker |
| WF-D pilot readiness | Full approved-scope journeys on both devices, performance, fallback and migration rehearsal, pilots after approval | Evidence matrix, severity triage, rollout/rollback and founder go/no-go |

Order can vary after audit to reuse already-completed slices; do not reopen shipped work unnecessarily. Each PR narrow and independently reviewed; if schema migration required, split expand/backfill/verify/switch/contract, do not combine migration with broad UI rewrite. #589 automation plan and #591 public identity proposals require explicit reconciliation before implementing premium UI. Core manual links and mandatory domain invariants first. Do not make launch depend on advanced automation/offline/commerce unless founder approves scope exception.

## 5. Safe migration and rollout (coordinate #571)

- Inventory old tables/IDs and links per tenant; record row counts, source mappings, orphan/duplicate checks, status/date/assignee and totals by currency, roles/invites. Backup/rehearse restore on approved non-production dataset only. Use synthetic fixtures for sensitive records, not production copy without approval.
- Expand schema with tenant-scoped constraints and mapping where needed. Idempotent backfill in bounded batches; preserve old IDs or stable alias, timestamps, state, audit and permissions. Never re-key contacts or expand case access as side effect. Migrate campaign tasks/milestones to existing task system, team draft data to editable shared roster only under approved role mapping; reconcile duplicate placements and pending invites explicitly. Existing case team independent. Expenses move to ledger with deterministic idempotency key, preserve currency/void/corrections and totals; never treat planned budget or pledge as actual.
- Shadow read/compare before switch (no sensitive logs), parity tests and unresolved discrepancy list, flag by approved tenant. If dual write required, design single transaction or outbox/idempotency and reconciliation; avoid indefinite dual write. Switch reads/writes atomically or controlled maintenance; rollback plan includes data written after switch, not just toggle. Preserve legacy routes and accessible links. No hard delete old structures until parity and rollback retention review. Separate migration application/production authorization.
- Constrain quota count once per canonical record; don't charge migrated duplicate records, handle existing excess read/export and explicit policy. No data loss on downgrade/merge/rollback.

## 6. Commands, event and automation contracts (illustrative TypeScript)

Names below are design contracts, not actual exported functions. See typed reference in design folder. Server must not trust client-supplied actor, tenant, permission, plan or consent.
```ts
type ContextRef = { kind: "project" | "task" | "event" | "contact" | "course" | "article"; id: string };
type ActionIntent = {
  actionId: string; source: ContextRef; target?: ContextRef;
  idempotencyKey: string; expectedVersion?: number;
};
// Authenticated server context supplies actor and tenant; resolver validates both sides.
// Existing domain input schemas validate actual edit/create payload.
// A command creates/links at most explicitly confirmed resources.
type CommittedEvent = {
  eventId: string; schemaVersion: number; tenantId: string;
  type: string; aggregateId: string; aggregateVersion: number;
  occurredAt: string; correlationId: string; causationId?: string;
};
// No contact methods, prayer/faith, response contents, private notes, tokens or secrets.
```

**Event flow:** domain mutation + necessary audit and minimal event/outbox row in same DB transaction, or reuse existing equivalent. Worker claims due events safely (e.g. transactional row claim with lease; existing queue preferred), delivers at least once, dedupe with unique tenant/event/workflow-version/action-instance key. Worker re-fetches source with current authorized context; no authority delegated by payload. Use transactional DB action + completion marker when possible. External provider action: durable attempt record with idempotency key (if supported), explicit reconcile unknown result before retry; no guarantee of exactly-once external delivery. Leases/timeouts, bounded exponential backoff+jitter, max attempt, dead-letter/attention queue and manual retry/cancel. No infinite retries on permission denial, revoked consent or permanent errors. Handle ordering using version and source state; ignore superseded triggers when appropriate, no resurrected deleted data. Outbox retention and audit per reviewed policy. No queue infrastructure purchase/provider selected; evaluate current jobs/Cloudflare direction and Neon transaction boundaries.

**Workflow model:** definition (versioned draft/published/paused, trigger + validated condition AST + allowed action sequence, owner and scope); execution (event reference, immutable version, state, dueAt, safe errors); action execution (dedupe key, state, attempts, safe result ref). Only if existing equivalent missing; schema proposal needs separate review. Use bounded DAG/sequence, no arbitrary JS, cycles, unrestricted HTTP or eval. First internal actions draft task, suggest course, draft report or notification only when approved; delay and human approval. Enforce plan enabled-definition count plus run/action/AI/provider limits per #589; cost cap, no surprise overage. Mandatory domain invariants cannot be disabled by automation plan. Pause workflow prevents new runs and pending side effects; define in-flight handling. Cancel/kill switch globally/provider/tenant/definition, observable. Execution history redacted and role-scoped. Human approval binds exact draft version, recipient and purpose; recheck before execution after delay. System actor uses explicitly scoped permission, recheck initiating owner/role where applicable, never superadmin bypass or silently extend consent. Opt-out/erasure cancels pending contact steps, minimize retained execution metadata. Do not use automation for spiritual profiling.

## 7. Templates and contextual UX implementation

- Typed registry entry: source kind, action ID, display label/icon, eligible status, required permission(s), feature flag, entitlement key, existing editor/command route, allowed prefill fields, confirmation/approval mode. Server returns or verifies availability; UI filters but does not authorize. Deep links validate safe same-origin return context; no cross-tenant IDs in client trust.
- Template spec version and component key, required/optional component kind, dependencies, estimated slots, draft configuration, canonical service adapter. Preview computes actual remaining capacity and detects missing permissions/flags. Confirm chosen components and explicit links. Manifest records result canonical refs and per-component status with stable request key; small atomic group when possible, resumable saga for multi-step; no destructive compensation for existing records, user can retry or safely undo newly created drafts with confirmation. No outbound side effects in template execution.
- Project detail shared tabs render existing filtered list components; not card-only launch screen. Home and Inbox deep link directly to actionable record with correct permission. Contextual create prefilled project/contact but editable, hide inaccessible refs. Mobile full-screen detail, desktop optional inspector; retain list scroll/filter/tab. Shared design system, existing premium kit rules and approval before any visual implementation. Keep approved public editor contracts per #591.
- Handoff queue derived from existing case/invite/registration/action status; no separate copy of every record. Assign/due date from canonical owner/queue; link to next action, render actual acceptance, declined/expired/failed states and safe recovery. Cross-tenant accepted invite only reveals approved fields. Notifications content minimal. No general team access to restricted case data.

## 8. Reporting, testing and operations

Report query reads authorized source facts, scope/timezone/period/currency and data freshness. Define each metric before UI; scans vs registrations vs attendance vs responses vs distinct eligible contacts vs accepted referrals vs enrolled/completed, pledge vs recorded gift. Source-derived query/snapshot version, correction refresh, no double count across associations, no private personal history. Public report curated aggregate draft with small-cell suppression and explicit review. Audit no sensitive payload in traces, jobs, errors, analytics or exports.

Testing contract:
- Unit: relation validation, template dependency/cap preview, action registry, state transitions, idempotency keys, event versions, recurrence/DST, money/currency and metrics.
- Integration: canonical ID cross-view and retry, foreign tenant denial, permissions/entitlements/flags at both ends, stale version, concurrent quota and migration parity, case revocation, expired consent, invitation recipient, data deletion/retention, cache invalidation; outbox crash before/after commit, lease loss, duplicate/out-of-order, provider timeout unknown, delayed revocation.
- E2E: PRD E2E-WF-01–08 at approved scope, desktop/phone (360/390/398/430/1280/1440/1920), keyboard/screen reader/reduced motion, light/dark screenshots, interruption/resume, safe offline state, role denial and no leakage. Seed synthetic only. Real provider, payment, external send, production migration and sensitive intake hard-off in CI. Use explicit stub labels, not false completion.
- Performance: reuse mounted navigation/cache/prefetch where safe per #586/#587, bounded queries and pagination, lazy context tabs, avoid N+1, optimistic only reversible safe actions, invalidate by canonical mutation; measure p95 warm interaction target <100ms, 60fps gesture target, INP p75 ≤200ms proposed, not measurements. Never cache confidential data across roles/devices or unauthorized offline.
- Ops: structured safe logs correlation IDs, queue backlog/age, retry/dead-letter, duplicate prevention, quota denial, parity mismatches, completion rate, elapsed time and manual duplicate entries. No sensitive identities in telemetry. Define incident response, owner, runbook, kill switch and rollout/rollback before activation.
- Each slice records actual source changes, tests/CI exact head, independent reviewer and approved screenshots, migration/activation dependencies. No claim of production ready solely from mockup or passed local test. Pilot observe real task completion after approval; prioritize blockers rather than add features.

## 9. Decision register before build/activation

Founder review needed: canonical umbrella project identity and #571 mapping; exact advanced vs basic templates, quota definitions, automation action/run caps and timing; recurrence requirements after audit; external connector/notification providers and privacy; HC-02 legal/security/retention/key management activation evidence; countries and age policy; public directory/minister inquiry/referral scopes; offline device threat model; public report metrics and consent; paid commerce/provider/LLC. Keep approved current scope and separate readiness gates. No implementation authorization in this document.
