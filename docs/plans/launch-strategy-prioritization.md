# Consolidated execution and launch plan

Companion to [Launch strategy PRD](../prd/launch-strategy-prioritization.md). Product direction, not implementation authorization. Chief of staff maintains one evidence-based release backlog. Read AGENTS.md, CLAUDE.md, current design system, acceptance records and latest exact head; do not assume earlier design PRs merged. No date or implementation percentage inferred from document count.

## 1. Source reconciliation and decision ownership

Start with [Professional V1 launch contract](../prd/professional-v1-launch-scope.md), [prior delivery audit](professional-v1-audit-proposal.md), [Cloudflare migration](../prd/cloudflare-infrastructure-migration.md) and [HC-02 activation register](../decisions/hc-02-activation-gates.md). The November 9 core six systems, November 16 additions and November 20 ads direction must be reconciled, not discarded. HC-02 policies approved November 27, activation off. Current release contract and explicit founder decisions govern until formally updated. Inspect actual main, open PRs, migrations, tests, current staging flags, dependencies and unresolved bugs. No real data or provider test merely to audit.

| Design PR | Shared dependency and delivery contract |
|---|---|
| [#586 mobile](https://github.com/bumbmatei-sys/harvest-v2/pull/586) | Shared nav registry, projects/records, permission-aware views, smooth transitions. Phone presentation, not separate backend. |
| [#587 desktop](https://github.com/bumbmatei-sys/harvest-v2/pull/587) | Same registry/data; retain floating sidebar/Studio Admin, context inspectors and keyboard controls. Coordinate with mobile, no competing shell rewrite. |
| [#588 personal](https://github.com/bumbmatei-sys/harvest-v2/pull/588) | One identity, voluntary communities/learning, private notes and public directory projections; free personal independent of billing; directory depth separately prioritized. |
| [#589 pricing](https://github.com/bumbmatei-sys/harvest-v2/pull/589) | Entitlement/cap design informs all writes from beginning; no charge until approved. Validate plan economics and separate three money flows. |
| [#590 onboarding](https://github.com/bumbmatei-sys/harvest-v2/pull/590) | Actual identity/tenant creation, same contextual routes, meaningful first action and invitation return; requires stable working surfaces. |
| [#591 public identity](https://github.com/bumbmatei-sys/harvest-v2/pull/591) | Shared public projections/brand/blocks and canonical content; respect #568, visibility/consent, domain gates. |
| [#592 workflows](https://github.com/bumbmatei-sys/harvest-v2/pull/592) | Canonical initiative identity, relation contracts, existing task/event/roster/finance services, acceptance journeys, manual links first. |
| [#593 portability](https://github.com/bumbmatei-sys/harvest-v2/pull/593) | Existing import/export, privacy and recovery, backup drill; supports migration/onboarding without duplicate data systems. |

Coordinate #571 campaign plan, #566 Settings, #567 CRM, #568 ministry page and subsequent replacements. Resolve project vs campaign vs task container identity, configurable tabs vs approved six-tab campaign plan, permissions, role names, pricing/quotas, free vs paid public features, Office/AI/social/newsletter/website minimum launch depth and directory/creator release timing. Preserve earlier approved component kit and source contracts. No fork of nav or schema per PR.

Inventory template (one row per actual requirement): requirement ID; PR/spec link; scope class (alpha/pilot/public/commercial/later/pending decision); exact route/service/table/component; current evidence (commit/test/screenshots); state; feature gate; gap; dependency; owner; proposed smallest PR; acceptance journey; security/privacy review; activation owner. States: planned, partial, implemented, verified, deployed-disabled, activated (each separately evidenced); do not conflate. Record N/A reason with reviewer. Deduplicate rows by canonical capability and link multiple consumers. Record existing functionality as reusable, not rewrite. Validate all eight design references against current TypeScript/shadcn versions, correct temporary route imports (from src/app/<review>/page.tsx use ../../../docs/...), check both devices/light-dark and report limitations. No temporary production review routes. Mockup compilation is not feature readiness.

## 2. Consolidated dependency sequence

Logical graph (planning may be parallel; not a promise of implementation order):
- A0: scope/inventory + shared ADRs, privacy/permission/entitlement policies, release gates.
- A1: canonical records and shared service migration, restore/security foundations and synthetic task/event/expense proof (#592/#571); avoid duplicate migration.
- A2: shared navigation/context/action components (#586/#587) and personal identity/learning shell (#588), using A1 contracts; permission and plan gates server-side.
- A3: core domain vertical slices, personal access/public projections (#591), manual handoffs, source-aware reporting; use actual working editors.
- A4: onboarding (#590) and import/export (#593) entry into complete workflows, migration assistance and feedback; basic cap enforcement shaped by #589 from A1, not postponed.
- A5: integrated readiness and approved-scope pilots, performance, support/incident runbook, recovery drill.
- A6: free public rollout after go/no-go, separately paid SaaS activation after LLC/legal/provider and cost validation. Later scope stays gated.

| Package | Proposed deliverable | Primary dependency/exit evidence |
|---|---|---|
| L0 scope/evidence audit | Current source matrix and acceptance map, owner assignments, exact launch decisions and risks | Founder-reviewed ADRs, no invented completion |
| L1 reliability foundation | Auth, RLS/grants, feature gates, retention/keys/consent evidence, safe environment, monitor and restore drill | Security and recovery tests, separate activation off |
| L2 shared initiative vertical slice | Coordinate #571: one project, shared task, linked event, ledger expense; preserve legacy IDs and permissions | Canonical cross-view IDs, retry/rollback, no duplicate record |
| L3 unified UX | Shared navigation/action registry, mobile transitions, desktop floating sidebar, personal shell; workspaces not extra dashboards | Responsive, a11y and real route/permissions tests; measured performance |
| L4 primary workflows | CRM, project/team/events, finance, communities/free learning, approved publishing, public identity; manual handoffs | #592 E2E-WF-01–08 at approved depth, synthetic adapters for gated steps |
| L5 onboarding and migration | Goal routes, presets, invitations, CSV reuse/authorized export, contextual empty states | First action, resume/idempotency and safe import/export tests |
| L6 scope exceptions | Verify required Office/newsletter/website/blog/AI/ads minimums, readiness/flags; reconcile pending scope | Individual PRD/review and acceptance; advanced depth not silently required |
| L7 pilot tools | Lean feedback, support/incident workflow, cohort tracker, onboarding assignments | No sensitive diagnostics; actual support owner and approved pilot agreement |
| L8 closed beta / early access | Observed tasks, defects, retention and cost baselines, repeated synthetic and authorized pilot testing | Evidence-based cohort gates, no critical unresolved defects |
| L9 public release | Exact-head approval, environment/flag checks, restore/rollback, support coverage, legal/privacy and truthful marketing | Explicit public free launch go/no-go |
| L10 commercial release | Typed catalog/quota, Dodo SaaS lifecycle, verified margins, pricing UI and support | LLC, separate founder approval, checkout/cancel/failure/idempotent webhook tests; no unrelated commerce activation |
| L11 expansion | Approved automation, directory depth, integrations, enterprise, secure offline or commerce | Independent scoped gate; no automatic release |

Reorder/skip completed packages after audit, no artificial PR counts or fixed dates. Existing product/infra work may continue in parallel if contracts stable and individually authorized. No new scope by implication. Production hosting cutover is independent; current approved runtime remains viable fallback. Do not combine irreversible migration, hosting switch and public rollout. New schema migration expand/backfill/parity/switch/contract, independent review and rollback for writes after cutover, no production migration without separate approval.

## 3. Delivery operating model

Four lanes: product, reliability, infrastructure, launch readiness. Assign accountable human owner, builders, independent reviewer, one decision-maker per shared contract, limited WIP (propose one primary active slice per lane, adjust to actual staffing). Daily/asynchronous issue status with evidence; weekly founder review of blockers, scope requests, quality, costs, customer learnings. No need for founder to supervise each line of code. Use existing issue/roadmap system; no duplicate ticketing platform. No real sends or acquisition actions authorized by plan.

Every implementation PR states source requirement and exact head, scope/non-goals, reused contracts, schema changes, data/permission/readiness impact, synthetic tests, responsive screenshots, performance where applicable, rollback/flag, independent review and owner. No merger solely by automated checks; apply existing release review rules and explicit authority. PR preview isolated; staging integration tests use synthetic fixtures; approved production pilot restricted cohort and flags. No production secrets in previews or untrusted CI. Feature flag evaluated at server action and job execution, not visual hiding. Record deployed-disabled vs activated separately.

Scope intake template: request; evidence (security/approved journey/adoption blocker); user impact and severity; minimal change; alternatives/workaround; launch dependency; cost/time estimate by builder; approval. Defer anything without evidence to future backlog. Maintain exceptions in authoritative contract, not scattered chats. Incident Sev0–3 separate from priority P0–3. One reproducible bug ticket per issue, assign severity and owner; acknowledge, triage, reproduce, fix and regress, safe communication. No critical or major blocker accepted by cohort expansion.

## 4. Phase checklist and release runbook

For each candidate, create versioned release record: exact commit/build, environment, audience/countries, feature/plan flags and permitted actions, dependency status, synthetic/approved pilot test evidence, security/privacy review, measured performance and restore evidence, operational owner, known issues and exclusions, rollback and approval. Distinguish mandatory pass vs reviewed N/A; a numeric readiness score is not a gate. Test all enabled surfaces and actual disabled states. Stop on tenant leak, lost/corrupt data, unauthorized communication/payment, repeated critical outage, missing incident coverage, failed restore/release checks. Close affected capability safely; incident owner and approved escalation; preserve evidence without exposing sensitive data.

Before public: validate identity/role/consent and retention implementation, media/storage safety, actual approved country/age scope, privacy/legal review, billing gates OFF for free launch, no claims of unavailable paid/directory/provider features; exact-head E2E on supported phone/desktop and network matrix; restore DB+object storage with erasure replay in isolated approved environment, measured RPO/RTO, error/latency/queue alerts, support and rollback owner. Rehearse feature disable and restore; migrations need separate authority. Gradually admit cohort, monitor agreed windows and incident thresholds, stop or roll back safely if evidence regresses. Founder release approval separate from deployment and activation. No unapproved real data in staging, no automatic real external effects.

## 5. Pilot program and acquisition operations

Use one simple opt-in tracking sheet or approved CRM with minimal business-contact data; owner, source/permission, persona, workflow need, invited/accepted, onboarding date, first action, last meaningful activity, blockers, next agreed contact, opt-out. Do not store sensitive ministry participant details. Never infer marketing consent from giving, membership or directory presence. Deduplicate workspaces; ensure lawful outreach and suppression. No import of private lists or unsolicited sends from plan.

- Recruit 5–10 design partners via trusted existing relationships; use proposed 10-person mix in PRD, adjust for real demand. Explain beta limitations and data scope, get explicit participation. Synthetic scenarios until activation.
- Session: short discovery interview on current tools, pain and repeated workflow; let user attempt persona tasks without coaching, record success/time/errors/help; assistance after observation; conclude with next action and voluntary follow-up. Obtain separate consent for recording/screenshots and redact; avoid recording private data. No claim of testimonials until authorized.
- Weekly cohort review: newly eligible, activated, retained, independent task success, top repeated blockers, support burden and costs. Fix and regression-test highest severity; expand only after gate evidence and staffed support. 20–30 total, then 100 retained/active. Report actual churn and sample size. Do not gate spiritual participation or pressure referrals.
- First 10 personal, next 20 introductions, next 70 approved network demos and tailored outreach; public workflow content, verified migration and opt-in growth loop. Track actual source, cost and retained ministries; not a lead quota or mass send. Paid ads deferred until approved unit economics/retention. 
- Founding benefit only approved cap/expiry; no lifetime plan or hidden auto-conversion. Case study optional and separately approved. Marketing page demonstrates real workflow, current plan and limits; no unverified endorsement, claim, partner logo or fake screenshot.

## 6. Founder dashboard / beta feedback implementation

Prefer existing admin reporting and support channel, add minimum approved UI if needed. Dashboard is internal staff capability with role-scoped aggregates, not normal workspace UI, no raw ministry/private records. Metric contract version, source, timeframe, numerator/denominator and freshness, exclusion of tests, small-cohort suppression, no spiritual metrics. Define cohort events per PRD before collecting; use consent and privacy review, no new personal telemetry by default. Separate actual vs synthetic fixtures and unknown/not measured states. No metric score can pass mandatory gates. Access audit and retention, no cross-tenant record browsing. Implement first as report if adequate; defer fancy dashboard.

Feedback entry: existing profile/help menu, issue/suggestion/support/changes/known issues, sanitized route template/version/device and correlation ID only with user review; screenshots optional and redaction, no automatic private data. Store/route to approved support only, access control, retention, safe attachments and abuse limits. Link issue/defect evidence to release record, no sensitive diagnostics in shared ticket. User-visible status and workaround where safe. No new paid external service without authorization.

## 7. Business and metric verification

Validate #589 assumptions with observed provider bills and usage distributions, not external price estimates copied from old docs. Include personal free cost, workspace cost, support, infrastructure, AI/media, newsletter/social, moderation, fees, discounts, salaries and acquisition. Budget/spend alert and approved hard caps. Track MRR, actual paid conversion after billing, churn and support; separate donations/commerce from SaaS. Use scenario formulas in reference, no forecast. At 600 prospects under initial example, ~65 retained, ~3 paying after approval, 919 prospects expected for 100. At 100 active/5% paid and modeled costs contribution -$435; at 1,000 +$150. Test calculations independently; fractional expectation and rounded actual cohorts distinguished. Do not claim profit or promise pricing before cost/legal validation.

## 8. Acceptance and open decisions

Acceptance: source-backed unified roadmap with no duplicate service work, all approved release scope reconciled; required gates pass with exact evidence before phase expansion; core workflows #592 and import/export/recovery #593 tested; no security/consent/provider gate bypass; support and incident ownership defined; measured performance and actual cohort reporting, no fictional numbers; verified marketing claims; legal entity and separate SaaS activation, no conflation of payment flows. Review TSX locally, unit test calculator and metrics definitions, integration/RLS and E2E, a11y/day-night screenshots; no live data in CI. 

Decisions needing founder/owner review: final public-release scope and explicit exceptions, project ADR and unified nav mapping, countries/age and privacy gates, approved pilot participants/real data, support/on-call staffing, recovery targets, metric windows and cohort sizes, entitlement/cost/annual price and founding benefits, legal entity/commerce/donation providers, public launch and paid activation timing, Cloudflare cutover. No launch date assigned. Final product constitution remains separate upcoming document; scope freeze proposed after approval. 
