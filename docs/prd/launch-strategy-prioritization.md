# Harvest V2 — Launch strategy and prioritization

**Date:** 15 December 2026  
**Status:** Founder-endorsed strategic direction for review. Proposed cohort sizes, metrics, priorities and economics require validation; this document does not approve any implementation, merge, production migration, deployment, collection, real communication, payment or provider activation.  
**Scope:** Professional ministry and free personal experiences, mobile and desktop, beta to public and commercial launch, customer acquisition and sustainable operations.  
**Execution:** [Consolidated implementation and launch plan](../plans/launch-strategy-prioritization.md).  
**Authority:** [Professional V1 launch contract](professional-v1-launch-scope.md), its later dated exceptions, [HC-02 activation register](../decisions/hc-02-activation-gates.md), and explicit founder decisions govern until reconciled and approved. This PRD proposes release sequencing, not silent removal of approved requirements.

## 1. Launch objective

Harvest has enough product vision. The risk is disconnected or unreliable functionality. Target a **Minimum Lovable Product (MLP)**: polished, responsive, coherent and capable of completing useful ministry work, rather than a collection of half-functional screens. An MVP may suffice for internal synthetic testing; the complete ecosystem is a longer-term vision, not a condition for first pilots.

North star: ministries regularly complete real, meaningful ministry work through one connected experience. Measure actual adoption and outcome completion, not registration totals, number of implemented pages, spiritual activity or unverified percent complete. Do not equate reports, participation or donations with spiritual worth. Launch only the supported scope, clearly label unavailable features and avoid broken entry points.

## 2. Initial audience and positioning

Prioritize missionaries and evangelists (outreach, relationships, mission projects, partners and discipleship), then small churches and ministries/nonprofits. Christian creators are a secondary acquisition audience; free course and community delivery already belongs to core product scope. Large churches and denominations later, after reliability, migration and administration prove sufficient. One shared application and permission model; no separate forks for audience.

Proposed positioning: **Your ministry. Together in one place.** Organize your work, reach people, build relationships and make disciples — with one connected platform built for ministry. Use practical demonstrations of approved workflows, not a feature dump. Homepage covers vision; audience pages show actual successful journeys for churches, evangelists, missionaries and ministries. CTA "Get started for free" and "No credit card required" only once corresponding signup is available. Before then use truthful waitlist or approved pilot invitation. No paid feature or integration claim until readiness is demonstrated. Do not claim ministry endorsements, testimonials or results without permission.

## 3. Priorities and scope reconciliation

| Priority | Proposed depth |
|---|---|
| P0 non-negotiable foundation | Auth/recovery, identity, tenant isolation, consent and role enforcement, shared canonical records, mobile/desktop navigation, performance, reliable backups/restore, monitoring, privacy/deletion, first-action onboarding |
| P1 coherent core ministry experience | CRM/contact imports/follow-up, projects/tasks/boards/campaigns and teams, events/calendar, confirmed giving records and external links/budget, free communities/courses/resources, basic public identity/links, approved social/newsletter/website workflows |
| P2 growth and expansion | Additional cross-channel inbox, user-configurable automations, global church map and ministers directory, advanced website customization, contextual AI depth, broader archives/migration/restoration |
| P3 mature ecosystem | Enterprise networks, advanced commerce/coaching/memberships, secure offline sensitive intake, complex integrations, cross-workspace reporting |

This matrix describes suggested depth, not a blanket de-scoping of existing launch systems. November 9 core contract: CRM; donations/finance; campaigns/events; communities; courses/products; social scheduler and inbox. November 16 directions include connected email/calendar/files, newsletter, link-in-bio, website builder, native blog/articles and distribution, documents/spreadsheets and AI assistant, each subject to its own review. November 20 adds ads within social, subject to separate review. Preserve those commitments in authoritative scope. Clarify minimal launch-capable Office, AI, website and other exceptions vs advanced post-launch depth with founder before altering launch boundary. Discovery/creator-specific release classification must be reconciled with current decisions; directories and advanced automations/offline do not silently become blockers. Feature complete and active are different. Existing working capabilities may ship earlier after evidence and approval. No unsupported or nonfunctional entry points.

Scope freeze after final product constitution: new work enters active roadmap only if it resolves security/compliance/data-integrity/reliability risk, an approved incomplete core journey, or documented meaningful pilot adoption/payment blocker. Record evidence, minimal solution, dependencies, cost/delay, responsible owner and explicit approval. Other requests go to future backlog; preserve specs. No broad rewrite for aesthetic preference or speculative feature.

## 4. Six gated release phases

Cohorts are cumulative ministry workspaces, not additive. Dates are intentionally not promised. Real-data pilots require relevant privacy/security/operational clearance before use; before that, synthetic fixtures only.

| Phase | Cohort | Goal | Exit evidence |
|---|---|---|---|
| Internal alpha | Founder/builders | One coherent Harvest; consolidate PRDs, bugs, navigation, shared records and performance | Source gap matrix, approved scope/architecture, critical paths pass synthetic E2E, no unresolved critical issues, isolated staging |
| Design partners | 5–10 ministries | Founder-led onboarding and observed tasks, genuine needs | Approved pilot scope, independent users complete selected workflows, pain points triaged, consent/support ready |
| Closed beta | 20–30 total ministries | Independent onboarding, repeated use, diverse devices/roles | Stable core journeys, no critical/major blocking defects, documented costs and support capacity, retention trends |
| Early access | 100 retained active ministries | Validate retention, operation and acquisition | Cohort evidence, support/incident ownership, usage economics, capacity and recovery drill, release review |
| Public launch | Open registration | Reliable free experience and truthful public positioning | Approved scope/flags, legal/privacy/security reviews, performance, backup/restore, monitoring, support and founder go/no-go |
| Commercial growth | Paying ministries | Validated willingness to pay and sustainable unit economics | LLC and separately approved Dodo billing, prices/caps validated, checkout/cancel/failure tests, clear invoices/refunds/support |

Public free launch and paid activation separate; paid features stay off before LLC and explicit approval. Dodo Payments SaaS only, commerce and donation processors independently undecided. Existing external giving links and recorded gifts are not processed payments. Ads customer-funded at network, no Harvest ad spend intermediary. No real collection, messages, referrals, invites, publishing or payments merely because cohort expands. Scope-specific feature readiness and separate founder approval required for each. HC-02 five policies approved 27 Nov 2026, activation remains off; policy, DPIA, privacy/legal/security review and implementation evidence still required. Adult-only policy and approved country scope apply; no rollout to additional jurisdictions/minors without review.

### Founding Ministries

Example 10 design partners: 3 missionaries, 2 evangelists, 3 churches, 1 creator, 1 nonprofit; adjust by actual eligible demand, not quotas. Select genuine need, decision-maker willing to participate, a recurring workflow, capacity for feedback and approved privacy/region. Start with synthetic exercises and explicit participation agreement. Personally onboard, record current tools and desired outcome, observe first session, weekly check-ins during pilot where useful; do not make coaching mask usability failures. Offer direct support, optional early access and time-limited professional allowances only where financially sustainable and separately approved; clear expiry/caps, no automatic billing or lifetime commitments. Optional, separately consented case study, attribution and publication review; no pressure to endorse. Participants can leave and export authorized records.

## 5. Formal launch readiness gates

All applicable mandatory gates must pass with evidence for exact release head/environment. A checklist percentage is planning convenience, never authorization or substitute for a failed gate. Gate owner, evidence link, reviewer, environment, date, scope, status (not assessed/blocked/pass/not applicable with reason), expiry/recheck, rollback and explicit approval. No critical issue accepted by waiver; scope reduction only by founder-approved safe disablement, truthful UI and tested fallback.

| Gate | Evidence |
|---|---|
| Security/privacy | Tenant/role isolation, protected sensitive data, purpose-specific consent, revocation and erasure, retention jobs, DPIA and appropriate review, independent security review, restricted intake policy and activation off unless approved |
| Product | Unified navigation, real shared records, core E2E workflow evidence #592, no dead-end features, self-service onboarding, import/export, error/retry |
| Performance | Device/network test matrix, warm navigation feedback p95 target <100ms, 60fps gesture target, INP p75 <=200ms proposed, large-list and project responsiveness, no critical memory regression |
| Infrastructure | Staging/prod isolation, measured backup/restore including files and erasure replay, alerts, operational ownership, rollback/migration rehearsal |
| Support/business | Approved product scope, pilot feedback and known issues, support/incident runbook, actual usage costs and validated plans for billing, legal/provider gates for enabled features, explicit release approval |

No measured completion percentage or launch date assigned until actual current-code audit and pilot evidence. Legal/security/activation status is not inferred from a merged PR.

## 6. Beta feedback and support

Profile menu → Harvest Beta / Help: Report a problem, Suggest improvement, Contact support, What's new, Known issues. Use existing feedback/support system if present; if absent start lean with approved manual form/support channel, not a new launch-scale subsystem. Report fields: category, description, expected/observed behavior, optional screenshot, optional safe diagnostics (version, browser/device class, sanitized route template, correlation ID). Review exact attachment/payload before sending. No automatically attached CRM/contact IDs, pastoral notes, response contents, personal messages, auth tokens, file contents, precise GPS or confidential URL params. Access-controlled storage, redaction, retention, spam limits, user confirmation. Avoid capturing secrets through recordings. Keep support ticket and product analytics separate. No support impersonation, unrestricted staff data access or unapproved external data transfer.

| Class | Example | Response |
|---|---|---|
| Sev0 critical | Data leakage/loss, unauthorized payment or sending | Stop affected capability, invoke incident runbook, protect data, notify responsible owner; no cohort expansion |
| Sev1 major | Login failure, cannot complete primary workflow | Prioritize fix and regression before affected cohort expands |
| Sev2 moderate | Workaround exists | Triage scheduled maintenance |
| Sev3 minor | Cosmetic/friction | Normal backlog |
| Feature request | New capability | Evidence-based scope review |

Severity is incident classification, not roadmap P0–P3. Repeated blockers across users matter more than one large wishlist. Deduplicate reports, link to reproducible evidence, owner and issue; acknowledge, triage, fix, independent regression verification and communicate safe known issue/workaround. Never publish sensitive incident details. Define on-call owner, escalation/coverage, contact channel and realistic support response expectations before live rollout. No broad rollout if nobody can respond. Founder unavailable during ministry commitments: designate responsible operator and stop rules; no autonomous deployment/activation without authorized approver.

## 7. Pilot testing and customer success

Use approved synthetic fixtures for all gated exercises. For each persona, observe a task session without coaching (help offered only after recording blocker, never withhold safety guidance). Capture task success, time, navigation errors, assistance, reason for abandonment and severity; follow up on real use only after gates. No sensitive respondent or spiritual activity in recordings/telemetry.

| Persona | Example assignment (approved or synthetic scope) |
|---|---|
| Evangelist | Create outreach project; organize tasks/team; prepare event/response form; test permitted follow-up; prepare report |
| Missionary | Mission trip; authorized partner import; fundraiser/budget; sample expense; partner update draft |
| Church | Contacts; gathering; volunteer schedule; community; visitor follow-up |
| Creator | Free course; lessons/resources; community link; student enrollment; progress |
| Nonprofit | Initiative; tasks/team; funding goal; expenses; report |
| Believer/minister | Eligible church discovery; optional join/free learning; private notes remain private; opt-in service inquiry/acceptance without automatic role |

Track first session, next meaningful action, day-7 and day-30 cohort retention, interview reasons, successful recovery. Use master scenarios in #592 rather than invent disconnected tests. Test owner/admin/limited roles, separate tenants, free caps, mobile/desktop and slow/interrupted network. Do not judge users on course completion or beliefs. Pilot feedback informs small prioritized fixes; no scope expansion without evidence.

## 8. Founder dashboard and metrics

Internal restricted dashboard; only safe aggregate operational metrics, explicit sample sizes/time windows, source/status and data freshness. No invented numbers, religious profiling, raw personal content, sensitive cohort drilldowns or tiny cohorts that identify people. Honor policy pack suppression. Existing analytics/observability reused. Start with simple approved report or manual cohort tracker; dashboard not a separate release blocker.

Proposed definitions (review before instrumentation):
- Eligible signup cohort: newly created non-test ministry workspaces with approved scope; exclude synthetic/test/demo and duplicates, report exclusions and denominator.
- Activated: first successful meaningful canonical action (e.g. create real project/contact/event/course, record permitted expense) within defined first 7 days; workspace creation/login alone excluded. Time-to-first-action from signup completion; report distribution, non-activators and sample size, not only fastest users.
- Active ministry: unique workspace with at least one approved meaningful operational action in trailing 7 days; counting once across devices/users/linked views. Report 30-day activity separately. Retained: activated cohort with meaningful activity in days 7–13 and 30–36 after signup respectively (denominator activated cohort mature enough for window; report signup-cohort retention separately). Explicit version of definition and dates, do not mix cohorts. Personal app metrics separately and privacy-reviewed, no faith score.
- Core workflow success: independent completion of assigned applicable tasks without staff assistance, count attempts and eligible tasks, failures and sample size. Critical issues unresolved count and severity, support backlog/response and incident trends.
- Paid conversion: active eligible ministry workspaces with paid active subscription / active eligible workspaces, after approved billing. Also signup-cohort conversion and churn separately. MRR net of discounts (annual normalized); no commerce/donation volume in SaaS MRR. Gross contribution, vendor costs, free personal/tenant cost and support.
- Performance: instrument actual p95 feedback and frame timing on representative devices, p75 INP, network/error/timeout and memory, distinguish warm/cold.

| Proposed initial target | Threshold |
|---|---|
| First meaningful action | under 5 min target; report p50/p95 and non-activation |
| Activation | >60% |
| D7 retention | >50% |
| D30 retention | >35% |
| Independent core pilot workflow success | >90% |
| Unresolved critical security/data loss | 0 |
| Warm navigation feedback | p95 <100 ms |
| Gesture animation | 60fps target |
| Paid conversion | initial 5%, only after activation |

These are hypotheses, not external benchmarks, guaranteed outcomes or present metrics. Small cohorts show numerator/denominator and uncertainty. Recalibrate with pilot baseline; never use metrics to waive hard security gates. Founder dashboard sample in prototype is fictional.

## 9. First 100 retained ministries and acquisition strategy

Cumulative milestones: first 10 via existing founder-led relationships, next 20 via introductions/referrals, next 70 via eligible networks and tailored outreach. Cohorts may overlap; dedupe, attribute first source with consent, count unique active/retained workspace not leads or accounts. No guarantee that 100 prospects yields 100 active customers.

Channels:
- Personal relationships: direct conversation, identify workflow problem, offer a short demo and personal onboarding.
- Introductions: ask satisfied participants if they want to introduce relevant ministry; permission first, no elaborate affiliate program or unsolicited referral enrollment.
- Ministry networks: seek permission for demonstrations/workshops with churches and mission/evangelism networks; no assumed endorsement or access to private member lists.
- Direct outreach: individually relevant, legitimate lawful contact source, identify Harvest, easy opt-out, suppress declined/unsubscribed, no bulk scraping or religious profiling; comply with destination law and consent requirements. No real sends authorized.
- Content: practical guides and videos on organizing projects, follow-up, discipleship and fundraising, clear actual capability, approved case studies.
- Organic: free public profile/link-in-bio, eligible public courses/events/community/Discover pages; optional free accounts and voluntary participation, no forced signup, spam or tracking without consent.
- Migration: authorized CSV import and assistance per #593 lowers switching friction.

Proposed funnel calculator: prospects x signup rate x activation rate x retention rate; retained x paid conversion after billing. Example 600 qualified prospects x 25% signup x 67% activation x 65% retention ≈ 65 retained, ~3 paying at 5%; rounded at display, actual cohort counts integers. To expect 100 under same assumptions need ceil(100/(.25*.67*.65)) = 919 prospects, not a promise. Track channel effort, qualified leads, signups, activation, retained, conversion, CAC/payback after enough data. No large paid advertising until activation and retention validated and acquisition budget approved.

## 10. Financial sustainability

Use #589 proposed Free/$19/$49/$99 and 70/25/5% paid mix (Starter/Professional/Organization) → $30.50 weighted monthly price before discounts. Personal permanently free. Restricted Free ministry prevents permanently expensive bundled external services. Price/add-on caps, costs and commercial rates remain hypotheses; no charging now. Dodo only SaaS after LLC/approval. Paid founder benefit time-limited/capped; no lifetime plan. Sponsorship and regional affordability per #589 require reviewed terms.

Illustration: 100 active ministries, 5% paid, 5 paid x $30.50 = $152.50 monthly subscription revenue; at $0.50 free direct cost, $8 paid direct cost and $500 fixed monthly cost, expenses = $587.50, contribution = -$435. At 1,000 active, same assumptions, 50 paid, $1,525 revenue, $1,375 expenses, $150 contribution. Not forecast, excludes taxes, discounts, acquisition, churn, other revenue, and any unmodeled salaries/operations. Include personal free users' costs explicitly in fixed/direct cost or separate model, not omitted/double counted. At 100 active validation matters more than profit. At fixed $500, simplified break-even active count at exact 5% mix ≈ 770 (continuous approximation, integer cohorts differ). With other overhead/costs, results change.

Measure social connection provider marginal cost, newsletter volume, storage/video delivery, AI, compute/DB, map/geocoding, support, moderation, retention and payment fees. Check signed vendor terms/actual usage before committing limits, annual discounts and gross margin. Set budgets/alerts and explicit spending caps; no surprise overage. No automatic funding/spend or paid provider activation. Paid acquisition only after approved unit economics and retention. Use scenario rather than false revenue prediction.

## 11. Execution, ownership and release policy

Four lanes: Product (shared workflows/UI), Reliability (bugs/performance/testing), Infrastructure (security, backups, hosting/runtime), Launch readiness (onboarding, pricing, support/legal, acquisition). One accountable owner each, bounded WIP, one chief-of-staff coordinated backlog, shared architecture decisions before competing changes. Developer owner and independent reviewer separate. Founder owns product/strategic decisions, customer relationships, scope/activation and business; builders own routine implementation, regression and triage within approved authority. Proposed founder Harvest-time split after beta: 30% customer relationships, 25% direction, 20% growth, 15% testing, 10% operations; adjustable based on actual capacity. Ensure real incident/support coverage during founder absence. Do not hard-code personal schedule into repo.

Environments: development → PR preview → integrated staging synthetic → approved restricted production pilot → public production. Separate credentials/data/hosts/queues/provider flags, no preview prod data, fail-closed QA bypass. Feature flags by environment/tenant with actual server enforcement, safe off-state and rollback. Release exact-head reviewed changes, compatibility migrations and tested recovery; no automated production deployment from untrusted PR. Preserve Cloudflare migration as independent lane and current runtime rollback; do not force untested cutover into launch. Read [Cloudflare migration PRD](cloudflare-infrastructure-migration.md). No deployment/activation authorization.

## 12. Consolidation and milestone acceptance

Earlier PRDs #586–593 are shared product design, not independent programs or merged code. [Consolidated plan](../plans/launch-strategy-prioritization.md) maps dependencies and decision register. Audit current main/open PRs/migrations and acceptance evidence, classify planned/partial/implemented/verified/activated, resolve overlap #571 and #566–568, exact architecture and scope before scheduling. Validate TypeScript mockups and correct any reference issues; actual components/kit rules still govern. No implementation completion percentages based on document count.

Milestones: one coherent Harvest; 10 satisfied ministries (self-reported satisfaction + observed repeat use, not a fabricated rating); 30 active ministries; 100 active/retained ministries (define window); first 10 paying ministries after activation; 1,000 active ministries with repeatable acquisition and stable operations. These are milestones, not dates or guaranteed sequence of revenue. 
Acceptance: all phase gates have scoped evidence and owners; pilot tasks and workflow scenarios pass at approved scope; feedback privacy and incident response tested; dashboard definitions and source checks; acquisition consent/opt-outs and accurate claims; costs/plan caps and payment lifecycle verified before monetization; release/rollback/restore rehearsed. Independent review, exact-head CI and founder approval required. No real data collection/sending, billing, merge, migration or deployment authorized by this PRD.

[Interactive design references](../design/launch-strategy/README.md) include priority tabs, cohort phase view, readiness checklist, beta feedback and pilot tasks, illustrative founder dashboard, acquisition/financial calculators, growth and execution diagrams. Local fictional state only.
