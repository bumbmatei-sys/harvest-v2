# Roadmap: plans, connections, add-ons and assistant tools

24 December 2026. Order of work, approved by the founder the same day, for the [pricing decision](../decisions/2026-12-24-pricing-and-provider-strategy.md). Everything goes to `ui-rework`; nothing here switches on billing or a real provider. Migration numbers are given at the join. Each step is one pull request with its own tests and two reviews.

## Wave 1: right numbers, no new machinery

| Step | What | Needs | Done when |
|---|---|---|---|
| 1 | **Numbers and names in the catalog.** Pro and Max everywhere, storage 25 and 50 GB, newsletter 10,000 and 11,000, prices by month and by year in one place. The 25 GB upload ceiling for social pictures follows the plan | #926 merged | One test compares every number on Settings, onboarding and the docs' reference with the catalog. Stored ids unchanged. No "Professional" or "Organization" as a plan name left. An existing ministry over a new limit keeps all it has |
| 2 | **Prices on the pricing screens.** Drawing of the plan page and Settings > Plan with month and year, sent to the founder first; then built | 1, founder's yes on the drawing | $19 / $49 / $99 and the yearly prices from the catalog, "Coming soon", no payment form |
| 3 | **One Google or Microsoft account is one connection.** Same provider account for mail, calendar and files; permission added when needed; last use disconnects | The email work it builds on (#913) is in `ui-rework` | Fake provider shows one account for three uses, two for two people; privacy rules unchanged |

The website's pricing page, the shared public copy of the catalog and the choice carried through sign-up have their own order in the [website journey PRD](../prd/website-to-app-pricing-journey.md), section 8. **Parked by the founder on 24 December 2026**: no website work and no website drawings until the founder asks for them.

## Wave 2: count and hold

| Step | What | Needs | Done when |
|---|---|---|---|
| 3b | **Really disconnect.** A disconnect call for social and blog accounts; a person who leaves or is removed is disconnected at the provider, with retries; turning on again checks the limit. A privacy repair, so it does not wait for the pricing work. It brings its own small release table that outlives the membership; step 4 takes that over | Nothing; may go with 3 | Fake provider holds no account of someone who left; a failed try is repeated |
| 4 | **Shared pool of connections.** Register, one lock, one meter for social, Office, blogs and ads | 1, 3, 3b | [Spec](../superpowers/specs/2026-12-24-external-connections-entitlement-design.md) section 7 |
| 5 | **Usage ledger.** Reserve, settle, release; newsletters and AI budget write to it | 1 | [Spec](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md) sections 4 and 8, without billing |
| 6 | **Essential and nonessential mail.** List in code, monthly limit for the second kind | 5 | A sign-in code arrives with every allowance used up |
| 7 | **Social messages, runs, managed ads; ceilings for all of Harvest** and a switch per provider; the ceilings work without the switch for plan limits | 5 | At the limit it stops, says so and charges nothing |
| 8 | **Usage in Settings.** Pool, monthly allowances, when they return, what to do | 4, 5, drawing | Phone and computer, light and dark; an administrator sees who holds a connection, never the address |

## Wave 3: add-ons, still without money

| Step | What | Needs | Done when |
|---|---|---|---|
| 9 | **Add-on catalog and grants,** bought with the fake billing provider in tests only | 4, 5 | Limit = plan + grants for every meter; packs used in the right order |
| 10 | **Add-on screens:** choose, see price and next invoice, end; "the next plan is the better deal" | 8, 9, drawing | "Coming soon" in the app; full flow in tests |
| 11 | **Smaller plan, ended add-on, failed payment:** choose what to keep, grace time | 4, 9 | Records stay readable; nothing disconnected on the day itself |

## Wave 4: assistant tools

| Step | What | Needs | Done when |
|---|---|---|---|
| 12 | **AI ceilings per plan** in the ledger | 5 | Two runs at once cannot pass it |
| 13 | **Tool layer with the fake provider,** allowed list, approvals, audit | 12, and the unfinished part of AI-3b: the approval card, the proof that a person approved, and the signing key | [PRD](../prd/assistant-external-tools.md) section 6 |
| 14 | **Connected tools screens** and cards in the conversation | 13, drawing | No dead end on phone or computer |

## Wave 5: before real use

| Step | What | Needs |
|---|---|---|
| 15 | **Provider interface version 2** for social, Office, blogs and ads. Version 1 gets no security fixes after 7 March 2027 | Best before step 16; can start after wave 2 |
| 16 | **Office without polling:** webhooks, one shared request budget | 3, 15 |
| 16b | **Limits on in production.** Today the code keeps plan limits off there, and what happens to running outreach at a limit is still an open question for the founder | 4, 5, 11, founder's answer |
| 17 | **Pilot with real accounts and measured cost,** daily comparison with the provider's bill | 3b, 7, 15, 16, 16b, founder's yes for each provider |
| 18 | **Real subscription billing** in the provider's test mode, then live | 9, 11, the closing of a ministry (it cancels the subscription), company opened, legal texts, founder's yes for each step |

Texts, WhatsApp and calls come after this and need their own decision.

## Who can work at the same time

Steps 1 and 3 touch different files. 4 and 5 both change the plan counter, so 5 joins after 4. 6, 7 and 8 may run together after 5. Wave 4 is apart from wave 3 except for the ledger. With three builders on new work: one takes 1, 2, 8, 10; one takes 3, 3b, 4, 11, 16; one takes 5, 6, 7, 9, 12. None of this waits for or blocks the redesign, except step 1, which comes after #926.
