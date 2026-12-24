# Harvest V2 — End-to-end ministry workflows

**Date:** 15 December 2026  
**Status:** Founder-endorsed product direction for review; master workflow acceptance contract, not implementation, migration, live collection, sending, payment or deployment authorization.  
**Scope:** Ministry mobile/desktop and personal experiences; shared records, contextual actions, workflow templates, permitted automation and cross-system journeys.  
**Companions:** [Campaign plan #571](https://github.com/bumbmatei-sys/harvest-v2/pull/571), [Mobile #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586), [Desktop #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587), [Personal #588](https://github.com/bumbmatei-sys/harvest-v2/pull/588), [Pricing #589](https://github.com/bumbmatei-sys/harvest-v2/pull/589), [Onboarding #590](https://github.com/bumbmatei-sys/harvest-v2/pull/590), [Public identity #591](https://github.com/bumbmatei-sys/harvest-v2/pull/591).  
**How to implement:** [Dependency-ordered builder plan](../plans/end-to-end-ministry-workflows.md).

## 1. Product principle

Never make a user finish an action in one section and manually recreate its outcome in another. Harvest is successful when someone completes a meaningful ministry journey, not when every individual page exists.

Universal lifecycle: **Plan → Equip → Fund → Reach → Connect → Disciple → Multiply → Review → repeat.** These are optional, parallel and repeatable operational stages, not required spiritual milestones or a linear funnel. No additional primary navigation destination called Workflows. Use Projects for initiatives, Home for next actions, Connect for relationships/communities, Inbox for permitted communications, Publish for content and public presence, Manage for resources/finance/automations. Keep personal app navigation per #588. Same records, permissions and workflows on mobile and desktop.

Targets: fewer duplicate entry steps, fewer cross-app exports for ordinary handoffs, clear accountable next actions, accurate outcomes, user-visible recovery, accessible and performant working surfaces. Measure pilot completion rather than claim improvements in advance. Do not equate conversion reports, reading, course completion, giving, attendance or ministry activity with spiritual maturity.

## 2. Context and non-negotiable boundaries

Read the [launch scope](professional-v1-launch-scope.md), [Connect PRD](harvest-connect-qr-to-discipleship.md), [Communities PRD](harvest-communities.md), [access acceptance](../acceptance/feature-access-server.md), [HC-02 activation register](../decisions/hc-02-activation-gates.md) and current main/source before building. The 27 Nov founder approval covered the five HC-02 engineering-drafted policies, **not activation**. Older specs calling them unapproved must be interpreted using the reconciled register. Real data collection, sensitive contact-method storage, delivery, sending, referrals and other gated activity remain off until respective implementation, DPIA, privacy/legal/security reviews and separate activation approval. Policy scope EU/EEA, UK, US; Tanzania/other jurisdictions need review before use. Current community/Connect adult-only launch policy remains; no children/school-student response collection or adult-minor messaging enabled by an outreach template. No assumed consent or personal faith classification. Respect per-form retention, protected methods, purpose-specific consent, erasure, small cohort suppression and rights requests in policy pack; don't copy sensitive content into tasks, logs, analytics, workflow payloads or reports.

Existing feature permissions, owner/admin-only restrictions, named guest sharing and follow-up team assignments are distinct from billing and project membership. Being a project volunteer never automatically grants CRM, financial or restricted response access. Public visibility and Discover listing are separately reviewed (#588/#591); no automatic public publication. Personal data belongs to individual, workspace records to authorized workspace, no cross-tenant access by affiliation. Invites accepted explicitly. Existing LLC and provider gates preserved: Dodo SaaS only; commerce/donations undecided; external giving links + ministry-confirmed records until approved. No fabricated receipts, reconciliation or payment status. Ads paid by owner at ad network. Automation builder and offline collection may be post-launch; scope gate remains no new launch system without approved evidence. Core manual handoffs do not depend on paid automation or AI.

## 3. WF-01 Evangelist — outreach through follow-up and discipleship

**Scenario:** illustrative Tanzania Gospel Crusade (Apr 17–May 10, 2027); fictional budget/records, not actual mission commitments. One project context with optional shared tools, not separate feature copies. Dates, departments and templates editable.

| Stage | User action and next working surface | Canonical result / handoff |
|---|---|---|
| Plan | Create outreach/crusade project with scope, date/timezone, location, departments, task board, milestones | One project; tasks in shared task system; Home/Calendar same tasks; milestones shared task markers |
| Equip | Assign department leads, recruit volunteers, request service from eligible ministers, train team | Shared volunteer roster and invitations; accepted assignments only; permission-specific follow-up team separately authorized |
| Fund | Set planned budget, link fundraiser, record verified-by-ministry gifts and expenses, manage partners | Shared Giving ledger and budget plan; pledges separate from confirmed gifts; expenses appear once in finance and project |
| Promote | Prepare public landing page, content/calendar, newsletter draft, event registration | Public page references canonical event/project resources; channel-specific approval, consent, readiness and plan gates |
| Reach | Run event, share QR/short link, collect permitted consented registrations/responses | Form publication/version and event attribution; QR counts not attendance or decisions; separate restricted response intake |
| Connect | Review authorized response queue, assign counselor, contact where consented, offer referral to local church | Canonical response/case, safe contact association only under approved match/consent process; owner and due date, retry/decline states |
| Disciple | Offer community invitation, free foundations course, optional Bible plan, gathering | Voluntary acceptance and membership/access; one course and event record; private reading not exposed to ministry |
| Multiply/review | Invite eligible participants to volunteer or further training; reconcile finances, close outstanding tasks, publish approved aggregate report | Explicit role acceptance; distinct counts and denominators; report draft, review and publish; keep follow-up open after project closes |

Critical flow (not automatic): form accepted → restricted response → consent/eligibility review → assigned authorized case → permitted contact attempt → agreed next action → separately consented church referral (if approved) → church accepts/declines → person chooses community/course → follow-up continues. Declined, no consent, revoked, duplicate, unreachable and referral expiry handled without coercion or spam. No automatic account creation/CRM import/role grant from restricted response. Invitations ≠ joins; referral sent ≠ accepted; responses ≠ unique conversions; do not infer spiritual outcome. A project may close while cases remain assigned. Offline response capture only after separate threat model, encrypted device queue/expiry/wipe/replay/consent controls and approval; until then truthful offline fallback (draft nonsensitive tasks/notes where supported, do not store sensitive contact methods on unauthorized devices). Free tier limits respected; bounded grace intake proposed by #589 only after approved design, no silently lost responses or surprise charge.

**Done:** organizer completes plan, shared tasks/roster/budget and event; synthetic consented response reaches authorized case, accepted referral/community/course handoffs (or safe declined outcome), aggregate report reconciles. Real use remains gated.

## 4. WF-02 Church — recurring gatherings and relationships

Recurring Sunday service or small group series, not a new independent project every week. Existing event/task recurrence capabilities must be audited; extend canonical series/occurrence model only if needed. One series with timezone, recurrence rules, exceptions/cancellation, linked volunteer roles and optional task template. Generate bounded future occurrences idempotently; editing one occurrence vs series explicit, protect historical attendance and assignments. Daylight saving, postponed event, duplicate registration and volunteer decline covered.

- Before: prepare sermon/notes and shared tasks, schedule worship/hospitality volunteers, invite confirmed ministers, draft announcement, update public service schedule.
- During: welcome visitors, optionally record appropriate consented attendance and connection forms; public visitor should not need personal account for eligible entry. No covert tracking or contact matching. Visitor registration distinct from pastoral request and marketing.
- After: authorized first-time visitor follow-up, invite small group, publish approved sermon/resources, send only permitted church updates, review future volunteer shifts. Record known milestones without inferring membership or faith. 
- Ongoing: community/small groups, events, course/resource delivery, giving/fund/expenses, volunteer scheduling and separate restricted pastoral work. Pastoral confidentiality not granted via ordinary CRM timeline.
- Visitor journey example: discovers church → visits gathering → chooses contact → builds relationships → opts into small group → voluntarily serves. Stages are descriptive, reversible, optional, not membership determination. Invite-to-member and volunteer status explicitly accepted/authorized. No spiritual leaderboard.
- Minister directory: church authorized worker shortlists eligible profiles, sends scoped service inquiry, minister accepts conversation or declines, both agree dates/details, authorized team assignment/event association confirmed separately. Never auto-hire, grant role or import personal profile into CRM.

**Done:** recurring gathering generated without duplicates, team/occurrence changes reflected across Calendar and roster, consented visitor relationship and follow-up visible to authorized people, optional small-group join/sermon access, accurate giving/event summaries. Directory and sending simulated until approved.

## 5. WF-03 Missionary — partnerships, mission trip, updates

One mission project links preparation (travel checklist, accommodations, documents, logistics), planned budget, fundraiser, partners, events/schools/villages/local churches, team, restricted follow-up when approved, files and reports. Travel details private by default; don't expose personal itinerary, travel document or sensitive mission location. Same contact may have financial partner, prayer partner, volunteer and other roles; canonical contact ID plus authorized associations, no donor list clone. Giving history only with permission, pledged recurring commitment distinct from recorded funds. Show next actions such as personal thank-you, consented update, meeting or follow-up. Partner communication preference and consent separate from contribution.

Mission journal: capture workspace-owned notes or source update once; explicit repurpose into separate linked drafts for public article, newsletter, social post, report. Do not publish private personal journals by default or copy sensitive stories/identifying photos/testimonies without permission. Each draft can edit/redact/preview and approve independently; no automatic sending. Reuse source provenance, assets and canonical project/ledger facts. AI optional for draft adaptation, no sensitive material sent to unapproved model, manual path always available.

**Done:** create mission project, partner and recorded contribution, link budget/expense once, plan activities, prepare approved update and reconciled report from shared records. Verify no payment/provider/consent shortcut, mobile capture/resume and privacy.

## 6. WF-04 Christian creator — content, learning and community

Creator records original teaching (e.g. identity in Christ), then explicitly creates linked draft lesson, article, social post/short-form asset, study workbook, newsletter or community discussion. Derived drafts reference source version/provenance and allowed assets, independently editable and approved; source edit must not silently overwrite already published derivative. Reuse content systems rather than creating duplicate composer. No unauthorized media reuse or automated publishing.

Course lifecycle: draft curriculum/lessons → preview/explicit publish free course → list on eligible public profile/storefront/Discover → optional community Classroom link → student explicitly enrolls (or approved entitlement) → personal Library learning and progress → eligible group events and voluntary next course. Course displayed in multiple views uses same ID, progress and entitlement. Removal from community removes association, not original course or separately acquired access. Courses and products free until LLC/activation; future paid course/coaching/membership/digital product uses separate approved checkout, refund, entitlement and revenue reporting, no placeholder successful payment. Distinguish published course, invited student, accepted enrollment, completed lesson/course; don't use private Bible reading/notes as instructor analytics.

**Done:** create/publish free course, associate with community/public catalog, authorized student enrolls, resumes and completes, creator sees allowed actual aggregate learning data; cancellation, unlink and access tests. Paid/commerce and new product types stay gated.

## 7. WF-05 Ministry/nonprofit — funded initiative

Create project from relevant template (e.g. food distribution, rehabilitation, church planting), goals/milestones, team/volunteer assignments, budget/fundraiser, resources, activities/events, actual expenses and output evidence. Shared ledger is sole actual-spending authority; budget is planned. Currency-specific amounts, void/correction and attribution rules, no mixing currencies without reviewed conversion, no duplicate spending across multiple views. Link recorded gifts to correct fund/fundraiser; reconcile outstanding items and draft aggregate report, review/approve publication separately. Sensitive beneficiary health, rehabilitation, family and aid data must not be collected or exposed by generic template; specialized legal/safeguarding review needed. Do not condition access to aid on religious participation.

**Done:** one project, assigned activities and accepted roster, fundraiser plus confirmed records and one expense visible identically in project/finance, draft report based on accurate counts and currency; reconcile correction/void and insufficient-permission cases. 

## 8. WF-06 Personal believer and minister — discover, grow, serve

Discover eligible church/teacher/community → view public profile → optionally contact/attend → choose join/course/reading → build relationships → voluntarily serve → optionally create/join ministry. Independent free identity retained; no required sequence or spiritual score. Church directory map uses consented location or manual search; minister profile visibility opt-in/church-only/public per #588. Invitations, personal notes/reading/prayers, private conversations and purchases stay appropriately scoped. No workspace gains personal private data through membership or referral. Learn and resume across devices. User controls contact, participation, profile listing and privacy; leave/block/report, withdrawal and rights requests respected. Directory claim and accepted service inquiry do not imply membership/role. Public visitors should not face unnecessary signup.

**Done:** eligible church lookup/map or list fallback, view public profile, explicit community join and free course access, private notes remain private; optionally publish opt-in minister profile and accept/decline scoped service inquiry, no automatic team grant. Test Personal free alongside paid/cancelled ministry membership.

## 9. WF-07 Canonical records, contextual links and actions

| Record | Shared contexts (authorized projections only) |
|---|---|
| Task | Home, project, contact, Calendar; same status/assignee/due date |
| Event/occurrence | Project, community, Calendar, eligible public page |
| Course | Manage Products, community Classroom, personal Library, eligible storefront/Discover |
| Expense | Finance, project budget, reports (currency and permissions respected) |
| Contact | People CRM, donor/partner relations, volunteer roster, eligible conversation history |
| Article/source | Publish calendar, public site, project updates, linked derivatives |
| Form/QR | Connect, project, eligible public page; same form version and attribution |
| File/resource | Manage Files, project, course resources (authorized link, not duplicate upload) |
| Conversation | Inbox, authorized contact/project context; restricted threads remain restricted |

Use explicit typed relationship contracts and canonical services. Link/unlink differs from create/delete; explain consequences and prevent deletion of a resource with other live references without review. One record count per quota, not per view. A linked record may be hidden if user lacks its own permission; aggregate existence/count can also be sensitive. Never bypass source permission through another module, report, search, cache or AI. No generic arbitrary cross-tenant relation table exposed to clients.

Contextual next-action menu (same registry in list, detail, project and inbox):
| Source | Actions |
|---|---|
| Contact | Start permitted conversation, follow-up task, link to project, invite to community, schedule meeting |
| Event | Assign volunteers, create/link registration form, draft promotion, link project, draft report |
| Article | Draft social post/newsletter/lesson/discussion with source reference |
| Donation | Thank-you task, authorized donor relationship, review fund allocation, receipt only if eligible |
| Minister | Shortlist, scoped service inquiry/conversation, link confirmed assignment after explicit agreement |

Pre-fill only authorized fields, preserve origin/back navigation; show permission/entitlement/readiness reason, accessible confirmation for side effects, undo/unlink only if safe. Existing editors and APIs perform real validation. AI optional; no need to re-enter contact/project IDs. Direct actions work on Free within approved limits; paid automation gate does not block canonical linking or ordinary domain invariants.

## 10. WF-08 Shared automation and reliable handoffs

One reusable automation engine, not separate builders for CRM/newsletters/social/courses/communities. Distinguish **domain invariants** (canonical relationships, counters, required follow-up state maintenance) and manual actions available across plans from **user-configurable orchestration** (paid and gated per #589). A form's required restricted queue record must not depend on paid automation. Proposed default recipes:

| Trigger | Conditions and actions (all subject to permissions/readiness) |
|---|---|
| Form accepted | Purpose/consent/eligibility → restricted case where approved → assign authorized next-action task → review after 3 days; no unauthorized CRM copy |
| Gift confirmed/recorded | Link approved donor association → thank-you task → finance projection refresh; do not treat pledge as gift |
| Course completed | Eligibility/preferences → suggest optional next course or gathering; no forced enrollment |
| Event registered | Issue appropriate event access → optional permitted reminder → organizer roster projection |
| Project completed | Review unresolved tasks/cases/finance → draft report → human approval |
| Minister accepts service conversation | Discuss details → explicit mutual agreement/authorized approval → link assignment and event |

Triggers are typed committed domain events, not arbitrary scripts or untrusted text instructions. Conditions and action registry allowlisted and versioned; explicit delays/timezone, approval gates, bounded runs/retries, dedupe/idempotency and audit history. Recheck permissions, consent, membership, source status, plan/usage and provider gate at execution, including delayed/resumed actions and revocation. No AI authorization or external action from malicious content. No automatic contact/send/publish/payment/referral/enrollment/role assignment absent separate valid authorization. Cross-tenant handoffs use explicit existing invitation/referral protocol with scoped payload; never share entire CRM. Kill switch, pause/cancel and manual recovery; distinguish failed vs accepted vs unknown delivery and avoid duplicate side effects. Propose internal-only starter recipes first, external actions later after individual gates.

Handoffs: origin/source reference, intended target type, accountable owner or unassigned queue, due time, permission/consent requirements, actual lifecycle state, safe evidence and actionable error. Reuse canonical case/invite/registration state machines instead of a duplicate universal status database. UI projection normalizes only where truthful: draft, pending, assigned, awaiting acceptance, accepted, completed, declined, expired, failed, revoked, cancelled. A successful send is not acceptance, receipt or completion. Expired/declined invitation should not auto-retry indefinitely. Revoked staff access returns/reassigns case via existing rules. Project summary shows unresolved handoffs only to authorized users; no confidential details/count leakage.

## 11. WF-09 Workflow templates

Templates define optional initial project structure, department roles, suggested tasks/milestones, budget headings, form drafts, event suggestions, context-specific next actions and optional automation recipe drafts. Not automatically creating all live records. User previews selected components, expected quotas, permissions, feature availability, edits, confirms and can resume. Existing components linked where chosen. Use versioned declarative templates, stable component keys, idempotent application; if partial failure, show created/failed/not started and retry only failed. Never auto-send invite, publish form/page, collect data, start payment, register person, or enable automation. All such steps explicit and gated. Templates can be edited; later custom reusable templates only after approval and quota/reuse semantics.

| Template | Components |
|---|---|
| Evangelistic crusade | Departments, prep milestones, funding goal, response form draft, follow-up process |
| Mission trip | Travel checklist, budget, partner communication, activities/events, report checklist |
| Church planting | Leadership, gatherings, community, funding, discipleship curriculum |
| Conference | Speakers, registration, volunteers, promotion, attendee follow-up |
| Course launch | Curriculum, landing page, promotion, community discussion, student onboarding |
| Fundraiser | Goal, public giving page, partner updates, expense tracking, progress report |
| Recurring church service | Event series, team shifts, prep tasks, optional visitor follow-up (separate series workflow) |
| General initiative | Project, activities, roles, budget, reporting (minimal defaults) |

Free basic template can use shared allowed components within caps; advanced templates/automation per pricing review. Preview before consuming quota; don't instantiate multiple active resources if plan permits one. Basic workflows can be done manually. Never create sample data in real tenant.

## 12. WF-10 Reporting, lifecycle and continuity

Use source-derived summaries and report drafts, not new independent metrics. Distinguish registrations, attendance (if measured), scans, submissions, unique eligible contacts (only safe dedupe), cases assigned/completed, referrals requested/accepted, invitations sent/joined, course enrollments/completions, volunteer accepted assignments, pledges, confirmed gifts, planned budget and actual expenditure. Include timeframe, scope, denominator, currency, data source, last updated and unavailable/partial state. Do not calculate sensitive small-cohort stats or publish personally identifiable testimonies without explicit reviewed consent; policy pack suppression applies. Report visibility separate from internal authoring. Corrected/voided records update views; report snapshot labeled period/version, changes require new version. Not a spiritual ranking. Do not count an external event twice because project/community both reference it.

Pause/archive/complete a project without silently cancelling events, revoking paid entitlements, dropping follow-up or deleting shared files. Preview unresolved work, confirm separate cancellation or reassignment, archive association not canonical deletion. Same record ID and current state across desktop/mobile, offline only eligible nonsensitive data and approved sync with version conflict handling. Link notifications to actual authorized next action; no notification with confidential payload.

## 13. Master acceptance journeys (release evidence)

Feature finished only when the relevant customer-completable journey passes at its approved scope. Test synthetic fixtures before real pilots; no actual outreach contacts, external invites, sends, provider charges, collection or domain changes. A gated step may have a clearly labeled synthetic adapter test or explicit safe fallback; not a claim of live functionality. No launch-blocker expansion without evidence and founder approval.

| ID | Persona | Success path | Required negative cases |
|---|---|---|---|
| E2E-WF-01 | Evangelist | Outreach project, tasks/team/budget/event, synthetic consented response/case, optional referral and discipleship, report | Duplicate submission, no consent, revocation, unauthorized counselor, declined referral, cap/grace exhaustion, project closed with case open |
| E2E-WF-02 | Church | Recurring event/occurrence, volunteer schedule, consented visitor follow-up, optional community join, resource | DST/cancel, duplicate occurrence, invite declined, pastoral role denied, unlisted event hidden |
| E2E-WF-03 | Missionary | Mission project, partner, confirmed gift/expense, update drafts and report | Pledge ≠ gift, currency, correction/void, sensitive testimony, source edited after publish, retry |
| E2E-WF-04 | Creator | Publish free course, link community/profile, enroll/resume/complete | Private draft hidden, access denied, unlink not delete, revoked eligibility, paid gate off |
| E2E-WF-05 | Nonprofit | Funded initiative, roster/task/event, ledger/budget and aggregate report | Duplicate expense, unauthorized finance view, incomplete data, correction and archive |
| E2E-WF-06 | Believer | Church map/list, public profile, opt-in join/free course, private notes | Location denied, no account required for public page, private note inaccessible, leave/block |
| E2E-WF-07 | Minister/church | Opt-in profile, eligible search/inquiry, explicit acceptance and confirmed assignment | Church-only visibility, wrong recipient, decline/expiry, no auto-role, revoke listing |
| E2E-WF-08 | Automation/template | Preview template, retry-safe draft application, internal action recipe, audit/pause | Cap, parallel retry, stale grant, withdrawn consent, out-of-order event, unknown provider status, kill switch |

Run mobile and desktop journeys, permission/plan/readiness variations, cross-tenant/RLS tests, public/private cache and export redaction, accessibility and reduced motion, network interruption, resume, back/scroll and performance. Verify shared canonical IDs and mutations across views, no duplicate rows from retry. Build matrix of existing vs missing vs gated; attach independent review, exact-head CI and screenshots per builder rules. Pilot observe real target tasks without staff assistance once privacy/security/activation approved. Metrics: journey completion, time to meaningful result, manual duplicate entry count, failed handoffs/recovery, actual source consistency, retention and perceived speed, not spiritual success.

## 14. Delivery and design references

[Builder plan](../plans/end-to-end-ministry-workflows.md) specifies architecture, exact existing service anchors, safe migration, dependency order, event/command contracts and tests. [Interactive design reference](../design/end-to-end-ministry-workflows/README.md) contains synthetic journey, contextual actions, template and automation previews. Prioritize project unification and manual handoffs first; prove one narrow safe vertical slice before extending. Preserve current launch scope and earlier approved policies/kit. Do not deploy, migrate production or activate real workflows as part of this design PR.
