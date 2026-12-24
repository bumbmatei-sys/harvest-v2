# From the website to a plan: pricing, sign-up and subscription

**Status:** Proposal, 24 December 2026. The founder's directive of the same day asked for this document. The flow, the order of work and the screens wait for the founder's yes. Nothing here allows checkout, billing, a real provider or a deployment.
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

**Conclusion:** the app's catalog can be the one source. It needs its approved numbers, prices and a public copy; it does not need another structure. The website needs a pricing page, a small build step and checks.

## 2. Who does what

- **The website** presents and sells. It has no account, cookie, form or payment.
- **The app** creates accounts, asks for confirmation, sells, bills and manages.
- The two repositories and their deployments stay separate. Either may be down without breaking the other's pages.

## 3. One catalog, one public copy

1. **Source:** `src/lib/plan-catalog.ts`, pure data: plan ids, display names, order, monthly price in cents, the yearly discount, limits, features, add-ons, sales fees and a state per plan and add-on: `open`, `coming_soon` or `hidden`.
2. **Public copy:** the app builds `public-plans.json` from it with a list of allowed fields. Internal figures such as cost, margin and the AI ceiling are never in it. A test fails when an unlisted field appears.
3. **Address:** `GET /api/public/plans` on the app, no sign-in, no personal data, cached at the edge, readable by the website's address only through CORS.
4. **Version:** a whole number that rises when anything public changes, with the date and a fingerprint of the content. A test fails when the content changes and the version does not.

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
| App answers, newer version | The new prices, put in place before the plan buttons can be used |
| App does not answer within 2 seconds | The page as built |
| App does not answer and the copy is older than 30 days | Free stays. Paid plans show their contents and "See today's price in the app" |

A daily check and every website pull request compare the copy with the app. A difference turns the check red and names the plan and field. The update itself is a pull request, never a silent change.

**Rejected:** a shared package (needs a registry and credentials for a few numbers); reading the app at every page view (slow, and the page fails with the app); copying numbers by hand.

## 4. The journeys

### A. A paid plan chosen on the website

1. The button opens `https://app.theharvestos.com/start?plan=pro&interval=year&v=3`.
2. `/start` accepts only known plans and intervals. Anything else counts as no choice. It keeps the choice, then removes it from the address.
3. The person creates an account or signs in.
4. Ministry onboarding starts, with "ministry" already chosen; it can be changed to personal.
5. The plan page opens on the chosen plan, marked "Your choice", with month or year as chosen. Both can be changed.
6. **While paid plans are closed:** the ministry starts on Free. The wish is saved and an in-app notice comes when the plan opens. A wish gives nothing.
7. **Once open:** "Continue with Pro" shows the price, tax and the amount due today. Payment happens on the provider's page. The plan starts only after the provider's signed message is checked by the server; coming back from the payment page proves nothing.

If the price rose or fell between the click and the plan page, the page says "The price has changed" with both prices. The button never continues with a price the person has not seen.

### B. Start for free

Account, then "for me" or "for my ministry". Personal accounts never see a plan page. A ministry sees the plans with Free chosen. No payment details.

### C. Straight to the app

The same onboarding and the same plans. Nobody is sent to the website.

### D. Someone who already has an account

| Who opens the link | What opens |
|---|---|
| Signed in, no ministry | The question "for me" or "for my ministry", with ministry chosen |
| Owner on Free or a smaller plan | Settings, Plan and usage, with the chosen plan open |
| Owner already on that plan | The same page; the plan is marked "Your plan" and has no buy button |
| Owner on a bigger plan | The same page, with what the smaller plan would change |
| Member, not the owner | Their ministry's home, with "Only the owner can change the plan" |

Settings has everything after that: bigger or smaller plan, month or year, extras, usage, card, billing details, invoices, cancel and start again. No website visit is needed.

## 5. Rules for the choice

- It is a wish, not a right. Only `ministry_plans`, written by the server, decides what a ministry has.
- Before sign-up it lives in a host-only, `HttpOnly`, `Secure`, `SameSite=Lax` cookie for 7 days, holding plan, interval and version only. The return path carries it too, so an email link opened on another device still works.
- After sign-up it moves to the server (`plan_wishes`, planned with onboarding part 2) and the cookie is deleted.
- A newer choice replaces the older one. A choice made in the app wins over the cookie.
- Price, state and permission are read again from the catalog on the server before a checkout opens. Prices, totals and statuses sent by the browser are ignored.
- One open checkout and one active subscription per ministry, held by the database. A double tap returns the same checkout.
- Personal accounts do not depend on any ministry's plan.
- The website sets no tracking cookie for this, and the link never contains a name or an email address.

## 6. Before launch

Prices are shown. Starter, Pro and Max say "Coming soon" on the website, in onboarding and in Settings. Free accounts can be created. The code that opens a checkout does not exist in this phase, and later stays hard-off in production until the founder approves billing.

`state` in the catalog changes only what is shown. It cannot switch billing on by itself: that needs the separate billing switch and the founder's approval.

## 7. Checks

| Check | Where |
|---|---|
| Every number on the plan page and in Settings equals the catalog | App, every pull request |
| Public copy has allowed fields only; version rises with the content | App, every pull request |
| Website copy equals the app's public copy; built page equals the copy; no price typed by hand in HTML or scripts | Website, every pull request and daily |
| Names, plan order and "Coming soon" match across both | Both |
| Unknown plan, changed price, old version, wrong interval, other person's ministry, member who is not the owner | App tests |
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
| 7 | Website | Test address, then `theharvestos.com` | 6, founder's yes for each |
| 8 | App | Confirmation, checkout and Settings actions with the fake billing provider (steps 9 to 11) | 6 |
| 9 | App | Provider test mode, then live billing (step 18) | 8, company opened, legal texts, founder's yes for each |

Only the app's builders change the catalog. Only one builder at a time works in the website repository.

## 9. Not decided here

- Final numbers for tax: the provider works them out per country. The amount due must be visible before payment.
- How unused days are counted when a plan changes. To check against the billing provider's rules in step 8; the drawing uses a made-up example.
- The refund and cancellation texts. Legal check before launch.
