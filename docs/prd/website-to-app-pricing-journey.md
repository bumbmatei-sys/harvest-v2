# From the website to a plan: pricing, sign-up and subscription

**Status:** Parked by the founder on 24 December 2026. The prices and the app's own pricing screens are approved and go ahead with steps 1 and 2; steps 3 to 7 wait until the founder asks for the website. Written as a proposal the same day. The founder's directive of the same day asked for this document. When the website is built it starts on yearly and marks Pro as recommended, like the app. Nothing here allows checkout, billing, a real provider or a deployment.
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

1. The button opens `https://app.theharvestos.com/start?plan=pro&interval=year&v=3`. The app's address is a build setting of the website, so a test site never sends people to the live app.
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
| 7 | Website | Test address, then `theharvestos.com` | 6, the gates in section 6, founder's yes for each |
| 8 | App | Confirmation, checkout and Settings actions with the fake billing provider (steps 9 to 11) | 6 |
| 9 | App | Provider test mode, then live billing (step 18) | 8, company opened, legal texts, founder's yes for each |

Only the app's builders change the catalog. Only one builder at a time works in the website repository.

## 9. Not decided here

- Final numbers for tax: the provider works them out per country. The amount due must be visible before payment.
- How unused days are counted when a plan changes. To check against the billing provider's rules in step 8; the drawing uses a made-up example.
- The refund and cancellation texts. Legal check before launch.
