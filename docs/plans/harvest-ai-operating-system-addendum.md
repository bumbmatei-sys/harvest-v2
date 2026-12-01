# Harvest AI Operating System - Roadmap Addendum

**Status:** Proposed architecture and implementation plan; not authorization to code, merge, deploy, turn on providers, or process live user data.
**Prepared:** 2026-12-01
**Target:** `bumbmatei-sys/harvest-v2`, branch `main`
**Intent:** Keep the existing Operations/Public feature interfaces and add a universal Assistant mode (conversations and saved workspaces) plus contextual AI assistance inside those existing features, all using the same domain services and authorization.

## 0. What this adds to the existing roadmap

The existing roadmap already includes S6 (assistant side panel), AI-0 through AI-15 (provider runtime, private conversations, safety, drafts, plugins, memory) and AI-F0 through AI-F21 (AI support in every module). The repository already has a typed three-mode navigation registry, shared AppShell, reusable components, CRM tool schemas, explicit write approval foundations, an event outbox and a Cloudflare migration plan.

**The missing cross-cutting feature is the AI-native interface layer.** An assistant result needs to be a persistent, validated, interactive *surface* assembled from Harvest-owned components, not just Markdown text, a static link, or unrestricted AI-generated React/HTML.

Do not restart the application, create a second backend, replace Neon/PostgreSQL, duplicate modules, or discard conventional navigation. This addendum provides dependency-ordered delivery slices for the surface engine and its integration with the existing AI plan.

### Alignment with existing documents

- `docs/superpowers/specs/2026-11-19-assistant-product-plan.md`: retain its proposed design direction (it is a founder-review draft, not an approval record; same conversation in full Assistant mode and contextual right pane, explicit Include this page, permissions, approvals, private artifacts and scoped connector policy). It is a design document, not evidence that the runtime ships.
- `docs/prd/AI-assistant-architecture.md`: keep the provider-agnostic Vercel AI SDK architecture; the model is replaceable.
- `src/lib/navigation.ts`: preserve Operations / Public / Assistant and its permissions, audience and feature gates. Assistant navigation must derive availability from this registry; do not hardcode a duplicate authorizing menu.
- `src/components/app-shell.tsx` and `src/components/editor/editor-context.tsx`: reuse the current shell, editor sidebar integration and contextual preview behavior rather than introducing a competing page shell.
- `src/server/ai/crm-tools.ts` and `src/server/ai/model-safe-crm.ts`: a model discovers and calls CRM reads only through the model-facing registry (`describeModelSafeCrmTools` and its single dispatcher `readModelSafeCrm`), never through the legacy `describeCrmTools`/`executeCrmTool` read projections, which return contact identifiers for their existing callers. Writes keep CRM-08's `requestToolApproval`, `decideToolApproval` and `executeCrmTool`; complete the independent person-only approval, bound to the preview's review hash, before exposing writes.
- Access: only ministry owners and admins use the assistant (founder decision, 1 Dec 2026). Members, viewers, collaborators and guests do not, in the app or in the database policies.
- `docs/component-registry.md`, `src/components/ui/`, `docs/plans/shadcnuikit-adoption.md` and `docs/plans/shadcnuikit-catalog-map.md`: reuse shared UI and the founder's purchased Shadcn UI Kit library. The kit is a preferred source of visual blocks and components, not an unrestricted runtime code source. Ask for an exact founder-approved kit-item list before any new visual implementation, as required by `CLAUDE.md`.
- `src/server/jobs/*`: existing event and job architecture remains the starting point for future asynchronous work. Do not introduce a second scheduler or workflow engine for simple chat requests.

## 1. Product contract: one Harvest, two interaction styles

**Conventional interface:** users continue to open People, Office, Campaigns, Communities, Social, Newsletter, Store, etc., through the existing routes, forms, editors, calendars and lists.

**AI operating interface:** users start in Assistant mode, make requests in natural language, receive an interactive rendered surface, filter and edit it, open existing records in Harvest, and approve consequential actions. The assistant may also be opened as a right-side pane on conventional pages using the same conversation controller.

The assistant is not a second application and it does not own parallel business data.

### Navigation and ownership decision — one universal Assistant, existing intelligent features

**Assistant mode is horizontal across Harvest; feature pages remain vertical, domain-specific tools.** This distinction prevents duplicating the product.

- **Assistant mode = universal command center.** Its navigation is New chat, personal Conversations/History and Saved workspaces (plus a future Automations entry only when built and approved). A user can ask questions spanning People, Office, Campaigns, Communities, Social, Newsletter and other authorized modules, and receive interactive, cross-module results. The chat is not a replacement CRM screen and should not default to a duplicate People dashboard.
- **Operations mode = existing feature interfaces.** People keeps the classic CRM (records, organizations, pipelines, reports, filters, forms, imports and follow-up workflows); Office, Campaigns, Giving and other features keep their established pages and editors. AI can enhance these screens through suggestions, contextual actions, natural-language filtering and results, but must not replace them with a second full AI-only implementation.
- **Public mode = existing publishing and public-product interfaces.** Social, Newsletter, Communities, Courses and other public modules remain their canonical screens and workflows, with contextual AI enhancements where authorized.
- **One conversation engine.** The same Assistant thread may be opened from full Assistant mode or the right-hand pane in an existing feature. Do not create a separate assistant identity, thread store, orchestrator, model adapter or approval system per feature. Per-turn "Include this page" remains OFF by default and the server independently re-authorizes any context.
- **One saved surface, optional domain entry points.** Generated dashboards and working surfaces live in the Assistant's Saved workspaces. When relevant, a conventional feature may expose a shortcut to an authorized saved workspace (for example People → a pinned follow-up dashboard), but it must open the *same* saved surface, not duplicate its underlying data, authorization or UI lifecycle. Domain saved filters/views remain normal domain features; decide their interoperability explicitly rather than quietly conflating them.
- **One source of truth.** Every action from chat, a generated surface or a conventional feature calls the same approved domain services, permissions, privacy thresholds, audit and human-approval mechanisms.

**Example — People:** Asking the universal Assistant to "show everyone needing follow-up and propose tasks" creates a permission-filtered interactive People/Tasks surface that may be pinned. Opening Operations → People still opens the established CRM immediately, without requiring a chat. "Ask the assistant" in that CRM opens the *same* assistant in the side pane, optionally with user-authorized page context. A link from People to the pinned surface is optional; no second AI CRM is introduced.

**Implication for current backend builds:** AI-0b/AI-1a (provider-neutral runtime) and AI-1b (private conversations/runs) proceed unchanged. Their shared actor/ministry identity, conversation storage, model transport and idempotent run contracts are prerequisites for *both* full Assistant mode and contextual feature help. This navigation decision requires no new per-module assistant database tables, no parallel capability registry and no changes to the first backend PR scopes.

### UX states

1. **Assistant landing:** universal conversation composer, personal recent sessions and optional read-only suggested requests. Never fabricate current metrics or show a duplicate CRM/Office module landing screen.
2. **Conversation:** streamed text, tool progress, source links and interactive surface cards.
3. **Expanded workspace:** a surface opens in the main content area with responsive tables, charts, cards, filters and draft editors; the conversation remains accessible.
4. **Contextual assistant pane:** same thread and stream, compact presentations, linked to the active editor/page only with explicit user consent; full tables and editing open in the main area.
5. **Approval:** a trusted, server-generated summary of the exact change with explicit Approve or Deny. Not a model-provided button that runs an arbitrary action.
6. **Saved workspace:** a personal pinned surface in Assistant mode that can refresh authorized live data, independent of the conversation transcript; an existing feature may link to it without making a copy. Retain the layout, not unbounded copied private records.

One session should work after reload and across pane/full-view transitions. A change of ministry must clear active context, pending actions and visible data from the previous ministry.

## 2. Technical contract: the Surface Engine

### 2.1 Architecture

```text
User prompt or page selection
       |
Shared assistant controller (full mode and pane)
       |
AI run orchestration (AI SDK provider-neutral adapter)
       +---- permitted domain read tools ---> existing Harvest domain services ---> Neon
       |
       +---- surface planner ---> schema validation ---> SurfaceSpec v1
       |                                            |
       |                                Harvest Surface Renderer (React)
       |                                            |
       |                                user interaction / explicit action
       |                                            |
       +---- action proposal / trusted review ---> existing permission-checked service
                                                   + approval / audit / idempotency
```

### 2.2 Restrict model output to registered components

The model may select a presentation and propose interaction affordances, but must never return runnable UI source for the main authenticated app, arbitrary React imports, SQL, arbitrary browser scripts, secrets, or authorization decisions.

Start with a **small allow-list** of blocks: `metric`, `recordList`, `recordTable`, `barChart`, `lineChart`, `text`, `filter`, `draftPreview`, `approvalStatus`, `actionList`, `progress`, `emptyState`. Expand only with real consumer workflows. All block types and props require strict versioned Zod schemas, bounds on columns, rows, nesting and total rendered blocks. Unknown types fail safely.

### 2.2a Paid Shadcn UI Kit: the default visual building-block library

The founder has purchased a large **Shadcn UI Kit library containing hundreds of blocks and components**. Harvest should take advantage of it instead of creating parallel custom dashboards or UI components unnecessarily.

- **Design/implementation time:** check existing Harvest shared components first, then the purchased kit's catalog (`docs/plans/shadcnuikit-adoption.md` and `docs/plans/shadcnuikit-catalog-map.md`). Prefer suitable, already-approved kit blocks for dashboard cards, tables, charts, interactive filters, editors, drawers, navigation and assistant conversation UI. Adapt selected blocks to Harvest's shared shadcn primitives, Studio Admin baseline, semantic theme tokens, accessibility and responsive standards.
- **Founder approval gate:** before copying or adapting *new* visual kit items, prepare the exact registry/item names, preview URLs, intended Harvest usage, one or two alternatives and which existing Harvest component is reused instead. Obtain approval and record source, version and license/provenance as `CLAUDE.md` requires. Do not copy premium code in this documentation PR; respect the repository's existing public-repository/license decision and future privacy gate.
- **At assistant runtime:** the model may dynamically *choose and arrange registered Harvest-adapted blocks* from `SurfaceSpec`. It must not download kit source on demand, inject unreviewed premium components, execute JSX/HTML/JavaScript from a model response or bypass approved component properties and actions.
- **Product consistency:** the same kit-backed Harvest components should work in the conventional UI and in assistant-generated surfaces whenever their interaction contract fits. Avoid an AI-only design system.

This gives the assistant a rich palette of reusable building blocks without sacrificing Harvest's security model or visual consistency.

Example design shape (illustrative, NOT a committed TypeScript API):

```ts
type SurfaceSpecV1 = {
  schemaVersion: 1;
  id: string;
  title: string;
  layout: "stack" | "grid" | "split";
  blocks: Array<
    | { id: string; kind: "metric"; resourceKey: string; label: string }
    | { id: string; kind: "recordTable"; queryKey: string; columns: string[] }
    | { id: string; kind: "barChart"; seriesKey: string }
    | { id: string; kind: "draftPreview"; artifactId: string }
    | { id: string; kind: "approvalStatus"; proposalId: string }
  >;
};
```

The backend must independently resolve `resourceKey`, `queryKey`, `seriesKey` and `artifactId` against an explicit capability registry and the authenticated actor's current access. An AI-provided key must never itself grant access. Do not persist the live contents of unrestricted CRM rows inside the surface layout. Sanitized citations and allowed record links point back to canonical Harvest routes.

### 2.3 Separate three different things

- **Tool result**: server-authorized data and references; the model does not choose which fields can be read.
- **Surface description**: validated presentation configuration produced by the model or app; safe to render without executing code.
- **Action proposal**: a typed request to perform a business operation. It is not executed by rendering the surface. The server checks authorization, current record version, consent, enabled feature and approval as required.

The same interface can therefore display read-only data, a draft editor and a proposal requiring review without conflating them.

### 2.4 Persistence

Extend AI-1b and AI-4 rather than creating duplicate storage. Design normalized storage for chats, messages/parts, runs, surface specifications and revisions, saved layouts, artifact drafts, action proposals and receipts. Reuse existing approval and audit tables where they fit; do not create a second approval ledger. Store one person/ministry-scoped conversation and saved workspace regardless of whether it is opened from Assistant mode, a contextual pane, or a feature shortcut; do not create per-feature AI chat histories.

Store private surface ownership by both person and ministry. Rehydrate server-backed blocks from currently permitted data when reopened. Recheck access after role changes, disconnection, deletion, consent withdrawal, feature shutdown and ministry switching. Add optimistic versioning for edits and a clear stale/partial-data state. Define a retention and erasure contract before persisting sensitive content.

Use the AI SDK's typed UI-message data parts to stream structured states (loading, partial surface, ready, action result) with stable IDs. Avoid coupling display state to model text formatting. Persist run events/checkpoints so reconnect does not duplicate tools.

### 2.5 Capability registry

Add a model-independent, server-owned registry mapping a business capability to its input schema, output projection, sensitivity, required service permission, module activation gate, approval policy, idempotency behavior, and corresponding UI block/action descriptors.

For example:

```text
crm.searchPeople       -> authorized, redacted read -> recordTable
crm.listMyTasks       -> authorized, scoped read -> recordList
crm.createTask        -> exact human approval -> task receipt
social.createDraft    -> existing draft service -> draftPreview / open editor
newsletter.createDraft -> existing draft service -> draftPreview / open editor
```

The registry must use each module's **existing** services and server-side authorization. Never bypass CRM filters, workspace isolation, publishing approvals, newsletter consent, privacy thresholds, or financial controls to make an AI result look useful.

## 3. Delivery order: reviewable, independent PRs

### AI-OS-00 - Contract and repository gap audit (documentation first)

- Inspect current `main` and open PRs; do not treat roadmap checkmarks as implementation proof.
- Update the existing assistant product spec and architecture PRD with a short AI-native surfaces ADR. Write the `SurfaceSpec` schema, capability contract, lifecycle, pane arbitration, permission boundaries and data retention rules.
- Inventory reusable components, editor affordances, source paths and license provenance. Produce an exact kit-item approval list for the founder before implementing visuals.
- Add a requirements-to-code matrix and acceptance criteria; no runtime behavior change.

**Exit:** one reviewed source of truth, no competing shell or provider architecture.

### AI-OS-01 - Fake-data surface renderer (can be prototyped before model selection)

- Build a reusable `SurfaceRenderer` with a strict schema and an allow-list of 5-7 useful components using already-approved, Harvest-adapted shadcn/paid-kit blocks. Reuse shared components rather than implementing AI-specific clones.
- Implement loading, empty, error, permission-denied and stale-data states.
- Demonstrate a fake People-and-Tasks dashboard from a static, deterministic fixture. One view opens inline, expands and returns to chat. All actions are inert or local-only and clearly labeled as demo.
- Run a pure-schema test and a Playwright responsive/accessibility visual check.

**Exit:** a safe interactive dashboard appears without a model or live data; arbitrary markup/code is rejected.

### AI-OS-02 - Universal Assistant mode and one shared contextual pane

Dependencies: existing S6 and AI-2a/2b plus approved kit items.

- Reuse the `AppShell` mode and contextual pane infrastructure. The **Assistant sidebar contains New chat, Search/history, Conversations and Saved workspaces** (and later Automations if delivered). Do not duplicate People, Office, Campaigns, Social or other feature sections under Assistant mode.
- The existing Operations and Public navigation remains the canonical entry point for their domain-specific pages, records, editors and workflows. AI adds a shared entry point and contextual assistance, not a second frontend for each module.
- The pane and main view share one assistant thread, one run, one composer and one state controller. Do not spawn a new AI run when moving the same conversation between them or entering from People, Docs or another feature.
- Resolve sidebar, preview, editor and assistant panel collisions by one shell-level panel owner; respect the existing under-1600px arbitration in the assistant product spec.
- Responsive compact cards on phones, full-sized generated workspaces in the main view; preserve the roadmap's separate decision to redesign *all* native-phone page shells later.

**Exit:** same fake conversation and rendered surface survive pane/full mode/reload and workspace switches without showing the wrong ministry's data; existing feature navigation is unchanged and no duplicate AI feature screen or separate chat store is introduced.

### AI-OS-03 - Streaming, runs and surface persistence

Dependencies: AI-1a to AI-1d runtime, identity, quota and replay work.

- Stream text plus typed surface and tool-status parts using the pinned AI SDK version.
- Persist message and surface revisions with run ID, attempt ID, stable part IDs and cursor/replay semantics. Avoid replaying an already-executed business operation.
- Save a personal surface layout; refresh its server data under current permissions on reopen.
- Bound size, model/tool steps, parallel runs and streaming duration. Enforce daily person and monthly ministry limits.

**Exit:** cancellation and network loss do not duplicate runs or edits; saved views survive reconnect with fresh authorization checks.

### AI-OS-04 - First real vertical slice: People + Tasks, read-only

Dependencies: AI-3a's approved narrow CRM projections and privacy gates.

- Prompt: "Show my tasks and people that need follow-up."
- The assistant uses the model-facing `crm_list_my_tasks` and redacted People search from `describeModelSafeCrmTools`; hidden names never affect search results or counts (the one exception is the "too broad" error past 500 raw matches), and there is no model access to email/phone/contact notes without a separate approved scope.
- Render KPI summary, permission-filtered record table, working filters and links to canonical People/Task screens.
- Do not use fabricated metrics when the data source is unavailable. Render "No access" or "Not connected" where appropriate.

**Exit:** assistant numbers match the normal screens for the same actor/filters; cross-tenant and role downgrade tests pass.

### AI-OS-05 - First approved write, without duplicate CRM logic

Dependencies: AI-3b review card and CRM-08 hardening.

- From a People/Tasks surface, propose `crm_create_task` (then `crm_move_deal`).
- Server derives the exact canonical operation summary and expected record version. A separate person-only, origin-checked, one-time confirmation approves or rejects it.
- Execute via existing `executeCrmTool`; recheck role and target version, consume approval once, audit the result, refresh the dashboard.
- No UI data attribute, model-generated button or client-provided permission can bypass the approval path.

**Exit:** exactly one task on repeated submits, stale data and reconnects; no writes for wrong ministry, forbidden role, missing/expired/changed approval.

### AI-OS-06 - Draft artifacts and conventional editor handoff

Dependencies: AI-4a/b, AI-F0b and domain draft APIs.

- Let the assistant draft a note, social post or newsletter using the domain's actual draft schema and editor capabilities.
- Show a constrained draft preview, optional diff and Save / Open in editor actions.
- Accept/reject suggestions at field or block level in the real Harvest editor; preserve draft autosave/versioning and an unsaved-changes guard.
- Sending, publishing, ad activation, money movement, deletion and access changes retain their separate approval and activation rules.

**Exit:** same draft is visible in assistant and its conventional editor; accepted changes persist correctly; no outbound action can happen from a draft preview.

### AI-OS-07 - Cross-module compositions and saved workspaces

- First combine two safe, implemented reads: People/Tasks plus one available analytics source.
- The universal Assistant can assemble a layout spanning multiple modules, but only from authorized registered resources; each block is independently checked, bounded and refreshable.
- Add per-user Saved workspaces in Assistant mode: pin, rename, delete, refresh, readable source stamps and safe fallbacks when a module is disabled. Sharing is explicitly out of scope until there is an approved permission model.
- Conventional People, Office or other relevant modules **may surface a permission-checked shortcut to the same pinned workspace**, if approved for those pages. Do not clone the generated workspace, add per-module AI workspace stores or replace the module's normal saved views/filters.
- Reuse `StatCard`, shared charts, lists, tables, statuses and empty states instead of building AI-only copies.

**Exit:** a pinned workspace is accessible through one canonical identity from Assistant and any approved feature shortcut; switching ministry/role or disabling a module removes access immediately; no private data is embedded in an old saved layout.

### AI-OS-08 - Context-aware *same* Assistant within existing features

- Implement AI-F0b's explicit "Ask the assistant" within existing domain pages/editors, using the *same* conversation controller as full Assistant mode and the right pane; never create a new feature-specific AI chatbot or alternative People/Office/etc. application.
- "Include this page" is OFF by default **for every turn**, including when the assistant is launched from a domain editor.
- Pass typed resource/step/selection IDs; the server rereads allowed fields and never trusts a client-supplied record payload as authorization.
- Suggestions change drafts or fields only after the user accepts; preserve the traditional editor's controls, versioning, navigation and permissions. Start with Docs, then Campaigns, Social and Newsletter according to actual implemented draft APIs.

**Exit:** one assistant thread works across full Assistant mode and existing feature pages; context permissions, changed resource versions, cancel/undo, mobile keyboard/focus and ministry switch are correct; no parallel assistant or duplicate domain screen ships.

### AI-OS-09 - Reliability, QA and opt-in rollout

- Unit, integration and E2E tests for schema validation, streaming, capabilities, consent, RLS, rate/usage limits, permission downgrade, prompt injection, API tampering, optimistic edits, replay and exact approvals.
- UI QA at 360/390/768/1280/1440 plus light/dark, keyboard and screen-reader labels.
- Independent security/privacy review. Fake-data pilot first, then an explicitly approved limited ministry pilot. No live provider/production enablement without the roadmap's release and activation decisions.
- Log events, timings and cost totals without private messages, raw records, tool payloads or credentials.

**Exit:** documented evidence, rollback switch, safe defaults and independent review signoff.

### AI-OS-10 (later) - Multi-step durable workflows

- Only add long-running background behavior after the request/response and approval model works.
- Extend the existing outbox/job infrastructure. If a truly durable multi-step flow must wait for input or resume across long delays, evaluate Cloudflare Workflows; do not create a second scheduler unnecessarily.
- Make each external write idempotent and reviewable; never equate a workflow retry with approval to repeat a side effect.

**Exit:** a workflow can pause, resume, be cancelled, and recover without sending or changing anything twice.

## 4. Recommended first fully working user journey

**Request:** "Show my overdue tasks and the people I should follow up with."

1. The assistant checks the actor, active ministry, enabled capabilities and query scope.
2. An authorized read tool returns bounded, privacy-safe task and People projections.
3. Harvest renders a table with search/filter controls, task summary cards and links to the conventional record pages.
4. User selects a person and asks: "Create a follow-up task for Friday."
5. Assistant prepares typed task arguments; the server shows a trusted review card.
6. User explicitly approves; the CRM service creates *one* task and stores an audit receipt.
7. Both the AI table and conventional Tasks view show the same task after refresh.
8. User pins this dashboard. On a later visit, data is fetched again under present permissions.

This journey proves the new concept: natural language, generated interface, interaction, real domain action, safe approval, and consistency with traditional Harvest.

## 5. Implementation guardrails

- **No arbitrary AI-authored JavaScript/JSX/HTML** in the production authenticated application. Allow-list components and props, strict schema/version validation, bounded nesting/data and safe rich text.
- **No raw SQL tool**, model-chosen tenancy, browser role trust, plugin credential exposure or direct frontend-to-provider API calls.
- **No new parallel business state or module UI.** The conventional screen and assistant use the same domain service, workflow lifecycle, validation and audit. Assistant mode has universal chat and saved workspaces, not duplicate AI-native People/Office/etc. tabs; each domain's classic page gets contextual AI enhancements.
- **No unrestricted knowledge retrieval.** Explicit per-source selection, document-level permissions, erase propagation and consent gates must precede document ingestion.
- **No fabricated or cached sensitive metrics.** Cross-module screens only display authorized, time-stamped data; no real data behind an unenabled module.
- **Explicit approvals for consequential actions**, using server-derived summaries and exact args; one-time challenge, expiry, version checks, audit, idempotency and reliable receipts.
- **Privacy:** conversation, artifact, saved view, approval and run state belongs to both actor and ministry. Never retain contact details in telemetry. Retention and deletion apply to derived artifacts and caches.
- **Feature flags:** default-off separate controls for assistant visibility, live models, read tools, writes, plugins and new surfaces (names to be decided in the PRD; do not invent conflicting production flags).
- **Mobile:** preserve existing conventional mobile layouts. Make the *new* assistant and pane responsive now; the global native-app phone redesign remains later per roadmap.
- **Operations:** existing Workers/Cloudflare migration direction and Neon PostgreSQL remain. No D1 replacement, standalone model service, separate vector store or extra workflow platform is necessary for the first slice.
- **Provider selection:** use the AI-0/AI-0b capability test before committing to a provider. The model must support strict tool use and structured outputs; never assume the preferred provider already passed testing.
- **Kit approvals:** comply with `CLAUDE.md`: request exact kit item names, preview URLs, alternatives and reused Harvest components before visual implementation. Record provenance and licenses.
- **PR discipline:** small bounded PRs, fresh independent review, tests and no merge/deployment without founder approval. The roadmap limit of at most two builders at a time remains in effect.

## 6. First three PRs I would authorize for planning, in order

| PR | Purpose | Scope limit | Merge condition |
| --- | --- | --- | --- |
| PR A: AI OS ADR + gap matrix | Add the SurfaceSpec/capability/data-access model to the AI product docs and map existing components | Docs only; no dependency or code change | Founder agrees to UI/security contract and exact UI kit shortlist |
| PR B: SurfaceRenderer + fake demo | Prove 5-7 component types, responsive layout, client interactions and validation | Fake model and synthetic data; no server write | Schema tests and responsive/browser review |
| PR C: One real CRM read view | Reuse authorized read tools, stream the result into the surface, and deep-link to canonical screens | People + own tasks; no writes | Read projections, RLS, role and consent tests pass |

Then implement the approval-driven task write (AI-OS-05) and draft handoff (AI-OS-06) as separate PRs. Avoid opening a broad "make Harvest AI-first" PR.

## 7. Claude Code handoff prompt (planning only)

> You are working in `bumbmatei-sys/harvest-v2`. We are keeping the existing conventional Operations and Public interfaces, and adding a **universal Assistant mode with Conversations and Saved workspaces** within the existing AppShell. The People CRM, Office, Campaigns, Social, Newsletter and all other features retain their own canonical pages with contextual help from that **same** Assistant. Do not create separate AI versions of each feature, feature-specific chat runtimes or a second sidebar listing duplicate feature sections. Do not redesign or rewrite conventional modules.
>
> First inspect current `main`, active PRs, `CLAUDE.md`, `AGENTS.md`, `docs/prd/AI-assistant-architecture.md`, `docs/superpowers/specs/2026-11-19-assistant-product-plan.md`, `docs/design-system.md`, `docs/component-registry.md`, `src/lib/navigation.ts`, `src/components/app-shell.tsx`, `src/components/editor/editor-context.tsx`, `src/server/ai/crm-tools.ts` and relevant acceptance records. Compare actual code with the existing Harvest v2 roadmap and this proposed addendum. Roadmap checkmarks are not proof of implementation.
>
> Design an AI-native Surface Engine: the model proposes versioned, strictly schema-validated component descriptions; Harvest's existing React components render them; business data comes only from authorized existing domain tools; business writes use existing services and trusted approvals. Support the same conversation in full Assistant mode and a contextual right pane, with a persistent, refreshable interactive surface and mobile-safe display. Keep the provider-neutral AI SDK architecture and Cloudflare/Neon direction.
>
> Produce (1) a verified requirements-to-code gap matrix; (2) a proposed ADR/schema and capability/action contract; (3) a dependency-ordered series of small PRs with explicit scope, source files, tests and exit gates; (4) a list of existing shared UI components and exact candidate items from the purchased Shadcn UI Kit catalog, including names, preview links, alternatives and founder approval requirements; (5) privacy/consent/security and tenancy hazards; (6) the smallest first end-to-end fake-data and CRM read-only demonstration. Prefer the purchased kit and shared Harvest components for visual blocks, but allow only vetted, registered blocks in the assistant runtime.
>
> This is a **planning-only** request. Do not implement visual components before kit approval. Do not install dependencies, add database migrations, merge, deploy, enable providers, send messages, publish, or process real data. Flag conflicts or stale assumptions explicitly. Do not exceed two active builders at once.

## 8. Success criteria for the product concept

The new architecture should demonstrate all of the following together:

- A single request can create an interactive, useful dashboard (not a Markdown-only answer).
- Controls in that dashboard really filter/sort/edit/select using Harvest-owned behavior.
- The same view can be reopened and refreshed safely after reload.
- A draft or action is reflected in the existing conventional Harvest module.
- The assistant cannot bypass permissions, privacy rules, approval gates, domain activation or consent.
- The chat/pane/full-view experience behaves as one product on desktop and phone.
- Assistant mode is the universal cross-module command center; People and other tabs remain their existing complete domain interfaces with optional help from that same assistant. No duplicate module screens, chat stores or business services.
- Removing the AI feature leaves the conventional Harvest app operational and its data intact.

**Decision recommended:** preserve the original roadmap, add this as an AI UI/surfaces track, prioritize documentation plus a fake-data rendering proof, then prove one read-only CRM vertical slice before any cross-module automation or live writes.