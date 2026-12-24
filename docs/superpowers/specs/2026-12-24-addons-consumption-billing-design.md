# Add-ons and consumption: catalog, balances, billing

**Status:** design for review, 24 December 2026. No code yet. Prices and rules: [PRD](../../prd/freemium-pricing-business-model.md) sections 2 to 4. **No live billing:** everything runs with a fake billing provider until the company exists and the founder approves.

## 1. Four parts, kept apart

| Part | Answers | Source of truth |
|---|---|---|
| **Catalog** (code, versioned) | What can be bought, for how much, giving what | `src/lib/plan-catalog.ts` and a new `src/lib/add-on-catalog.ts` |
| **Grants** (database) | What this ministry has, from when until when | Harvest |
| **Usage ledger** (database) | What was used | Harvest |
| **Billing** (adapter) | What was paid | The billing provider, by signed message |

A payment creates or ends a grant. It never sets a limit directly, and nothing reads the billing provider to decide whether someone may work.

## 2. Catalog

- **Both catalog files reach the browser,** so they hold public figures only. AI ceilings, costs, margins and provider prices live in a server-only file; a test fails when browser code can reach it.
- A **plan version** and an **add-on version** hold id, version, name, price per period and currency, grants (`{ meter, amount }`), kind (`monthly` or `pack`), plans that may buy it, maximum quantity, expiry. A published version never changes; a new price is a new version. A ministry stays on its version until it agrees to another or notice has run out.
- Stored plan ids stay `free`, `starter`, `pro`, `organization`. People see Free, Starter, Pro, Max.
- One list feeds the server, Settings, onboarding, the public price page and the emails. A test compares every price and number on a screen with it. The yearly price is stored per plan: a whole-dollar month times twelve.

## 3. Meters

| Meter | Kind | Included (Free / Starter / Pro / Max) | At the limit |
|---|---|---|---|
| Records (contacts, projects and so on) | Count | As in the PRD | No new one |
| Storage | Count | 500 MB / 10 / 25 / 50 GB | No new upload |
| External connections | Count | 0 / 2 / 4 / 8 | No new one |
| Managed ads | Count | 0 / 10 / 25 / 50 | No new one |
| Newsletter emails | Month | 0 / 5,000 / 10,000 / 11,000 | The send does not start; never half a list |
| Nonessential notification emails | Month | 0 / 1,000 / 2,000 / 3,000 | Email pauses; the notice in the app always arrives |
| AI cost, models and outside actions together | Month | none / $0.55 / $1.25 / $1.50, internal | The assistant pauses |
| Of which outside actions, at most | Month | none / $0.11 / $0.25 / $0.30, internal | Only outside actions pause |
| Social messages, sent Office mail included | Month | 0 / 1,000 / 2,500 / 5,000 | *Automatic messages pause; a person's own reply still goes out* |
| Automation runs at the provider | Month | 0 / 100 / 250 / 500 | Auto-DM pauses |
| X | Prepaid, later | None | Off at launch |

The included social messages, runs and managed ads were approved by the founder on 24 December. Text in italics in this document is still a proposal. *The cap of 20% for outside actions is a proposal.* It keeps them from using up the conversation and keeps a bought pack useful, and takes nothing from a ministry without connected tools.

**Essential mail** (sign-in codes, security, receipts, invitations, the confirmation of a newsletter sign-up, what a person must know about their own registration or shift, legal notices) is a list in code, is sent before any allowance is looked at and is never refused. Every other kind of mail is nonessential and can be turned off by the reader. Each kind of mail is listed as one or the other; a kind that is in neither list fails a test instead of getting a default.

## 4. Usage ledger

`usage_events`: ministry, meter, amount, unit cost at that moment in millionths of a dollar, source, idempotency key, state (`reserved`, `settled`, `released`), times. No content, name or address.

- **Reserve, then do, then settle.** The reservation takes the per-ministry, per-meter lock that `checkCapacity` already uses. The real amount replaces the reserved one. An answer that stays unknown is settled at the reserved amount after 24 hours, as the AI budget rules do today. A reservation is released only when it is certain that nothing went out.
- A retry with the same key counts once. What the provider does not bill is not counted.
- **Order:** this month's plan allowance, then packs, first the one that ends soonest. A pack is a grant with a balance; one use may come from two.
- **Month:** the calendar month in UTC, as newsletters count today, also for yearly plans. What is left of the plan's allowance does not carry over. A use belongs to the month in which it was reserved, also when it ends after midnight.
- The AI budget rules (`src/lib/ai/budget-policy.ts`) stay and write here instead of getting a second ledger.
- Daily totals per ministry and for all of Harvest are compared with the provider's own report. Difference above 2%: alarm for staff.

## 5. Ceilings that protect Harvest

Allowances protect the plan; ceilings protect the company, also from our own faults. A spending ceiling a day and a month for all of Harvest per paid provider, set by staff, with an alarm at 50% and 80%. At 100% new optional work stops for that provider and staff are called; essential mail has its own ceiling, far higher, and only alarms. Every provider can be switched off alone. Automations have a maximum number of runs an hour and cannot start themselves. These ceilings do not depend on the switch that turns plan limits on, and the staff setting "all features" never lifts them, nor the meters of paid providers.

## 6. Buying, changing, ending

| | Monthly add-on | Pack |
|---|---|---|
| Items | Seat, connection, storage, managed ads | Newsletter, notifications, tool calls, social messages, runs, AI credits |
| Paid | On the plan's invoice | Once, separate payment |
| Starts | At once, partly charged for the rest of the period | At once |
| Ends | Cancelled: end of the paid period | 12 months after buying |
| Refund | *Legal text to decide* | *Unused pack within 14 days; legal check.* A refund or chargeback of a partly used pack removes what is left, never makes the balance negative, and alerts staff |

- **Nothing is charged by itself.** At a limit the screen shows what is used, when it returns and the choices: wait, pack, more, higher plan. Before paying: price, tax, period, next invoice, how to cancel.
- **A better plan is said out loud:** when the plan plus add-ons costs as much as the next plan that would cover them, the screen recommends the plan. Example: Starter with two extra connections and five extra administrators is $50; Pro is $49 and covers both.
- **Never a higher plan's feature.** An add-on grants amounts, never a gate such as several locations.
- **Going down or ending:** records stay readable and exportable; only new ones wait. Storage above the limit: no new upload, nothing deleted. Seats above the limit: the owner chooses who keeps the role; nobody is thrown out at night. Connections: see the connections spec. A pack that was paid stays usable until its end date while any paid plan is active, and waits while the ministry is on Free. *Its 12 months run on while it waits; the screen says so.*
- **Payment fails:** the plan stays for a grace time (14 days), with messages to owner and administrators only. Then Free limits for new things.
- **Yearly plan with monthly add-ons:** at the billing provider an add-on renews with its subscription, so on a yearly plan it is charged for a year. A monthly add-on there needs a second, monthly subscription with its own $0.40 per payment. Decided: on a yearly plan a recurring add-on is charged for the rest of that year at the normal price, clearly shown, on one invoice.
- Only the owner buys and changes. Administrators see usage and can ask the owner.

## 7. Billing adapter

`BillingProvider`: `startCheckout`, `changeSubscription`, `buyPack`, `cancel`, `portalUrl`, `verifyEvent`. Fake provider first; Dodo later. The provider can hold add-ons on a subscription (up to 10 per product) and sells one-time products; its own credit balances are **not** used, because work must not wait for its answer and a second balance would drift.

- Signed messages only, stored once by their id, safe to repeat and in any order: a message is only a sign to fetch the current state from the provider, and that state is applied. Fetching and applying happen under one lock per subscription, so an older state cannot land last. No version from the provider is assumed. The page the customer returns to changes nothing.
- **A lost message is found:** a daily job compares the active subscriptions, and the payments since its last successful run, with our grants, and grants what was paid but never granted. **It never takes away because something is absent:** a grant ends only when the provider says that this very subscription has ended. An empty, partial or failed list stops the job, and above a set number of changes it changes nothing and alerts staff. The return page may also ask for the state, so a buyer does not wait a day.
- The ministry comes from our own checkout record, never from the message alone.
- Every change writes who, what, old, new. Staff can repair with a reason; no silent change.
- A subscription belongs to one ministry. Giving and sales use other providers, other tables and other keys. A chargeback here never touches a gift.
- Closing a ministry cancels the subscription first.

## 8. Accepted when

- 50 uses at once at the last place never pass the limit; the ledger's sum equals what was done.
- The same message twice, or in the wrong order, gives one grant and one state. A payment whose message never comes is granted by the daily job. An empty or half answer from the provider removes no grant.
- Every number on Settings, onboarding, the price page and in emails equals the catalog.
- A sign-in code arrives with every allowance used up and every optional provider switched off.
- Down, up, ended, failed payment, refund and expired pack each keep all records readable.
- Another ministry, a member and an administrator cannot buy, read an invoice or change a grant.
- In production the fake provider cannot be chosen, and no real provider can be switched on by a setting alone.

## 9. Later: texts, WhatsApp, calls

Recorded, not built. The same ledger with a price list per country and a version per price; the final price shown before activation; number and registration fees passed on; WhatsApp's own fees go straight to the ministry's WhatsApp account; consent and sending hours per country. See PRD section 4b.
