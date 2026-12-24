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
| Amazon SES | $0.10 per 1,000 | Search results only; AWS's page is not reachable from the build environment | **To confirm.** The same results say accounts opened since July 2026 start on a plan at $0.16 per 1,000. Look in the AWS console which one Harvest's account has |
| Composio | $0.0003 per call with our own sign-in app; per-app price on their shared app: $0.002 (mail, calendar, chat), $0.0005 (most), $0.01 (some sales, ads and social apps) | Search results only | **To confirm** on the provider's page before the add-on is sold |

## 1. The founder's table holds

| Plan | Metered | Card fee | Infrastructure (rest) | Month margin | Year price | Year margin |
|---|---|---|---|---|---|---|
| Starter | $3.58 | $1.25 | $0.69 | 70.9% | $205.20 | 70.3% |
| Pro | $7.41 | $2.60 | $2.81 | 73.8% | $529.20 | 72.2% |
| Max | $12.57 | $4.86 | $9.61 | 72.7% | $1,069.20 | 70.6% |

"Metered" is every included allowance fully used, with connections at $1. "Infrastructure" is what is left of the founder's cost estimate; it is an assumption nobody has measured. Support, development, refunds and payout fees are not in it.

## 2. What moves it

| Case | Starter month | Starter year | Pro month | Pro year | Max month | Max year |
|---|---|---|---|---|---|---|
| Founder's model | 70.9% | 70.3% | 73.8% | 72.2% | 72.7% | 70.6% |
| Newer newsletter rate | 69.3% | 68.6% | 72.6% | 70.9% | 72.0% | 69.8% |
| + card from outside the US | 67.8% | 67.1% | 71.1% | 69.4% | 70.5% | 68.3% |
| + 20% sales tax on top | 66.6% | 65.9% | 69.9% | 68.2% | 69.3% | 67.1% |
| Newer rate, half the allowances used | 79.5% | 79.9% | 80.8% | 80.0% | 78.7% | 77.2% |
| Same, outside the US with 20% tax | 76.8% | 77.2% | 78.1% | 77.3% | 76.0% | 74.5% |
| Connections at $3 (all used) | 48.3% | 45.2% | 56.3% | 52.7% | 55.9% | 51.9% |
| Connections at $6 (all used) | 16.7% | 10.1% | 31.8% | 25.5% | 31.6% | 24.9% |

Every row is cumulative over the first four. A ministry that uses everything, pays from Europe and pays by the year ends a few points under 70%. A ministry that uses half is well above it.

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
| 10 | 61.0% | 46.8% | 54.8% | 29.9% |
| 25 | 64.8% | 50.3% | 58.5% | 33.6% |
| 50 | 65.9% | 56.8% | 59.7% | 34.8% |
| 100 | 71.0% | 63.9% | 64.8% | 39.8% |
| 200 | 74.6% | 67.5% | 68.3% | 43.4% |
| 500 | 76.7% | 69.6% | 70.5% | 45.6% |
| 1,000 | 77.4% | 70.4% | 71.2% | 46.3% |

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

1. **X.** One post with a link a day costs about $6 a month, a third of a Starter subscription, and reading results adds to it. X needs its own prepaid allowance or stays off.
2. **Included social messages, automation runs and managed ads.** The model sells more of them but does not say how many are included. The provider's free amounts are for all of Harvest together, not per ministry. The amounts proposed in the PRD add at most $0.40, $1.00 and $2.00 a month for Starter, Pro and Max, about 2 points of margin when fully used.
3. **Three connections for one Google account.** Today's code opens a separate provider account for mail, calendar and files, so one person's Google account is billed three times. This is a fault to fix before Office is switched on, not a price. See the [shared connections spec](../../superpowers/specs/2026-12-24-external-connections-entitlement-design.md).
4. **Switched-off accounts.** An account turned off in Harvest stays connected at the provider and is still billed, but today it no longer counts toward the limit.

## 7. Conclusion

No price and no allowance has to change. Recommended reading of the 70% goal: **70% or more at measured typical use, and never under 65% for a ministry that uses everything**, reached once about 100 ministries pay. The levers, cheapest first: confirm the $0.10 newsletter rate, fix the triple Office connection, keep X on its own allowance, bill recurring add-ons with the plan, ask the provider for a volume agreement, and measure the free plan.
