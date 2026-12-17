# Harvest V2 — Freemium Pricing & Business Model

**Status:** Founder-endorsed pricing direction; proposed commercial specification for review and unit-economics validation. Not an authorization to charge, launch payments, enable providers or deploy.  
**Date:** 15 December 2026  
**Scope:** Ministry workspace subscriptions (mobile and desktop), permanently free personal experience, usage add-ons, future creator-commerce fees, sponsorship and enterprise.  
**Companions:** [Mobile ministry #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586), [Desktop ministry #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587), [Personal app and directories #588](https://github.com/bumbmatei-sys/harvest-v2/pull/588).

## 1. Product and business principles

Harvest should be affordable, unified and sustainable. Freemium is the acquisition model, not an unlimited professional workspace. Free ministries can experience the core integrated workflow with intentionally low capacity; active ministries have a compelling reason to upgrade to Starter. Monetize operational scale, professional tools, resource consumption and future commercial sales. Do not monetize spiritual worth or impose a Harvest commission on donations.

- Personal account is permanently free: Bible/reading plans, participating in communities, messaging within allowed policies, personal notes/journal, church and ministers directories, personal minister profile, and access to free courses/resources. Paid third-party offers may still have a price; free access is not a guarantee of unlimited video, storage or abuse-prone usage. Fair-use/security controls and accessibility/privacy are not premium features.
- Free ministry is a separate workspace entitlement, not a personal account restriction. Core systems available in limited capacity; no permanently bundled external social connection, bulk newsletter, paid AI entitlement or professional integrations.
- One affordable subscription rather than a separate subscription for every tool. Hybrid pricing: predominantly capacity-based, with meaningful premium capability gates. Starter is the biggest value jump; Pro and Organization support growing complexity.
- Personal identity, records, permissions, routes and workflows are the same across devices and survive upgrades/downgrades. Never manufacture duplicate records to meter them.
- No ads in the personal app as part of this proposal; no sale of private personal data. No spiritual/discipleship leaderboard tied to pricing.
- Existing legal/payment decision remains in force: [Professional V1 launch scope](professional-v1-launch-scope.md) and [founder decisions, November 2026](../decisions/founder-decisions-2026-11.md) record Dodo Payments for Harvest SaaS subscriptions; creator commerce and donations providers undecided; paid features deferred until founder opens LLC and explicitly approves activation. No live payments, migrations, provider connections or deployments authorized here. Reconcile this proposal with current release scope/flags, do not claim planned features have shipped.

## 2. Pricing plans (latest agreed direction)

All amounts USD before applicable tax, per ministry workspace/month, not per believer. Annual option: pay for ten months, receive twelve months of subscription (2 months free, effective 16.67% discount). Prices and limits are hypotheses pending measured cost validation, exact founder approval before public offers, legal/tax review and provider eligibility. The revised restricted Free plan supersedes the earlier generous free allowance (unlimited contacts/projects, 2 admins and 500 newsletter sends). The latest 8/4/2/0% commercial fee schedule supersedes earlier lower proposals.

| Plan | Monthly | Annual total | Effective monthly on annual | Purpose |
|---|---:|---:|---:|---|
| Personal | $0 | $0 | $0 | Every believer; independent account |
| Free ministry | $0 | $0 | $0 | Explore Harvest; acquisition |
| Starter | $19 | $190 | $15.83 | Run ministry; primary paid conversion |
| Professional | $49 | $490 | $40.83 | Grow ministry; primary recurring revenue |
| Organization | $99 | $990 | $82.50 | Scale international/larger ministries |
| Enterprise | Custom | Custom | Custom | Networks, denominations and complex organizations |

Do not advertise unimplemented features or unsupported country/payment capabilities as purchasable. Personal remains free even if all associated ministry memberships are paid, cancelled or changed. Enterprise includes proposed centralized multi-workspace/network administration, organization-wide authorized reporting, custom integrations, SSO, migration assistance, negotiated allowances and dedicated support; separate commercial contract and security review. No automatic enterprise access to another tenant's private data.

## 3. Complete ministry entitlement matrix

| Entitlement | Free | Starter | Professional | Organization |
|---|---:|---:|---:|---:|
| Admin seats | 1 | 3 | 15 | 50 |
| CRM contacts | 100 | Unlimited | Unlimited | Unlimited |
| Active projects / ministry campaigns | 1 | Unlimited | Unlimited | Unlimited |
| Tasks / Kanban | 50 | Unlimited | Unlimited | Unlimited |
| Project templates | Basic | All | All | All |
| Communities | 1 | 5 | Unlimited | Unlimited |
| Active community members (unique per workspace) | 50 | 500 | 5,000 | 20,000 |
| Courses | 1 | 10 | Unlimited | Unlimited |
| Digital products | 1 | 10 | Unlimited | Unlimited |
| Active events | 1 | 10 | Unlimited | Unlimited |
| Active forms | 1 | 10 | Unlimited | Unlimited |
| QR codes | 1 | 10 | Unlimited | Unlimited |
| Active fundraisers | 1 | 5 | Unlimited | Unlimited |
| File storage | 500 MB | 10 GB | 50 GB | 150 GB |
| Connected social accounts | 0 | 1 | 3 | 6 |
| Newsletter emails/month | 0 | 5,000 | 20,000 | 50,000 |
| Automations | 0 | 5 | 25 | 100 |
| AI assistant | Finite trial only | Limited | Standard | Extended |
| Analytics | Basic | Standard | Advanced | Advanced |
| Public ministry page | Basic | Full | Full | Full |
| Website builder | No | Yes | Yes | Yes |
| Custom domain | No | Yes | Yes | Yes |
| Office integrations | No | Yes | Yes | Yes |
| Custom roles | No | No | Yes | Yes |
| Multi-campus | No | No | No | Yes |
| Advanced organization permissions | No | No | No | Yes |
| Extended integrations / priority support | No | No | No | Yes |
| Giving / fundraising records | Yes (active fundraiser cap above) | Yes | Yes | Yes |
| Church directory / eligible listing | Yes | Yes | Yes | Yes |
| Ministers directory / eligible service inquiries | Yes | Yes | Yes | Yes |
| Authorized data export | Yes | Yes | Yes | Yes |

All tiers include basic role enforcement, security, privacy, follow-up, shared task views, CRM, giving records, and discipleship within limits. Core project/people/content records are shared across screens. No different limit for each duplicate view. Basic templates and basic public page should remain useful. Starter unlocks newsletters, social publishing, website builder, domains and Office integrations, all subject to readiness and included usage. Standard/advanced analytics and automations refer to separately specified functionality; do not build vague tier-only variants before cataloging exact feature IDs. AI trial duration/credit budget and paid AI allowances must be decided after cost measurement; trial is one-time capped, not recurring free credits. No implied unlimited video or paid provider services.

**Metering definitions proposed for builder review (not previously settled):**
- Admin seats count distinct accepted workspace identities with privileged operational access (including owner); pending invitations reserve seat or recheck at acceptance; ordinary community members, students and personal users are not admin seats. No billing per congregation member. Prevent seat rotation abuse and retain least-privilege roles even on Free.
- CRM contacts count distinct non-deleted canonical contact records, not relationships/tags, donations, messages or views. Archive semantics must not allow unbounded free data. Do not hard-delete or force deletion. Merge reduces count only when truly deduplicated.
- Active project/event/form/fundraiser count lifecycle-active or publicly enabled records (including scheduled activation where relevant); drafts/archives remain readable, with abuse quotas; enforce atomic activation and do not let perpetual drafts evade capacity. Project template is not an extra campaign.
- Tasks, courses, products, communities and QR codes count canonical non-deleted records or published/active records as specified in a versioned contract before implementation. Define exact counting for subtasks, archived tasks, multiple form links and drafts; avoid surprise limits and loopholes. One QR code linked from multiple views counts once. No surprise billing for existing old records.
- Community members count unique active accepted members across the workspace, not per community; person in multiple communities counts once. Define inactive/paused and pending admission; handle membership and purchased entitlement fairly; do not cap personal participation globally.
- Storage measured by owned retained bytes, including uploaded media and versions as defined; shared link to same file does not create another charge. Use consistent decimal GB/MB display or documented binary conversion. Separate video transcoding/delivery, egress, external data and fair-use protections; file quota is not a promise of unlimited streaming.
- Social accounts are actual billable active connections, across platforms and shared views; multiple admins using a connection do not multiply count. Track disconnect lifecycle and vendor billing lag. Newsletter quota counts actual billable outbound sends/recipients including retries according to agreed meter semantics; reset at billing month, define period timezone and annual-plan monthly replenishment. Transactional security/account emails excluded from customer marketing quota. No double-counting idempotent retry.
- Automations count enabled workflow definitions, with separate run/action quotas and expensive external actions; active count alone does not bound cost. Define AI credits by measurable usage, with intelligible user allowance and no unknown token liabilities. Clear fair-use/abuse rate limits for every tier; "unlimited" means no ordinary record count cap, not infinite capacity or unlimited third-party spend.

## 4. Add-ons and consumption revenue

| Add-on | Proposed price | Notes |
|---|---:|---|
| Additional social account | $8/month initially | Recurring vendor cost; paid tiers only |
| Additional 10,000 newsletter sends | $4 | Usage pack; define expiry/reset and delivery costs |
| Additional 10 GB storage | $2/month | Video/transcoding/delivery separately metered |
| Additional administrator | $3/month | Paid tiers; preserve upgrade differentiation |
| Additional AI credits | From $5 | Model mix, credits and hard cost cap TBD |
| SMS / phone / WhatsApp | Usage-based | Only approved providers and explicit recipient consent |
| Additional video hosting | Usage-based | Storage, transcoding and delivery cost |
| Advertising | Customer pays ad network directly | Harvest not ad-funds intermediary |

Proposal: Free does not buy single add-ons to bypass its intended limits; upgrade first. Paid add-ons permit modest overflow but do not grant advanced features/permissions of higher tiers. Confirm seat add-on ceiling and pack eligibility with founder before launch. Never automatically incur overage or upgrade. Show allowance, actual usage, reset date and projected next invoice; explicit quantity, price, currency, recurring vs one-time, confirmation, cancel and spending cap. One consolidated Harvest SaaS bill for plan and approved add-ons where provider supports it; not one invoice combining unrelated donations/creator transactions or ad spend. If paid entitlement ends, gracefully restrict further consumption; existing records retained under policy.

## 5. Separate financial flows and commissions

| Harvest platform fee | Free | Starter | Professional | Organization |
|---|---:|---:|---:|---:|
| Commercial sales | 8% | 4% | 2% | 0% |
| Donations | 0% | 0% | 0% | 0% |
| Free courses / free memberships | 0% | 0% | 0% | 0% |

Payment processing fees, taxes, currency conversion, refunds and chargebacks are separate. No claim of fee-free payments. SaaS subscriptions via Dodo (confirmed prior decision, still gated). Commercial creator courses, coaching, paid membership, workshop and digital-product sales via separately approved provider; donations via separately approved fundraising/provider model or existing external payment links and recorded gifts. Do not treat donations as commercial revenue or commercial sales as donations. Existing Giving ledger is recording/pledge functionality, not a claim that Harvest processes donations. All paid commerce remains deferred until LLC and separate legal/provider approval.

Illustrative total monthly Harvest fees = subscription + eligible gross commercial volume × platform rate, before processing/tax and subject to eventual fee-base/refund rules. At $1,000 sales: Free $80; Starter $59; Professional $69; Organization $99. Pairwise thresholds on monthly billing: Free/Starter $475; Starter/Pro $1,500; Pro/Organization $2,500. Actual cheapest envelope: Free up to $475, Starter until $1,500, Pro until $2,500, Organization thereafter (ties at boundaries; only if capacities/features sufficient). Annual effective pricing, regional discounts, add-ons and tax change thresholds. Define eligible base (tax, discount, refund, currency, dispute, settlement, fee recognition) and provider fee reconciliation in commercial PRD before activation. Never mix provider processing fees with Harvest revenue. Show seller transparent checkout and settlement breakdown; no hidden fee.

## 6. Upgrade experience and lifecycle

Free demonstrates the integrated product: one admin, 100 contacts, one project/community/course and limited records. Upgrade naturally to Starter for unlimited core contacts/projects/tasks, more content and members, newsletter, social connection and professional page/domain. Pro for team scale, advanced analytics/automation, custom roles and capacity. Organization for multi-campus, larger teams and resources. Enterprise for networks.

- Pricing page monthly/yearly toggle, Personal free vs ministry plans clearly distinguished, comparison table, transparent tax/currency/add-ons/fees, feature availability, fair use and no misleading "unlimited". Use existing theme and approved shared components on desktop/mobile.
- Contextual upgrade prompt near limit: example "Your CRM is growing — 95 of 100 contacts used. Upgrade to Starter: unlimited contacts and projects, social publishing, newsletters and more — $19/month." Show meter, reset (where applicable), CTA to plans, dismiss and continue authorized work. Propose warnings at 80%, 95% and limit, dedupe notifications, owner/billing admin targeted. Avoid interstitials on Bible, prayer, course or sensitive follow-up. Explain gate reason (permission vs plan vs provider vs feature not yet available).
- Hard limits at creation/activation or consumption; existing read, edit within allowance where safe, export, delete and manage billing always available to authorized users; never delete data simply for exceeding plan. Do not arbitrarily remove purchased personal access or existing member participation on downgrade. Reconcile grandfathered records and excess admin seats with owner, prevent new allocation, preserve read/export and least-privilege security. Define retention/archival independently of billing, with notice and export; no indefinite retention guarantee.
- **Outreach grace:** do not abruptly disable an active salvation/outreach response form at 100 contacts. Propose bounded, explicitly disclosed grace intake/overflow queue for already active outreach forms, consent/privacy maintained, owner warnings and follow-up/export permitted; no automatic charges. Set time/volume cap, secure retention and honest fallback when exhausted before launch. Ordinary manual CRM creation follows cap. Never lose submitted responses silently or claim accepted submissions that were not stored.
- Free signup no credit card required (proposal). Paid plan selection/checkout explicit; plan changes show prorated or next-period treatment, renewal, annual discount and final total before payment. Cancel/renewal, failure/dunning, grace window, downgrade, restore, refunds/chargeback and tax invoice rules approved separately. No accidental plan change or live test charge. Keep personal app available regardless of workspace billing.
- Subscription ownership scoped to workspace. Billing admin/owner permission distinct from ordinary member; one person can own/join multiple workspaces with separate entitlements. Sponsored plans same recipient entitlement without sponsor access to private data.
- No deceptive paywalls, countdowns or surprise charges. All paid functionality visible as available only after feature readiness and separate authorization.

## 7. Unit economics and sustainability

Track actual vendor cost at platform/account level, not fictitious free allocation per workspace. Candidate cost inputs from previous discussion (illustrative, re-verify current public pricing and signed terms before decisions):
- Zernio: graduated marginal connected-account tiers; earlier discussion cited first two provider-account connections free, then $6/$3/$1 per account by volume. Never assume each Harvest tenant receives two free connections. Review [Zernio pricing](https://zernio.com/pricing), actual bracket thresholds, quotas, media/ads/add-on costs and billing lag. No zero-cost social forever on Free.
- Amazon SES: earlier example $0.10/1,000 outbound emails base before extras; [pricing](https://aws.amazon.com/ses/pricing/). Include deliverability, bounce/complaint handling, dedicated IP if required, attachments, retries, suppression and region.
- Cloudflare R2: earlier estimate $0.0185/GB-month for a prospective 2027 rate; [pricing](https://developers.cloudflare.com/r2/pricing/). Treat as scenario, not confirmed contracted rate. Include operations, transcoding, video delivery, backups and retention.
- Dodo: earlier illustrative 4.5% + $0.40 US card charge; [pricing](https://dodopayments.com/pricing). Verify actual country, payment type, taxes, international/FX, chargebacks, subscription add-ons, fees and payout terms. Separate gross billings, tax, refunds, net receipts and COGS.
- Also database/compute/CDN, auth, notifications, maps/geocoding, AI, observability, support/moderation/safeguarding, free personal accounts and maintenance. Model usage distribution and peak/full allowance, not just average. Review contracted prices and cost alerts before public promise.

Example monthly paid mix: 70% Starter, 25% Professional, 5% Organization → weighted ARPA $30.50 before discount (19×.70 + 49×.25 + 99×.05). 10,000 active workspaces, 5% paid (500), 9,500 free, assumed free direct cost $0.50/month, paid direct cost $8/month, fixed overhead $2,000/month:
- Subscription revenue $15,250/month, free cost $4,750, paid cost $4,000, fixed $2,000; illustrative contribution after these costs $4,500/month.
- Break-even conversion c = (free cost + fixed overhead / N) / (ARPA − paid direct cost + free cost) = 0.70 / 23 ≈ 3.04% at these assumptions, or 305 paying workspaces after rounding up. This is a simplified model, not a forecast.
- Direct cost includes billing fees and reasonable allocation for personal free users or model those users separately; never count twice. Fixed overhead must include salaries/development/support where relevant; acquisition, taxes, churn, annual/region discounts and transaction/add-on revenue excluded unless separately modeled. No claim of profitability.
- Model scenarios at 1k/10k/100k active workspaces, conversion 1–20%, paid mix, annual adoption, free cohort activity, resource usage and vendor marginal tiers. Track MRR/ARR, paid conversion by cohort, time-to-value, churn/retention, ARPA, gross/contribution margin, CAC/payback, support cost, personal/free monthly active cost, quota saturation, failed payments, refunds, abuse. Avoid monetizing sensitive religious data; aggregate operational metrics only, permission/retention controlled.
- Before final pricing: validate actual usage in pilots, worst-case max usage and gross-margin target per tier, discounted annual plans and sponsored/regional economics; choose numerical caps/credit packs based on measured costs. Revisit allowances as provider economies improve; no retroactive unexpected increase. Set transparent contract/notice/grandfathering policy.

## 8. Global affordability and enterprise

Global pricing should consider local purchasing power without compromising sustainability. Proposal: regional discounts and hardship program with clear eligibility, self-service or reviewed requests, privacy and anti-abuse; exact countries/prices, currency, residency eligibility, tax, discount stacking and approval process TBD. No inferred religion/financial hardship from private personal data.

Sponsored workspace: church/ministry/partner funds another ministry's software access (e.g. $19/month Starter). Recipient receives normal plan benefits; sponsor sees only necessary billing/recipient-consented status, never administrative, personal, donor, pastoral or church CRM data. Explicit consent, term, renewal/cancel, lapse/downgrade notification, transfer/replacement and hardship path. No assumption sponsorship is a tax-deductible donation; separate legal classification and invoice. Future enterprise for church networks with custom pricing and separately reviewed contractual/access controls. No preferential ranking in church directory for payment or sponsorship.

## 9. Technical and UX implementation requirements

One versioned product/entitlement catalog (typed plan ID, price IDs by interval/currency, limits, feature flags, additive allowances, billing period, fees, effective date). Separate domain permissions, entitlements and readiness flags; all three must pass server side, not UI-only. Billing provider adapter remains provider-neutral; idempotent signed webhook verification, event reconciliation, delayed/out-of-order updates, auditable entitlement changes and admin recovery. No secrets in clients, no trust in return URL to activate plan. Protect workspace scope/RLS, prevent payment webhook cross-tenant assignment.

Quota service checks canonical record create/activate/consume atomically and concurrency-safe; idempotent metering ledger for usage, reservation/commit/release where needed, retry/refund semantics and source attribution. Plan upgrades/downgrades apply consistently across mobile/desktop/API, caches invalidated promptly, durable notification and no stale permission bypass. Version limits so changes can be rolled out and grandfathered. Existing records backfill and reconcile safely; no destructive migration. Plan status separate from subscription invoice status and provider failures. No gating of account security, deletion, privacy requests, data export or safety/reporting.

Shared UI: public pricing page, billing settings, plan comparison, usage dashboard, contextual upgrade sheet/dialog, add-on purchase/confirmation, invoices/receipts, cancel/downgrade preview, sponsor status. Use approved existing shadcn/Studio Admin components, responsive accessible light/dark, i18n/currency formatting. Pricing config is a single source, no hardcoded contradictory numbers in marketing and app. Include fair-use, trial and planned feature labels. Analytics no invented results.

## 10. Delivery sequence and acceptance

1. Confirm legal entity, provider gates, unit economics, exact entitlement definitions and commercial approval; no live billing now. Reconcile existing PRs #586–588 and launch scope; avoid duplicate plan models.
2. Build versioned catalog, entitlement/usage services in synthetic mode, permission/feature-gate matrix and quota counting; feature-flagged billing UI and public pricing preview.
3. Validate full workflow with Free → Starter → Pro → Organization, downgrade and expiry, billing provider sandbox only under separate approval, audit reconciliation and failure cases. Add-ons and sponsor pilots after exact definitions.
4. Paid activation after LLC, explicit founder and provider/legal approval, independent review, green exact-head CI and operational readiness. Creator commerce/donation handling remains separate gated projects. No launch or charge authorized by this PRD.

Acceptance:
- Matrix, annual totals and revised commercial rates are consistent across pricing UI, settings, server, marketing and checkout; Personal remains free; Free ministry has one admin, 100 contacts, 1 active project, 1 community, 1 course, 500 MB, no bundled social/newsletter/automation. Test every cap, exact boundary and race, distinct member/CRM deduplication and plan change.
- Existing records readable/exportable after downgrade/limit; no silent lost intake, bounded grace, transparent error/retry; privacy/security/export/safety not paywalled. Test purchased access, archive/unarchive, merges, invited seats, quota reset/timezones, provider retries, upload reservations and no surprise overage.
- Correct price/interval/add-on/tax display and confirmation, signature/idempotency and cross-tenant RLS; webhook replay/ordering, dunning, cancellation, refund, upgrade/restore and rollback tested with synthetic sandbox only where approved.
- Donations 0% platform fee and separate flow; commercial calculation uses approved base, transparent fee and processing. No live payment or external send in tests. Sponsorship doesn't grant sponsor access.
- Actual provider cost verification, pilot usage and margin model attached before price commitment; measure free personal and workspace cost, vendor-tier sensitivity and discounted annual economics. No fictitious profit or live feature promises.
- Unit (catalog/calculators/counting/entitlement), integration/RLS (metering race, billing lifecycle, tenant isolation), E2E (mobile/desktop pricing, upgrade/downgrade, grace and privacy), accessibility and day/night screenshots. Follow AGENTS and existing kit approval; no merge/deployment in this design PR.

## 11. Reference
[Typed pricing reference and calculators](../design/freemium-pricing/pricing-reference.ts) are illustrative catalog and arithmetic, not production billing or finalized provider terms. All implementation choices not explicitly agreed (meter definitions, trial budget, warning thresholds, add-on caps, grace duration, regional tiers, legal terms) require review before commitment.
