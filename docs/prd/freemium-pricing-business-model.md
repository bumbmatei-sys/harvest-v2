# Harvest V2 — Freemium Pricing & Business Model

**Status:** Founder-approved plans, prices, allowances, add-on direction and the six answers in section 12. Not activated: no buying, billing or real provider. Not an authorization to charge, launch payments, enable providers or deploy.  
**Date:** 15 December 2026, revised 24 December 2026 ([founder decision](../decisions/2026-12-24-pricing-and-provider-strategy.md): names, yearly discount, allowances, add-ons, providers)  
**Scope:** Ministry workspace subscriptions (mobile and desktop), permanently free personal experience, usage add-ons, future creator-commerce fees, sponsorship and enterprise.  
**Companions:** [Mobile ministry #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586), [Desktop ministry #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587), [Personal app and directories #588](https://github.com/bumbmatei-sys/harvest-v2/pull/588).

## 1. Product and business principles

Harvest should be affordable, unified and sustainable. Freemium is the acquisition model, not an unlimited professional workspace. Free ministries can experience the core integrated workflow with intentionally low capacity; active ministries have a compelling reason to upgrade to Starter. Monetize operational scale, professional tools, resource consumption and future commercial sales. Do not monetize spiritual worth or impose a Harvest commission on donations.

- Personal account is permanently free: Bible/reading plans, participating in communities, messaging within allowed policies, personal notes/journal, church and ministers directories, personal minister profile, and access to free courses/resources. Paid third-party offers may still have a price; free access is not a guarantee of unlimited video, storage or abuse-prone usage. Fair-use/security controls and accessibility/privacy are not premium features.
- Free ministry is a separate workspace entitlement, not a personal account restriction. Core systems available in limited capacity; no permanently bundled external social connection, bulk newsletter, paid AI entitlement or professional integrations.
- One affordable subscription rather than a separate subscription for every tool. Hybrid pricing: predominantly capacity-based, with meaningful premium capability gates. Starter is the biggest value jump; Pro and Max support growing complexity. We charge for what uses resources rather than restrict ministry work.
- Personal identity, records, permissions, routes and workflows are the same across devices and survive upgrades/downgrades. Never manufacture duplicate records to meter them.
- No ads in the personal app as part of this proposal; no sale of private personal data. No spiritual/discipleship leaderboard tied to pricing.
- Existing legal/payment decision remains in force: [Professional V1 launch scope](professional-v1-launch-scope.md) and [founder decisions, November 2026](../decisions/founder-decisions-2026-11.md) record Dodo Payments for Harvest SaaS subscriptions; creator commerce and donations providers undecided; paid features deferred until founder opens LLC and explicitly approves activation. No live payments, migrations, provider connections or deployments authorized here. Reconcile this proposal with current release scope/flags, do not claim planned features have shipped.

## 2. Pricing plans

US dollars before tax, per ministry, not per believer. On a yearly plan the month costs whole dollars: $17, $44 and $89, a little over 10% less, shown as "10% off". The yearly price is that month times twelve and is stored, never calculated from a percentage. The discount is for the plan only, not for add-ons.

Every place that offers the plans starts on **yearly**; monthly is a manual switch. **Pro is marked "Recommended"**. Free stays the chosen plan until someone picks another. The prices are approved for the pricing screens; buying stays closed ("Coming soon") until billing is approved.

| Plan | Month | Year | Per month on a year | Purpose |
|---|---:|---:|---:|---|
| Personal | $0 | $0 | $0 | Every believer; independent account |
| Free | $0 | $0 | $0 | Explore Harvest |
| Starter | $19 | $204 | $17 | Run a ministry; main step to paid |
| Pro | $49 | $528 | $44 | Grow a ministry |
| Max | $99 | $1,068 | $89 | Large and multi-location ministries |
| Enterprise | Custom | Custom | Custom | Networks, denominations, complex organizations |

People always see Free, Starter, Pro and Max. The stored ids are `free`, `starter`, `pro` and `organization` and do not change, so existing records, limits and interfaces keep working.

Do not advertise unimplemented features or unsupported country/payment capabilities as purchasable. Personal remains free even if all associated ministry memberships are paid, cancelled or changed. Enterprise includes proposed centralized multi-workspace/network administration, organization-wide authorized reporting, custom integrations, SSO, migration assistance, negotiated allowances and dedicated support; separate commercial contract and security review. No automatic enterprise access to another tenant's private data.

## 3. Complete ministry entitlement matrix

**28 December founder revision:** Admin seats, the additional administrator price in §4 and the newsletter allowance (0 / 5,000 / 15,000 / 30,000 monthly) are updated to the approved values. Other previously approved allowance revisions and their coordinated catalog/entitlement implementation remain recorded in [feedback PR #1165, point 57L](../plans/test-site-feedback.md); reconcile those rows during 57L. This documentation update does not activate billing or change existing runtime limits.

| Entitlement | Free | Starter | Pro | Max |
|---|---:|---:|---:|---:|
| Admin seats | 1 | 2 | 5 | 15 |
| CRM contacts | 100 | Unlimited | Unlimited | Unlimited |
| Active projects / ministry campaigns | 1 | Unlimited | Unlimited | Unlimited |
| Tasks / Kanban | 50 | Unlimited | Unlimited | Unlimited |
| Project templates | Basic | All | All | All |
| Communities | 1 | 3 | 12 | Unlimited |
| Active community members (unique per workspace) | 50 | 500 | 5,000 | 20,000 |
| Courses | 1 | 6 | Unlimited | Unlimited |
| Digital products | 1 | 6 | Unlimited | Unlimited |
| Active events | 1 | 10 | Unlimited | Unlimited |
| Active forms | 1 | 10 | Unlimited | Unlimited |
| QR codes | 1 | 10 | Unlimited | Unlimited |
| Active fundraisers | 1 | 5 | Unlimited | Unlimited |
| File storage | 250 MB | 10 GB | 25 GB | 50 GB |
| External connections, one shared pool | 0 | 2 | 4 | 8 |
| Office requests (mail, calendar, files) | Not included | Fair use | Fair use | Fair use |
| Newsletter emails/month | 0 | 5,000 | 15,000 | 30,000 |
| Nonessential notification emails/month | 0 | 1,000 | 2,000 | 3,000 |
| Social messages and sent Office mail/month | 0 | 1,000 | 2,500 | 5,000 |
| Auto-DM runs/month | 0 | 100 | 250 | 1,000 |
| Managed ads | 0 | 10 | 25 | 100 |
| Automations switched on | 0 | 5 | 50 | 200 |
| AI assistant (internal cost ceiling a month, never shown) | None | $0.55 | $1.25 | $1.50 |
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

All tiers include basic role enforcement, security, privacy, follow-up, shared task views, CRM, giving records, and discipleship within limits. Core project/people/content records are shared across screens. No different limit for each duplicate view. Basic templates and basic public page should remain useful. No own video hosting or streaming: a livestream is an embedded YouTube Live, and no plan promises video. Starter unlocks newsletters, social publishing, website builder, domains and Office integrations, all subject to readiness and included usage. Standard/advanced analytics and automations refer to separately specified functionality; do not build vague tier-only variants before cataloging exact feature IDs. The AI ceiling covers the models and the assistant's outside tools together. Free has no AI budget; a one-time trial would need its own decision.

**Metering definitions proposed for builder review (not previously settled):**
- Admin seats count distinct accepted workspace identities with privileged operational access (including owner); pending invitations reserve seat or recheck at acceptance; ordinary community members, students and personal users are not admin seats. No billing per congregation member. Prevent seat rotation abuse and retain least-privilege roles even on Free.
- CRM contacts count distinct non-deleted canonical contact records, not relationships/tags, donations, messages or views. Archive semantics must not allow unbounded free data. Do not hard-delete or force deletion. Merge reduces count only when truly deduplicated.
- Active project/event/form/fundraiser count lifecycle-active or publicly enabled records (including scheduled activation where relevant); drafts/archives remain readable, with abuse quotas; enforce atomic activation and do not let perpetual drafts evade capacity. Project template is not an extra campaign.
- Tasks, courses, products, communities and QR codes count canonical non-deleted records or published/active records as specified in a versioned contract before implementation. Define exact counting for subtasks, archived tasks, multiple form links and drafts; avoid surprise limits and loopholes. One QR code linked from multiple views counts once. No surprise billing for existing old records.
- Community members count unique active accepted members across the workspace, not per community; person in multiple communities counts once. Define inactive/paused and pending admission; handle membership and purchased entitlement fairly; do not cap personal participation globally.
- Storage measured by owned retained bytes, including uploaded media and versions as defined; shared link to same file does not create another charge. Use consistent decimal GB/MB display or documented binary conversion. Separate video transcoding/delivery, egress, external data and fair-use protections; file quota is not a promise of unlimited streaming.
- **External connections** are what the provider bills, once each, in one pool for the ministry: social accounts, personal Office mailboxes, external blogs, ad accounts and other billable connections, in any mix. One Google or Microsoft account is one connection for mail, calendar and files together. A Facebook Page and its Instagram account are two, their ad account a third. Administrators bring no connection of their own. Design: [shared connections](../superpowers/specs/2026-12-24-external-connections-entitlement-design.md).
- **Office has no monthly request limit.** Provider limits, fair use, abuse protection and the message allowance still apply.
- **Notification emails:** only nonessential ones count. Sign-in, security, receipts and other essential mail is never counted or blocked, and a notice in the app always arrives.
- Newsletter quota counts actual billable outbound sends/recipients including retries according to agreed meter semantics; it returns every calendar month (UTC), also on a yearly plan, and does not carry over. Transactional security/account emails excluded from customer marketing quota. No double-counting idempotent retry.
- Automations count enabled workflow definitions, with separate run/action quotas and expensive external actions; active count alone does not bound cost. People see AI use as a simple share used, not as dollars or tokens. Clear fair-use/abuse rate limits for every tier; "unlimited" means no ordinary record count cap, not infinite capacity or unlimited third-party spend.

## 4. Add-ons and consumption revenue

Paid plans only. Monthly for what stays, packs for what is used up. Costs, margins and the effect of card fees: [unit economics](../design/freemium-pricing/unit-economics.md). Catalog, balances and billing: [design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md).

| Add-on | Price | Kind | Direct provider cost | Direct margin |
|---|---:|---|---:|---:|
| One administrator | $5/month | Monthly | Varies | To measure |
| 25 GB storage | $2/month | Monthly | $0.46 | 77% |
| 50 GB storage | $4/month | Monthly | $0.93 | 77% |
| 100 GB storage | $8/month | Monthly | $1.85 | 77% |
| One external connection | $8/month | Monthly | $1.00 at scale | 87.5% |
| 100 managed ads | $4/month | Monthly | $1.00 | 75% |
| 10,000 newsletter emails | $4 | Pack | $1.60 | 60% |
| 25,000 newsletter emails | $10 | Pack | $4.00 | 60% |
| 50,000 newsletter emails | $20 | Pack | $8.00 | 60% |
| 1,000 outside actions by the assistant | $8 | Pack | $2.00, by weight | 75% |
| 5,000 nonessential notification emails | $7 | Pack | $1.75 | 75% |
| 10,000 social messages | $4 | Pack | $1.00 | 75% |
| 1,000 Auto-DM runs | $8 | Pack | $2.00 | 75% |
| AI credits | $5 | Pack | $1.25 | 75% |

- **Open, before the packs are built (after the merge into `main`):** at the confirmed $0.16 per 1,000 the three newsletter packs earn 60% before card fees, and 45.5%, 51.5% and 53.5% when bought on their own, below the 65% floor. The founder's yes of 24 December covers the plans, not the packs. Choose then: a higher pack price, fewer emails, or accept it.
- There is no Office request add-on. The assistant's actions are weighted, because some apps cost five times as much; see the [assistant tools PRD](assistant-external-tools.md). With our own verified sign-in apps the pack may grow to 5,000 for the same price.
- An extra administrator brings no connection, AI, newsletter emails or storage.
- Advertising money is paid by the ministry straight to the ad network.
- Free does not buy add-ons. An add-on adds amounts and never opens a feature of a higher plan, such as several locations.
- Never an automatic extra charge or upgrade. The screen shows what is used, what is left, when it returns and the next invoice, and recommends the next plan when that is the better deal.
- Recurring add-ons are on the plan's invoice. When a plan or add-on ends, records stay readable and exportable; only new use waits.
- The 10% yearly discount does not apply to add-ons.

## 4b. Later: texts, WhatsApp and phone calls

Recorded only. Not built and not switched on without a separate founder yes. US prices; every country has its own, so a price list per country is needed and the final price is shown before anything is activated.

| Later add-on | US provider cost | US price | Direct margin |
|---|---:|---:|---:|
| Local phone number | $3/month | $10/month (founder's choice) | 70% |
| Texts | from $0.008 a segment | from $0.04 a segment | 80% at the lowest cost |
| Calls | from $0.01 a minute | from $0.04 a minute | 75% at the lowest cost |
| 10,000 WhatsApp messages | $1.00 | $4 + Meta's fees | 75% without Meta's fees |
| US text campaign registration | $20/month | Passed on | None |

One-time registration, carrier and setup fees come on top. A WhatsApp number also uses an external connection. Meta bills its fees straight to the ministry's own WhatsApp business account. Never promise unlimited use. The provider lists calls from $0.010 only over a customer's own phone trunk and from $0.014 through its interface, so the 75% needs checking.

## 5. Separate financial flows and commissions

| Harvest platform fee | Free | Starter | Pro | Max |
|---|---:|---:|---:|---:|
| Commercial sales | 8% | 4% | 2% | 0% |
| Donations | 0% | 0% | 0% | 0% |
| Free courses / free memberships | 0% | 0% | 0% | 0% |

Payment processing fees, taxes, currency conversion, refunds and chargebacks are separate. No claim of fee-free payments. SaaS subscriptions via Dodo (confirmed prior decision, still gated). Commercial creator courses, coaching, paid membership, workshop and digital-product sales via separately approved provider; donations via separately approved fundraising/provider model or existing external payment links and recorded gifts. Do not treat donations as commercial revenue or commercial sales as donations. Existing Giving ledger is recording/pledge functionality, not a claim that Harvest processes donations. All paid commerce remains deferred until LLC and separate legal/provider approval.

Illustrative total monthly Harvest fees = subscription + eligible gross commercial volume × platform rate, before processing/tax and subject to eventual fee-base/refund rules. At $1,000 sales: Free $80; Starter $59; Pro $69; Max $99. Pairwise thresholds on monthly billing: Free/Starter $475; Starter/Pro $1,500; Pro/Max $2,500. Actual cheapest envelope: Free up to $475, Starter until $1,500, Pro until $2,500, Max thereafter (ties at boundaries; only if capacities/features sufficient). Annual effective pricing, regional discounts, add-ons and tax change thresholds. Define eligible base (tax, discount, refund, currency, dispute, settlement, fee recognition) and provider fee reconciliation in commercial PRD before activation. Never mix provider processing fees with Harvest revenue. Show seller transparent checkout and settlement breakdown; no hidden fee.

## 6. Upgrade experience and lifecycle

Free demonstrates the integrated product: one admin, 100 contacts, one project/community/course and limited records. Upgrade naturally to Starter for unlimited core contacts/projects/tasks, more content and members, newsletter, social connection and professional page/domain. Pro for team scale, advanced analytics/automation, custom roles and capacity. Max for multi-campus, larger teams and resources. Enterprise for networks.

- Pricing page monthly/yearly toggle, Personal free vs ministry plans clearly distinguished, comparison table, transparent tax/currency/add-ons/fees, feature availability, fair use and no misleading "unlimited". Use existing theme and approved shared components on desktop/mobile.
- Contextual upgrade prompt near limit: example "Your CRM is growing — 95 of 100 contacts used. Upgrade to Starter: unlimited contacts and projects, social publishing, newsletters and more — $19/month." Show meter, reset (where applicable), the add-on when there is one, CTA to plans, dismiss and continue authorized work. Propose warnings at 80%, 95% and limit, dedupe notifications, owner/billing admin targeted. Avoid interstitials on Bible, prayer, course or sensitive follow-up. Explain gate reason (permission vs plan vs provider vs feature not yet available).
- Hard limits at creation/activation or consumption; existing read, edit within allowance where safe, export, delete and manage billing always available to authorized users; never delete data simply for exceeding plan. Do not arbitrarily remove purchased personal access or existing member participation on downgrade. Reconcile grandfathered records and excess admin seats with owner, prevent new allocation, preserve read/export and least-privilege security. Define retention/archival independently of billing, with notice and export; no indefinite retention guarantee.
- **Outreach grace:** do not abruptly disable an active salvation/outreach response form at 100 contacts. Propose bounded, explicitly disclosed grace intake/overflow queue for already active outreach forms, consent/privacy maintained, owner warnings and follow-up/export permitted; no automatic charges. Set time/volume cap, secure retention and honest fallback when exhausted before launch. Ordinary manual CRM creation follows cap. Never lose submitted responses silently or claim accepted submissions that were not stored.
- Free signup no credit card required (proposal). Paid plan selection/checkout explicit; plan changes show prorated or next-period treatment, renewal, annual discount and final total before payment. Cancel/renewal, failure/dunning, grace window, downgrade, restore, refunds/chargeback and tax invoice rules approved separately. No accidental plan change or live test charge. Keep personal app available regardless of workspace billing.
- Subscription ownership scoped to workspace. Billing admin/owner permission distinct from ordinary member; one person can own/join multiple workspaces with separate entitlements. Sponsored plans same recipient entitlement without sponsor access to private data.
- No deceptive paywalls, countdowns or surprise charges. All paid functionality visible as available only after feature readiness and separate authorization.

## 7. Unit economics and sustainability

Goal: at least 70% gross margin, monthly and yearly. **The following is the historical 24 December founder estimate**, with connections at $1; it is not the latest forecast. The revised launch allowances, including the 28 December newsletter increase, and the recalculated normal-use, stress-case and portfolio contribution estimates are recorded in [point 57L](../plans/test-site-feedback.md). Revalidate them before paid activation; the new downside results require review and are not an approved exception to the 65% floor.

| Plan | Month | Cost | Margin | Year | Cost | Margin |
|---|---:|---:|---:|---:|---:|---:|
| Starter | $19 | $5.53 | 70.9% | $204 | $60.83 | 70.2% |
| Pro | $49 | $12.83 | 73.8% | $528 | $146.90 | 72.2% |
| Max | $99 | $27.04 | 72.7% | $1,068 | $314.71 | 70.5% |

These are estimates, not measured costs or guarantees. The full check, with early prices, cards from abroad, tax, free ministries and full use, is in [unit economics](../design/freemium-pricing/unit-economics.md). In short:

- The table is right on its own assumptions, without the included social messages, runs and ads. With them, at half use every plan is between 73.0% and 80.0% (including outside the US with 20% tax and the newer newsletter rate).
- With every allowance used up and a yearly plan paid from Europe, the newer Point 57L allowances push **Max down to 64.6% month / 61.9% year** at $0.16 per 1,000 newsletter emails (and 63.9% year at $0.10); Starter is 64.5% / 63.3% and Pro is 67.2% / 65.2%. Re-evaluate Max allowances/costs with pilot data before opening paid billing. The founder originally accepted up to 1.7 points under the 65% floor on 24 December 2026.
- While Harvest is small, connections cost up to $6 each, but that extra is never more than $218 a month in total. The 70% goal for Harvest as a whole is reached between 100 and 200 paying ministries at 60% use.
- The real cost of a free ministry decides the result. Measure it in the pilot.
- X, and one Google account billed three times by today's code are not in the estimate.

Also track database, hosting, sign-in, maps, support, safeguarding, refunds, payout fees and free personal accounts. Before buying opens: measure in a pilot, confirm the prices and contracts, and set ceilings per provider. No retroactive unexpected increase; notice and grandfathering first. Never use sensitive religious data to sell; only totals about operation.

## 8. Global affordability and enterprise

Global pricing should consider local purchasing power without compromising sustainability. Proposal: regional discounts and hardship program with clear eligibility, self-service or reviewed requests, privacy and anti-abuse; exact countries/prices, currency, residency eligibility, tax, discount stacking and approval process TBD. No inferred religion/financial hardship from private personal data.

Sponsored workspace: church/ministry/partner funds another ministry's software access (e.g. $19/month Starter). Recipient receives normal plan benefits; sponsor sees only necessary billing/recipient-consented status, never administrative, personal, donor, pastoral or church CRM data. Explicit consent, term, renewal/cancel, lapse/downgrade notification, transfer/replacement and hardship path. No assumption sponsorship is a tax-deductible donation; separate legal classification and invoice. Future enterprise for church networks with custom pricing and separately reviewed contractual/access controls. No preferential ranking in church directory for payment or sponsorship.

### 8.1 Post-launch expansion tier — working name Unlimited (founder-approved direction, 28 December 2026)

**Launch scope is unchanged.** Launch with the existing Personal, Free, Starter ($19/month), Pro ($49/month, recommended), Max ($99/month) and custom Enterprise structure, approved annual prices and all approved allowances/add-on prices, including the 57L revisions. Do not add a fourth paid self-service plan, change Max's launch limits, create a paid SKU/entitlement, show a coming-soon pricing card, or make this a launch dependency. This section records a future commercial option, not approval of implementation, exact price, activation or changed contracts.

After launch, evaluate a higher-priced, high-capacity plan above Max and below bespoke Enterprise, provisionally named **Unlimited** at an illustrative **$199/month**. Make Max extremely generous but consider finite limits where operationally appropriate; reserve genuinely unlimited eligible capacity for the highest self-service tier where sustainable. Keep existing unlimited core CRM/project/task capacity and consider the following illustrative comparison, separate from the authoritative launch matrix:

| Example future allowance (not approved for purchase) | Starter | Pro | Max | Unlimited |
|---|---:|---:|---:|---:|
| Administrators, including owner | 2 | 5 | 15 | 50 |
| CRM contacts | Unlimited | Unlimited | Unlimited | Unlimited |
| Communities | 3 | 12 | 100 | Unlimited |
| Courses | 6 | Unlimited | Unlimited | Unlimited |
| Digital products | 6 | Unlimited | Unlimited | Unlimited |
| Unique active community members | 500 | 5,000 | 20,000 | Unlimited, subject to validation |
| Storage | 10 GB | 25 GB | 50 GB | 150 GB |
| Shared external connections | 2 | 4 | 8 | 16 |
| Active automation definitions | 5 | 50 | 200 | 500 |

These are scenario inputs for later testing, not binding limits, a public pricing table or a second catalog. If introducing finite caps for courses, digital products or other previously unlimited capabilities, explicitly review the entire tier ladder: no higher tier should be less generous than a lower one for the same capacity. Do not retroactively cap an existing paid customer's accepted unlimited allowance, silently reprice contracts or remove data/access; any later changed offer/eligibility, grandfathering or migration requires explicit founder and legal approval, informed terms and safe transition. Existing plan IDs and entitlements stay intact unless separately approved.

Never offer unbounded provider-billed external connections, AI inference, storage, newsletter/email sending, Auto-DM executions, advertising or other material variable-cost resources; keep transparent finite included capacity, fair-use/abuse controls and existing optional add-ons where applicable. Even non-provider-billed unlimited resources need measured infrastructure and abuse/load validation, including community-member scale and content storage. If only some capacities are unlimited, make the scope and exclusions explicit; prefer a non-misleading tier name if Unlimited cannot accurately describe the offer. No spiritual or congregation-member billing, hidden overage or forced upgrade.

**Avoid decision fatigue:** retain Starter, Pro and Max as the three primary pricing cards, keep Pro recommended and present the new tier separately below or alongside a clear high-capacity comparison/CTA, only after it becomes available. Make the differences benefit- and capacity-led, clearly show complete prices and relevant limits, and leave the custom Enterprise route for denominations/networks and multi-workspace contractual needs. Avoid competing recommendation labels or an additional checkout path; use the existing single catalog, pricing calculator, contextual upgrade, add-on, subscription and plan-selection experience.

**Post-launch validation gate:** Observe actual paid ministry usage, Max utilization and customers approaching its limits, real upgrade/add-on demand, support needs, willingness to pay, retention and alternatives. Validate the proposed price and final allowances using the existing monthly/annual contribution model, normal/full-use and early/scale provider rates, international costs, billing fees, affiliate acquisition effects and support/infrastructure/downside scenarios. Maintain the existing approved service-margin targets; no assumption that $199 yields the required margin, that unbounded community scale is affordable or that an annual price/discount is approved. Test whether the fourth offer improves conversion and expansion revenue without hurting Pro/Max selection or overall conversion; compare against keeping three tiers and selling existing add-ons. Review exact commercial terms, versioned catalog/entitlements, contractual grandfathering, safe upgrade/downgrade and separate product/financial approval before implementation or publication. If evidence does not justify the added complexity, retain the three launch tiers. No new implementation ticket or change to the launch roadmap from this future direction.

## 9. Technical and UX implementation requirements

One versioned product/entitlement catalog (typed plan ID, price IDs by interval/currency, limits, feature flags, additive allowances, billing period, fees, effective date), with add-on versions, grants and a usage ledger as in the [billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md). Separate domain permissions, entitlements and readiness flags; all three must pass server side, not UI-only. Billing provider adapter remains provider-neutral; idempotent signed webhook verification, event reconciliation, delayed/out-of-order updates, auditable entitlement changes and admin recovery. No secrets in clients, no trust in return URL to activate plan. Protect workspace scope/RLS, prevent payment webhook cross-tenant assignment.

Quota service checks canonical record create/activate/consume atomically and concurrency-safe; idempotent metering ledger for usage, reservation/commit/release where needed, retry/refund semantics and source attribution. Plan upgrades/downgrades apply consistently across mobile/desktop/API, caches invalidated promptly, durable notification and no stale permission bypass. Version limits so changes can be rolled out and grandfathered. Existing records backfill and reconcile safely; no destructive migration. Plan status separate from subscription invoice status and provider failures. No gating of account security, deletion, privacy requests, data export or safety/reporting.

Shared UI: public pricing page, billing settings, plan comparison, usage dashboard, contextual upgrade sheet/dialog, add-on purchase/confirmation, invoices/receipts, cancel/downgrade preview, sponsor status. Use approved existing shadcn/Studio Admin components, responsive accessible light/dark, i18n/currency formatting. Pricing config is a single source, no hardcoded contradictory numbers in marketing and app. Include fair-use, trial and planned feature labels. Analytics no invented results.

## 10. Delivery sequence and acceptance

The order of the work, with its dependencies, is in the [plans and add-ons roadmap](../plans/plans-and-addons-roadmap.md). In outline:

1. Confirm legal entity, provider gates, unit economics, exact entitlement definitions and commercial approval; no live billing now. Reconcile existing PRs #586–588 and launch scope; avoid duplicate plan models.
2. Build versioned catalog, entitlement/usage services in synthetic mode, permission/feature-gate matrix and quota counting; feature-flagged billing UI and public pricing preview.
3. Validate full workflow with Free → Starter → Pro → Max, downgrade and expiry, billing provider sandbox only under separate approval, audit reconciliation and failure cases. Add-ons and sponsor pilots after exact definitions.
4. Paid activation after LLC, explicit founder and provider/legal approval, independent review, green exact-head CI and operational readiness. Creator commerce/donation handling remains separate gated projects. No launch or charge authorized by this PRD.

Acceptance:
- Matrix, annual totals and revised commercial rates are consistent across pricing UI, settings, server, marketing and checkout; Personal remains free; Free ministry has one admin, 100 contacts, 1 active project, 1 community, 1 course, 250 MB, no bundled social/newsletter/automation. Test every cap, exact boundary and race, distinct member/CRM deduplication and plan change.
- Existing records readable/exportable after downgrade/limit; no silent lost intake, bounded grace, transparent error/retry; privacy/security/export/safety not paywalled. Test purchased access, archive/unarchive, merges, invited seats, quota reset/timezones, provider retries, upload reservations and no surprise overage.
- Correct price/interval/add-on/tax display and confirmation, signature/idempotency and cross-tenant RLS; webhook replay/ordering, dunning, cancellation, refund, upgrade/restore and rollback tested with synthetic sandbox only where approved.
- Donations 0% platform fee and separate flow; commercial calculation uses approved base, transparent fee and processing. No live payment or external send in tests. Sponsorship doesn't grant sponsor access.
- Actual provider cost verification, pilot usage and margin model attached before price commitment; measure free personal and workspace cost, vendor-tier sensitivity and discounted annual economics. No fictitious profit or live feature promises.
- Unit (catalog/calculators/counting/entitlement), integration/RLS (metering race, billing lifecycle, tenant isolation), E2E (mobile/desktop pricing, upgrade/downgrade, grace and privacy), accessibility and day/night screenshots. Follow AGENTS and existing kit approval; no merge/deployment in this design PR.

## 11. Reference
[Typed pricing reference and calculators](../design/freemium-pricing/pricing-reference.ts) are illustrative catalog and arithmetic, not production billing or finalized provider terms. All implementation choices not explicitly agreed (meter definitions, trial budget, warning thresholds, add-on caps, grace duration, regional tiers, legal terms) require review before commitment.

[Unit economics](../design/freemium-pricing/unit-economics.md) holds the calculation and the sources.

## 12. Founder answers, 24 December 2026

The founder approved the order of work and these six points:

| # | Subject | Decided |
|---|---|---|
| 1 | X charges per post ($0.015, or $0.20 with a link) | X stays off at launch. A prepaid X balance may come later |
| 2 | The 70% goal | 70% at normal use, never under 65%, with one accepted exception: our account pays $0.16 per 1,000 newsletter emails, so the rarest worst case (everything used, paid yearly, from Europe) may be up to 1.7 points under it. Prices and email amounts stay |
| 3 | Included each month, Starter / Pro / Max | Social messages 1,000 / 2,500 / 5,000; Auto-DM runs 100 / 250 / 1,000 (revised from 500 on Max in Point 57L); managed ads 10 / 25 / 100 (revised from 50 on Max in Point 57L) |
| 4 | Packs | Valid for 12 months |
| 5 | Failed payment or a smaller plan | 14 days to sort things out |
| 6 | Add-ons on a yearly plan | Charged for the rest of that year, on one invoice |

The founder approved the revised monthly newsletter allowances on 28 December: Starter 5,000, Pro 15,000, Max 30,000 (Free 0). Max now has twice Pro's newsletter allowance, and Free still has no AI. Subscription and add-on prices remain unchanged; the historical 24 December margin exception does not automatically extend to the new downside scenarios in point 57L.
