# Harvest Affiliate Portal — product requirements

**Status:** Founder-requested detailed PRD, 29 December 2026; proposed specification for review.  
**Preferred address:** `affiliate.theharvest.io` (subject to approval of domain/routing architecture).  
**Public recruitment page:** `theharvest.io/partners`.  
**Parent:** [Website-to-app pricing journey, §12](website-to-app-pricing-journey.md), marketing PR #1189.  
**Scope owner:** Harvest Partner Program and its approved acquisition, attribution, commission, challenge and payout contracts; no independent affiliate identity, subscription engine, CRM or billing platform.  
**Authority:** The founder requested a dedicated marketer dashboard, comprehensive analytics, links, leaderboard and reuse of the same account for people who already have a Harvest plan. The detailed product and implementation choices below are proposed for review; they do not authorize code, new product scope, production data collection, paid activation, a contest announcement, payout, provider selection, migration, DNS, deployment or merge. Existing free-beta, paid-launch and governance gates remain.

## 1. Product vision and outcome

The affiliate portal is the professional workbench for anyone who promotes Harvest. It should answer four questions immediately:

1. What should I promote, and where can I get my referral link?
2. Which links and efforts are generating actual paying ministries?
3. How much have I earned, what can I withdraw, and when will I receive it?
4. What is my progress in the partner program and, when available, the $5,000 challenge?

A marketer should not need a third-party spreadsheet to understand conversions, write to support for every payout, or purchase a ministry plan to participate. Give partners credible performance data, useful promotional assets, transparent earnings and simple actions. Harvest remains the Christian-focused ministry product for its approved audiences; the program is open to marketers of all backgrounds, including general digital agencies, independent marketers, SaaS affiliates, creators, consultants, web designers and ministry-serving specialists. Assess professional capability, customer fit and lawful promotion, not religious belief.

### Goals and measures

| Goal | Proposed success measure to validate with the pilot |
|---|---|
| Easy self-service | Approved partner obtains and copies a working referral link as their first meaningful action; target under 2 minutes after approval and authenticated entry, measured rather than assumed |
| Transparent earnings | Every displayed monetary amount reconciles to the canonical eligible service-period ledger; discrepancies fail acceptance |
| Useful analytics | Partners identify the highest-performing link and understand signup versus verified paid conversion, eligible revenue, retention, commission and payout status |
| Trust | Partners can inspect their own statement, see the reason for a hold/reversal and request support; no unauthorized financial or customer disclosure |
| Healthy acquisition | Monitor approved→activated→first verified payment, retained conversions per active partner, cohort contribution, cost/payback including the challenge and payout costs |
| Sustainable operations | Staff can review applications, reconcile payouts, investigate fraud and manage the one-time award without manually copying financial records between systems |

These are objectives, not measured outcomes or promised affiliate earnings. Establish baseline adoption, attribution quality, conversion, retention, dashboard freshness and support volume in a controlled pilot.

### Non-goals

- No second Harvest account, mandatory paid plan, separate customer checkout, alternative plan catalog, second affiliate ledger or independent ministry workspace.
- No affiliate multi-level recruiting commissions, downlines, reward for mere signups, self-referral, or partner access to a referred ministry's CRM, contacts, communications, donations or private data.
- No automated outbound prospecting, campaign management, paid ad purchasing, private lead-data marketplace or unsolicited mail tool in the portal.
- No public leaderboard, public earnings list, per-customer contact list, automated payout provider contract or unsupported income claims.
- No production activation, new domain registration, feature availability promise, or amendment of the paid launch contract from this proposal.

## 2. Program contract (reference, not a second catalog)

The parent §12 owns program terms. Reuse its versioned acceptance and financial rules rather than allowing dashboard settings to redefine them.

| Rule | Current approved strategy |
|---|---|
| Eligible partners | Approved individual or organization marketers; all backgrounds, no required Harvest subscription |
| Ordinary commission | Flat 20% of actual eligible recurring Harvest SaaS subscription revenue for first 12 eligible paid service months; 0% from month 13 |
| Eligible base | Actual net recurring plan revenue after discounts; exclude taxes, add-ons/packs, processing fees, donation/commerce flows, noncash credits and recruitment rewards |
| Annual billing | Allocate actual discounted annual invoice across eligible service months; accrue/vest monthly; reconcile rounding to total |
| Attribution | 90-day window; proposed last valid eligible link at signup, lock attribution, first paid conversion within window; final terms/consent review before activation |
| Existing customers | No new attribution to existing paying ministries or self-referral; subscription changes/ownership changes/link rotation cannot reset the original commission period |
| Payout | Monthly review, at least $50 available cash balance; at least 30-day hold after settlement and applicable accrual, risk checks required |
| Reward choice | Cash; optional subscription credit only once financial/billing treatment approved |
| Challenge | One $5,000 USD bonus to first eligible affiliate to reach $5,000 verified qualifying MRR and retain qualifying cohort at threshold for 90 consecutive days; §12.7 is authoritative |

Plan names, prices, currency, availability and public feature claims are read from the canonical catalog. Never expose Harvest's private unit costs or margins to affiliates. A calculator is an illustration, not booked earnings. At the approved monthly list prices, a full eligible month on Starter/Pro/Max illustrates $3.80/$9.80/$19.80 in ordinary commission if paid; generate this from the catalog and accepted terms, not hard-code figures into UI.

## 3. Experience architecture, identity and routes

### 3.1 One Harvest identity — essential founder requirement

An existing Harvest user, including an owner of a paid Starter, Pro or Max ministry, must use the **same Harvest account** to enter the affiliate portal. There is no second account, no mandatory new email, no second subscription and no separate identity password. Their existing personal and ministry data, entitlements, memberships and billing remain untouched. Users without a ministry or paid plan can also apply as affiliates using the same account system. Affiliate approval adds a partner role/membership to the canonical identity; being a subscriber alone does not grant affiliate earnings or administrative privileges.

- From the authenticated Harvest app account menu, add a clear Partner Program entry (or approved existing account navigation pattern), opening the portal. Existing signed-in users should ideally continue without re-entering credentials using an approved secure authentication handoff; otherwise use the same sign-in flow without registering again. Returning to the main app preserves the user's intended context and does not change their ministry selection.
- From the public partner page or portal host, use existing account verification and sign-in; allow new users to register one canonical identity via the existing auth flow. An affiliate-only user is not forced through ministry creation or a spiritual onboarding questionnaire. No paid plan needed. If identity already exists, resume sign-in rather than creating duplicate partner/user records.
- Separate a user's ordinary account and ministry memberships from their partner profile; a partner acts explicitly as partner principal independent of workspace role. An affiliate with ministry admin privileges may see customer data only in the independently authorized ministry context, never through affiliate access. Same account does not mean copy ministry billing, payment details, financial permissions or tax data into the partner profile.
- Support one individual or approved organization partner entity under the parent contract, with verified owner. Propose inviting scoped organization teammates post-launch if justified; no launch multi-seat payout authority. Organization ownership/delegation, duplicate entities, account merge/deletion and stakeholder changes require audited review. Individual partner and organization ownership disputes must not silently duplicate rewards.
- Provide account switch, sign out, session expiry/re-authentication and recovery consistent with existing account policies. Sensitive changes (payout recipient, payout request, ownership, staff approval) require fresh authentication appropriate to existing security patterns.

### 3.2 Public page, portal and admin

| Surface | Purpose | Proposed route |
|---|---|---|
| Public partner landing | Explain program, eligibility, approved illustrations, resources preview, apply/sign in; coming soon until activation | `theharvest.io/partners` |
| Authenticated portal | Independent navigation and partner experience, same account and backend | `affiliate.theharvest.io/` |
| Main app | Personal/ministry work; entry to affiliate portal via account menu | `app.theharvest.io` |
| Staff operations | Restricted Harvest platform staff area, not affiliate or ministry admin | Existing `/platform` family, proposed `/platform/affiliates` |
| Customer referral | Approved destination on main marketing website, then existing plan/start/signup journey | Existing marketing destination + opaque referral token |

The portal host is a **presentation surface of the same app**, not a second SaaS or isolated database. Prefer same repository/deployment architecture where feasible, reusing account, domain services, API authorization, plan catalog, analytics and billing events. Host middleware must only expose approved affiliate routes; do not make all ministry/admin endpoints accessible via affiliate hostname. If dedicated-host SSO is not safely supported, implement the same routes inside the existing app (`/account/affiliates` or reviewed typed equivalent) first; enable dedicated host only after approval and testing. One canonical route/service per function, avoid maintaining two implementations.

Current `src/lib/sign-in-destination.ts` uses constrained relative return-path allowlists and explicitly local app screen returns. Dedicated-host auth is not established by that file. Audit the existing auth provider/session architecture and add exact approved portal return destinations with safe one-time state/nonce and server-side validation. Prefer a supported trusted SSO exchange bound to an exact allowlisted origin, short-lived one-use authorization code, and scoped host-only Secure/HttpOnly session cookies; never broaden cookies to all subdomains merely for convenience, pass bearer/session tokens in URLs or local storage, accept arbitrary return URLs, or bypass account verification. Sign-out/revocation must invalidate portal and relevant account sessions consistently. Threat-model subdomain takeover, CSRF, open redirect, fixation, replay, referrer leakage and cross-origin access. No DNS, deployment or auth-provider change from this PRD.

### 3.3 Roles and states

| Actor/state | Portal privileges |
|---|---|
| Signed-out visitor | Redirect to same Harvest sign-in or public program page; no analytics |
| Signed-in, no partner application | Read terms/eligibility, start application |
| Draft/submitted/under review | Resume application, view actual review status, contact support; no live links or earnings |
| Changes requested/declined | See safe reason and permitted next step/appeal; no fabricated approval |
| Approved, setup incomplete | Complete required terms/profile steps; no premature payout eligibility |
| Approved/active | Own links, own permitted analytics/referral activity, resources, statements, challenge/leaderboard if enabled, own support/settings |
| Suspended/restricted | Explain limits, appeal, lawful access to historical statements; prevent new links/reward misuse; preserve audit records and legally required balances |
| Organization partner owner | Own organization partner account, verified payout and access actions; later scoped team roles only after approval |
| Platform reviewer | Application/profile review and abuse queue, not unrestricted money access |
| Platform finance | Reconcile eligible ledger, approve/execute separately authorized payout process, statements/reversals |
| Platform program admin | Terms/feature flags, resources, challenge and leaderboard moderation; no automatic payout or arbitrary rewriting of ledgers |

Enforce roles server-side in every route/handler and data query; hidden navigation alone is not authorization. Staff access uses existing platform roles, least privilege and fresh sign-in/security checks. Do not equate Ministry Owner/Admin with Affiliate Owner or Harvest Staff.

## 4. Partner onboarding and activation

1. **Enter:** existing user signs in with the same account or new user registers once; return safely to affiliate application regardless of device.
2. **Apply:** individual or organization (public professional name, country where necessary, relevant business website/channel, marketing method/customer reach, optional referral strategy, business contact if needed). No faith/religion fields, denomination, personal spiritual questionnaire, arbitrary social data collection or mandatory paid plan. Request only necessary information with clear purpose; later payout verification collects sensitive data separately.
3. **Terms:** show current program version, 20%/12-month rule, attribution/payout terms, acceptable promotion, disclosure, fraud, privacy, refund/reversal and dispute rules. Explicit acceptance recorded with version, time and actor; never bundle marketing consent with necessary contract acknowledgement.
4. **Review:** authorized staff assess professional fit and compliance. Use actual status, expected next step (no promised review time unless verified), request clarification/resubmit/decline with limited safe reason. No auto-approval of unverified participants.
5. **Activate:** once approved and the program enabled, create/reuse one default link; show copy/share and a concise optional checklist: copy link, choose resource, understand commissions/payouts, confirm payout setup when needed.
6. **Get started:** return to overview with real data or a useful empty state. A partner can view training/resources before payout setup; never grant a cash payout without verification.
7. **Re-entry:** existing approved partner lands on dashboard; do not reapply. If approved terms change, request explicit acceptance only for applicable future obligations and preserve previous accepted versions/earned rights. New features or challenge dates do not retroactively revoke legitimate rewards.

Allow save/resume, validation, accessible feedback, no duplicate submissions, session expiry and mobile/browser back recovery. Reuse account, shared form, wizard and navigation systems. Partner activation and first verified paid referral are distinct metrics.

## 5. Portal information architecture and UI

Use approved shared AppShell, page templates, tables, dialogs, filters, charts, tabs, responsive navigation and semantic light/dark theme tokens. Match Harvest's established Studio Admin style without reusing private ministry data. Do not select or build a new UI kit; before any actual visual implementation, submit required kit item approval list with exact registry names, alternatives, preview links and reuse justification. Avoid decorative cards inside cards or unnecessary copy. Mobile should behave like the existing native-feeling app: compact navigation, readable tables as list/detail layouts, 44px targets, clear back action, no desktop-only horizontal workflow; desktop sidebar and inspectors where useful.

Proposed navigation (only show enabled sections; use a clear coming-soon state for a specified but unavailable capability):

| Primary section | Main content and interaction |
|---|---|
| Overview | Key metrics, compact conversion funnel, earnings graph, current payout, quick copy link, top links, challenge progress, appropriate next action |
| Analytics | Traffic, funnel, conversion cohorts, campaigns/link performance, paid revenue/plan mix, earnings, retention/churn and compare periods |
| Links | Default link, campaign links, approved destinations, QR, copy, rename, pause/rotate; link details and results |
| Referrals | Privacy-preserving activity list and permitted per-referral status/commission details |
| Earnings | Accrued/held/available/paid/credited/reversed amounts, transactions, forecasts clearly separate, statement export |
| Leaderboard | Authenticated opt-in ranking of verified paying referrals, period and ranking method; own rank and challenge status |
| Resources | Approved media, tutorials, pitch materials, disclosure/copy and resource update notices |
| Settings | Partner business/profile, locale, notifications, leaderboard consent, payout preferences/verification and terms; account/main app access, support |

Use a compact grouped navigation when mobile width is constrained (Overview, Analytics, Links, Earnings, More), with full-screen detail pages, not an overfull bottom bar. Every real metric has date range/units and intentional state; use tooltips only for consequential definitions. Prioritize task efficiency: copy link from overview or anywhere it is useful, not five clicks; payouts and status obvious but not misleading.

### 5.1 Overview

- Date control: 7/30/90 days, this month, last month, all-time, custom; default 30 days; compare previous equal-length period when data sufficient; show timezone, refreshed/as-of status and currency.
- Main KPI cards/compact rows: verified paid referrals, eligible MRR, commission earned in selected period, available payout balance. Supporting metrics: clicks, referred registrations, conversion rate, active commission-eligible ministries, total paid, retained/churned.
- One main line/area chart for earned ordinary commission over time (actual accrued only) and optional eligible MRR/referral series with explicit separate scales/tabs; no double counting or animated fake trend.
- Acquisition funnel: qualified visits → attributed signup → first eligible paid conversion → retained paying customer. Cohort definitions and time lag clear; link to detailed Analytics.
- Default referral link and copy action; top three campaign links by verified first paid conversions with direct detail navigation. If none, prompt create campaign link rather than fake numbers.
- Earnings state summary: held, available, scheduled/processing, paid; next expected monthly review timing with explicit readiness, minimum threshold and account verification. Forecast or lifetime totals clearly separate.
- Affiliate challenge card only when appropriate: verified qualifying MRR/$5,000, valid continuous days/90, status, next step and official rules. Never announce a winner during review; bonus not included in available balance until approved/eligible.
- Leaderboard shortcut and own participation/position if enabled; no public ranking claim or deliberately manipulative countdown. Resource/support shortcut. Show simple empty/no events, loading, stale, service unavailable and restricted states.

## 6. Referral tracking and links

### Link management

Each approved partner has one stable default referral link plus optional named campaign links (within abuse/rate controls). Use server-assigned opaque codes, no name/email/user ID in URLs. A link contains a vetted landing destination and opaque reference; website-to-app handoff retains safe plan intent and referral separately, validates and strips pending token after capture. Allow destinations from a server-controlled list (home, pricing, approved relevant feature pages) with known canonical campaign parameters only. Avoid arbitrary redirects, unsafe URL schemes, custom scripts, open redirect or user-controlled untrusted HTML. Do not allow arbitrary coupon values, prices or discount claims from link parameters.

| Feature | Behavior |
|---|---|
| Create | Campaign name/label, approved destination, optional approved source/medium/campaign tags; preview final URL and supported QR |
| Copy/share | Copy exact link, QR download, mobile native share if supported; display real copy confirmation |
| Detail | Link label/status, creation date, approved destination, attributable results by period, related payout/commission aggregates |
| Edit | Rename label or eligible destination under controlled rule; preserve history/version and avoid rewriting past campaign attribution |
| Pause/deactivate/rotate | Confirm implications; prevent new attribution while retaining historic legitimate attribution and accrued rights; revocable compromised code; safe neutral destination for invalid link |
| Archive | Remove from active list, not financial/history deletion; no reusing old code for someone else |
| Default | Exactly one usable default link where eligible; idempotent creation; inactive/disabled program cannot generate live links |

Track one approved opaque affiliate/campaign identifier in current marketing → app flow. Do not build another tracking pixel network, cookie stuffing, fingerprinting, cross-site identity graph, unapproved ad integrations, private visitor export or a parallel signup route. Public site restrictions in parent §2 remain; consent and retention review required for any tracking beyond the approved minimal handoff. Do not inflate traffic: handle link previews, bots, duplicate requests, referrer limitations and missing attribution. Label unavailable or unmeasurable data rather than manufacturing unique users. Use a user-readable link error state and permission-safe redirect.

### Attribution details

Keep attribution source rules in parent §12.3, not client chart logic. Proposed lifecycle: valid link encounter → minimal approved capture/expiry → canonical signup linked to partner if eligible → verified first paid conversion within original 90-day window → one uniquely attributed ministry/subscription → service-period accrual. Do not conflate arrival, signup, payment and commission release. Prior existing customer, self/related partner, artificial churn/re-signup, overlapping owner, competition between links, duplicate events, browser or device change and missing/refused consent must follow deterministic approved policy. No promise of perfect tracking across browsers/devices. A user's own purchase cannot be an affiliate referral to self. Staff correction requires documented dispute, authorization and auditable compensating events, never silent reassignment.

## 7. Analytics and reporting

### 7.1 Metrics dictionary and denominator discipline

All analytics are partner-scoped server projections from canonical approved events; financial metrics use verified ledger data, not browser events. Use the same definitions in overview, detailed analytics, exports and staff aggregates. Treat timestamp, period and currency explicitly. Dates are display-timezone aware while canonical service periods/settlement are consistent and auditable.

| Metric | Definition / interpretation |
|---|---|
| Tracked visits | Eligible measured link arrivals after documented bot/filter rules; count **events**, not guaranteed unique people |
| Unique visits | Only if lawfully measurable by approved consent-safe dedupe; report method and unavailable when not possible; never fingerprint |
| Attributed registrations | Distinct new canonical eligible accounts/signup events locked to partner under approved rules, not every click |
| First paid conversions | Distinct newly paid eligible ministries with server-verified first eligible subscription payment and valid attribution; count each once |
| Signup-to-paid conversion | First eligible paid ministry conversions for the selected, matured attributed-signup cohort divided by eligible attributed signups; later conversions credited to that cohort; note multi-ministry/account cases and lag, show not applicable if denominator zero. Prefer account-level converted signup count for percentage (one conversion per signup), with ministry counts separately |
| Visit-to-signup rate | Attributed signup cohort linked to measured valid arrival cohort divided by relevant tracked arrival denominator; only where approved linkage/coverage supports it, time-window noted |
| Paid conversion by link | Verified first conversions associated with original eligible campaign/version; no reattribution when renamed |
| Active paying referrals | Uniquely attributed ministries currently in verified paid service, irrespective of remaining commission period; label separately from commission-eligible |
| Active commission-eligible referrals | Active paid attributed ministries within original 12 eligible service months and otherwise eligible for ordinary commission |
| Eligible MRR | Sum current eligible net recurring plan value for active attributed commission-eligible service; monthly net value or discounted annual net plan amount divided by 12, no tax/add-ons; verified status and FX policy; do not add annual upfront cash as MRR |
| New eligible MRR | Eligible MRR associated with new verified first conversions in period; separate upgrades/downgrades and churn |
| Retention | Percentage of first-paid cohort still in verified paid service at a stated elapsed age (30/60/90 days, month 6/12); include only matured cohort eligible for measurement, no spiritual scoring |
| Churn | Distinct formerly active attributed paid ministries ending paid service in period; show cohort, definition, reactivation separately; no commission reset |
| Plan mix | Eligible plan tier and billing interval aggregates (Starter, Pro, Max, other valid plan only if eligible); no private ministry identity |
| Commission accrued/earned | Valid eligible service-period ledger entries at accepted rate, net of relevant reversals; basis and time range shown; not the same as available cash |
| Held | Accrued amount not yet released, risk/settlement/hold reason and estimated eligibility date if available |
| Available | Released, eligible amount not reserved, paid, credited or reversed; minimum payout/verification rules apply |
| Paid / credited | Settled payout or confirmed subscription-credit redemption, separate states, no double spend |
| Reversed / refunded | Auditable negative adjustment against related earning event; show reason category and date; not a new unrelated debt claim |
| Estimated recurring commission | Optional projection from current verified commission-eligible net plan revenue and remaining periods, labelled estimate and assumptions; no accrued/available/guaranteed claim |
| Revenue after commission / cost / profit | Internal authorized finance only; do not expose Harvest private margins, provider rates or other partners' earnings |

Use settled/verified status where the definition requires it. Distinguish event counts, unique accounts, distinct subscriptions and distinct ministries. When a cohort has not matured or denominator is zero, show "Not enough data" rather than 0% or misleading uplift. Reversed revenue corrections propagate through affected metrics with an audit trail. Provide the basis and timestamp for each chart/tile with finance data.

### 7.2 Analytics screens and filters

- One unified date range, previous-period comparison, link/campaign filter, approved landing destination, plan tier, billing interval, status/cohort and sort. Do not apply a click-only filter to payout totals without explaining incompatible scope. URL state only for non-sensitive filters; back/reload restores view.
- Traffic line chart/trend: approved qualified visits, registrations and first paid conversions in separate appropriate series; avoid mixing metrics that use different date bases without clear labels. Aggregate source/medium/campaign if legitimately provided, device type or country/coarse region only with approved data and minimum aggregate cell thresholds; no exact location, visitor identity or raw device fingerprint. Suppress small cells and unknown/unmeasured sources.
- Cohort funnel/retention: clear signup cohort date basis and conversion time lag; paid cohort survival table or retention curve by matured month; highlight first valid commission month and expiration but never imply continuation after month 12.
- Campaign performance table: link/campaign, visits, signups, verified paid conversions, signup-to-paid conversion, active paid, eligible MRR, accrued commission. Sort by verified sales/commission; drill into link detail. Paginate, filter and show empty/partial data honestly. Side-by-side comparison of two or more selected links where useful, no invented attribution.
- Revenue view: eligible MRR trend, plan and billing interval breakdown, new/upgraded/downgraded/churned MRR movements, distinct active referrals and expiring commission cohorts; use separate chart for accrued versus paid. Annual billing service-period allocation shown in chart/statement, not a lump as monthly recurring commission.
- Export permitted aggregates or own referral/financial statement to CSV with column definitions, selected filters, currency, UTC period plus display timezone, generation timestamp; preserve pagination server-side, rate/export limits, logging and CSV formula-injection sanitization. Raw click data, customer identities and other partner data are not available for export. Use existing export infrastructure where appropriate; no links containing sensitive data.

### 7.3 Data freshness and reliability

Proposed target for normal traffic aggregate: p95 displayed within five minutes of accepted durable event, clearly marked as-of; financial panels update after verified ledger processing, payout reconciliation and documented holds, no "live" promise until measured. Prefer asynchronous event processing with idempotent projection and incremental aggregates rather than querying billing provider on each chart. Cursors, range caps, index/query audit, pagination, period-bucket aggregation, cancellable filters, sensible caching keyed by principal/filters/version; never cache another partner's private data in shared edge cache. Monitor event lag, missing/replayed events, discrepancy across ledger and totals, stale projections, data completeness and query cost. If analytics is delayed, report delay and preserve trusted last snapshot; do not convert stale financial estimates to "available". Rebuild projections from canonical data with auditable recovery; never mutate source ledger to fit a chart.

## 8. Referrals and privacy-preserving activity

Provide an operational list, not a new CRM. Each row has an opaque per-partner referral reference (for example R-00128, not customer account ID), original campaign, registration/first verified payment period, coarse eligible plan, billing interval, status and commission eligibility/earned amount where necessary to explain their reward. Distinct states: registration only, awaiting eligible payment, verified paying, held, active paid, commission expired, churned/cancelled, refunded/reversed, ineligible with safe reason. Use progressive detail that explains eligible service months remaining, related earning references, and a dispute link. Only show precise date/plan details to extent necessary and approved; small groups or any sensitive linkage should be minimized.

Partners cannot view ministry names, domain/website, member lists, contact email, phone, giving, CRM, pastoral/spiritual data, full invoice/card details or raw provider references through this portal; no contact or outreach to referred individuals through it. A partner with independently authorized ministry access uses the normal workspace, not a hidden bypass through referral detail. A partner requests an attribution dispute with their own opaque reference and evidence via safe support case; staff adjudicates privately without disclosing customer data. Limit filters/search to the partner's own allowed fields. Avoid exposing identifiers in exports, logs, emails, leaderboard or client error messages; retention/erasure and statutory ledger exceptions reviewed.

## 9. Earnings, statements and payouts

### 9.1 Financial workspace

- Separate earned in range, held, available, pending payout, paid cash, credited, reversed and lifetime earned (definition labels). Display currency and ledger cutoff, do not add currencies without approved FX treatment. Available is derived from immutable ledger and reservations; statement period totals reconcile to opening, entries and closing balance.
- Transaction list: event date, eligible service period, type (ordinary commission, adjustment/refund, release, cash payout, credit, one-time challenge award), signed amount/currency, status, opaque reference, safe source/reversal/reconciliation explanation. Filters, search permitted reference, receipt/statement details and CSV export; no private invoices.
- Annual invoice commissions accrue monthly, not 20% of invoice paid as available on day one. Cents allocation reconciles to exact eligible invoice; plan/interval changes use actual prorated net service revenue; no overlap, extra renewal or reset. Ordinary commissions cease after original eligibility. Payment failure, chargeback, refund or verified reversal reflected with compensating entries and approved disclosed recovery.
- Hold release timing: at least 30 days after settled eligible payment and applicable accrual, plus verification/risk; show earliest possible release if known, not promise the date. Disputed/held status explained. Payout threshold $50 available cash; carry smaller balance forward.
- Optional earnings illustration in Resources/Analytics uses explicit count/plan/interval/retention and catalog terms. Label estimate prominently and never merge it into booked or withdrawable balance.

### 9.2 Payout journey

1. Partner reviews payout status, amount/currency and approved options. Display verification requirements and next review cycle, not guaranteed transfer time. No wallet top-ups, transfers between partners or trading balance.
2. Add/verify beneficiary using independently approved provider/financial procedure; minimize and redact sensitive fields, keep payout verification separate from main ministry billing. Fresh sign-in for changes, audit, confirmation and risk review; prohibit unverified recipient, mismatched partner and unauthorized staff edits. Show masked destination when permitted; do not store raw sensitive bank information if an approved secure provider can hold it.
3. Once eligible balance threshold, hold, verification and readiness satisfied, partner requests or elects monthly payout according to final terms. Explain cash or (only if approved) Harvest subscription credit on appropriate eligible owned ministry, explicit amount/confirmation, no automatic credits or duplicate cash+credit. A paid-plan user can use same account and select an authorized eligible ministry if credit redemption is separately approved, not default credit or automatic account linking.
4. Server reserves funds atomically; authorized finance reviews event evidence, disputes/refunds, beneficiary, currency and risk. Initial release uses manually approved audited payout process, not automatic transfer. Record approval and actual reconciled result/idempotent reference; no status marked paid before verified settlement.
5. Display pending/approved/processing/settled/failed/reversed, support resolution, safe retry under same payout identity; no double debit or payout after timeout. Keep statements readable when partner disabled; preserve lawful financial records and rights.

Dodo remains the confirmed SaaS billing provider, not presumed to support affiliate payouts; select and approve a payout approach/provider only after legal/entity, tax/reporting, KYC/verification where applicable, currencies, fee, chargeback, dispute and financial review. No provider contract, payments, credits or live onboarding in this proposal.

## 10. Leaderboard and $5,000 challenge

### 10.1 Authenticated community leaderboard (proposed rules)

The founder requests a leaderboard to motivate professional performance. It is not a public directory and is not the challenge winner ledger. Launch with a privacy-safe **opt-in** board:

- Rank by verified new paying ministries acquired in a defined period after eligible payment verification and the applicable minimum 30-day hold/retention check for leaderboard inclusion. Use distinct first conversions only, net of relevant fraud/refunds; no raw clicks, free signups, religious measures, recruiting affiliates or monetary claims. First eligible paid timestamp defines acquisition period; eligibility may update after verification and hold. Display period and as-of; provisional results while verification is pending, correct invalidated entries with an audit trail.
- Default period: this month; allow last month and all-time. Show actual available data only. Standard shared rank for equal scores, deterministic stable display order (not a winner decision). No separate prize for ordinary rankings unless founder explicitly approves later.
- Participation is optional and separate from program/commission consent; user chooses approved display alias or public professional brand name and explicitly elects to show rank and verified referral count. No legal identity, contact, ministry names, revenue, commission, payout or hidden private details. Default nonparticipation; user can withdraw prospectively and remove listing without losing ordinary commission/challenge eligibility; staff moderates abusive/misleading aliases.
- Rank against opted-in eligible partners, clearly named "Participating affiliates", not all affiliates. Show own position if opted in and top entries (e.g. top 10) with rank, alias, verified paying-referral count, optional total participants when sufficient. Suppress leaderboard until at least five eligible opted-in, ranked participants and applicable privacy threshold; no fictional ranks or empty-state invented success. Nonparticipating users may see their own actual stats and opt-in choice, not private competitor data. No public page, public export, scraper-friendly endpoint or personal/financial data.
- Only allow authenticated active partners to view the board; rate-limit, server-render authorized projections, avoid full participant list/export or persistent public search indexing. Handle alias change, opt-out, suspension, refund, ties and data lag reliably, with an appropriate appeal. Avoid destructive gamification or humiliating rankings; the goal is useful professional motivation.

These are proposed defaults to confirm with the founder and privacy review; no ranking affects ordinary earnings or the special challenge adjudication. This deliberately extends §12.4 with explicitly consented, minimal peer-visible count/alias/rank while keeping private data protected.

### 10.2 Challenge hub

Add a distinct Challenge card/page or Overview → Leaderboard tab while enabled. The approved §12.7 terms remain authoritative: one $5,000 USD prize, first approved affiliate to reach $5,000 verified eligible MRR and sustain qualifying cohort for 90 consecutive days. Same eligible recurring revenue definitions and annual price allocation. No reward from volume of links/clicks, creator sales, add-ons, free registrations, self-referrals or recruitment.

- Program states: planned/coming soon, open with actual approved window and rules, qualifying, retention in progress, reset, milestone reached pending verification, eligible/winner under review, awarded/closed/expired/disqualified. Use separate program/partner states and plain explanation; never claim challenge is live without explicit activation.
- Own progress: verified qualifying MRR vs $5,000; qualifying cohort start and 90-day retained progress; remaining days only if server verified continuous conditions and challenge active; qualifying status, actual shortfall/reset reason, and rule reference. MRR changes update from verified evidence; no celebration suggesting payout before adjudication.
- Do not display competitors' MRR, 90-day clock, private contact data or confidential eligibility; ordinary opt-in leaderboard is informational, not the contest ranking or proof of winner. Public announcement only after confirmed winner consent and separate approval; avoid fake urgency.
- Staff challenge workflow uses verified server-side cohort/retention events and published tie/dispute procedure to decide first completed milestone, holds evidence and budget, atomically reserves single $5,000 award, records separate immutable earning/payout entry, checks risks and authorized payout. Maximum one award for program, not one per partner. Winner determination cannot be manipulated by dashboard refresh, client clock, manual claim or payout timing. Track bonus separately from ordinary 20% commission.
- Illustrate the approved $5k recurring-revenue example privately when useful: $1,000/month ordinary affiliate commission at 20% if full eligible revenue retained; $12,000 over 12 eligible months plus the one-time $5,000 only if actually won. Never present it as guaranteed income. Financial/model review and cash reservation required before challenge activation.

## 11. Resources, support and notifications

- Categorized resource library: approved Harvest brand kit (logo use guidelines), sanitized product screenshots, real demo videos, feature/plan fact sheets, social posts, email templates, banners, presentations, FAQ/objection handling, launch availability, affiliate disclosure and training. Search/filter by format, audience, platform/language and product availability; preview, download or copy approved copy with partner's selected link; link/QR inserted safely, don't auto-send or automatically post.
- Keep resources versioned with approved owner, status, locale, applicable availability, effective date and expiry. Withdraw inaccurate material and show current version; consent/licensing review for imagery/testimonials. No invented outcomes, fake customer metrics or promotional artwork that impersonates Harvest. Use existing approved file/media access infrastructure where appropriate; no partner access to other private app files or public bucket leakage.
- Optional partner education: how attribution and annual accrual work, example earnings, choosing the right ministry audience, responsible advertising/disclosure, launch FAQ. A quick onboarding checklist is dismissible; no compulsory quiz or claim of certification.
- Support: contextual help and issue categories (application, link, attribution, statement, payout, challenge, privacy, other). Reuse approved support workflow, assign case reference, status and audit; no raw customer or payout secrets in message/URL. Include related own opaque reference, consent and minimal attachments if supported. No second CRM/inbox or unrestricted staff impersonation.
- Notifications: essential application status, terms change, link suspension, verified payout status, security/beneficiary changes, disputes, approved award decision. Optional achievement/milestone/program updates or new resources under user preferences and explicit eligible consent. In-app first, approved existing email delivery if separately activated. No sensitive details in email subject or links, no automatic outreach to prospects, no invented payout success. Deduplicate sends, handle unsubscribes and opt-outs without blocking essential security/contract notices.

## 12. Internal Harvest administration

Use existing restricted platform-admin architecture, not a ministry workspace. UI and access slices separate business operations from finance and sensitive verification. Add only scopes/actions necessary, reuse platform auth, audit, shared tables/filters and existing support patterns.

| Staff screen | Capabilities |
|---|---|
| Overview | Eligible applications, approved/activated partners, first verified sales, partner cohort conversion, referred MRR/retention, pending/held/available/scheduled amounts, payout reconciliation issues, abuse backlog, program cost/after-acquisition contribution; finance-only sensitive margins |
| Partners | Filter by application status/professional segment, approved account/entity and permitted business fields; review evidence, request clarification, approve/decline/suspend/reinstate, terms versions and audited reason; no religious profiling |
| Attribution | Verify valid referrals, investigate conflicts, dispute correction via approved audited compensating entries; never change partner solely from URL or retroactive manual override |
| Financial ledger | Verify source payment and service-period entries, reconcile ordinary commission, release, refund/chargeback, currency/rounding, credits, challenge award, payout reservations, exceptions; never edit immutable event amounts in place |
| Payouts | Monthly review queue, threshold/holds/verified destination, manual finance approval, idempotent execution/reconciliation and failed transactions; dual control where required by review, export authorized accounting statement only |
| Program/challenge | Versioned terms & gates, actual challenge window/eligibility, budget reserve, verified candidate pipeline/tie/disputes, auditable single winner, award decision and payout state |
| Resources and leaderboard | Approve/version published assets, disable inaccurate material, moderate aliases/opt-ins and investigate invalid scores, no overriding verified rank for favoritism |
| Analytics | Partner recruitment→qualification→approval→activation→paid funnel; channels/segments, retained referrals, net eligible revenue, partner cost and after-acquisition contribution, payback, payout/refund fees, concentration risk and partner productivity. Keep outreach spend and challenge expense separate; do not mistake signups for sales |

Use explicit staff action confirmation for irreversible financial effects; role/reauth, reason, audit, export logs, exception review and recovery. No blanket staff authority to read all ministry/customer records; no partner-facing view of another partner's payouts, private Harvest costs or customer data. If a legal/export request requires otherwise, use separate authorized reviewed internal process. No automatic payout, automatic removal of legitimate balances or retroactive terms without reviewed rules.

## 13. Canonical services and data model (logical proposal, not migration)

Audit existing services first; default-branch search did not surface a dedicated affiliate implementation, but that is not proof no relevant primitives exist. The design below describes domain contracts, not actual schema/API status or authorization to create a migration.

| Logical record | Canonical purpose / invariants |
|---|---|
| Partner entity and user role/membership | One approved individual/organization principal, linked to canonical Harvest identity; immutable owner/role history; no ministry tenant dependency |
| Application/terms version/acceptance | Review lifecycle, version and evidence; effective dates, no rewriting accepted terms |
| Link and version | Unique opaque code, partner, approved destination/campaign, status/version; historical events retain original source |
| Approved minimal arrival/attribution | Valid capture/expiry, consent basis, signup lock, one eligible paid ministry attribution, proof/events and approved correction history |
| Verified subscription/service-period projection | Reuses existing signed payment events, canonical plan/subscription/eligible service periods; distinct from partner analytics and not a second billing state |
| Affiliate earning ledger | Immutable ordinary commission/bonus/reversal/release/reservation/settlement/credit entries with accepted rate version, currency, period, causal payment/refund identity and idempotency key |
| Payout and reconciliation | Partner, amount/currency, verified beneficiary reference, state, evidence, reservation/idempotent provider reference where approved, audit and failure/retry |
| Analytics read projections | Scoped time/link/plan/cohort aggregates rebuilt from canonical events, data freshness/version; optional approved privacy-safe breakdowns |
| Leaderboard participation and projection | Explicit consent/alias/version, visible rank and verified count among opted-in eligible participants; derive score from canonical conversion evidence, not mutable points |
| Challenge terms and qualification evidence | Locked cohort, normalized eligible MRR over time, continuity/threshold evidence, unique award reservation, canonical bonus ledger entry |
| Resource version/support/audit | Reuse existing file, case, audit and notification foundations where suitable |

Proposed route groups reflect capabilities, not a required REST style: current partner application/status, links/rotate/revoke, analytics/projections, referrals/detail, statements/export, payout request/status, leaderboard preference/view, challenge status, resources/support and separate staff commands. Use existing route conventions and domain service authorization. Server infers partner context from authenticated identity and approved role; client-supplied partner ID never sufficient. Financial calculations use integer minor currency units, explicit service-period time boundaries, approved FX treatment and deterministic rounding/reconciliation. No client-computed authorized payment, revenue or prize eligibility. Enforce unique attribution/earning/idempotency and single challenge award at database/transaction level, validate state transitions, rate-limit and test concurrent requests. Never issue parallel money movement on uncertain provider state.

### Security, operational resilience and privacy

- Read existing privacy/activation policies and financial audit patterns; minimize purpose-limited data and retention, document partner/customer/staff access and lawful accounting exceptions. Separate marketing telemetry from private product/spiritual data. No ad-platform private data sync. Do not infer identity/religion or expose sensitive signup details.
- Enforce account/partner/tenant isolation on API, queries, storage, exports, links, cached data, jobs and staff access; ensure RLS or equivalent server authorization follows Harvest patterns. Test cross-account, disabled/expired sessions, multi-ministry contexts, organization roles, forged IDs and staff role escalation.
- Verify signed provider events and idempotent processing; out-of-order events, refunds/chargeback, retry, payout timeout and reconciliation must not generate extra reward. Use structured redacted logs, anomaly alerts and admin exception queue; no raw secrets or PII in client logs. Versioned program flags default off.
- Payout/bank/identity verification, if approved, needs secure restricted storage, masking, access logs, fresh auth, tamper detection and recovery; separate provider credentials from SaaS billing. No secret link or customer raw invoice exported.
- Performance: reuse actual shared query components and indexed server projections; no uncontrolled N+1, full scans or huge chart responses. Initial engineering targets subject to representative measurements: warm filters p95 feedback under 100ms with pending state, p95 overview data initial under 2s on tested normal connection, zero cross-partner cache leaks, accessible reduced-motion UI. Measure real mobile/desktop traffic, 50/250/1,000+ partners, many links and event bursts; load test financial concurrency and retry. Optimize without reducing security or test coverage.
- Fail safely: unavailable analytics shows real stale cutoff; failed export/link copy permits retry; partial chart does not imply zero; failed payout remains reserved/failed safely reconciled; staff support path. Backup/recovery projection rebuild and ledger reconciliation must preserve historical terms and earnings; no deletion of valid financial evidence through ordinary account closure.

## 14. Phased implementation and launch gates

This is sequencing guidance for coordinator review, not work approval or a reason to block free beta. Confirm dependencies and exact scopes against current roadmap before opening implementation PRs; no duplicate billing/signup/catalog/analytics/notification work. Prefer small coherent independently reviewed slices.

| Phase | Deliverable | Dependency / gate |
|---|---|---|
| 0 — decision and discovery | Approve proposed host, same-account route strategy, leaderboard privacy/ranking defaults, screens and product scope; audit existing auth, payment ledger, events, shared UI and policies | Founder review, constitutional checklist, explicit visual kit approval before frontend implementation |
| 1 — access and foundations | Same-account partner entry/application, approval, role gates, fake-provider verified events and attribution service, default link | Shared auth + consent/attribution review, payout and program disabled |
| 2 — essential portal | Overview, Links/QR, Referrals, Analytics basics, earned/held/available statements using synthetic/fake-provider evidence and resources; restricted staff application/reconciliation controls | Canonical source contracts, isolated end-to-end testing, real features remain coming soon until approved |
| 3 — financial readiness | Annual accrual, refunds, verified payout queue, approved provider/currency/credit decisions, security/financial/legal validation, fake then separately approved test billing | LLC/company, billing activation and legal/entity gates, real settlement/recipient verification and independent review |
| 4 — controlled partner pilot | Approved partner program activation and a small authorized cohort, complete dashboard monitoring and user support; leaderboard initially gated/opt-in after validation | Separate marketing/recruitment/sender/privacy approvals, production migration and deployment approvals, reviewed data and actual paid referrals |
| 5 — challenge & optimization | Optional approved leaderboard activation, $5,000 challenge with explicit timeline/rules, budget/retention evidence, one-award safeguards; compare acquisition/retention/payback and scale | Separate challenge activation/payout/legal/financial approval; validated baseline and permission-safe metrics |
| Post-launch expansion | Advanced campaign comparisons, organization team roles, partner tiers/additional incentives only if separately approved and measured benefit; no changes to base commission by assumption | Measured need, founder approval, margin/reliability review |

Use independent feature/readiness switches for partner enrollment, attribution capture, live commission processing, payouts, leaderboard and challenge, managed by approved protected staff controls. No catalog display flag switches real money on. Free beta remains unblocked, regular affiliate program and challenge have separate approval gates. Coordinate existing app/marketing website branch responsibilities; no DNS activation merely because this document proposes the host.

## 15. Acceptance matrix and definition of done

Test with synthetic identities, links and fake payment/provider events before any live testing; preserve exact-head CI and separate independent review. Verify authorized operations from source to visible result, not screenshots alone.

| Area | Required acceptance evidence |
|---|---|
| Identity / access | Existing free and paid Starter/Pro/Max users can enter with **same identity**, no duplicate registration or ministry/subscription requirement; existing plan/app membership intact; affiliate-only new user can apply without a ministry; context return, multi-ministry, logout/revocation, expired session, approved/pending/suspended and staff role tests |
| Host security | Exact allowlisted portal routing/return destinations, no open redirect/token leak, cross-origin CSRF/replay/fixation, host-only cookies, session invalidation, wrong host/unknown routes blocked; reviewed fallback route |
| Application | Save/resume, approval/decline/appeal, duplicate submit, versioned terms, no belief screening, user and staff permissions, no auto approval/activation |
| Links & attribution | Canonical approved destination, opaque URL/QR, copy, rename/rotate/pause, broken code neutral handling, 90-day expiry, signup intent coexistence, same/competing link, previous customer, self-referral/collusion, invalid/duplicate events, consent blocked, direct/no tracked attribution and historical legitimate earnings preserved |
| Metrics | Distinct click/registration/ministry definitions, denominator-zero, lagged conversion/cohort maturity, plan/interval mix, correct annual MRR, link filter consistency, refunded/reversed correction, period/timezone/currency, not-available vs zero, no private source data |
| Referral privacy | Partner cannot enumerate another partner or view referred ministry names/contact/CRM/private data through detail, filter, export, logs, errors or cache; independent normal ministry role remains intact |
| Commission & ledger | 20% months 1–12, zero month 13, annual 12 installments reconcile, plan/proration/interval changes, failed payment/cancel/resume no restart, refund/chargeback/duplicate/out-of-order and concurrent processing, hold and reversal reconciliation, immutable terms/earnings |
| Payout | $49.99/$50 boundary, 30-day hold calculation after settlement/accrual, verified beneficiary and reauth, reserve/release, authorized manual review, cash vs approved credit exclusivity, timeout/retry/settlement, one debit, historical statements during suspension |
| Leaderboard | Opt-in required, alias moderation, minimum cohort/small cell, period/ties/verified hold, refunds/invalidations, opt-out/revocation, missing data, no public/private-peer details, no challenge award based on board |
| Challenge | Normalized $5,000 MRR threshold, 89 vs 90 continuous days, threshold drop/reset, actual original cohort, eligible paid service and annual/monthly normalization, simultaneous candidates/tie procedure, review/disqualification, single budget/award/reservation/retry, ordinary commission unaffected, no peer revenue |
| Staff / support | Least privilege, restricted financial access, audit/reason, attribution dispute correction, export controls, resource moderation and payout review; no blanket ministry admin privilege |
| UI / quality | Approved shared components and kit evidence, mobile and desktop at narrow/wide sizes, light/dark, keyboard/focus/reduced motion, readable charts/labels, empty/loading/error/stale/no-permission and retry states, 44px actions, actual zero values, measurable p95/lag and load evidence |
| Operations / launch | Feature flags default disabled, synthetic and approved test-mode only, ledger/report reconciliation, backup/projection rebuild, no private telemetry, legal/financial/security gates, exact-head green checks, independent review, explicit founder authorization for production migration/deploy/activation and separate challenge/payout gates |

### Open decisions for review

- Confirm preferred affiliate hostname (singular `affiliate.theharvest.io`) and whether secure cross-host same-account handoff is launch-ready or app-route fallback first. No additional account or subscription in either case.
- Confirm navigation and leaderboard defaults (opt-in alias, verified paid referrals after hold/retention check, visible count, five-participant privacy minimum, period filters). Challenge remains a private individual progress and server-adjudicated award, not a prize for leaderboard rank.
- Confirm allowed partner organization/team roles for initial release; proposed single owner first, scoped collaborative seats later.
- Approve payout method, supported countries/currencies, tax and verification requirements, timing, credit redemption and precise pause/resume/refund terms separately.
- Approve challenge window, tie/dispute procedure, required disclosures, cash reserve and launch date separately; no award beyond one $5,000.
- Approve exact program/portal delivery scope, staged milestones and UI items before implementation. Baseline instrumentation and thresholds need evidence rather than invented current capabilities.

### Source of truth and constitutional review

- [Marketing and affiliate strategy](website-to-app-pricing-journey.md), §§2–6, 10.6, 12.1–12.7: parent authority for terms, data boundaries, attribution, recruitment, challenge.
- [Pricing and business model](freemium-pricing-business-model.md), [billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md), [provider decision](../decisions/2026-12-24-pricing-and-provider-strategy.md): plan catalog, billing domain, Dodo, readiness, no paid activation.
- [Unified onboarding](unified-onboarding.md), [sign-in return implementation](../../src/lib/sign-in-destination.ts): canonical identity and actual constrained return-path checks; dedicated host not yet verified.
- [Constitution](../../CONSTITUTION.md), [constitutional review checklist](../governance/constitutional-pr-review.md), [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), existing privacy/activation and design-system gates.

Mission/integration/simplicity: proposed focused professional partner workflow, one identity and canonical services. Architecture: proposed, verify actual reuse before implementation. Cross-device and performance: targets and acceptance, unverified. Privacy/security and sustainability: explicit minimization, partner/tenant isolation, verified accounting, opt-in ranking, payout/challenge gates, review required. Evidence: founder requested the capabilities and same-account entry; actual portal, external host, payout provider, tracking coverage and scaling performance are not established. Independent review, exact-head CI for implementation and explicit activation remain required. No runtime changes from this Markdown specification.
