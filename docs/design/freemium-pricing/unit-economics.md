# Unit economics of the ministry plans

24 December 2026. The tables come from [`unit-economics.run.ts`](unit-economics.run.ts), which reads [`pricing-reference.ts`](pricing-reference.ts). Change a rate there and run it again; never edit a number here by hand. This is arithmetic on list prices, not measured cost, a forecast or a guarantee.

## What was checked

| Provider | Rate used | Where it was read | Standing |
|---|---|---|---|
| Zernio, connections | First 2 free for all of Harvest, then $6 each up to 10, $3 each up to 100, $1 each above | Provider documentation, "Daily proration and the ladder" | Confirmed |
| Zernio, outbound messages and sent mail | 10,000 a month free for all of Harvest, then $1 per 10,000 | Provider documentation, "Pricing" | Confirmed |
| Zernio, automation runs | 2,000 a month free for all of Harvest, then $2 per 1,000 | Same | Confirmed |
| Zernio, managed ads | 500 free for all of Harvest, then $0.01 each a month | Same | Confirmed |
| Zernio, X | X's own price per call: $0.015 a post, **$0.20 a post with a link**, $0.005 per post read, $0.015 per message sent | Provider documentation, "X API usage" | Confirmed, **not in the founder's model** |
| Cloudflare R2 | $0.0185 per GB-month from 1 January 2027 (15 March 2027 for an existing subscription), $0.015 until then; operations extra | Cloudflare documentation | Confirmed |
| Cloudflare Email Service | 3,000 a month free per account, then $0.35 per 1,000 | Cloudflare documentation | Confirmed |
| Dodo Payments | 4% + $0.40, +0.5% on subscriptions and add-ons, +1.5% for cards from outside the US; **charged on the total including tax**; payouts cost extra | Dodo documentation and price page | Confirmed |
| Amazon SES | $0.16 per 1,000 for our account; the older rate is $0.10 | Founder, from the account's billing page, 24 December 2026 | Confirmed. The table below shows both: the first columns use $0.10, the row "newer newsletter rate" is ours |
| Composio | $0.0003 per call with our own sign-in app; per-app price on their shared app: $0.002 (mail, calendar, chat), $0.0005 (most), $0.01 (some sales, ads and social apps) | Search results only | **To confirm** on the provider's page before the add-on is sold |

## 1. The founder's table holds

| Plan | Metered | Card fee | Infrastructure (rest) | Month margin | Year price | Year margin |
|---|---|---|---|---|---|---|
| Starter | $3.58 | $1.25 | $0.69 | 70.9% | $204 | 70.2% |
| Pro | $7.41 | $2.60 | $2.81 | 73.8% | $528 | 72.2% |
| Max | $12.57 | $4.86 | $9.61 | 72.7% | $1,068 | 70.5% |

"Metered" is every included allowance fully used, with connections at $1. "Infrastructure" is what is left of the founder's cost estimate; it is an assumption nobody has measured. Support, development, refunds and payout fees are not in it.

## 2. What moves it

| Case | Starter month | Starter year | Pro month | Pro year | Max month | Max year |
|---|---|---|---|---|---|---|
| Founder's model | 70.9% | 70.2% | 73.8% | 72.2% | 72.7% | 70.5% |
| + included social messages, runs and ads | 68.8% | 67.8% | 71.8% | 69.9% | 70.7% | 68.3% |
| + card from outside the US | 67.3% | 66.3% | 70.3% | 68.4% | 69.2% | 66.8% |
| + 20% sales tax on top | 66.1% | 65.1% | 69.1% | 67.2% | 68.0% | 65.6% |
| + newer newsletter rate (worst case) | 64.5% | 63.3% | 67.9% | 65.8% | 67.3% | 64.8% |
| Half the allowances used, newer rate | 78.5% | 78.6% | 79.7% | 78.8% | 77.7% | 76.1% |
| Same, outside the US with 20% tax | 75.8% | 75.9% | 77.0% | 76.1% | 75.0% | 73.4% |
| Connections at $3 (all used, newer rate) | 46.2% | 42.5% | 54.2% | 50.4% | 53.8% | 49.6% |
| Connections at $6 (all used, newer rate) | 14.6% | 7.2% | 29.7% | 23.1% | 29.6% | 22.6% |

The first five rows add up. The founder's estimate did not hold the included social messages, automation runs and managed ads approved on 24 December; at full use they cost $0.40, $1.00 and $2.00 a month, about 2 points.

**The floor of 65% is just missed in the worst case.** A ministry that uses everything, pays from Europe with 20% tax, while newsletters cost $0.16 per 1,000: Starter 64.5% by the month and 63.3% by the year, Max 64.8% by the year. At $0.10 per 1,000 every plan stays above 65% (lowest: Starter by the year, 65.1%). A ministry that uses half is far above it.

## 3. The early-stage price has a ceiling

| Connections in all of Harvest | Provider bill | Each | Above $1 each |
|---|---|---|---|
| 10 | $48.00 | $4.80 | $38.00 |
| 50 | $168.00 | $3.36 | $118.00 |
| 100 | $318.00 | $3.18 | $218.00 |
| 200 | $418.00 | $2.09 | $218.00 |
| 500 | $718.00 | $1.44 | $218.00 |
| 1,000 | $1,218.00 | $1.22 | $218.00 |
| 5,000 | $5,218.00 | $1.04 | $218.00 |

Being small never costs more than **$218 a month in total**, however many ministries join. The rows "at $3" and "at $6" above are therefore not a loss that grows with success; they fade by themselves.

## 4. The whole business

Mix of paying ministries: 70% Starter, 25% Pro, 5% Max. Monthly billing, US cards, newer newsletter rate, the provider's real bill for connections.

| Paying ministries | 60% used | Everything used | 60% used, 19 free each at $0.10 | 60% used, 19 free each at $0.50 |
|---|---|---|---|---|
| 10 | 59.8% | 44.7% | 53.5% | 28.6% |
| 25 | 63.5% | 48.3% | 57.3% | 32.4% |
| 50 | 64.7% | 54.7% | 58.5% | 33.5% |
| 100 | 69.7% | 61.9% | 63.5% | 38.6% |
| 200 | 73.3% | 65.4% | 67.1% | 42.2% |
| 500 | 75.5% | 67.6% | 69.2% | 44.3% |
| 1,000 | 76.2% | 68.3% | 69.9% | 45.0% |

"19 free each" is one ministry in twenty paying. **What a free ministry really costs matters more than any allowance**: at $0.50 a month the 70% target is out of reach at any size. Free includes no connection, newsletter, notification email or AI, so its cost is the database and hosting. That must be measured in the pilot.

## 5. Add-ons

| Add-on | Price | Direct cost | Direct margin | On the plan's invoice | Bought on its own |
|---|---|---|---|---|---|
| 25 GB storage | $2.00 | $0.46 | 76.9% | 72.4% | 52.4% |
| 50 GB storage | $4.00 | $0.93 | 76.9% | 72.4% | 62.4% |
| 100 GB storage | $8.00 | $1.85 | 76.9% | 72.4% | 67.4% |
| External connection at $1 | $8.00 | $1.00 | 87.5% | 83.0% | 78.0% |
| External connection at $3 | $8.00 | $3.00 | 62.5% | 58.0% | 53.0% |
| External connection at $6 | $8.00 | $6.00 | 25.0% | 20.5% | 15.5% |
| 100 managed ads | $4.00 | $1.00 | 75.0% | 70.5% | 60.5% |
| 10,000 newsletter emails | $4.00 | $1.00 | 75.0% | 70.5% | 60.5% |
| 10,000 newsletter emails, newer rate | $4.00 | $1.60 | 60.0% | 55.5% | 45.5% |
| 25,000 newsletter emails | $10.00 | $2.50 | 75.0% | 70.5% | 66.5% |
| 50,000 newsletter emails | $20.00 | $5.00 | 75.0% | 70.5% | 68.5% |
| 1,000 assistant tool calls at $0.002 | $8.00 | $2.00 | 75.0% | 70.5% | 65.5% |
| 1,000 assistant tool calls, own sign-in app | $8.00 | $0.30 | 96.3% | 91.8% | 86.8% |
| 1,000 assistant tool calls in an expensive app | $8.00 | $10.00 | -25.0% | -29.5% | -34.5% |
| 5,000 notification emails | $7.00 | $1.75 | 75.0% | 70.5% | 64.8% |
| 10,000 social messages | $4.00 | $1.00 | 75.0% | 70.5% | 60.5% |
| 1,000 automation runs | $8.00 | $2.00 | 75.0% | 70.5% | 65.5% |
| AI credits | $5.00 | $1.25 | 75.0% | 70.5% | 62.5% |

- The fixed $0.40 per payment is what hurts a small add-on. A $2 add-on belongs on the plan's invoice, never in a payment of its own. A pack is a payment of its own, so $4 is the lowest sensible pack.
- An expensive assistant app loses money at a flat price per call. Calls are counted by weight: see the [assistant tools PRD](../../prd/assistant-external-tools.md).

## 6. Costs the founder's model leaves out

1. **X.** One post with a link a day costs about $6 a month, a third of a Starter subscription, and reading results adds to it. Decided: X stays off at launch.
2. **Included social messages, automation runs and managed ads.** Not in the founder's table, but in tables 2 and 4 here, at list price. The provider's free amounts are for all of Harvest together, not per ministry.
3. **Three connections for one Google account.** Today's code opens a separate provider account for mail, calendar and files, so one person's Google account is billed three times. This is a fault to fix before Office is switched on, not a price. See the [shared connections spec](../../superpowers/specs/2026-12-24-external-connections-entitlement-design.md).
4. **Switched-off accounts.** An account turned off in Harvest stays connected at the provider and is still billed, but today it no longer counts toward the limit.

## 7. Conclusion

The founder's goal: **70% or more at measured normal use, and never under 65%.**

- Normal use: every plan is far above 70% once Harvest has a few hundred connections. As a whole, Harvest passes 70% between 100 and 200 paying ministries at 60% use, before the cost of free ministries.
- Floor: holds if newsletters cost $0.10 per 1,000. At $0.16 the worst case is 0.2 to 1.7 points under it for Starter (by the month and by the year) and Max (by the year).
- While Harvest is small, connections push every plan lower (the last two rows of table 2). The founder accepted no price change for that; the extra is capped at $218 a month in total.

So no price or allowance changes. The founder looked up the newsletter rate of our own account on 24 December 2026: $0.16 per 1,000. The founder accepted up to 1.7 points under the floor in this rare case; prices and included amounts stay. Look at it again with the pilot's real numbers.

The levers, cheapest first: confirm the $0.10 rate, fix the triple Office connection, keep X off, bill recurring add-ons with the plan, ask the provider for a volume agreement, and measure the free plan.
