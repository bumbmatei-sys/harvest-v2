# From the website to a plan: pricing, sign-up and subscription

**Status:** Parked by the founder on 24 December 2026. The prices and the app's own pricing screens are approved and go ahead with steps 1 and 2; steps 3 to 7 wait until the founder asks for the website. Written as a proposal the same day. Conversion and monetization requirements approved on 28 December are recorded in section 10; this does not lift the implementation pause or authorize activation. The founder's directive of the same day asked for this document. When the website is built it starts on yearly and marks Pro as recommended, like the app. Nothing here allows checkout, billing, a real provider or a deployment.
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

**Approval boundary:** The founder approved the following PRD requirements on 28 December after reviewing the conversion strategy inspired by [this retail conversion reel](https://www.instagram.com/reel/DhVooY5uXRY/). Translate the principles to ministry SaaS, not a retail cart. This is a documentation-only extension of the existing website-to-app journey, not a second marketing/billing system. The existing website implementation pause, launch contract, privacy gates, LLC prerequisite, payment activation gates and separate deployment/merge approval remain. Competitive positioning and homepage headline decisions will be reviewed separately; they are not approved by this entry.

The canonical [pricing PRD](freemium-pricing-business-model.md), [billing design](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md), [onboarding PRD](unified-onboarding.md), [roadmap](../plans/plans-and-addons-roadmap.md) and sections 2–9 above remain the owners of their respective plan catalog, checkout, permissions, quotas, lifecycle and setup rules. The following requirements extend them only where needed. Existing Free/Personal/Enterprise behavior and Starter, Pro and Max prices, allowances, annual default, recommendation and discount are unchanged. Keep provider-neutral public UI; Dodo remains the confirmed SaaS billing provider, not the separate donation or commerce flows.

### 10.1 Marketing website: earn trust, communicate the outcome

- Near the relevant CTA, place substantiated trust information: accurate security/privacy and payment claims, clear cancellation terms, genuinely consented testimonials and real, sanitized Harvest screenshots. Use no invented reviews, metrics, certification badges, testimonials or guarantees. Show only available capabilities as available.
- Write benefit-first copy (what the ministry can accomplish and time/friction saved, not an inventory of modules), tailored to approved public audiences: churches, ministries and nonprofit organizations. Preserve product audience scope and leave final positioning for separate founder review. Use specific real workflows and lightweight interactive product previews or short demo videos from genuine product captures with sample data, clearly labeled where appropriate.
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

### 10.7 Offer management and financial guardrails

- Start with a small reviewed, server-owned offer configuration compatible with the existing catalog and feature flags, not a full campaign engine before launch. The later internal administration surface should let authorized staff draft/review/publish/disable offers, configure eligibility/placements/price/duration/quantities/stacking/schedule, preview terms and simulated margin, run controlled A/B tests and see aggregate revenue/conversion/acceptance/margin. Audit actions, immutable accepted versions and reason for every exception. Disabling an offer affects future acceptance, not previously grandfathered contracts. Require explicit founder/financial approval before publishing an actual promotion.
- Evaluate unit economics for every SKU, quantity, interval and bundle with verified marginal provider rates at current and projected tiers, infrastructure/support, payment fees, taxes, renewal assumptions, actual/pessimistic utilization and cost increases. Preserve the existing normal-use 70% portfolio margin, 65% floor subject only to the recorded exception, and 75–80% direct add-on margin objective in the pricing decision. Do not approve discounts merely because the illustrative list price is $8; a connection can cost $6 early on, so $4 could lose money. Use minimum viable prices/quantity caps or defer the offer. Explicitly document any proposed exception for founder review; no automatic broad 50% discounts or change to published prices.
- No deceptive scarcity, false countdowns, fabricated trust signals, hidden recurring fees, preselected paid extras, automatic overage, hard-to-cancel subscriptions, aggressive interruptions or use of private data to exploit a customer's circumstances. Reward commitment and help the customer make an informed choice, not artificial lock-in.

### 10.8 Delivery and checks (extend sections 7–8; do not duplicate roadmap tasks)

| Stage | Increment to existing work |
|---|---|
| Before public marketing / free launch, once existing gates are approved | Benefit-led website, trust/FAQ/demo content and accessible mobile comparison/estimate; relevant setup steps and privacy-reviewed basic analytics where approved. Paid plans/offers remain coming soon and no provider activation. |
| Before the initial paid commercial launch, contingent on the existing paid launch gates and readiness | Reuse existing checkout, pricing/Settings, contextual paywall, add-on/grant and onboarding roadmap slices; include minimal eligible grandfathered bundle support, transparent confirmation/management and basic optional feedback, tested with fake provider before separately approved test/live billing. Actual promotional SKUs/prices and terms must be approved and financially viable; do not block free beta on future paid functionality or offer unapproved discount. |
| Post-launch | Advanced offer administration, automatic recommendation/segmentation/retention campaigns and experimentation platform. Add only after real feedback; avoid separate new systems and unapproved outreach. |

Add to current acceptance checks: public website remains available with a stale/unavailable app catalog under section 3 rules; expected price/discount/renewal/total in monthly and yearly quotes; mixed bundle/pack quantities, no stacked or preselected extras; offer expiry after selection and price/version change prompts; redemption race/retry, unauthorized actor/cross-ministry and provider webhook failure; active grandfathered rate survives public offer disabling and eligible transitions; reduction/cancel/grace/refund/restore reflect disclosed terms and retain readable/exportable records; mobile/desktop paywall return and dismissal; telemetry/survey consent/minimization/no private data, aggregate accuracy and cancellation not impeded. Validate margin cases before promotion, including high-cost connection tier. Use existing independent-review and exact-head CI/release gates. No runtime tests, new services, code, UI kit selection, live billing, public deployment or implementation authorization result from this documentary change.
