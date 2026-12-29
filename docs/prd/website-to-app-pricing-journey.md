# From the website to a plan: pricing, sign-up and subscription

**Status:** Parked by the founder on 24 December 2026. The prices and the app's own pricing screens are approved and go ahead with steps 1 and 2; steps 3 to 7 wait until the founder asks for the website. Written as a proposal the same day. Conversion and monetization requirements approved on 28 December are recorded in section 10; competitive positioning and communications emphasis are approved in section 11, including the 29 December technical SEO and dedicated marketing email readiness requirements; affiliate-led growth is recorded in section 12, with the flat 20% commission for 12 months and one-time $5,000 affiliate challenge approved on 29 December; this does not lift the implementation pause or authorize activation. The founder's directive of the same day asked for this document. When the website is built it starts on yearly and marks Pro as recommended, like the app. Nothing here allows checkout, billing, a real provider or a deployment.
**Prices and allowances:** only in [the pricing PRD](freemium-pricing-business-model.md). This document repeats none of them.
**Builds on:** [pricing decision](../decisions/2026-12-24-pricing-and-provider-strategy.md), [add-ons and billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md), [order of work for plans](../plans/plans-and-addons-roadmap.md).

## 1. What exists today

| | Website (`harvest-website-v2`) | App (`harvest-v2`) |
|---|---|---|
| Form | One static page, no build step, no tests, no deployment, hidden from search engines | Next.js on Cloudflare Workers |
| Prices | None | None on screen. `src/lib/plan-catalog.ts` holds limits and features, still with some older numbers |
| Sign-up | No link to the app | Personal and ministry onboarding; the plan page is approved without prices (#926) |
| Keeping a choice | Nothing | A safe return path at sign-in. No plan is carried over |
| Subscription | Nothing | A plan per ministry, Free when there is no row. No checkout. Plan limits are hard-off in production |

The website column was read by the author on 24 December and not checked by a reviewer.

**Conclusion:** the app's catalog can be the one source. It needs its approved numbers, prices and a public copy; it does not need another structure. The website needs a pricing page, a small build step and checks.

## 2. Who does what

- **The website** presents and sells. It has no account, cookie, form or payment.
- **The app** creates accounts, asks for confirmation, sells, bills and manages.
- The two repositories and their deployments stay separate. Either may be down without breaking the other's pages.

## 3. One catalog, one public copy

1. **Source:** `src/lib/plan-catalog.ts`, pure data: plan ids, display names, order, monthly price in cents, yearly price in cents, the recommended plan, limits, features, add-ons, sales fees and a state per plan and add-on: `open`, `coming_soon` or `hidden`.
2. **Public copy:** the app builds `public-plans.json` from it with a list of allowed fields. A test fails when an unlisted field appears.
   **Private figures never stand in the catalog itself.** The browser loads that file, so everything in it reaches every visitor. AI ceilings, costs, margins and provider prices live in a server-only file next to it, and a test fails when browser code can reach that file.
3. **Address:** `GET /api/public/plans` on the app, public to everyone, no sign-in, no personal data, cached at the edge. CORS lets the scripts of the website and its test address read it; that list is a setting. CORS does not hide the address and nothing relies on that.
4. **Version:** a whole number that rises when anything public changes, with the date and a fingerprint of the content. The code keeps a list of all versions with date, fingerprint and prices. A test fails when the content changes without a new entry, or when an old entry is altered. Altered entries are found by comparing with the base branch, as `scripts/check-journal-order.ts` does.

```
{ "schema": 1, "version": 3, "publishedAt": "…", "fingerprint": "…", "currency": "USD",
  "plans": [{ "id": "pro", "name": "Pro", "state": "coming_soon", "monthCents": …, "yearCents": …, "lines": […] }],
  "addons": […] }
```

`id` in the public copy is `max` for Max. The stored id stays `organization`; only the app translates it.

### How the website uses it

The website keeps a checked-in copy, and its build writes the prices into the page as plain HTML. Search engines and people without scripts see real prices, and the page is fast and works while the app is down.

| Situation | What the visitor sees |
|---|---|
| App answers, same version | The page as built |
| App answers, version or fingerprint differs, newer or older | The app's prices, put in place before the plan buttons can be used. The app is always right, also after it was rolled back |
| App does not answer within 2 seconds | The page as built |
| App does not answer and the copy is older than 30 days | Free stays. Paid plans show their contents and "See today's price in the app" |

A daily check and every website pull request compare the copy with the app. A difference turns the check red and names the plan and field. The update itself is a pull request, never a silent change.

**Rejected:** a shared package (needs a registry and credentials for a few numbers); reading the app at every page view (slow, and the page fails with the app); copying numbers by hand.

## 4. The journeys

### A. A paid plan chosen on the website

1. The button opens `https://app.theharvest.io/start?plan=pro&interval=year&v=3`. The app's address is a build setting of the website, so a test site never sends people to the live app.
2. `/start` accepts only known plans and intervals. Anything else counts as no choice. It keeps the choice, then removes it from the address.
3. The person creates an account or signs in with the six-digit code, then returns to `/start`, which decides with the table in D. `/start` becomes one more exact shape in the allowed return addresses (`src/lib/sign-in-destination.ts`); no other address is allowed by it. Today that file ignores `/start`, and someone with a finished profile would land on Home without the choice.
4. Ministry onboarding starts, with "ministry" already chosen; it can be changed to personal.
5. The plan page opens on the chosen plan, marked "Your choice", with month or year as chosen. Both can be changed.
6. **While paid plans are closed:** the ministry starts on Free. The wish is saved and an in-app notice comes when the plan opens. A wish gives nothing.
7. **Once open:** "Continue with Pro" shows the price, tax and the amount due today. Payment happens on the provider's page. The plan starts only after the provider's signed message is checked by the server; coming back from the payment page proves nothing.

If the price rose or fell between the click and the plan page, the page says "The price has changed" with both prices. The old price comes from the app's list of versions, never from the link. An unknown version shows today's price only. The button never continues with a price the person has not seen.

### B. Start for free

Account, then "for me" or "for my ministry". Personal accounts never see a plan page. A ministry sees the plans with Free chosen. No payment details.

### C. Straight to the app

The same onboarding and the same plans. Nobody is sent to the website.

### D. Someone who already has an account

| Who opens the link | What opens |
|---|---|
| Signed out, with or without an account | Sign-in or sign-up, then `/start` again and the matching row below |
| Signed in, owns no ministry | The question "for me" or "for my ministry", with ministry chosen |
| Signed in, owns no ministry, but helps in one | A choice: start a ministry of your own on this plan, or go to the ministry you help in. There, only its owner can change the plan |
| Owner on Free or a smaller plan | Settings, Plan and usage, with the chosen plan open |
| Owner already on that plan | The same page; the plan is marked "Your plan" and has no buy button |
| Owner on a bigger plan | The same page, with what the smaller plan would change |
| Owner of several ministries (some older accounts) | "Which ministry is this for?", then the matching row above |

Settings has everything after that: bigger or smaller plan, month or year, extras, usage, card, billing details, invoices, cancel and start again. No website visit is needed.

## 5. Rules for the choice

- It is a wish, not a right. What a ministry has is its plan in `ministry_plans` plus its add-on grants, both written by the server only, as in the [billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md).
- Before sign-up it lives in a host-only, `HttpOnly`, `Secure`, `SameSite=Lax` cookie for 7 days, holding plan, interval and version only. It is `HttpOnly`, so the server reads it on `/start` and on the welcome page and passes the choice to the onboarding.
- At the first signed-in visit to `/start` the wish is saved for the **person** (`plan_wishes`, planned with onboarding part 2) and the cookie is deleted. It belongs to the person until their ministry is made, then to that ministry. Choosing "for me" keeps no wish. New people sign in inside the onboarding and never pass `/start` again, so the onboarding itself must do this step.
- Signing out, also everywhere, deletes the cookie on the server (the browser cannot delete it), so the next person on a shared computer never sees "Your choice".
- A newer choice replaces the older one. A choice made in the app wins over the cookie.
- Price, state and permission are read again from the catalog on the server before a checkout opens. Prices, totals and statuses sent by the browser are ignored.
- One open checkout and one active subscription per ministry, held by the database. A double tap returns the same checkout.
- Personal accounts do not depend on any ministry's plan.
- The website sets no tracking cookie for this, and the link never contains a name or an email address.

## 6. Before launch

Prices are shown. Starter, Pro and Max say "Coming soon" on the website, in onboarding and in Settings. Free accounts can be created on the test address. The code that opens a checkout does not exist in this phase, and later stays hard-off in production until the founder approves billing.

**Before the website is public** these gates, which already stand, must be passed: the unbuilt privacy items for collecting real people's data ([activation gates](../decisions/hc-02-activation-gates.md)), the production migrations with their own approval, and the app's repository made private before any marketing. A public website with "Start for free" is marketing and real sign-up.

Before public launch, complete the technical SEO readiness in §11.7; before any marketing send, meet the dedicated sending-identity readiness in §11.8. Both extend existing work, with no change to the domain plan or release gates.

`state` in the catalog changes only what is shown. It cannot switch billing on by itself: that needs the separate billing switch and the founder's approval.

## 7. Checks

| Check | Where |
|---|---|
| Every number on the plan page and in Settings equals the catalog | App, every pull request |
| Public copy has allowed fields only; version rises with the content | App, every pull request |
| Website copy equals the app's public copy; built page equals the copy; no price typed by hand in HTML or scripts | Website, every pull request and daily |
| Names, plan order and "Coming soon" match across both | Both |
| Unknown plan or interval, changed price, older and unknown version, signed out with an account, member elsewhere, several ministries, another person's ministry, sign-out on a shared computer | App tests |
| Journeys A to D on phone and computer with made-up accounts, both sites started locally, no provider | One test run across both, before each step goes further |
| Double tap, late or repeated provider message, message for another ministry | App tests with the fake billing provider |

## 8. Order of work

App pull requests go to `ui-rework`; website pull requests go to that repository's `main` while it is not deployed. Step numbers in brackets are those of the plans roadmap.

| # | Where | What | Needs |
|---|---|---|---|
| 1 | App | Approved numbers, prices and states in the catalog (step 1) | #926 in `ui-rework` |
| 2 | App | Prices on the plan page and in Settings (step 2) | 1, yes on the screens |
| 3 | App | Public copy, its address, version and tests | 1 |
| 4 | App | `/start`, keeping the choice, "Your choice", existing customers | 2, onboarding part 2 |
| 5 | Website | Build step, checked-in copy, pricing page, links, checks | 3, yes on the screens |
| 6 | Both | Whole journey tested with made-up accounts | 4, 5 |
| 7 | Website | Test address, then `theharvest.io` | 6, the gates in section 6, founder's yes for each |
| 8 | App | Confirmation, checkout and Settings actions with the fake billing provider (steps 9 to 11) | 6 |
| 9 | App | Provider test mode, then live billing (step 18) | 8, company opened, legal texts, founder's yes for each |

Only the app's builders change the catalog. Only one builder at a time works in the website repository.

## 9. Not decided here

- Final numbers for tax: the provider works them out per country. The amount due must be visible before payment.
- How unused days are counted when a plan changes. To check against the billing provider's rules in step 8; the drawing uses a made-up example.
- The refund and cancellation texts. Legal check before launch.

## 10. Founder-approved conversion and monetization direction (28 December 2026)

**Approval boundary:** The founder approved the following PRD requirements on 28 December after reviewing the conversion strategy inspired by [this retail conversion reel](https://www.instagram.com/reel/DhVooY5uXRY/). Translate the principles to ministry SaaS, not a retail cart. This is a documentation-only extension of the existing website-to-app journey, not a second marketing/billing system. The existing website implementation pause, launch contract, privacy gates, LLC prerequisite, payment activation gates and separate deployment/merge approval remain. Competitive positioning and homepage messaging were subsequently approved in §11.

The canonical [pricing PRD](freemium-pricing-business-model.md), [billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md), [onboarding PRD](unified-onboarding.md), [roadmap](../plans/plans-and-addons-roadmap.md) and sections 2–9 above remain the owners of their respective plan catalog, checkout, permissions, quotas, lifecycle and setup rules. The following requirements extend them only where needed. Existing Free/Personal/Enterprise behavior and Starter, Pro and Max prices, allowances, annual default, recommendation and discount are unchanged. Keep provider-neutral public UI; Dodo remains the confirmed SaaS billing provider, not the separate donation or commerce flows.

### 10.1 Marketing website: earn trust, communicate the outcome

- Near the relevant CTA, place substantiated trust information: accurate security/privacy and payment claims, clear cancellation terms, genuinely consented testimonials and real, sanitized Harvest screenshots. Use no invented reviews, metrics, certification badges, testimonials or guarantees. Show only available capabilities as available.
- Write benefit-first copy (what the ministry can accomplish and time/friction saved, not an inventory of modules), tailored to approved public audiences: churches, ministries and nonprofit organizations. Preserve product audience scope and use the approved positioning and communications emphasis in §11. Use specific real workflows and lightweight interactive product previews or short demo videos from genuine product captures with sample data, clearly labeled where appropriate.
- Address objections at the associated decision point: availability, what is included/not included, provider versus Harvest fees, usage/reset rules, migration/import and data ownership, security, onboarding complexity, cancellation/downgrade and support. Keep the CTA relevant and consistent across sections, with easy paths to plan comparison and signup.
- Mobile-first pricing comparison and registration handoff, fast loading, responsive keyboard/touch controls, accessible focus and reduced motion. Prefer progressive disclosure and static/optimized assets rather than slowing the site for decorative demos. Test the same journey on phone and desktop.

### 10.2 Pricing and optional cost calculator

- Extend the existing catalog-driven comparison (sections 3–4): who each plan suits, meaningful feature/allowance differences, availability, applicable recurring add-ons and consumption packs, and plan recommendation based on explicit ministry needs. Keep existing monthly/yearly toggle and Pro recommendation. No automatic purchase or paid selection from the recommendation.
- Offer an interactive, accessible total-cost estimate using the same public catalog version. Show plan interval, included allowances, optional quantities, recurring charges versus one-time packs, estimated annual savings and separate applicable taxes/fees (where known); the app's validated final quote always wins. Unknown/unavailable costs must not be presented as zero. Never hard-code offer prices in site HTML, invent limits or expose private margins. No collection of customer billing details on the marketing site.

### 10.3 Preferential add-on offers and bundles (new requirement)

Permit optional, time-bounded opportunities to lock in a preferential price for selected recurring add-ons. A permanent offer means the **accepted recurring rate remains grandfathered for that qualifying add-on while continuously active**, not a perpetual right after cancellation and not a discount on the main plan. For example, an extra connection normally listed at $8/month could be offered at $4/month for the accepted quantity, saving $48/year at that rate. **This is an illustration, not an approved price or promise of availability.** Use the actual catalog's unit, billing interval and price; do not turn one-time newsletter/credit packs into subscriptions or promise unlimited discounted future pack purchases. One-time promotions can independently discount a specific pack.

- Offer placements: initial paid checkout; plan upgrades; switching to yearly; a post-subscription welcome offer; early-adopter or genuinely scheduled seasonal campaigns; subscription anniversaries; eligible retention/cancellation offers. Personal accounts do not see ministry upsells. Retention offers are dismissible and never obstruct cancellation. Offer only applicable, active SKUs to eligible paid ministries; no forced purchase or automatic extras.
- Support one add-on or a bundle of multiple existing add-on SKUs, fixed promotional price or percentage off, time-limited discount duration or grandfathered recurring price. Configure eligible plan/ministry cohort, trigger/placement, start/end of acceptance window, maximum discounted units per ministry, currency, incompatible promotions/stacking and real offer availability. No invented urgency. Separate acceptance-window expiry from the duration of a discount already purchased; separate recurring units from packs.
- A quote explicitly shows regular rate, discounted rate, real savings, unit/quantity, billing period, renewal price and timing, amount due now, tax and cancellation/eligibility conditions. On yearly plans preserve the existing one-invoice co-term rule: charge for remaining year, show full annual renewal (discount applies only to the specifically accepted offer, not the general plan annual discount). No preselected extras. A user can remove an optional item before confirming, and manage it independently after purchase.
- Persist immutable accepted offer/version identifiers, original and discounted price, units, currency, interval, acceptance time, eligibility terms, start/end, grant linkage and billing linkage in the app, reusing existing versioned add-on/grant, quote and subscription architecture. An accepted grandfathered rate is not modified when the public offer changes, expires or is disabled. Switching qualifying plans/intervals must not silently revoke a valid accepted offer; if eligibility would end, explain consequences before confirmation and preserve historical records. If canceled, reduced or allowed to lapse, affected units lose the preferential rate only under the previously disclosed terms; any restoration/reacquisition must be explicitly specified, not assumed. Preserve existing failed-payment grace; final interruption, downgrade, restoration, refund and legal terms require review before launch of an offer. No unilateral silent repricing.
- Server checks current offer, eligibility, owner authorization, version, price, quantity, caps, stacking, tax and readiness immediately before confirmation. Expired/changed quote requires a new displayed price and explicit reconfirmation, never an unexpected full-price charge. Apply existing one-checkout, webhook verification, idempotency, ledger/grant and tenant isolation rules. Retry/double-click cannot redeem or charge twice; a failed/abandoned checkout grants no entitlement. Reuse Dodo adapter via fake-provider tests first. Promotional metadata is a constrained public/eligible projection of the app, never a separate site price source; private cohort/cost logic remains server-side.

### 10.4 Contextual paywalls and upgrades

Extend, rather than replace, [pricing PRD §6](freemium-pricing-business-model.md#6-upgrade-experience-and-lifecycle) and the existing plan-enforcement/usage and Settings surfaces.

- At relevant warning or limit (connections, storage, communications, team/resources, available paid features), show a compact contextual meter, remaining allowance and next reset if applicable; explain what happened, what remains available, and distinguish plan limits from permission, provider/readiness or error states.
- Show a relevant add-on/pack if available and a higher-plan alternative if genuinely useful; recommend the economical solution for the user's explicit need, including waiting for the next reset where appropriate. Present an eligible discounted bundle only when it solves the current need. Reuse one shared contextual paywall presentation and existing billing confirmation/settings; no new parallel pricing flow, no interstitial for unrelated or essential ministry/personal tasks.
- Target notices to the owner/authorized recipients; preserve current buying authority (only the owner can buy/change; administrators may ask the owner). Deduplicate dismissed offers, preserve typed work and return to the originating activity after verified payment or dismissal. Existing read/export, ordinary permitted actions, privacy, security, essential mail, outreach grace and personal access protections in the pricing PRD are unchanged. Do not equate clicking an upgrade with confirmed payment.
- Before paid activation all affected offers and actions remain disabled/coming soon as prescribed in section 6; no fake success or paid access promise. Do not add a gate to a feature merely to create an upsell.

### 10.5 Signup through first value and checkout

Use the existing journeys A–D and [unified onboarding PRD](unified-onboarding.md) for role/audience presets, branch-aware progress, dismissible real-action setup checklist, optional skipping, minimal resumable state and activation milestones. Extend the handoff so returning/abandoning a checkout preserves the safe, unexpired plan and optional offer choice without promising eligibility. Do not add a second mandatory setup wizard or questionnaire. Suggest appropriate plans/extra capacity only when needed; show immediate revised totals before confirming. Paid signup transitions to the existing app flow once verified, never an extra marketing redirect. Do not send automated abandoned-checkout reminders without separate consent/activation.

### 10.6 Feedback and conversion measurement

- After verified first paid subscription or upgrade, offer a brief optional survey: “What convinced you to choose Harvest?” and “What almost stopped you from subscribing?” Allow skip/dismiss without penalty. Also support optional reasons for cancellation, upgrading, declining an offer, missing capabilities, alternatives considered and satisfaction; surveys never delay billing cancellation or normal use. Keep free text private/optional, not copied into analytics or sent to ad providers. Give feedback access only to authorized product/support staff.
- Extend existing onboarding measurement, not a second analytics system. Define a shared, versioned event vocabulary from site to app: aggregate marketing visit/pricing view, CTA and plan selection, signup completion, first meaningful authorized action, onboarding completion/drop-off, checkout start/abandon/verified success, paywall shown/dismissed, offer shown/accepted/declined, validated upgrade/add-on purchase and cancellation/retention. Use explicit denominators, cohort/time windows and deduplication (server/provider-confirmed billing events for revenue and conversions).
- Report visitor-to-registration, pricing conversion, signup-to-activation, free-to-paid, time to value, checkout abandonment, paywall and offer take-up, upgrades, MRR, revenue per ministry, customer acquisition cost where attribution is legitimate, lifetime value with assumptions, churn/revenue retention and contribution margin per subscriber/visitor. Do not invent benchmark conversion rates; establish a pilot baseline. Finance metrics are server-side, aggregated.
- This is SaaS marketing conversion, not spiritual conversion or discipleship scoring. Privacy/legal review, purpose limitation, minimization, consent where required, retention and role-scoped access apply. Use privacy-safe aggregate website measurement; no marketing-site account, form, cross-site identity/tracking cookie or personal data in URLs as a workaround for section 2. Any further attribution/tracking needs separate review and explicit consent where required. No spiritual or pastoral data, message content, personal identity or sensitive goals in telemetry, profiling or offers.

#### PostHog — founder-approved launch measurement (30 December 2026)

Use PostHog Cloud EU as the preferred single product/website analytics and approved error-tracking implementation for the existing measurement scope above; do not build a parallel analytics system or duplicate the app's ministry, billing, affiliate or operational metrics. Use the existing canonical event vocabulary/definitions, consent and feature-flag controls; keep authorization, pricing, verified subscriptions, finance and attribution authoritative in Harvest, not PostHog. Use official [pricing](https://posthog.com/pricing) and [EU hosting/privacy guidance](https://posthog.com/blog/posthog-cloud-eu) for planning; revalidate actual account limits and settings before connecting. Start on the free tier with a verified $0 billing limit/no paid overages, bounded explicit-event capture and sampling; do not create an account, connect a card, purchase credits, enable usage-based charges or self-host a new service without approval. Events exceeding the approved budget may be dropped without affecting app functionality. Keep existing Cloudflare/GitHub/Neon monitoring, health checks and incident response as the source for infrastructure uptime; use redacted PostHog error signals only as an extension to existing monitoring.

- Website: approved anonymous aggregate visits, pricing/CTA funnels, referral/marketing campaign and conversion measures only as permitted by the existing privacy and cross-origin constraints. App: approved low-cardinality onboarding milestones, coarse feature adoption, time-to-value, subscription funnel/retention and redacted frontend errors. Reuse the existing optional feedback flow; any surveys/heatmaps or feature experimentation must be explicitly reviewed and must not introduce another survey, feature flag or entitlement system. Verify that analytics failures never block signup, actions or payment.
- Explicit allowlist and minimization at capture, scrub before network transmission: no names, emails, ministry/tenant/user IDs as raw properties, donor values/records, private notes/prayer/religious data, CRM, giving, messages, file contents, free text, search terms, raw page URLs/query strings, form inputs, auth headers/session tokens or other PII. No spiritual or pastoral profiling, no identifying church membership, no cross-site tracking cookie or identity linking without separate privacy review/consent. Use opaque pseudonymous identifiers only when a reviewed cohort purpose actually needs them, with scoped access, retention/deletion workflow, consent withdrawal and appropriate notice. Disable broad autocapture, automatic page/URL capture and unsanitized exception/request payloads by default; only reviewed safe events and sanitized route categories may leave the app.
- Session replay is off across the app initially; keep it explicitly disabled on private/sensitive CRM, donations, prayer, messages, account/authentication, editors, file and ministry screens. Public marketing replay/heatmaps may be considered only after separate lawful consent/privacy review with masking, route allowlist and validation that no sensitive text, input, network payload or identifiers can escape. Never assume masking alone makes sensitive recording safe. No real capture until DPA/subprocessor/residency, retention, access, lawful basis/consent and qualified privacy/security review are approved.
- Acceptance: test with synthetic sessions only first; verify exact event/funnel denominators, verified-server conversion dedupe, route/property allowlist, no restricted payload/replay leakage, no events before applicable consent and after opt-out, analytics deletion, least-privilege dashboard access, EU endpoint, verified zero-spend controls, disabled-provider behavior and bounded page performance. Reuse the website launch and beta readiness checklists; record accountable owner and separate activation approval before any real collection. Provider outage, missing consent or budget exhaustion must not gate normal app usage or require real collection during a synthetic/free beta. No SDK installation, telemetry, account setup, deployment or provider activation authorized by this requirements update.

### 10.7 Offer management and financial guardrails

- Start with a small reviewed, server-owned offer configuration compatible with the existing catalog and feature flags, not a full campaign engine before launch. The later internal administration surface should let authorized staff draft/review/publish/disable offers, configure eligibility/placements/price/duration/quantities/stacking/schedule, preview terms and simulated margin, run controlled A/B tests and see aggregate revenue/conversion/acceptance/margin. Audit actions, immutable accepted versions and reason for every exception. Disabling an offer affects future acceptance, not previously grandfathered contracts. Require explicit founder/financial approval before publishing an actual promotion.
- Evaluate unit economics for every SKU, quantity, interval and bundle with verified marginal provider rates at current and projected tiers, infrastructure/support, payment fees, taxes, renewal assumptions, actual/pessimistic utilization and cost increases. Preserve the existing normal-use 70% portfolio margin, 65% floor subject only to the recorded exception, and 75–80% direct add-on margin objective in the pricing decision. Do not approve discounts merely because the illustrative list price is $8; a connection can cost $6 early on, so $4 could lose money. Use minimum viable prices/quantity caps or defer the offer. Explicitly document any proposed exception for founder review; no automatic broad 50% discounts or change to published prices.
- No deceptive scarcity, false countdowns, fabricated trust signals, hidden recurring fees, preselected paid extras, automatic overage, hard-to-cancel subscriptions, aggressive interruptions or use of private data to exploit a customer's circumstances. Reward commitment and help the customer make an informed choice, not artificial lock-in.

### 10.8 Delivery and checks (extend sections 7–8; do not duplicate roadmap tasks)

| Stage | Increment to existing work |
|---|---|
| Before public marketing / free launch, once existing gates are approved | Benefit-led website, trust/FAQ/demo content and accessible mobile comparison/estimate; relevant setup steps and privacy-reviewed basic analytics through the approved PostHog readiness in §10.6, plus §11.9 public transparency links and release notes where applicable. Paid plans/offers remain coming soon and no provider activation. |
| Before the initial paid commercial launch, contingent on the existing paid launch gates and readiness | Reuse existing checkout, pricing/Settings, contextual paywall, add-on/grant and onboarding roadmap slices; include minimal eligible grandfathered bundle support, transparent confirmation/management and basic optional feedback, tested with fake provider before separately approved test/live billing. Actual promotional SKUs/prices and terms must be approved and financially viable; do not block free beta on future paid functionality or offer unapproved discount. |
| Post-launch | Advanced offer administration, automatic recommendation/segmentation/retention campaigns and experimentation platform. Add only after real feedback; avoid separate new systems and unapproved outreach. |

Add to current acceptance checks: public website remains available with a stale/unavailable app catalog under section 3 rules; expected price/discount/renewal/total in monthly and yearly quotes; mixed bundle/pack quantities, no stacked or preselected extras; offer expiry after selection and price/version change prompts; redemption race/retry, unauthorized actor/cross-ministry and provider webhook failure; active grandfathered rate survives public offer disabling and eligible transitions; reduction/cancel/grace/refund/restore reflect disclosed terms and retain readable/exportable records; mobile/desktop paywall return and dismissal; telemetry/survey consent/minimization/no private data, aggregate accuracy and cancellation not impeded. Validate margin cases before promotion, including high-cost connection tier. Use existing independent-review and exact-head CI/release gates. No runtime tests, new services, code, UI kit selection, live billing, public deployment or implementation authorization result from this documentary change.

## 11. Founder-approved competitive positioning and marketing narrative (28 December 2026)

**Authority:** Founder approved the market positioning recovered from the 27 December competitor discussion, plus an explicit instruction on 28 December to make **Newsletter and Social Media Scheduler** prominent differentiators. This extends the message/content direction of §10.1, not the feature scope, pricing or provider activation. Use the existing [end-to-end ministry workflows](end-to-end-ministry-workflows.md), [public-mode / social / newsletter PRD](public-mode-social-discover-navigation.md), [launch contract](professional-v1-launch-scope.md) and Constitution as the sources of product scope and behavior; do not create duplicate systems or separate implementation tickets.

### 11.1 Position and brand promise

**Harvest — From reaching people to making disciples.**

Supporting copy: **One connected platform to manage your ministry, reach your community and equip believers to grow in their faith.**

Position Harvest as a ministry operating system rather than another church management tool. Organizing a ministry is the means, advancing its mission is the purpose. Public messaging hierarchy, in order: advance ministry and make disciples; connect the entire operation and outreach; simplify fragmented software and duplicate work; save time and reduce software costs where demonstrable; access professional tools at affordable prices. Sell the mission first, then demonstrate the software.

Use the approved public audience wording (churches, ministries and nonprofit organizations). Evangelists and missionaries remain first-class supported product use cases within the existing launch contract; do not reverse the previous public audience copy decision by adding a new top-level evangelist category. Retain the free personal experience for believers alongside professional ministry tools; no paid barrier to personal spiritual life. Introduce the mission with a clear primary free-start CTA and secondary product-exploration CTA, with availability/coming-soon states governed by §6. Do not equate spiritual outcomes with marketing sales conversions.

### 11.2 Five differentiation pillars

| Pillar | What the marketing website should communicate |
|---|---|
| One connected ministry ecosystem | Less fragmentation: one platform links canonical ministry information, teams, outreach, communications, follow-up, giving and discipleship instead of repeated manual entry or isolated subscriptions. Show actual handoffs, not just feature counts. |
| Great Commission first | Professional ministry management is in service of reaching people, consent-aware follow-up, equipping believers and making disciples; ordinary church administration is not the whole story. |
| Two-sided ecosystem | Ministry operations and the free personal experience belong to the same ecosystem, with strict ownership, consent and confidentiality boundaries. A believer's independent private life is not a ministry CRM record. |
| Accessible, professional and affordable | Simple for small ministries, capacity for bigger organizations, transparent plans and optional capacity; demonstrate value without an unverified claim to be cheapest or promising savings to every ministry. |
| Founder–market fit | Use accurate, founder-approved first-hand experience in evangelism, missions, discipleship and church operations to explain why Harvest exists; no invented customer evidence, endorsements or results. |

### 11.3 Competitive strategy (internal reference, not public comparative claims)

The 27 December discussion is a qualitative starting point, not a fresh verified competitor feature/price inventory. Re-validate current public evidence before publishing named comparisons; never claim competitors lack a capability merely because this positioning emphasizes it.

| Competitor/category | Strategic emphasis identified in discussion | Harvest focus |
|---|---|---|
| ChurchTools | Church administration | Connected outreach, communications, follow-up and discipleship |
| Planning Center | Church operations | Broader connected ministry workflows |
| Tithely | Giving and church tools | Integrated ministry ecosystem |
| Pushpay | Giving and engagement | Accessibility, affordability and coherent workflows |
| Gloo | AI, communications and infrastructure | Simple, accessible workflows; do not try to match enterprise AI scale |
| Always Foundation | Evangelism and follow-up interoperability | Full ministry lifecycle; explore interoperability as a potential partner, not an integration commitment |
| ChurchSpring | Church digital presence | Operations, outreach and discipleship beyond a website |
| SWAPP | Church applications | Professional ministry and free personal experiences together |

Do not compete on maximum feature count, lowest price regardless of economics, enterprise complexity, duplicating competitors or unsupported superiority claims. Differentiate by how tools connect, ease of use, purpose, trust and real customer outcomes. Do not promise partnerships, unshipped integrations, automated actions, AI or platform support beyond verified readiness.

### 11.4 Show communications as signature ministry capabilities

**Newsletter and Social Media Scheduler must receive first-class visibility in the homepage story, platform overview and dedicated feature/solution content.** They are major practical wins for churches, ministries and nonprofits, not buried bullets in a feature matrix. Demonstrate that Harvest can help a team plan and communicate consistently without requiring its operational and outreach information to live in different tools.

- **Social Media Scheduler / unified social inbox:** show approved real captures of the planner calendar and queue, multi-account composer with platform-specific variations, scheduling, supported account/community engagement and applicable social analytics. Benefits: coordinated posts for events, teaching, mission updates and fundraising; less repeated work; a team can manage and respond to supported social messages/comments from a shared ministry workflow. Use provider/platform capabilities only where verified; social inbox is not the personal Office email, newsletter reply route or community chat. Do not promise every network/action or unsupported Auto-DM channel.
- **Newsletter:** show real campaign composer, consented audience/list management, signup forms and available aggregate analytics. Benefits: keep supporters and congregations informed, share mission and ministry updates, announce events, invite participation and nurture relationships through relevant communications. Distinguish newsletter broadcasts from ordinary mail and follow-up; show recipient consent/purpose, sender domain readiness, review and unsubscribe protections. No claim that tracking, delivery, sending or domain setup is live before its existing readiness gates.
- **Together:** illustrate a ministry planning an event or writing one approved update, explicitly preparing linked newsletter and social drafts, independently reviewing/scheduling/sending through the existing canonical systems, seeing permitted engagement, and following up when appropriate. No automatic cross-posting/sending, contact creation, cross-channel consent or audience sharing implied. Reuse shared project/event/asset/source references as described in the existing workflows; a content example does not authorize or invent a new editor, automation or cross-channel inbox.
- Explain the advantage of bringing operations, communications and discipleship into one connected environment, with actual plan allowances from the single catalog and no blanket claim that every external tool is replaced. Feature landing page CTAs lead to the same plan/start journeys, not separate checkout or billing products.

### 11.5 Website storytelling: a connected ministry lifecycle

Illustrate the optional, repeatable operational lifecycle already recorded in the Constitution and workflow PRD: **Plan → Equip → Fund → Reach → Connect → Disciple → Multiply → Review**. This is a story about how the tools support a ministry, not a spiritual funnel, compulsory workflow or assessment of faith.

| Lifecycle stage | Show a concrete workflow using verified functionality |
|---|---|
| Plan | Projects, tasks, event or campaign planning |
| Equip | Team coordination, resources and training |
| Fund | Fundraising, giving records and transparent finances; no unsupported claim of processing funds |
| Reach | Events, newsletters, social planner/composer, approved publication and evangelistic outreach |
| Connect | QR response/registration, permission-aware CRM and unified social inbox/follow-up |
| Disciple | Communities, courses and ongoing relationships |
| Multiply | Equip believers to serve and extend ministry reach, without claiming guaranteed spiritual outcomes |
| Review | Permitted operational analytics, campaign/communication results and next steps, no believer scoring |

Make this journey more prominent than a wall of isolated feature tiles. For example, show an outreach organizer creating a campaign, assigning the team, preparing newsletter invitations and scheduling social posts, raising support, connecting through eligible QR forms, assigning consent-aware follow-up, inviting people to communities and sharing course resources. Show desktop/mobile real sample-data screenshots, explicitly identify separately gated or unavailable steps, and avoid using real ministry contact/response content in previews. Also show other genuine journeys: weekly church communications (service/event announcement, newsletter, planned social posts and inbox); ministry/nonprofit initiative and supporter updates; missionary trip or ministry teaching repurposed into consented newsletter/social drafts and learning resources. Reuse the canonical examples in the end-to-end workflows PRD rather than inventing additional functionality.

### 11.6 Discoverability, audience landing pages and growth narrative

Use established search intent to acquire relevant visitors, then introduce the connected platform. Candidate dedicated search-intent/feature pages (combine overlaps, do not create thin duplicate pages): church management software; ministry management software; church CRM; Christian nonprofit management software; evangelism follow-up software; discipleship management software; church fundraising software; church social media management / social media scheduler for churches and ministries; church and ministry newsletter software / church email newsletters; Christian community platforms. These are messaging/SEO priorities, not claims about keyword volumes or a new website product feature. Preserve existing domain routing/reserved public paths. Indexing and publication wait for the public launch gates; use unique relevant copy and true feature availability. Technical SEO acceptance is defined in §11.7.

| Stage | Positioning |
|---|---|
| Initial launch | One connected platform for ministry |
| Growth | The operating system for Christian ministries |
| Long-term vision | A global connected Christian ecosystem |

The long-term vision guides strategy, not launch promises or extra scope. Website acceptance: primary hero and feature/story hierarchy express ministry outcomes; newsletter and social scheduler both have prominent, distinct benefits and concrete real-product proof; supported audiences are represented; feature readiness/plan claims are verified against actual code and catalog; content is deduplicated and mobile-accessible. All trust, consent, CTA, analytics, scope and release requirements in §10 apply. Any named comparative marketing, deeper integrations, new product work or live deployment requires its own applicable review/approval.

### 11.7 Technical SEO and search indexing — public-launch acceptance (founder-approved 29 December 2026)

Extend the existing website delivery and discoverability work (§§6–8, 10.8 and 11.6); no separate SEO product, service, implementation ticket or duplicate domain-deployment task. The audit found the separate marketing website is a design preview with an explicit `noindex,nofollow` directive, no sitemap or robots file, and a draft [website PR #1](https://github.com/bumbmatei-sys/harvest-website-v2/pull/1) for the canonical origin and redirects. The app already centralizes origins in `src/lib/site-address.ts`; the [domain plan](../plans/new-domain.md) owns production host routing and reserved paths, and its [step 6 acceptance](../acceptance/new-domain-step-6.md) records that the app has no sitemap. Do not duplicate those infrastructure changes.

- Generate and maintain `https://theharvest.io/sitemap.xml` from the actual published, approved, canonical, indexable marketing routes (including approved landing/feature pages and the partner page only when eligible), not a manually drifting list or every app route. Include only public pages returning successful responses; exclude redirects, errors, duplicate URL variants, drafts, private/account/tenant content, sign-in/checkout, test/staging and authenticated affiliate pages. For intentionally indexable public ministry pages or other public app-host content, respect explicit publication/listing and privacy settings, use canonical host-specific URLs and a separately scoped sitemap if needed; no blanket crawling of ministry handles or private records.
- Serve a production `robots.txt` pointing to the appropriate sitemap and allowing approved public marketing pages. Keep staging/preview non-indexable, with authentication where required; preserve private-route access controls and use `noindex` where appropriate (robots rules are not authorization or a guarantee of deindexing). Remove the preview `noindex,nofollow` only from approved indexable production pages after §6 gates, production routing and founder authorization. Never remove the restriction globally or expose unpublished material to make SEO work.
- Add unique descriptive page titles and meta descriptions, canonical URLs derived from the configured origin, relevant Open Graph/social sharing metadata and preview images, and accurate supported structured data where appropriate (no fabricated ratings, reviews, features or offer availability). Preserve the canonical catalog and existing redirect/reserved-path rules, including `/@handle`; avoid duplicate thin pages or misleading availability claims.
- Verify domain ownership in Google Search Console using the approved DNS verification record, submit the production sitemap once publication is authorized, inspect representative canonical pages, monitor indexing/coverage errors and resolve unexpected exclusions. Search Console registration/submission is required acceptance evidence, not a promise of search rank or immediate indexing. No indexing request for staging or before launch approval.

**Checks and ownership:** Extend the website builder's existing §7 checks and §8 steps 5–7: validate generated sitemap URLs and robots directives, canonical/metadata/structured data, production-vs-preview indexing behavior, invalid/redirected/unpublished/private paths, route collisions, and accessible internal links on desktop/mobile. Rehearse locally or on a protected test host, verify the approved live public URLs and Search Console submission only after publication, record evidence and the ongoing owner for sitemap/indexing checks. The domain migration plan remains the sole owner of DNS/hosting/redirect cutover; no public publication, DNS record, Search Console account change or launch is authorized by this PRD.

### 11.8 Harvest-owned marketing email sending identity — readiness before outreach (founder-approved 29 December 2026)

Require a dedicated marketing sending subdomain, preferably `marketing.theharvest.io`, separate from the primary domain and existing transactional sender `mail.theharvest.io`. The specific DNS/provider/mailbox configuration remains for operational review. Reserve this identity for Harvest's own marketing/customer acquisition and approved affiliate recruitment campaigns (§12.6); do not change the existing primary business correspondence mailbox or transactional sender/provider architecture. Preserve the [domain move plan](../plans/new-domain.md) §5 and [transactional email runbook](../runbooks/email-sending.md) as the sole owners of Spacemail, Cloudflare transactional sending, the Resend backup and production From/Reply-To checks. The tenant Newsletter/community sending model and [newsletter activation runbook](../runbooks/newsletter-activation.md) remain separate; this is not a new product integration, shared ministry sender, duplicate transactional setup, or change of provider.

- Before any live marketing send, use a separately approved marketing sending identity/provider or mailbox, verify the provider's domain/identity requirements and publish the provider-specific SPF, DKIM and DMARC configuration (including any bounce/return-path records required). Maintain one SPF policy per DNS name, start with monitored DMARC as appropriate and tighten only after legitimate mail alignment is verified. Protect existing Spacemail MX and app mail; no marketing bulk sending from the root business domain or transactional identity. Sender separation reduces reputation cross-impact but is not a guarantee of isolation.
- Verify SPF/DKIM/DMARC alignment and From/Reply-To in an approved test, establish responsible reply and bounce/complaint handling, appropriate consent or other reviewed lawful outreach basis, opt-out/unsubscribe and suppression across follow-ups, sender/domain reputation monitoring and volume ramp-up with explicit pause/stop criteria. Reuse the controls already required in §12.6.1; no new outreach automation or prospecting system.
- Implement/verify as part of the existing marketing operations preparation, with one owner and evidence of verified identity, authenticated delivery, suppression and reply handling, reputation monitoring and an approved outreach gate. A website or free beta that sends no marketing email is not blocked by marketing-sender activation, but every actual marketing campaign or affiliate outreach pilot is blocked until these checks and relevant legal/privacy and founder approvals pass. No vendor selection, purchase, DNS change, live messages, production deployment or activation is authorized here.

### 11.9 Public launch transparency — status, security and release notes (founder-approved 30 December 2026)

Extend existing website build and Help/support delivery in §§6–8; no additional product module. Link to the independently hosted public status and responsible disclosure surfaces under the infrastructure migration PRD §11.1 (preferred `status.theharvest.io`, `security@theharvest.io` and `/.well-known/security.txt`), without duplicating their implementation or publishing internal details.

Before public launch, prepare a lightweight `theharvest.io/changelog` page, using the existing marketing website's content and routing. Publish only verified released customer-visible improvements/fixes with dates and clear availability, no unreleased roadmap promises, fake entries or internal security/exploit details. Keep it simple: manual release-note updates owned by the existing release/marketing owner, no new CMS, release-notes platform or automated exposure of raw PRs. Verify mobile/desktop accessibility, links and published content, and include the approved page in §11.7 sitemap rules. The status/disclosure and changelog surfaces should be ready for public launch, not prerequisites to a synthetic internal or closed beta. No public deployment, DNS, provider purchase or activation authorized by this document.

## 12. Founder-approved Harvest Partner Program — affiliate-led growth (28 December 2026)

**Authority:** The founder approved the affiliate-led marketing strategy on 28 December and revised the commission on 29 December to a flat 20% for the first 12 eligible paid service months. This supersedes the earlier two-tier proposal before activation. On 29 December the founder also approved the one-time affiliate challenge strategy in §12.7; the regular commission terms and other approved partner program and recruitment requirements remain unchanged. This section specifies a separate SaaS customer acquisition channel, not church-to-church pastoral referrals (HC-18), ministry/community invite links, donations, sponsorship, commercial seller payouts or a paid ministry feature. Reuse shared account, route, consent, billing, audit and analytics foundations where appropriate, not those distinct domain records or privileges. This is a PRD direction only; no implementation, paid activation, live outreach, real payouts, provider selection, merge or deployment is approved. The free beta, personal experience, established launch scope and all legal, LLC and billing gates remain unchanged.

### 12.1 Commission and economics

Commission on the referred ministry's actual eligible Harvest SaaS subscription revenue, first 12 paid service months only:

| Qualifying subscription period | Commission |
|---|---:|
| Months 1–12 | 20% |
| Month 13 onward | 0% |

A continuously subscribed ministry at the same price therefore generates 20% of its first-year eligible subscription revenue in affiliate acquisition cost (2.5 percentage points less than the superseded two-tier proposal for a customer retained throughout the year). Use the actual amount collected after discounts, excluding sales taxes, and only the eligible recurring plan component; exclude add-ons, consumption packs, payment processing, donations, creator sales fees, fees for free accounts, credits with no cash proceeds and all recruitment/bounty/multi-level payments. Never charge the referred ministry extra or discount its plan automatically to fund an affiliate.

Illustrative earnings at the currently approved plan list prices in the pricing PRD (generate public displays from the existing catalog rather than a second price list):

| Plan | Each of months 1–12 (monthly billing) | First 12 months total | First annual subscription total |
|---|---:|---:|---:|
| Starter | $3.80 | $45.60 | $40.80 |
| Pro | $9.80 | $117.60 | $105.60 |
| Max | $19.80 | $237.60 | $213.60 |

Annual billing: calculate the eligible amount using the actual discounted annual invoice, allocate it to its 12 service months, apply the flat 20% rate to each eligible service month and accrue/vest monthly, not the entire year's commission upfront. A fully retained eligible annual subscription therefore accrues 20% of the actual discounted annual payment across its first 12 service months. Handle cents consistently so installment rounding reconciles to the total; do not award an extra commission on renewal or on switching billing interval. Use equivalent service-period allocation for proration, refunds and plan changes; do not double count overlapping periods.

Using the revised normal-use estimates from feedback PR #1165 point 57L, including the approved newsletter increase (28 December recalculation: 60% metered usage, $0.16/1,000 newsletter sends, connections at $1 at scale, US payment processing; the downside scenarios and review gates remain in that point):

| Plan | Normal monthly contribution margin | Months 1–12, monthly billed | Estimated monthly contribution after commission | First-year after commission, annually billed | Estimated annual contribution after commission |
|---|---:|---:|---:|---:|---:|
| Starter | 76.2% | 56.2% | $10.68 | 56.1% | $114.49 |
| Pro | 76.9% | 56.9% | $27.90 | 55.7% | $293.84 |
| Max | 73.4% | 53.4% | $52.87 | 51.3% | $548.24 |

Contribution amounts are illustrative, rounded from the revised 57L contribution estimates less 20% of eligible subscription revenue. They exclude general overhead, taxes on profit, free-account costs, and incremental affiliate administration/payout costs; they are not net profits or guaranteed earnings. Annual billing uses the actual discounted yearly subscription amount, not twelve monthly list-price payments.

The normal service contribution margin is separate from incremental affiliate acquisition cost. No claim that a referred cohort still meets a 70% after-acquisition first-year margin; when commissions expire, ordinary contribution margins resume subject to actual usage/costs. Model cash flow, refunds/chargebacks, payout fees, partner administration/support, high connection-cost tiers, international payments, churn, discounts and cohort mix before activating. 70% normal-use service-margin objective and existing downside review remain; track after-acquisition economics, payback, activation, retention, cost per actual new paying ministry and partner acquisition cost separately. These are sample estimates, not guaranteed earnings or profits. Reconcile with the authoritative updated pricing reference during 57L; do not silently change subscription prices or allowances.

### 12.2 Public partner funnel and marketing strategy

- Make affiliate marketing a primary, performance-based growth channel alongside direct ministry acquisition, not the only marketing channel. Recruit marketers of all backgrounds, regardless of religious affiliation or personal beliefs: digital marketing agencies, independent marketers, experienced SaaS affiliates, content creators/influencers/YouTubers, web designers, business and marketing consultants, entrepreneurs, and church/ministry-serving agencies, consultants, pastors, missionaries and networks. Existing Christian or ministry-sector clients are useful evidence of audience fit, not a prerequisite for eligibility; prioritize demonstrated ability to reach Harvest's target customers or a credible plan to do so. Harvest remains a Christian-focused product for its approved customer audiences. Focus on relevant audience trust and quality conversions, not volume of indiscriminate outreach. Affiliate links, approved commission terms, public verified Harvest content and an effective product—not recruiting other affiliates—drive earnings.
- Public page `theharvest.io/partners` (preserve existing reserved paths): explain how it works, specific 20% recurring commission for 12 eligible paid service months and eligibility, transparent illustrative per-plan earnings, optional interactive earnings calculator (number of Starter/Pro/Max customers, monthly versus annual billing, explicit retention assumptions; no earnings guarantee), FAQ, cash/credit payout terms and CTA to sign in/apply in the authenticated app. Distinguish the partner funnel from the ministry product funnel; use the existing pricing catalog and verified product benefits. Public preview must clearly say coming soon until program activation. Once the one-time affiliate challenge in §12.7 is separately approved for activation, present its actual terms and status through this same partner page, not another signup funnel; no countdown, open-competition claim or prize promise before approval. Keep public site account/form/payment-free per §2; application, verification, dashboard and monetary actions live in the app.
- Two funnels: ministry seeker → the existing marketing website/pricing → existing signup/onboarding → eligible subscription; affiliate candidate → partner information → authenticated application/terms → own approved referral link → referred ministry uses the same existing ministry funnel → verified eligible paid subscription. Do not fork signup, checkout, catalog or plan entitlement logic.
- Give approved partners a reusable resource library containing genuine product screenshots, brand guidelines, approved marketing graphics/banners, product demos, email and social copy, ad creative, sales presentations, product training, plan/feature claims and disclosure guidance. Provide accurate, current platform availability and approved plan figures. Keep the public marketing narrative of §11 primary; no inflated conversion, income or spiritual outcome claims, prohibited spam/impersonation, undisclosed paid endorsements, false testimonials or misleading use of Harvest/church identities. Partners remain independently responsible for lawful promotion; compliance/legal review and clear advertising disclosures before activation. Stop abusive links/campaigns and provide a reporting route. No automatic outbound sends or paid ads in this spec.

### 12.3 Eligibility, attribution and commission lifecycle

| Proposed operating rule approved as program direction | Requirement |
|---|---|
| Attribution window | 90 days |
| Commission period | First 12 eligible paid service months at 20%; no repeated/new window on upgrades, cancellation/rejoin or link rotation |
| Payout frequency | Monthly |
| Minimum cash payout | $50, smaller balances carried forward |
| Holding period | At least 30 days after settled eligible payment and applicable accrual; release only after verification and risk checks |
| Reward choices | Cash payout or Harvest subscription credit (optional, subject to approved billing/financial treatment) |
| Abuse | No self-referral, collusive, duplicate or existing-customer attribution gaming; no multi-level recruitment commission |

- One approved partner identity with unique, revocable links and QR code, an immutable accepted program/terms version and minimal verified payout information. Individual marketers and eligible organization partners can apply, independent of buying a ministry plan; no personal spiritual access paywall. Do not force ministries to join the affiliate program.
- Use one validated opaque referral identifier in the app handoff (no personal data in URL); keep the existing §4–5 plan-intent and sign-in return safeguards, separate the 90-day referral window from the 7-day plan choice. No unauthorised cross-site tracking, fingerprinting or tracking cookies. Store minimal attribution in the app using approved consent/privacy rules, with version/expiry and safe sign-in/sign-up recovery. Proposed deterministic default: last valid eligible link before a new account/signup, lock attribution at signup, validate first paid conversion within the 90-day window; no overriding an established customer or manual retroactive claim outside an audited dispute/correction procedure. Confirm the attribution/expiry interpretation and cookie/consent treatment in legal/product review before real launch.
- One paid ministry subscription can have one valid affiliate attribution, regardless of user switching or workspace owner changes; dedupe same/related owner/partner, existing paying ministries, overlapping registrations, reactivation and replay. No financial benefits from self-referral or artificial churn/re-signup. Prevent affiliates from seeing or accessing ministry accounts, contacts or giving data.
- Subscription activation, collection and revenue evidence come only from the existing server-verified payment events/ledger (Dodo SaaS adapter), never a URL, signup, checkout-return page or client event. Commission recorded once per eligible net service period; maintain immutable signed/verified payment references, plan/eligible amount, currency, rate version, sequence, period, partner and causal invoice/refund references with audit trail. Pending → held → approved/available → paid or credited; failed/reversed/disputed states with explicit compensating ledger entries. Prevent duplicate grants, payouts or both credit and cash for the same amount. Payment failure/cancellation stops future eligible earnings until an eligible resumption under the same original program period; never restart the 12-month commission period. Plan changes use actual eligible paid/prorated amount. Refunds/chargebacks reverse associated unearned/paid commissions (hold or lawful recovery under disclosed rules); no silent negative surprise. Exact pause/expiry, recovery, tax, multi-currency conversion, clawback and program terms require financial/legal review before activation.
- No payout for unverified or fraudulent accounts. Protect against cookie stuffing, forged links/events, self-referral, card abuse, account farms and cross-tenant exposure. Server-side rate/identity/amount validation, least privilege and audit. Partners may see only minimal permitted status/earnings data; no full customer names/contact details, sensitive data or ministry membership/spiritual information merely because they referred a subscription. Apply retention/export/erasure rules and lawful accounting retention. Support audited disputes and corrections.
- Monthly scheduled payout review, starting with manually approved payouts after verified threshold/hold and separate legal/entity/provider approval rather than another paid software dependency. No automatic funds transfer from an unverified payment event; verify beneficiary, amount, available balance, currency, payout authority and record reconciled result/idempotency and failed/retry state. Confirm payout-provider capabilities, onboarding/verification, tax/reporting and credit redemption treatment before offering either live option; Dodo remains SaaS billing, not presumed to support affiliate payouts. Conversion to subscription credit is opt-in and treated consistently with pricing and eligibility; not a new transferable stored-value product.

### 12.4 Partner dashboard and internal management

**Detailed companion PRD:** [Harvest Affiliate Portal](affiliate-portal.md), founder-requested 29 December 2026. Prefer a dedicated authenticated surface at `affiliate.theharvest.io` subject to domain/routing approval, connected to the same Harvest app identity and canonical services. Existing users, including paid Starter/Pro/Max subscribers, use the same account; no second account, subscription or ministry is required, and approval grants a separate affiliate role rather than ministry access. The public recruitment page remains `theharvest.io/partners`. The companion defines analytics, links, referrals, finance, resources, leaderboard, same-account entry and restricted platform administration; it does not change the commission or challenge contract, activate any host or authorize implementation.

Authenticated affiliate dashboard (use the approved shared components and existing account/navigation conventions; visual kit approval remains required):

- Overview: eligible referred registrations and paying ministries (distinct counts), conversion rate, current-period commission, 12-month eligibility progress and remaining commission months, pending/held, available for payout, paid, reversed and lifetime earned amounts. Distinguish booked from paid/available; report currency and reporting period; show actual zeros/empty states, never fictional accounting data. If the challenge in §12.7 is active, show only the partner's own verified qualifying recurring revenue, retention progress, eligibility/review state and any approved one-time award separately from normal commission; do not reveal other partners' or customers' data.
- Referral links/QR: copy/share, rotate or deactivate, approved campaign identifiers, link/landing page validity. No personal data in code. Resource library and training, copy approved material and view real benefit/feature availability.
- Leaderboard: founder requested an authenticated marketer leaderboard; the companion PRD proposes opt-in publishing of a moderated alias, rank and verified paying-referral count, privacy thresholds, period filters and an auditable scoring method. No customer data, other partners' earnings/MRR/payouts, public board or real-time contest adjudication; participation is optional and ordinary rankings do not confer the challenge award. Exact participation/ranking policy remains for review.
- Referral activity: privacy-preserving identifiers/allowed labels, signup versus verified conversion status, eligible plan and commission period/status/amount where permitted. Do not grant CRM, ministry admin or personal account access.
- Earnings/statement and payout area: immutable earning events, holds, adjustments, refunds, approved/cash or credit payout history, balance, threshold and timing, secure reviewed payout information, explicit payout request/choice and status. Explain failure/reversal and support resolution. No invented amounts or simulated real transfer.
- Harvest staff administration: review applications, partner eligibility, terms version, link suspension, abuse/report queue, dispute/correction and monthly payout reconciliation, restricted financial reports. Version programme terms for future cohorts without silently rewriting accepted obligations; single owner and scoped roles, no unrestricted staff data access. Use existing billing/provider adapter and financial audit patterns, not ministry Giving, pastoral referrals or subscription add-on ledger as a payout wallet.

### 12.5 Measurement, sequencing and acceptance

Extend §10.6's shared event vocabulary with partner-specific stages: eligible link visit, partner application/approval, linked signup, eligible first payment, partner activation/first sale, retained paid months, commission held/released/reversed/paid, credits and acquisition cost. Track partner recruitment-to-active ratio, referred signup-to-paid conversion, revenue and contribution after affiliate expense, customer retention and payback by cohort; no spiritual scoring, private lead data in analytics or unverified attribution. Use aggregate reporting with the same privacy approval.

Document and prepare the partner landing page/approved resources in the existing website work; program applications, attribution, ledger, dedicated affiliate portal (including same-account access, analytics and privacy-safe leaderboard), and payout workflows are separate gated app dependencies specified in [the portal PRD](affiliate-portal.md), require coordinator-approved implementation sequencing, scope review and independent acceptance before launch; cash payouts not required for free beta and not authorized by the marketing PRD. Do not duplicate existing onboarding, pricing, analytics or merchant/billing work; use one integration point for verified subscriptions. Advance after entity/legal/payment terms and financial validation; no provider purchase, sending, payout or affiliate enrollment from a docs-only change.

Acceptance: with synthetic subscriptions, verify the flat 20% rate for each of months 1–12 (including no rate change at month 7), zero from month 13; monthly/yearly/prorated upgrade/downgrade/interval changes, discounts/taxes, canceled/lapsed/resumed plans, refunds/chargebacks, duplicate/out-of-order webhook and payout retry, rounding and minimum/holding period; expired/invalid/self/duplicate/competing attribution and safe signup return; cash versus credit exclusivity, tenant/privacy isolation, staff/partner permissions, audit and recovery. Confirm public calculator and app dashboard match the canonical catalog and actual ledger; no false conversion/earning or public availability claims. For the one-time challenge, include the separate acceptance criteria and launch gates in §12.7. Verify shared screens mobile and desktop, existing kit/a11y rules, privacy/legal review, separate independent review, exact-head green checks and explicit launch/activation approval.

### 12.6 Affiliate recruitment — Harvest-owned, AI-assisted outreach (founder-approved 28 December; audience broadened 29 December 2026)

**Decision:** Prioritize a low-cost, Harvest-controlled recruitment process using Clay, Apollo and Hunter, supplemented by public professional research and AI-assisted drafting. On 29 December the founder explicitly broadened recruitment to all marketers, not just Christian/ministry-specialist marketers. Religious affiliation is not an eligibility, targeting, scoring or ranking criterion. Automate research and qualification where useful; Harvest's own team controls outreach, follow-ups and conversations. Explee is now a deferred, optional comparison experiment (§12.6.2), not the default launch strategy. This supersedes the earlier evaluation order, not the existing partner commission, application, attribution, dashboard or payout requirements in §§12.1–12.5. No tool is a product-stack dependency; no separate integration, CRM, database schema, public UI, website launch blocker or implementation ticket. This approval is documentation/strategy only: no vendor registration, account connection, data collection/import, expenditure, sending, partner enrollment or activation authorized. The partner program must work without any of these tools.

**Target and message:** Recruit marketers across the entire professional marketing and affiliate ecosystem, including people who have not previously specialized in churches or ministries. Qualify on professional capability, relevant customer reach or a credible route to that market, lawful promotion, credibility and likely customer fit—not religious identity, personal belief or existing Christian-sector affiliation. Prioritize as described in §12.6.1 below. Use the existing partner page and approved commission terms from §12.1. Send a specific invitation to evaluate the product and partner program; do not make unsupported income, feature or conversion claims. Keep affiliate recruitment cohorts distinct from direct church-customer acquisition. Do not target or infer individuals' private religious beliefs, scrape sensitive personal data, use ministry CRM/pastoral records, or upload private contact lists. Restrict to relevant lawfully sourced professional/business contacts, verified fit and permitted jurisdictions. Honor suppression, accurate sender/identity, necessary disclosures and opt-outs; marketing/privacy/legal review before any outreach. See [FTC commercial email guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) for US campaigns; other applicable countries' rules require separate review. Third-party sending does not transfer Harvest's responsibilities.

#### 12.6.1 Primary recruitment workflow — Clay, Apollo, Hunter and Harvest outreach

Target priority (based on public professional activity, promotional capability and realistic access to relevant customers, never religious affiliation):

| Priority | Candidate professional audience |
|---|---|
| Very high | Digital marketing agencies, experienced SaaS affiliate marketers, web design/development agencies and marketing/business consultants with repeatable customer acquisition capabilities or relevant client networks |
| High | Independent marketers, content creators, YouTubers, bloggers, influencers and entrepreneurs with credible promotional channels or a credible plan to reach churches, ministries and nonprofit organizations |
| Additional focused segment | Christian/ministry-serving agencies, church communications experts, ministry growth consultants, pastors, missionaries and ministry networks; evaluate by the same professional fit and conversion potential, not by religious identity |

Start with agency decision-makers, experienced affiliate marketers and consultants who can introduce multiple suitable ministries. One genuinely productive agency relationship can be more valuable than many low-fit affiliates, but any marketer may qualify irrespective of background. Compare cohorts based on actual qualified leads, activation, paying referrals, retention and acquisition cost, not faith or industry labels. Other approved partner audiences in §12.2 remain eligible.

| Tool / approach | Operational role | Indicative starter budget (28 Dec 2026) |
|---|---|---|
| [Apollo](https://www.apollo.io/pricing) | Discover professional marketing and affiliate organizations, agency founders, owners, independent marketers, consultants, content professionals and partnership decision-makers across industries; filter by professional services, role, promotional capacity and permitted geography, not religion | Free tier, 900 credits/year granted monthly; not equivalent to 900 verified emails |
| [Clay](https://www.clay.com/pricing) | Primary research/enrichment and evidence-based qualification: research public professional sites, marketing and affiliate services, public case studies, credible audience reach or customer-acquisition channels, decision-maker role and fit; deduplicate prospects without religious profiling | Free: 100 data credits + 500 actions/month; optional Flex at $50/month |
| [Hunter](https://hunter.io/pricing) | Discover and verify appropriate professional email addresses, record source and verification status; avoid guessing or sending to unverified/unsuitable contacts | Free: 50 shared credits/month |
| Public Google, LinkedIn, YouTube and relevant professional directories | Supplement database coverage across general marketing and affiliate communities, agencies, consultants and creators, including ministry-specialist segments; verify publicly documented business activities | $0 incremental software cost |
| ChatGPT and Harvest-controlled email | Draft individualized invitations, organize the reviewed pipeline, and assist with responses; Harvest personnel review recipients, claims and messages, then send through approved business mailboxes and handle actual conversations | Existing tools; mailbox/domain costs separate |

Rates and allowances are a research snapshot, not committed prices or a promised number of prospects. Confirm current plans, permitted use, available credits, actual enrichment costs and account terms before use; each vendor counts credits differently. Do not buy a subscription simply to use all three tools. Prefer existing access and public research, and use tools only where they materially improve the process.

**Operating method (subject to applicable approvals):**

1. Discover relevant businesses and professional roles via Apollo, Clay or public sources; use one deduplicated Harvest-controlled, access-restricted prospect register outside customer/pastoral data. Keep only the necessary professional information: organization, role, public source URL and fit evidence, verified business contact, segment, eligibility/jurisdiction and suppression status, workflow stage, permitted follow-up and outcome. No personal/spiritual profiling; discard irrelevant/unverifiable data and honor retention/erasure rules.
2. Use Clay/AI to qualify each candidate on professional marketing capability, existing clients/case studies or relevant public content, credible channels, role, and demonstrated ability or a realistic plan to reach Harvest's target customers. Prior ministry-sector experience is optional; do not require, infer, collect or score religious identity or beliefs. Human-review the evidence; do not invent facts, scrape restricted platforms or qualify solely on follower count. Prioritize actual fit rather than generic contact volume; the existing connected Clay tooling may be used for separately authorized research, subject to confirmed access and quotas.
3. Use Hunter and/or Apollo to find/verify only necessary professional contacts after qualification. Record verifiable provenance, check contact eligibility and suppression across sources and do not duplicate enrichment or upload protected records to providers. Keep a portable, minimal export/recovery process within approved access and retention rules.
4. Prepare specific partnership invitations and appropriate follow-up drafts with ChatGPT from approved public product and partner materials. Reference genuine professional relevance, invite the prospect to evaluate Harvest and the partner program at the existing /partners funnel, and communicate the Christian-focused nature of the product without implying that partners must share those beliefs. Use the same approved commission and challenge terms for all eligible marketers and make no unsupported income or feature claims. Human approval of recipient and message is required before sending; no auto-send, automatic replies, indiscriminate sequences or unauthorized platform DMs. Use the dedicated Harvest-owned marketing sending identity and readiness controls in §11.8; protect the primary domain reputation and stop on warnings. Respect opt-outs and answer genuine replies personally.
5. Route interested candidates into the single existing partner application, approval, onboarding/link and resource-library flow (§§12.2–12.4). Maintain recruitment statuses (discovered, qualified, approved for contact, contacted, replied, applied, approved, activated, first verified paid referral; suppressed/closed where appropriate) in the prospect register and use the existing partner lifecycle for downstream outcomes. Reconcile only the minimal approved identifiers to §12.5 metrics; never duplicate commission attribution or payout records.

**Pilot budget and targets (planning assumptions, not spending/sending authorization or a conversion forecast):**

- Begin with free tiers and existing resources: $0 incremental tool subscription spend, excluding any separately approved mailbox/domain infrastructure. Audit the first 30–50 candidate organizations/roles across broad general marketing and affiliate segments as well as ministry specialists for professional fit and contact eligibility; require at least 80% relevant legitimate prospects in that sample before proceeding. Improve targeting or stop if the bar is not met.
- Initial objectives: identify 200 potential partners, qualify the best 100, contact 10–20 carefully reviewed prospects per day only after separate authorization and sender readiness, and aim to recruit 10–20 affiliates. Stage discovery and email enrichment to actual credits/verified contacts; extend the pilot rather than assume free tiers can handle all 200 or that daily volume is safe on a new domain. These are outreach objectives, not approved sending entitlements or guaranteed results.
- After validation, propose $50–100/month total additional research-tool budget only if free limits constrain demonstrated results. Obtain explicit founder approval of recurring subscriptions, caps and any mailbox/infrastructure costs first. No automatic renewals, paid enrichments or overages from this spec. Compare incremental benefit and cancel unnecessary subscriptions.
- Common go/no-go criteria for both recruitment approaches: at least two genuinely qualified human replies and one qualified application/meeting in the initial outreach cohort, at least one approved partner activated (onboarded with a link and legitimate promotion), and at least one verified eligible new paid ministry plus a plausible path to positive cohort contribution after outreach, commission, refunds and administration/payout costs before recommending scaling. Observe paid results over a proposed 30–60 day window; if outcomes are not yet observable, wait rather than extrapolate.
- Extend existing §12.5 reporting with actual discovered/qualified/contacted counts and unique recipients, spend (cash and credit-equivalent separately), time invested, human reply and qualified applicant rates, cost per qualified reply/applicant/activated partner/actual paid ministry and retention/payback. Track bounce, opt-outs, complaints, targeting mistakes and accuracy; exclude autoresponses and clicks from qualified replies and never treat signups or replies as verified sales. Stop on material compliance/reputation/cost issues, unapproved sends or overspend. Require explicit founder go/no-go to revise, repeat or scale. No ROI guarantee; keep evidence aggregate and lawfully retained without private lead data in analytics.

#### 12.6.2 Explee — deferred, optional comparison experiment

Do not start Explee in parallel by default. Consider it only after the primary manual/AI-assisted workflow establishes a measured baseline and a specific unresolved bottleneck (e.g. cost/time of qualified discovery or outreach), and the founder separately approves a comparison. Neither signup, card/account connection, terms acceptance, spend, contact import, automated sending nor integration is authorized. The real marketing site, partner application/resources and verified affiliate conversion capability must be available and separately approved before an outbound test.

**Research snapshot (28 December 2026):** [Explee official website](https://explee.com/), [pricing](https://paid.explee.com/pricing), [terms of use](https://paid.explee.com/terms-of-use), [independent CAPIT campaign test](https://capit.net/en/studies/explee-ai-prospecting-test.html). The advertised URL-driven workflow researches a product, identifies business prospects, drafts personalized emails, sends/follows up and identifies interested replies. Advertised basic pay-as-you-go price was $0.04 per sent email, with $30 welcome credits conditional on billing setup (approximately 750 sends, including follow-ups; not 750 unique prospects). Optional subscriptions/fees and postpaid automatic card charges exist. Reconfirm current terms, actual prices/credits, mailbox identity, data access, cancellation, pause and spend controls before any trial. A December independent test reported 4,733 sends, 38 human replies, 23 interested contacts and no measurable paid subscription result at its early observation point; different industry and offer, not an outcome forecast for Harvest. The terms confirmed campaign auto-management and automatic replies on by default. Vendor claims and reviews do not establish affiliate-acquisition effectiveness or guaranteed deliverability.

**Proposed trial and budget (recommendations for approval, not spend authorization):**

| Stage | Maximum budget / activity | Evidence and go/no-go |
|---|---|---|
| 0 — readiness and free prospect preview | $0, no card or outbound activity | Enter only public approved site/partner URL if separately authorized. Inspect the first 30–50 suggested organizations and roles, targeting accuracy, contact source/eligibility and generated examples. Apply the common prospect-quality gate above; correct targeting or stop. |
| 1 — controlled welcome-credit test | $0 actual charges planned; up to $30 worth of confirmed welcome credits (750 total initial/follow-up messages at $0.04); proposed $2/day cap (50 sends/day), not a total spend limit | Proceed only with explicit founder approval of account/card/terms, enforceable total cap, correct sender identity, manual recipient/draft approval and ability to stop. Start with one small approved cohort, monitor daily, review every substantive reply and stop before credits exhaust. No paid add-ons, subscription, renewal or surprise postpaid balance. If zero-cost hard stop cannot be verified, do not launch. |
| 2 — optional paid pilot | At most $30 additional actual spend, only on separate founder approval after stage 1; approximately 750 extra total sends at the then-confirmed rate | Refine the best qualified segment, review results and cap total spend (including any fees). Not an ongoing monthly commitment. Stop if targeting/compliance, cost controls or qualified outcomes fail. |

Disable Auto-manage campaigns and Reply automatically before any sending; verify actual settings and pause controls. No unreviewed AI outreach, invented sender names, claims or booking details. Check actual opt-out functionality, suppression across follow-ups, billing after stopping and cancellation/exit controls; if unavailable or unreliable, no outbound trial. Confirm provider rates at kickoff, any card verification hold, credit balance and actual cash cap; do not rely on a daily cap as a cumulative cap. Track daily spend including follow-ups and optional fees; no additional charge without explicit approval.

Apply the same targeting, compliance, data handling, qualification and success criteria in §12.6.1 to any later Explee comparison. For its welcome-credit cohort, assess initial traction by completion of the test (up to 750 total emails, not unique recipients). Compare equivalent segments, actual unique recipients, qualification rates, manual reviewer time, costs, complaints, activated partners and verified paid referrals rather than advertised volume or AI-labeled hot leads. Record pause, exit and billing evidence. Explee is only worth advancing if evidence shows meaningful incremental benefit over Harvest-controlled recruitment without weakening approval, privacy, sender reputation or cost controls. Otherwise do not use it.

The intended growth loop is qualified marketers → approved Harvest partners → their legitimate promotions → verified ministry subscriptions. Harvest owns its prospect records (subject to rights and retention), partner relationship, referral links, commission ledger and marketing content; no vendor lock-in or access to protected ministry data. Do not activate any outreach provider or purchase tools without a subsequent explicit founder decision.
### 12.7 One-time Harvest Affiliate Challenge — $5,000 bonus (founder-approved strategy, 29 December 2026)

**Decision:** Offer one additional **$5,000 USD bonus** to the first approved affiliate who generates **$5,000 in verified eligible monthly recurring subscription revenue (MRR) and retains at least that amount for 90 consecutive days**. This is a one-time launch incentive alongside, not instead of, the standard 20% commission for each referred ministry's first 12 eligible paid service months (§12.1). Maximum aggregate challenge award: $5,000; no recurring, second-place, duplicate or per-affiliate bonuses and no entitlement before approved terms, verified qualification and payout review. Do not change any subscription price or automatically give referred customers discounts.

**Qualification and fair adjudication**

- Use one announced challenge window and versioned, clearly published rules: qualifying start and closing/expiry dates, eligible participants, what counts as revenue, 90-day retention calculation, winner ordering/tie procedure, verification, disqualification, disputes, award and payout timing. Confirm these administrative details, applicable legal/tax requirements and the financial budget before activation; do not invent dates or claim the challenge is open before the founder separately approves its launch.
- Count only active, uniquely attributed, verified paid Harvest SaaS subscriptions acquired during the approved challenge, eligible under §§12.1 and 12.3. Use actual net recurring plan revenue after discounts and excluding taxes, add-ons, consumption packs, donations, commercial fees, noncash credits and other one-time charges. Count monthly plans at eligible monthly recurring value and annual plans at their actual discounted eligible annual subscription revenue divided by 12, allocated to service periods; never treat an annual upfront payment as monthly MRR. Use consistent verified currency conversion and rounding rules approved before activation.
- Begin an affiliate's retention clock once the verified qualifying referral cohort reaches at least $5,000 MRR. The same qualifying cohort must sustain at least $5,000 in eligible paid recurring revenue for 90 consecutive days; do not backdate the clock, count unpaid trials or failed payments, or replace lost qualifying revenue retroactively with later acquisitions. Legitimate plan changes use actual eligible value. If qualifying revenue falls below the threshold, reset the clock and require a new verified qualifying cohort/period. Validate payment events, paid service periods, cancellation, refunds and chargebacks before confirming eligibility.
- The winner is the first affiliate to complete the verified 90-day milestone, adjudicated from the canonical server-side billing and attribution evidence, not when a dashboard refreshes or a manual claim arrives. Resolve ties and disputes by the prepublished procedure; record the winning decision, evidence, completion time, terms version and authorized reviewer. Hold the award while verification or material disputes are unresolved. Reserve a single award atomically and protect payout with idempotency and reconciliation; fraud or invalidation before payout requires audited review under the published terms. Never award twice or promise an automatic irreversible payment.
- Apply all existing anti-abuse, attribution, privacy, disclosure, suspension, payout approval and review controls in §12.3: exclude self-referral, collusion, fake ministries, duplicate or existing-customer attribution, artificial upgrades/downgrades or churn/rejoin, payment fraud, refunded/charged-back amounts and multi-level recruitment. Maintain ordinary commission and the one-time award as distinct, auditable earning types; use the existing affiliate ledger, verified subscription events and authorized payout flow. No new billing or referral system; no public leaderboard or exposure of other participants' identities, revenue or customer information is required.

**Illustrative economics (not a forecast or public income guarantee)**

At exactly $5,000 eligible MRR, a fully commission-eligible and retained cohort earns its affiliate $1,000 per month at 20%, or $12,000 over 12 continuously paid months. The one-time award would bring illustrative first-year affiliate earnings to $17,000. Using the revised 57L normal-use, scale-tier, US-card **monthly-billed** contribution margins from §12.1 (53.4%–56.9% after ordinary commission):

| Illustration at constant $5,000 eligible MRR | Amount |
|---|---:|
| Harvest contribution per month after regular 20% commission, before bonus | $2,670–$2,845 |
| Harvest contribution after about three service months, before bonus | $8,010–$8,535 |
| One-time challenge bonus | −$5,000 |
| Harvest contribution after bonus for those three months | $3,010–$3,535 |
| First-year Harvest contribution after regular commission and the one-time bonus | $27,040–$29,140 |

These illustrative amounts assume stable retained eligible revenue, normal modeled usage, price/currency stability and the $1 connection tier at scale. They are not net profits or guaranteed earnings. Annual billing has lower modeled contribution margins in some plans; run the actual mixed-billing, usage, international processing/tax, early provider-tier, churn/refund, free-account, overhead, support and payout-fee scenarios before approving the budget and announcement. At launch reserve the full possible award in the acquisition budget and assess liquidity and contribution payback including the bonus; pay only after verified qualification, applicable holds and separate authorized payout approval. Track the bonus as one-time acquisition cost, separately from standard commission and normal service gross margin.

**Delivery and acceptance:** Reuse the existing partner landing page, approved resources, partner/admin reporting, subscription attribution and payout review. Start with a simple manually reviewed campaign using canonical ledger evidence once the gated affiliate program is ready; avoid a separate contest engine or new launch blocker. Verify synthetic cases for reaching $5,000 and narrowly missing it, threshold held for 89 versus 90 consecutive days, revenue dropping below threshold and restarting, actual annual-monthly normalization, plan/interval changes, refunds, chargebacks and failed payments, misattribution and collusion, simultaneous candidates, duplicate/out-of-order events, deterministic adjudication and payout retry, one-award budget/authorization, ordinary commission continuing unchanged, and privacy-safe partner presentation. No additional reward, marketing outreach, provider purchase, implementation, deployed contest, live payout or spending is authorized by this documentary strategy approval. The existing paid activation, legal/entity, privacy, security, independent review, exact-head CI and separate founder launch/merge gates remain in force.

