// Prints the tables of unit-economics.md. Arithmetic only: no network, database or billing. npx tsx docs/design/freemium-pricing/unit-economics.run.ts
import { addOns, annualPriceCents, cardFeeUsd, connectionBillUsd, infrastructureUsd, margin, meteredCostUsd, paidPlanIds, plans, rates, type Scenario, wholeBusiness } from "./pricing-reference";

const usd = (value: number) => `$${value.toFixed(2)}`, pct = (value: number) => `${value.toFixed(1)}%`;
const table = (title: string, head: string[], rows: string[][]) => console.log(`\n${title}\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((row) => `| ${row.join(" | ")} |`).join("\n")}`);

table("1", ["Plan", "Metered", "Card fee", "Infrastructure (rest)", "Month margin", "Year price", "Year margin"], paidPlanIds.map((plan) => [plans[plan].label, usd(meteredCostUsd(plan)),
  usd(cardFeeUsd(plans[plan].monthlyCents / 100)), usd(infrastructureUsd(plan)), pct(margin(plan).percent), usd(annualPriceCents(plan) / 100), pct(margin(plan, { annual: true }).percent)]));
const ses = rates.newsletterPer1k.newAccountDefault;
const x: Scenario = { extras: true }, abroad: Scenario = { international: true, taxRate: 0.2 };
const scenarios: [string, Scenario][] = [["Founder's model", {}], ["+ included social messages, runs and ads", x], ["+ card from outside the US", { ...x, international: true }],
  ["+ 20% sales tax on top", { ...x, ...abroad }], ["+ newer newsletter rate (worst case)", { ...x, ...abroad, newsletterPer1k: ses }],
  ["Half the allowances used, newer rate", { ...x, newsletterPer1k: ses, use: 0.5 }], ["Same, outside the US with 20% tax", { ...x, ...abroad, newsletterPer1k: ses, use: 0.5 }],
  ["Connections at $3 (all used, newer rate)", { ...x, newsletterPer1k: ses, connectionUsd: 3 }], ["Connections at $6 (all used, newer rate)", { ...x, newsletterPer1k: ses, connectionUsd: 6 }]];
table("2", ["Case", ...paidPlanIds.flatMap((plan) => [`${plans[plan].label} month`, `${plans[plan].label} year`])],
  scenarios.map(([name, s]) => [name, ...paidPlanIds.flatMap((plan) => [pct(margin(plan, s).percent), pct(margin(plan, { ...s, annual: true }).percent)])]));
table("3", ["Connections in all of Harvest", "Provider bill", "Each", "Above $1 each"], [10, 50, 100, 200, 500, 1_000, 5_000].map((n) => [n.toLocaleString("en-US"), usd(connectionBillUsd(n)), usd(connectionBillUsd(n) / n), usd(connectionBillUsd(n) - n)]));
table("4", ["Paying ministries", "60% used", "Everything used", "60% used, 19 free each at $0.10", "60% used, 19 free each at $0.50"], [10, 25, 50, 100, 200, 500, 1_000].map((paying) => [paying.toLocaleString("en-US"),
  pct(wholeBusiness({ paying, use: 0.6 }).percent), pct(wholeBusiness({ paying, use: 1 }).percent), pct(wholeBusiness({ paying, use: 0.6, freePerPaying: 19, freeCostUsd: 0.1 }).percent),
  pct(wholeBusiness({ paying, use: 0.6, freePerPaying: 19, freeCostUsd: 0.5 }).percent)]));
const line = (name: string, cents: number, cost: number) => { const price = cents / 100, fee = price * (rates.card.percent + rates.card.subscription);
  return [name, usd(price), usd(cost), pct((price - cost) / price * 100), pct((price - cost - fee) / price * 100), pct((price - cost - fee - rates.card.fixed) / price * 100)]; };
table("5", ["Add-on", "Price", "Direct cost", "Direct margin", "On the plan's invoice", "Bought on its own"], [
  ...Object.entries(addOns).flatMap(([name, item]) => item.directCostUsd === null ? [] : [line(name, item.cents, item.directCostUsd)]),
  line("newsletter10k at the newer rate", 400, 1.6), line("externalConnection at $3", 800, 3), line("externalConnection at $6", 800, 6),
  line("assistantToolCalls1k at $0.0003 (own sign-in app)", 800, 0.3), line("assistantToolCalls1k at $0.01 (expensive app)", 800, 10)]);
