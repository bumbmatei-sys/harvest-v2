import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createFundraising, recordGift, recordGeneralGift, correctGeneralGift } from "../../src/server/fundraising";
import { createBudgetLine, createExpense, deleteExpense, getCampaignBudget } from "../../src/server/campaign-budget";
import { getMoneyTransactions, saveBudgetPlan } from "../../src/server/campaign-money";
import { createDraft } from "../../src/server/campaign-wizard";
import { testDatabase } from "../database";

// Finance and Project budget screen (founder mockup docs/design/money/money-reference.html): the project's transactions and the all-or-nothing plan save.
// Synthetic data only. Runs under a restricted migration owner so the policies apply as in production.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, other: string, project: string, archived: string;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("NODE_ENV", "test");
  await f.db.insert(users).values(["m-owner", "m-admin", "m-member", "m-viewer", "m-other"].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "m-owner", "Money A")).tenantId;
  other = (await createWorkspace(f.db, "m-other", "Money B")).tenantId;
  for (const [user, role] of [["m-admin", "admin"], ["m-member", "member"], ["m-viewer", "viewer"]] as const) await putMember(f.db, "m-owner", tenant, `${user}@example.test`, role);
  project = (await createCampaign(f.db, "m-owner", tenant, { name: "Outreach", type: "conference" }, randomUUID())).id;
  archived = (await createCampaign(f.db, "m-owner", tenant, { name: "Old", type: "local_outreach" }, randomUUID())).id;
});
afterAll(async () => { await f?.close(); });

describe("a new project's currency", () => {
  it("is the one the ministry's giving is mostly in, and dollars before anything was given", async () => {
    const made = async (key: string) => (await createDraft(f.db, "m-other", other, { type: "conference" }, key)).draft.budget.currency;
    expect(await made("currency-none")).toBe("USD");
    await recordGeneralGift(f.db, "m-other", other, { amountCents: "500", currency: "EUR", giftDate: "2027-03-02", supporterName: "Synthetic friend", methodLabel: "Cash", confirmed: true }, randomUUID());
    expect(await made("currency-euro")).toBe("EUR");
  });
});

describe("transactions", () => {
  it("lists gifts, a correction and expenses (voided flagged) that add up to the budget read exactly", async () => {
    const fundraiser = await createFundraising(f.db, "m-owner", tenant, { title: "Outreach fund", campaignId: project, goalCents: "100000", currency: "USD" }, randomUUID());
    await recordGift(f.db, "m-admin", tenant, fundraiser.id, { amountCents: "25000", giftDate: "2027-03-01", supporterName: "Grace Church", methodLabel: "Bank transfer", confirmed: true }, randomUUID());
    const direct = await recordGeneralGift(f.db, "m-owner", tenant, { campaignId: project, amountCents: "500", currency: "USD", giftDate: "2027-03-02", supporterName: "Anonymous friend", methodLabel: "Cash", confirmed: true }, randomUUID());
    await correctGeneralGift(f.db, "m-admin", tenant, direct.id, { reason: "wrong_amount", replacementCents: "300", replacementDate: "2027-03-03", confirmed: true }, randomUUID());
    const kept = await createExpense(f.db, "m-owner", tenant, project, { spentOn: "2027-03-04", amountCents: "12500", category: "travel_transport", description: "Flight deposit", payee: "Air", reference: "INV-1" });
    const gone = await createExpense(f.db, "m-admin", tenant, project, { spentOn: "2027-03-05", amountCents: "999", category: "venue", description: "Hall" });
    const before = await getCampaignBudget(f.db, "m-owner", tenant, project);
    await deleteExpense(f.db, "m-owner", tenant, project, gone.id, { version: before.expenses!.find((row) => row.id === gone.id)!.version });

    const { currency, transactions } = await getMoneyTransactions(f.db, "m-admin", tenant, project);
    const budget = await getCampaignBudget(f.db, "m-owner", tenant, project);
    expect(currency).toBe("USD");
    const live = transactions.filter((row) => !row.voidedAt);
    const sum = (rows: typeof live) => rows.reduce((total, row) => total + BigInt(row.amountCents), 0n);
    // Same ledger, same figures: raised = gifts and signed corrections; spent = unvoided expenses.
    expect(sum(live.filter((row) => row.kind !== "expense")).toString()).toBe(budget.raisedCents);
    expect((-sum(live.filter((row) => row.kind === "expense"))).toString()).toBe(budget.totals.spentCents);
    expect(transactions.find((row) => row.id === gone.id)).toMatchObject({ kind: "expense", voidedAt: expect.any(String), amountCents: "-999" });
    expect(transactions.find((row) => row.id === kept.id)).toMatchObject({ name: "Flight deposit", detail: "travel_transport", amountCents: "-12500", reference: "INV-1", payee: "Air", version: 1 });
    expect(transactions.filter((row) => row.kind === "gift").map((row) => [row.name, row.detail]).sort()).toEqual(expect.arrayContaining([["Grace Church", "Bank transfer"]]));
    expect(transactions.some((row) => row.kind === "reversal" && BigInt(row.amountCents) < 0n)).toBe(true);
  });

  it("is for owners and admins only, and for this ministry only", async () => {
    expect(await status(getMoneyTransactions(f.db, "m-owner", tenant, project))).toBe(200);
    expect(await status(getMoneyTransactions(f.db, "m-admin", tenant, project))).toBe(200);
    for (const user of ["m-member", "m-viewer"]) expect(await status(getMoneyTransactions(f.db, user, tenant, project))).toBe(403);
    expect(await status(getMoneyTransactions(f.db, "m-other", tenant, project))).toBeGreaterThanOrEqual(403);
    expect(await status(getMoneyTransactions(f.db, "m-owner", other, project))).toBeGreaterThanOrEqual(403);
  });
});

describe("plan save", () => {
  it("creates, changes and removes lines in one transaction, and a stale version rolls everything back", async () => {
    await saveBudgetPlan(f.db, "m-owner", tenant, project, { set: [{ category: "venue", plannedCents: "10000", version: null }, { category: "other", plannedCents: "0", version: null }], remove: [] });
    let view = await getCampaignBudget(f.db, "m-owner", tenant, project);
    const venue = view.lines.find((line) => line.category === "venue")!, none = view.lines.find((line) => line.category === "other")!;
    expect(view.totals.plannedCents).toBe("10000");
    await saveBudgetPlan(f.db, "m-admin", tenant, project, { set: [{ category: "venue", plannedCents: "20000", version: venue.version }, { category: "travel_transport", plannedCents: "5000", version: null }], remove: [{ category: "other", version: none.version }] });
    view = await getCampaignBudget(f.db, "m-owner", tenant, project);
    expect(view.lines.map((line) => [line.category, line.plannedCents]).sort()).toEqual([["travel_transport", "5000"], ["venue", "20000"]]);
    // A stale version on one line leaves the other changes unsaved.
    const stale = await status(saveBudgetPlan(f.db, "m-owner", tenant, project, { set: [{ category: "venue", plannedCents: "1", version: venue.version }, { category: "administration", plannedCents: "700", version: null }], remove: [] }));
    expect(stale).toBe(409);
    const after = await getCampaignBudget(f.db, "m-owner", tenant, project);
    expect(after.lines.map((line) => [line.category, line.plannedCents]).sort()).toEqual([["travel_transport", "5000"], ["venue", "20000"]]);
  });

  it("is for owners and admins, rejects bad input and archived or foreign campaigns", async () => {
    const body = { set: [{ category: "venue", plannedCents: "1", version: null }], remove: [] };
    for (const user of ["m-member", "m-viewer"]) expect(await status(saveBudgetPlan(f.db, user, tenant, project, body))).toBe(403);
    expect(await status(saveBudgetPlan(f.db, "m-owner", tenant, project, { set: [{ category: "nope", plannedCents: "1", version: null }], remove: [] }))).toBe(400);
    expect(await status(saveBudgetPlan(f.db, "m-owner", tenant, project, { set: [{ category: "venue", plannedCents: "1", version: null }, { category: "venue", plannedCents: "2", version: null }], remove: [] }))).toBe(400);
    expect(await status(saveBudgetPlan(f.db, "m-owner", other, project, body))).toBeGreaterThanOrEqual(403);
    await f.admin.query("update campaigns set archived_at = now() where id = $1", [archived]);
    expect(await status(saveBudgetPlan(f.db, "m-owner", tenant, archived, body))).toBe(404);
    await createBudgetLine(f.db, "m-owner", tenant, project, { category: "hospitality_food", plannedCents: "300" });
  });
});
