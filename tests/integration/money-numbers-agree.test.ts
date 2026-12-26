import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getCampaignBudget } from "../../src/server/campaign-budget";
import { getMoneyTransactions } from "../../src/server/campaign-money";
import { getCampaignOverview } from "../../src/server/campaign-overview";
import { changeCampaignReport } from "../../src/server/campaign-report";
import { createCampaign, listCampaignNames } from "../../src/server/campaigns";
import { createCommunity } from "../../src/server/communities";
import { createContact } from "../../src/server/contacts";
import { campaignSummary, workspaceHome } from "../../src/server/dashboard-data";
import { givingNames } from "../../src/server/giving-page-data";
import { correctGeneralGift, correctGift, createFundraising, getFundraising, listFundraising, recordGeneralGift, recordGift, recordPledge, updateFundraising, updatePledge } from "../../src/server/fundraising";
import { publicGivePage, saveGivePage } from "../../src/server/give-page";
import { exportDonorYear, exportGifts } from "../../src/server/giving-export";
import { donorGivingHistory, listGifts } from "../../src/server/giving-history";
import { giftTotals, listGivers } from "../../src/server/giving-people";
import { yearlyGivingStatement } from "../../src/server/giving-receipts";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { changeMinistryExpense, createMinistryExpense, exportMinistryLedger, listMinistryLedger } from "../../src/server/ministry-ledger";
import { parseCsv } from "../../src/lib/csv";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// One made-up ministry, "today" fixed at 26 December 2026: gifts in USD and EUR, two refunds (one of them of a 2025 gift), one corrected amount and a
// voided expense. Every place that adds up giving must say the same (src/server/giving-day.ts).
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const now = new Date("2026-12-26T12:00:00Z");
const ids = {} as Record<"ana" | "ben" | "cara" | "dan" | "eva" | "a" | "b" | "fa" | "fb" | "wrong", string>;
const k = () => randomUUID();

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "money-agree", "example.invalid");
  const { db } = f, o = p.owner, t = p.tenant;
  for (const name of ["ana", "ben", "cara", "dan", "eva"] as const) ids[name] = (await createContact(db, o, t, { name: name[0].toUpperCase() + name.slice(1) })).id;
  ids.a = (await createCampaign(db, o, t, { name: "Project A", type: "conference" }, k())).id;
  ids.b = (await createCampaign(db, o, t, { name: "Project B", type: "conference" }, k())).id;
  ids.fa = (await createFundraising(db, o, t, { title: "Fund A", goalCents: "100000", currency: "USD", campaignId: ids.a }, k())).id;
  ids.fb = (await createFundraising(db, o, t, { title: "Fund B", goalCents: "50000", currency: "EUR", campaignId: ids.b }, k())).id;
  await saveGivePage(db, o, t, ids.fa, { slug: "fund-a-page", description: "x", showAmount: true });
  for (const id of [ids.fa, ids.fb]) await updateFundraising(db, o, t, id, { version: (await getFundraising(db, o, t, id)).version, action: "open" });
  const general = (amountCents: string, giftDate: string, more: object = {}) => recordGeneralGift(db, o, t, { amountCents, currency: "USD", confirmed: true, giftDate, ...more }, k());
  const given = (fund: string, amountCents: string, giftDate: string, more: object = {}) => recordGift(db, o, t, fund, { amountCents, confirmed: true, giftDate, ...more }, k());
  const pledge = async (amountCents: string, contactId: string, action?: "accept" | "cancel") => {
    const row = await recordPledge(db, o, t, ids.fa, { amountCents, contactId }, k()) as { id: string };
    if (action) await updatePledge(db, o, t, ids.fa, row.id, { version: 1, action });
    return row.id;
  };
  const accepted = await pledge("8000", ids.ana, "accept");
  await pledge("6000", ids.ben);
  await pledge("50000", ids.dan, "cancel");
  await general("10000", "2026-12-01", { contactId: ids.ana, campaignId: ids.a });
  await given(ids.fa, "5000", "2026-11-10", { pledgeId: accepted });
  for (const c of [ids.ana, ids.ben, ids.cara, ids.dan, ids.eva]) await given(ids.fa, "2000", "2026-11-12", { contactId: c });
  const old = await general("20000", "2025-12-15", { contactId: ids.ben });
  await correctGeneralGift(db, o, t, old.id, { reason: "refunded", confirmed: true }, k());
  const wrong = await general("7000", "2026-11-05", { contactId: ids.ben });
  ids.wrong = wrong.id;
  await correctGeneralGift(db, o, t, wrong.id, { reason: "wrong_amount", replacementCents: "9000", replacementDate: "2026-11-05", confirmed: true }, k());
  const back = await given(ids.fa, "4000", "2026-10-02", { contactId: ids.cara }) as { id: string };
  await correctGift(db, o, t, ids.fa, back.id, { reason: "refunded", confirmed: true }, k());
  await given(ids.fb, "3000", "2026-06-01", { contactId: ids.ana });
  await general("1000", "2026-12-02", { currency: "EUR", campaignId: ids.a });
  await general("500", "2026-12-03");
  const spent = (amountCents: string, currency: string) => createMinistryExpense(db, o, t, { amountCents, currency, date: "2026-12-04", category: "venue", campaignId: ids.a }, k());
  await spent("2500", "USD");
  await spent("800", "EUR");
  const voided = await spent("1500", "USD");
  await changeMinistryExpense(db, o, t, voided.id, { action: "void", version: voided.version });
}, 180_000);
afterAll(async () => { vi.useRealTimers(); await f?.close(); });

const amounts = (rows: { currency: string; cents?: string; amountCents?: string }[]) => Object.fromEntries(rows.map((row) => [row.currency, row.cents ?? row.amountCents]));
const csv = (body: string) => {
  const parsed = parseCsv(body);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.rows.map((row) => Object.fromEntries(parsed.headers.map((key, i) => [key, row[i]])));
};
const yearRange = (year: number) => ({ from: `${year}-01-01`, to: `${year}-12-31` });

it("says the same all-time, yearly and monthly figures on Home, Gifts, Givers and Finance", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  const overview = await ministryHomeOverview(db, o, t, now);
  expect(overview.giving).toMatchObject({ currency: "USD", totalCents: "34500", gifts: 9 });
  const ledger = async (filter: object = {}) => Object.fromEntries((await listMinistryLedger(db, o, t, filter)).totals.map((row) => [row.currency, row.incomeCents]));
  expect(await ledger()).toEqual({ EUR: "4000", USD: "34500" });
  expect(await ledger(yearRange(2025))).toEqual({ USD: "20000" });
  expect(await ledger(yearRange(2026))).toEqual({ EUR: "4000", USD: "14500" });
  // A correction counts on its gift's day, a refund on the day it was made: $105 came in during December and $240 went back.
  expect(await ledger({ from: "2026-11-01", to: "2026-11-30" })).toEqual({ USD: "24000" });
  expect(await ledger({ from: "2026-12-01", to: "2026-12-31" })).toEqual({ EUR: "1000", USD: "-13500" });
  const totals = await giftTotals(db, o, t);
  expect(amounts(totals.thisMonth)).toEqual({ EUR: "1000", USD: "-13500" });
  expect(amounts(totals.thisYear)).toEqual({ EUR: "4000", USD: "14500" });
  const months = (await workspaceHome(db, o, t, now, ["giving"])).giving!;
  expect(Object.fromEntries(months.map((row) => [row.currency, row.raised.map((point) => point.value)]))).toEqual({ EUR: ["0", "1000"], USD: ["24000", "-13500"] });
  const givers = (await listGivers(db, o, t)).givers;
  expect(givers.filter((row) => row.name === "Ben")).toMatchObject([{ currency: "USD", cents: "-9000", gifts: 2 }]);
  expect(givers.filter((row) => row.name === "Cara")).toMatchObject([{ currency: "USD", cents: "2000", gifts: 1 }]);
  const exported = csv(await exportGifts(db, o, t, {}));
  expect(exported.filter((row) => row.State === "Gift correction").map((row) => [row.Date, row.Amount]).sort()).toEqual([["2026-11-05", "-70.00"], ["2026-12-26", "-200.00"], ["2026-12-26", "-40.00"]]);
  const listed = (await listGifts(db, o, t, {})).entries;
  expect(listed.find((row) => row.kind === "reversal" && row.correctionOf === ids.wrong)?.date).toBe("2026-11-05");
  const file = csv(await exportMinistryLedger(db, o, t, yearRange(2026)));
  expect(file.length).toBeGreaterThan(0);
});

it("never shows a negative yearly total: a refund of an earlier year's gift has its own line, and the earlier year keeps its amount", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  const ben = await yearlyGivingStatement(db, o, t, ids.ben, 2026);
  expect(ben.statements).toMatchObject([{ currency: "USD", amountCents: "11000", giftCount: 2, refunds: [{ amountCents: "20000", giftDate: "2025-12-15", refundedOn: "2026-12-26" }], refundedLater: [] }]);
  const before = await yearlyGivingStatement(db, o, t, ids.ben, 2025);
  expect(before.statements).toMatchObject([{ amountCents: "20000", giftCount: 1, refunds: [], refundedLater: [{ amountCents: "20000", giftDate: "2025-12-15", refundedOn: "2026-12-26" }] }]);
  const cara = await yearlyGivingStatement(db, o, t, ids.cara, 2026);
  expect(cara.statements).toMatchObject([{ amountCents: "2000", giftCount: 1, refunds: [] }]);
  const history = await donorGivingHistory(db, o, t, ids.ben);
  expect(amounts(history.totals)).toEqual({ USD: "11000" });
  expect(history.activeCount).toBe(2);
  const year = csv(await exportDonorYear(db, o, t, { year: "2026" }));
  const row = (name: string) => year.find((line) => line.Donor === name)!;
  expect(row("Ben")).toMatchObject({ Gifts: "2", "Total USD": "110.00", "Refunded USD": "200.00", Refunds: "Refunded: USD 200.00 (gift from December 15, 2025)" });
  expect(row("Cara")).toMatchObject({ Gifts: "1", "Total USD": "20.00", "Refunded USD": "", Refunds: "" });
  // The year file's totals, less the refunds of earlier years, are Finance's year.
  const sum = (column: string) => year.reduce((total, line) => total + Math.round(Number(line[column] || 0) * 100), 0);
  expect(sum("Total USD") - sum("Refunded USD")).toBe(14500);
  expect(sum("Total EUR")).toBe(4000);
  expect(csv(await exportDonorYear(db, o, t, { year: "2025" }))).toMatchObject([{ Donor: "Ben", Gifts: "1", "Total USD": "200.00", Refunds: "Refunded later: USD 200.00 on December 26, 2026 (gift from December 15, 2025)" }]);
});

it("counts a project the same on Budget, the report, the overview and its money list, with other currencies on their own lines", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  const budget = await getCampaignBudget(db, o, t, ids.a);
  expect(budget).toMatchObject({ currency: "USD", raisedCents: "25000", otherCurrencies: [{ currency: "EUR", raisedCents: "1000", spentCents: "800" }], totals: { spentCents: "2500" } });
  expect((await getCampaignOverview(db, o, t, ids.a)).funding).toMatchObject({ currency: "USD", raisedCents: "25000" });
  expect((await campaignSummary(db, o, t, ids.a, now)).funding?.raised?.[0].value).toBe("25000");
  const money = await getMoneyTransactions(db, o, t, ids.a);
  // The list holds every currency; each adds up to its own figure and never to another's.
  const listed = (currency: string) => money.transactions.filter((row) => row.kind !== "expense" && row.currency === currency).reduce((total, row) => total + Number(row.amountCents), 0);
  expect([listed("USD"), listed("EUR")]).toEqual([25000, 1000]);
  const report = await changeCampaignReport(db, o, t, ids.a, { action: "start" });
  expect(report.open?.raised).toEqual([{ currency: "EUR", raisedCents: "1000" }, { currency: "USD", raisedCents: "25000" }]);
  expect(report.open?.figures.budget).toMatchObject({ currency: "USD", spentCents: "2500" });
  expect(report.open?.figures.otherSpent).toEqual([{ currency: "EUR", spentCents: "800" }]);
  // Project B raises in euros while its budget is in dollars.
  expect(await getCampaignBudget(db, o, t, ids.b)).toMatchObject({ raisedCents: "0", otherCurrencies: [{ currency: "EUR", raisedCents: "3000", spentCents: "0" }] });
  // The fundraiser itself and its public page count the fundraiser's own gifts.
  expect((await listFundraising(db, o, t)).find((row) => row.id === ids.fa)?.totals).toMatchObject({ raisedCents: "15000", giftCount: 6 });
  expect((await publicGivePage(db, "fund-a-page"))?.amount).toMatchObject({ raisedCents: "15000" });
  expect((await listCampaignNames(db, o, t)).map((row) => row.name).sort()).toEqual(["Project A", "Project B"]);
});

it("leaves an archived community off Home", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  await createCommunity(db, o, t, { name: "Kept", slug: "kept-community" });
  const gone = await createCommunity(db, o, t, { name: "Put away", slug: "put-away" });
  await f.admin.query("update public.communities set archived_at = now() where id = $1", [gone.id]);
  expect((await ministryHomeOverview(db, o, t, now)).communities?.map((row) => row.name)).toEqual(["Kept"]);
});

it("keeps a corrected gift of last year in last year, once", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  const gift = await recordGeneralGift(db, o, t, { amountCents: "10000", currency: "USD", confirmed: true, giftDate: "2025-05-01", contactId: ids.eva }, k());
  await correctGeneralGift(db, o, t, gift.id, { reason: "wrong_amount", replacementCents: "15000", replacementDate: "2025-05-01", confirmed: true }, k());
  expect((await yearlyGivingStatement(db, o, t, ids.eva, 2025)).statements).toMatchObject([{ amountCents: "15000", giftCount: 1, refunds: [], refundedLater: [] }]);
  expect((await yearlyGivingStatement(db, o, t, ids.eva, 2026)).statements).toMatchObject([{ amountCents: "2000", giftCount: 1 }]);
});

it("names every project a gift can point to, however old it is", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  for (let n = 0; n < 25; n++) await createCampaign(db, o, t, { name: `Later project ${n}`, type: "conference" }, k());
  const names = await givingNames(db, o, t, "owner");
  expect(names.campaigns[ids.a]).toBe("Project A");
  expect(names.campaignList).toHaveLength(27);
});

it("keeps a giver whose only move this year is a refund, and says so the same everywhere", async () => {
  const { db } = f, o = p.owner, t = p.tenant;
  const fay = (await createContact(db, o, t, { name: "Fay" })).id;
  const gift = await recordGeneralGift(db, o, t, { amountCents: "700", currency: "USD", confirmed: true, giftDate: "2025-03-01", contactId: fay }, k());
  await correctGeneralGift(db, o, t, gift.id, { reason: "refunded", confirmed: true }, k());
  expect((await listGivers(db, o, t)).givers.filter((row) => row.name === "Fay")).toMatchObject([{ cents: "-700", gifts: 0, lastOn: "2025-03-01", firstOn: "2025-03-01" }]);
  const refund = (await listMinistryLedger(db, o, t, { type: "income" })).entries.find((row) => row.kind === "reversal" && row.correctionOf === gift.id);
  expect(refund).toMatchObject({ reason: "refunded", donorName: "Fay" });
});

it("gives Home the other currencies on their own", async () => {
  expect((await ministryHomeOverview(f.db, p.owner, p.tenant, now)).giving).toMatchObject({ currency: "USD", others: [{ currency: "EUR", totalCents: "4000" }] });
});
