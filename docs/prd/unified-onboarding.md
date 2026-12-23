# Harvest V2 — Unified onboarding and activation

> **Newer decisions win (23 December 2026).** Where this differs: the free plan of 17 December, then `docs/design/reference/onboarding-new/README.md` (PR #914) for the screens, pictures, plan step and first five minutes.

**Status:** Founder-endorsed product direction for review; not implementation or activation authorization.
**Date:** 15 December 2026
**Scope:** Personal and ministry experiences, mobile and desktop, independent signups and contextual entry points.
**Companions:** [Ministry mobile #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586), [Ministry desktop #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587), [Personal app #588](https://github.com/bumbmatei-sys/harvest-v2/pull/588), [Pricing #589](https://github.com/bumbmatei-sys/harvest-v2/pull/589).
**North star:** Don't teach users how to use Harvest. Help them accomplish what they came to Harvest to do.

## 1. Context and goals

Current [WorkspaceForm](../../src/components/workspace-form.tsx) requires a name and audience and submits to /api/workspaces with browser timezone. [Workspace selection](../../src/app/workspaces/page.tsx) currently offers a create form and links into CRM/files. [Workspace service](../../src/server/workspaces.ts) creates the tenant, owner membership and audit entry in one transaction. Reuse these contracts, existing auth, audience registry, access/invitation flows and shared form/wizard components; improve routing and experience rather than creating duplicate tenants or accounts. Full signup route and all contextual entry paths must be audited before implementation; this is a design reference, not a verified staging walkthrough.

Proposed target: first meaningful successful action within five minutes of a completed registration on a normal connection. Also design for the first ten minutes and seven days. Measure actual cohort performance; do not claim that target is already achieved. No forced setup survey, tutorial, demo records or integration connection before useful work. Use approved Studio Admin/shadcn components, semantic themes, localization, shared validation and existing responsive shell. No paid activation, live messages, invitations, imports, provider connections or deployments authorized by this PRD.

## 2. ONB-01 — One identity, two experiences

Every person has one Harvest identity and an independent free personal account. The same person can join multiple communities, become a volunteer or minister, join authorized ministry workspaces, and create a ministry without registering again. Personal data stays private and separate from ministry tenant records. A workspace type is a configurable preset, not a different user account, permissions role, plan or app fork.

Registration uses the existing authentication/verification/session flows; do not require new sensitive fields or force a ministry workspace. Independently registering users see a welcome choice: Grow in my faith (Personal) or Start or manage a ministry (Ministry). Neither option removes access to the other. Profile/workspace switcher supports changing experience, creating another authorized workspace, or accepting an invitation later. Existing active users should not be forced through first-run wizard after rollout; offer optional getting-started/resume. Do not select religion, denomination or membership on behalf of someone.

## 3. ONB-02 — Minimal initial wizard

Full-screen focused layout, no operational sidebar or bottom bar in the wizard, one question per step. Same flow on phone/desktop, desktop centered constrained-width column. Clear brand, branch-aware progress, back, keyboard/assistive navigation, optional skip only where safe. No default selection that accidentally creates a ministry. Persist minimal draft progress scoped to user and intended workspace, with expiration and resume/restart; do not persist secrets or sensitive faith preferences in analytics. Browser back/reload and auth interruptions restore correct step without duplicates. Do not block browsing if an optional goal is skipped.

Independent personal flow:
1. Welcome: Grow in my faith / Start or manage a ministry.
2. Optional goal: Find a local church; Join a Christian community; Read the Bible; Explore Christian courses; Find opportunities to serve. Skip/explore on my own is visible.
3. Welcome confirmation or direct destination: selected goal opens Discover Churches, Discover Communities, Bible Read, Discover Courses, or Ministers/opt-in service profile information respectively, subject to availability. No automatic membership, profile listing, GPS access, plan enrollment or sharing. If unavailable, explain and route to a meaningful available alternative. Default Home when skipped.

Independent ministry flow:
1. Welcome choice.
2. Ministry type (required): Church, Evangelist, Missionary, Ministry/nonprofit, Christian creator, Other. Reuse/map existing audience enum; do not silently introduce new database types. Creator-specific capabilities follow current release flags; choose other if appropriate.
3. Ministry name (required, trim and validate with existing limits); explain Free workspace, no card required, upgrade later. Preselect browser timezone only as editable suggestion, fallback existing default. No logo, address, legal details or payment info required.
4. Optional first goal (see table). Primary action creates workspace exactly once via existing secure service then routes directly to chosen first creation or action. Skip → Home. Confirmation "Your ministry is ready" only after real success; failure retains input and retry without creating duplicate workspace. Client cannot set owner or bypass tenant/plan gates.

| Ministry type | First goals |
|---|---|
| Church | Connect with my congregation; Organize church events; Manage giving; Build a community |
| Evangelist | Prepare an outreach; Collect salvation responses; Organize follow-up; Raise ministry funds |
| Missionary | Plan a mission trip; Manage ministry partners; Raise ministry funds; Create a discipleship community |
| Ministry/nonprofit | Organize projects; Manage contacts; Coordinate volunteers; Raise funds |
| Christian creator | Create a course; Build a community; Publish content; Offer digital resources |
| Other | Organize projects; Manage relationships; Create a community; Publish content |

Map goals to existing canonical create/import/filter/action routes, not parallel wizard implementations. Respect both permission and subscription entitlements and readiness flags. For unavailable provider or feature, explain and give feasible first step (e.g. draft content rather than connect paid social). Onboarding is not a reason to grant paid features free or to request a card. Never automatically publish, send, create real contacts, start fundraising or collect conversion data without explicit action/consent.

## 4. ONB-03 — Workspace presets

Preset config sets Home layout/widget order, first actions, suggested project templates and shortcuts. Keep five shared destinations Home/Connect/Inbox/Publish/Manage for all types. No permanent role/feature hiding based solely on audience. User can change preset or customize later without deleting content, changing permissions or billing. Widgets show real zeros/empty or unavailable states, never invented metrics. If a widget is not shipped or authorized, omit or clearly indicate availability.

| Preset | Suggested Home widgets | Getting started checklist |
|---|---|---|
| Church | Members, Sunday service, Giving, Volunteers | Add first contact; Complete public church profile; Create first gathering; Create discipleship community |
| Evangelist | Outreach projects, Responses, Follow-up, Fundraising | Create first outreach project; Create response form and QR; Add ministry partner; Set up follow-up process |
| Missionary | Mission projects, Partners, Fundraising, Upcoming trips | Create mission trip; Add ministry partners; Create fundraiser; Complete public ministry profile |
| Christian creator | Courses, Community, Content, Resources | Create first course; Create community; Complete creator profile; Publish first resource |
| Ministry/nonprofit | Projects, Donors, Volunteers, Budget | Create first project; Add donor/contact; Create fundraiser; Organize first event |
| Other | Projects, People, Calendar, Recent work | Create project; Add contact; Choose next relevant action; Complete profile |

Personal Home preset: daily Scripture, resume learning/reading, community shortcuts, next event, chosen first-action shortcut. No productivity pressure or spiritual scoring. Reuse #588 privacy and church/minister listing controls.

Checklist completion computed from successful authorized real domain actions (not a manual checkbox or page visit); allow dismiss, skip unavailable, restart or revisit via help. Workspace checklist visibility based on role; separate per-user learning status vs shared workspace completion. No mandatory percentage or artificial gamification. Changes to records and permission should be handled consistently, no repetitive reset. New admin sees role-specific next steps, not owner setup when unnecessary.

## 5. ONB-04 — Learn through real work

Goal selection opens the relevant existing wizard, with context-filled defaults that remain editable. Example evangelist chooses Prepare an outreach: existing project create wizard opens with basic outreach template, name, optional tools Tasks, Team, Events, Response collection, Follow-up, Budget. Create explicitly and only once. Use one active project slot on proposed Free tier (#589); preview slots, no phantom consumption by template. If advanced template is paid, use an equivalent basic template with allowed shared tools, don't silently unlock a higher tier. Form/QR/event resources count against their own limits only when genuinely created or activated. No automatic creation of sample contacts, public forms or fundraising campaigns. Default empty views invite action.

Examples: church Add first contact opens canonical People creation/import; gathering opens Event; missionary mission trip uses project template, partners opens contacts segment; creator first course opens existing draft editor; believer Bible goal opens reader. Import optional and review/dedupe/consent before committing. If a user backs out, preserve legitimate workspace and allow resume. No duplicate domain records on retry.

## 6. ONB-05 — Progressive configuration

| Setup | Introduce when |
|---|---|
| Name / audience | Create ministry |
| Timezone/language | Existing defaults, editable in settings; prompt if necessary for scheduling |
| Logo/branding/public info | Creating/editing public profile |
| Admin invitations | Team setup, subject to entitlement and role |
| Contacts import | First People visit / explicit import goal |
| Social account | First eligible publishing connection |
| Newsletter sender | First eligible send setup |
| Giving/payment link | First fundraiser or giving setup |
| Custom domain | Eligible website publishing |
| Billing | Explicit upgrade |
| Church claim/location and minister availability | Explicit directory listing workflow |

Contextual setup only when needed. Respect #589 Free limits: one admin, 100 contacts, one active project/community/course, one form/QR/event/fundraiser, etc.; no bundled social account/newsletter/automations. Never push unavailable integration setup in initial registration. Feature-specific provider permissions and legal activation gates remain; Dodo subscription flow only when separately approved. Upgrade prompt contextual, dismissible, no surprise charges; free personal never paywalled by ministry status.

Empty states teach why the feature matters, one primary action and optional secondary action. People: "Every relationship matters." Add a contact; Import existing contacts. Projects: "Bring your vision to life." Create a project; Explore templates. Use approved empty-state component and actual actionable routes. Explain no-access vs not-built vs truly empty vs limit reached. No long compulsory tooltip tours; optional contextual tips dismissible and accessible. AI assistance optional, not required for setup or recommendations; deterministic config preferred.

## 7. ONB-06 — Intent-preserving entry and invitations

| Entry | Desired flow |
|---|---|
| Outreach QR/form | Complete consented submission without forced account where supported → optional account/personal invitation |
| Community invitation | Authenticate if needed → validate invitation/rules/eligibility → explicit join/accept → invited community |
| Course enrollment/access | Authenticate → validate enrollment/entitlement → first or resumed lesson |
| Ministry team invite | Authenticate with intended identity → validate role, workspace, expiry, seat availability → explicit accept → authorized ministry |
| Church directory | Public listing where approved → view; authenticate only for save/contact or listing actions; location only on request |
| Minister service invitation | Authenticate → authorized recipient request → accept/decline conversation; no automatic role or assignment |
| Independent registration | Optional personal/ministry onboarding wizard |

Never intercept contextual entry with generic questionnaire or require creating another ministry. Preserve return destination through authentication via validated same-origin route/opaque intent token; no open redirect, unsafe URL or leaked invitation token. Expired/revoked/used/wrong-identity invitation clearly explained, recover through existing workflow, no silent access grant. Don't automatically join from untrusted URL. Existing session and deep links should continue to work; no forced upgrade for recipient. A seat limit is handled by inviter/owner, not by billing the invitee. Unauthenticated public access remains subject to current flags. Onboarding personalization optional later. Explicit consent and moderation, safeguarding and age policies inherited; no mass invitations or messages from onboarding.

## 8. ONB-07 — First seven days, behavior-driven

Day 1: complete first meaningful action. Day 2: finish public profile when relevant. Day 3: explore another relevant capability. Days 4–5: establish a real workflow. Days 6–7: review progress, discover another useful tool. These are milestones, not enforced dates; personalize by real successful actions, goals, permission, plan and readiness. Dismissible Getting started on Home until finished/dismissed; resume from help/settings. No mandatory sequence, seven consecutive marketing emails or unsolicited outreach. Optional notification preferences/digest and consent govern any reminder; no automated live sending enabled here. Avoid reminding someone to repeat completed work. Personal suggestions remain private and nonjudgmental; no inferred belief data or faith activity ranking.

## 9. ONB-08 — Activation metrics and privacy

Activation is not account registration. Proposed first-action events:
- Personal: meaningful reader interaction (define locally/privacy-preservingly), voluntary community join or resource save.
- Church: contact created or gathering created.
- Evangelist: outreach project or response form successfully created.
- Missionary: mission project or partner added.
- Creator: course or resource created.
- Nonprofit: project or fundraiser created.
- Other: first authorized core record/action.

Track time from signup/entry to first successful action (target under 5 min, define verification/network exclusions and report both), wizard completion/drop-off/skip/resume, 7-day retention, free-to-paid conversion and time-to-value by cohort. Report meaningful action rate separately from workspace creation. Do not collect Scripture passage, prayer notes, journal content, exact location, personal conversations, religious responses, sensitive goals or identities in behavioral telemetry. Personal activation metrics need explicit privacy/legal review: prefer coarse aggregated events, consent where required, minimal retention, no cross-tenant exposure or targeting. Role/audience cohorts only if authorized and sufficiently aggregated. No spiritual scoring. Measure actual results from pilot, baseline before setting launch thresholds.

## 10. Technical architecture and performance

One typed onboarding intent/step config and role-aware preset/goal routing registry, shared phone/desktop presentation. Reuse existing AudienceField, WorkspaceForm validation and creation API, auth session, invitation service, feature registry, AppShell, shared wizard, entitlement catalog and domain routes. No second auth or account model. Server-side validation, idempotency key/resume reconciliation for workspace creation (existing service transaction preserved), pending/loading/error and retry state, owner membership/audit, tenant RLS. Draft onboarding state scoped to user/tenant/entry intent, expiring, no sensitive content. Existing workspace selection remains reachable. Never create a paid subscription on free workspace creation. Role/entitlement/readiness checked on actual action, not just displayed preset. Preset changes apply layout only unless explicitly confirmed. Avoid large eager requests; lazy-load goal editor, no onboarding AI dependency, warm interactions responsive, reduced-motion and focus handling.

## 11. Delivery and acceptance

1. Audit actual auth/signup/entry routes, audiences, feature gates and shared wizard; reconcile #586–589 and launch contract; agree exact goal-route map and free entitlement definitions.
2. Implement focused independent wizard + one-time tenant create/resume, personal choice, route mapping and presets behind feature flag, no provider or payment activation.
3. Contextual entries/invite return, goal-based first-action wizards, contextual empty states, checklist, progressive setup.
4. Privacy-reviewed activation instrumentation, pilot first-five-minute and seven-day journey, revise based on evidence. Independent review, exact-head green CI and founder approval required before merge/deploy.

Acceptance:
- Existing and new personal identities never require duplicate account/workspace. Both branches use correct progress/back/skip, persist minimal resumable state, handle reload, offline/error/auth interruption; no duplicate tenants on double submit or retry. Existing users not trapped in wizard.
- All ministry types and personal goals route to valid available authorized actions; role/feature/plan fallback truthful. No phantom sample data or live send/publish. Free creation no card, no implicit paid feature; caps enforced even from template, no extra resources created without confirmation.
- Invitations/deep links preserve original destination after authentication; wrong/expired/revoked tokens, seat limit, private community, cross-tenant, open redirect and recipient identity tested. No auto-enrollment/assignment. QR submission remains consent-aware and independent of optional account.
- Presets editable, all allowed tools reachable, no forked navigation/permissions, real checklist completion from committed domain events and dismiss/restore. Helpful empty states and progressive setup; no compulsory AI, tour, paid integration or marketing.
- Keyboard, screen reader, visible focus, touch targets, i18n long text, reduced motion, theme light/night, safe areas at 360/390/398/430px, tablet and desktop 1280/1440/1920. E2E for each persona, invitation, resume/retry, quota and downgrade, mobile/desktop parity, personal privacy. Unit/integration/RLS for config, mapping and idempotent create. Measure actual time-to-value; don't report prototype as successful live onboarding.
- Existing legal/provider/activation gates, kit provenance and independent review remain. No implementation authorized by this design PR.

## 12. Design references

[Interactive TypeScript onboarding reference](../design/unified-onboarding/README.md): branching wizard, persona Home presets, contextual first-action project preview, entry flows, empty states, first-week milestones and metrics. Sample state only, no real signup, workspace creation, payment, integration, invitation or telemetry. New details (resume/idempotency, fallback, checklist evidence, metrics privacy) are proposed implementation safeguards requiring review, not additional product features.
