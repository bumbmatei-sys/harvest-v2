import { campaignIncome, campaignOtherMoney } from "./ministry-ledger";
import { and, asc, count, isNull, desc, eq, ne, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaignBudgetLines, campaignDrafts, ministryExpenses, campaigns, users, fundraisingCampaigns } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import {
  budgetCategories, budgetCurrencyOf, budgetLineCreateInput, budgetLineUpdateInput, budgetVersionInput, expenseCreateInput, expenseUpdateInput,
  firstBudgetCurrency, MAX_EXPENSES_PER_CAMPAIGN,
  type BudgetCategory, type BudgetCategoryTotal, type BudgetTotals, type CampaignBudgetView,
} from "../lib/campaign-budget";
import { idempotencyKeyInput, type FundraisingCurrency } from "../lib/fundraising";
import { workFingerprint } from "./jobs/primitives";
import { message, type MessageKey } from "../i18n/messages";
import { AccessError } from "./permissions";
import { currencyOrder } from "./giving-people";
import { withTenant } from "./tenancy";

/**
 * Campaign budgets (PRD "What Happens After Clicking Finish?", item 4; launch scope rows 2 and 3): budget lines (planned per category) and expenses
 * (spent), in the campaign's one budget currency. Record keeping only: no money moves and no payment provider is involved. Everyone who can read
 * campaigns reads the totals (through the totals definer); owners and admins read the individual expenses (the database lets only them) and add,
 * change and remove lines and expenses (version-checked).
 * Audit rows carry ids and field names only, never amounts, descriptions, payees or references.
 */
const managers = ["owner", "admin"];
const fail = (status: 400 | 404 | 409, key: MessageKey) => new AccessError(status, message(key));
const sqlState = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  return "cause" in error ? sqlState(error.cause) : undefined;
};
async function mapped<T>(work: Promise<T>, conflict: MessageKey): Promise<T> {
  try { return await work; } catch (error) {
    const code = sqlState(error);
    if (code === "23505" || code === "23514" || code === "23503") throw fail(409, conflict);
    throw error;
  }
}
const audit = (tx: Transaction, tenantId: string, userId: string, action: string, target: string, metadata: Record<string, string>) =>
  tx.insert(auditLogs).values({ tenantId, actorId: userId, action, targetId: target, metadata });

// Non-finance campaigns:read callers see no rows from currencyOrder() under RLS, so when a draftless campaign has no budget lines yet,
// they fall back to "USD" while owners/admins see the ministry's primary currency. Existing budget lines below keep all roles aligned.
async function fallbackCurrency(tx: Transaction, tenantId: string): Promise<FundraisingCurrency> {
  return firstBudgetCurrency(await currencyOrder(tx, tenantId));
}

/** The campaign (not found when unknown; archived ones are read-only) and its budget currency. */
async function campaignOf(tx: Transaction, tenantId: string, campaignId: string, writing: boolean) {
  const [campaign] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
  if (!campaign || (writing && campaign.archivedAt)) throw fail(404, "Campaigns.notFound");
  const [draft] = await tx.select({ budget: campaignDrafts.budget }).from(campaignDrafts).where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.campaignId, campaignId)));
  if (draft) return budgetCurrencyOf(draft.budget.currency);
  const [line] = await tx.select({ currency: campaignBudgetLines.currency }).from(campaignBudgetLines)
    .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, campaignId))).limit(1);
  if (line) return budgetCurrencyOf(line.currency);
  return budgetCurrencyOf(null, await fallbackCurrency(tx, tenantId));
}

/** Writes need a supported currency, and every row already recorded must be in it (one currency per campaign). */
async function writableCurrency(tx: Transaction, tenantId: string, campaignId: string): Promise<FundraisingCurrency> {
  const currency = await campaignOf(tx, tenantId, campaignId, true);
  if (!currency) throw fail(409, "CampaignBudget.currencyUnsupported");
  const other = (table: typeof campaignBudgetLines) => tx.select({ id: table.id }).from(table)
    .where(and(eq(table.tenantId, tenantId), eq(table.campaignId, campaignId), ne(table.currency, currency))).limit(1);
  if ((await other(campaignBudgetLines)).length) throw fail(409, "CampaignBudget.currencyMismatch");
  return currency;
}

/**
 * Totals for anyone who can read campaigns, from public.campaign_budget_totals (a definer that sums per category and never returns a row): members and
 * viewers cannot read ministry_expenses themselves (founder decision, 26 Nov). Categories come back in the display order.
 */
async function totalsViaDefiner(tx: Transaction, tenantId: string, campaignId: string): Promise<{ categories: BudgetCategoryTotal[]; totals: BudgetTotals }> {
  type Result = { outcome: "ok"; categories: (BudgetCategoryTotal & { expenseCount: number })[]; totals: BudgetTotals } | { outcome: "not_found" };
  const result = (await tx.execute<{ result: Result }>(sql`select public.campaign_budget_totals(${tenantId}::uuid, ${campaignId}::uuid) as result`)).rows[0].result;
  if (result.outcome !== "ok") throw fail(404, "Campaigns.notFound");
  const byKey = new Map(result.categories.map((entry) => [entry.category, entry]));
  const categories = budgetCategories.filter((key) => byKey.has(key)).map((key) => {
    const { category, plannedCents, spentCents, remainingCents, planned } = byKey.get(key)!;
    return { category, plannedCents, spentCents, remainingCents, planned };
  });
  return { categories, totals: result.totals };
}

/** The amounts typed in setup, for those who may read the setup and only in the budget's own currency. */
async function setupOf(tx: Transaction, tenantId: string, campaignId: string, currency: string | null, planned: boolean, finance: boolean) {
  const none = { estimateCents: null, goalCents: null };
  if (!currency) return none;
  const [draft] = await tx.select({ budget: campaignDrafts.budget }).from(campaignDrafts).where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.campaignId, campaignId)));
  if (!draft || draft.budget.currency !== currency) return none;
  const amount = (minor: number | null) => minor ? String(minor) : null;
  const linked = finance && draft.budget.fundraisingEnabled ? (await tx.select({ id: fundraisingCampaigns.id }).from(fundraisingCampaigns)
    .where(and(eq(fundraisingCampaigns.tenantId, tenantId), eq(fundraisingCampaigns.campaignId, campaignId), ne(fundraisingCampaigns.status, "archived"))).limit(1)).length > 0 : false;
  return { estimateCents: planned ? null : amount(draft.budget.estimatedBudgetMinor), goalCents: finance && draft.budget.fundraisingEnabled && !linked ? amount(draft.budget.fundraisingGoalMinor) : null };
}

async function viewOf(tx: Transaction, tenantId: string, campaignId: string, manage: boolean): Promise<CampaignBudgetView> {
  const currency = await campaignOf(tx, tenantId, campaignId, false);
  if (!manage) {
    const sums = await totalsViaDefiner(tx, tenantId, campaignId);
    return { currency, raisedCents: null, otherCurrencies: [], manage: false, lines: [], ...sums, expenses: null, setup: await setupOf(tx, tenantId, campaignId, currency, sums.categories.some((entry) => entry.planned), false) };
  }
  const lines = await tx.select({ id: campaignBudgetLines.id, category: campaignBudgetLines.category, plannedCents: sql<string>`${campaignBudgetLines.plannedCents}::text`, version: campaignBudgetLines.version })
    .from(campaignBudgetLines).where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, campaignId)));
  const raisedCents = currency ? await campaignIncome(tx, tenantId, campaignId, currency) : null;
  const { categories, totals } = await totalsViaDefiner(tx, tenantId, campaignId);
  const order = new Map(lines.map((line) => [line.category, { ...line, category: line.category as BudgetCategory }]));
  const expenses = manage ? (await tx.select({
    id: ministryExpenses.id, spentOn: ministryExpenses.spentOn, amountCents: sql<string>`${ministryExpenses.amountCents}::text`, category: ministryExpenses.category,
    description: ministryExpenses.note, payee: ministryExpenses.payee, reference: ministryExpenses.reference, recordedByName: users.name,
    version: ministryExpenses.version, createdAt: ministryExpenses.createdAt,
  }).from(ministryExpenses).leftJoin(users, eq(users.id, ministryExpenses.recordedBy))
    .where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.campaignId, campaignId), isNull(ministryExpenses.voidedAt), eq(ministryExpenses.currency, currency ?? "")))
    .orderBy(desc(ministryExpenses.spentOn), desc(ministryExpenses.createdAt), asc(ministryExpenses.id)))
    .map((row) => ({ ...row, description: row.description ?? "", category: budgetCategories.find(key => key === row.category) ?? "other", recordedByName: row.recordedByName?.trim() ?? "", createdAt: row.createdAt.toISOString() })) : null;
  const otherCurrencies = await campaignOtherMoney(tx, tenantId, campaignId, currency);
  return { currency, raisedCents, otherCurrencies, manage: currency !== null, lines: categories.filter((entry) => entry.planned).map((entry) => order.get(entry.category)!), categories, totals, expenses,
    setup: await setupOf(tx, tenantId, campaignId, currency, categories.some((entry) => entry.planned), true) };
}

/** Totals only, for the campaign dashboard and the setup checklist. Null when the campaign has neither a budget line nor an expense. */
export async function budgetSummaryOf(tx: Transaction, tenantId: string, campaignId: string): Promise<(BudgetTotals & { currency: string; lines: number }) | null> {
  const { categories, totals } = await totalsViaDefiner(tx, tenantId, campaignId), lines = categories.filter((entry) => entry.planned);
  if (!lines.length && !totals.expenseCount) return null;
  // Rows exist only in the campaign's supported budget currency (writes check it), so the currency is known here.
  return { ...totals, currency: (await campaignOf(tx, tenantId, campaignId, false)) ?? await fallbackCurrency(tx, tenantId), lines: lines.length };
}

export async function getCampaignBudget(db: Database, userId: string, workspace: string, campaign: string) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", (tx, tenantId, _role, access) => viewOf(tx, tenantId, id, managers.includes(access)));
}

/** Owners and admins only, whatever the caller's campaign permission: budgets are finance records. */
function asManager<T>(db: Database, userId: string, workspace: string, run: (tx: Transaction, tenantId: string, finance: boolean) => Promise<T>, expense = false) {
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", (tx, tenantId, role, access) => {
    if (!managers.includes(expense ? access : role)) throw new AccessError(403, message("CampaignBudget.managersOnly"));
    return run(tx, tenantId, managers.includes(access));
  });
}

export async function createBudgetLine(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), input = budgetLineCreateInput.parse(raw);
  return asManager(db, userId, workspace, async (tx, tenantId, finance) => {
    const currency = await writableCurrency(tx, tenantId, id);
    const [row] = await mapped(tx.insert(campaignBudgetLines).values({ tenantId, campaignId: id, category: input.category, plannedCents: BigInt(input.plannedCents), currency, createdBy: userId })
      .returning({ id: campaignBudgetLines.id }), "CampaignBudget.lineExists");
    await audit(tx, tenantId, userId, "campaign.budget_line.create", row.id, { campaign: id, category: input.category });
    return { id: row.id, ...(await viewOf(tx, tenantId, id, finance)) };
  });
}

export async function updateBudgetLine(db: Database, userId: string, workspace: string, campaign: string, line: string, raw: unknown) {
  const id = uuidInput.parse(campaign), lineId = uuidInput.parse(line), input = budgetLineUpdateInput.parse(raw);
  return asManager(db, userId, workspace, async (tx, tenantId, finance) => {
    await writableCurrency(tx, tenantId, id);
    const [current] = await tx.select({ version: campaignBudgetLines.version }).from(campaignBudgetLines)
      .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, id), eq(campaignBudgetLines.id, lineId)));
    if (!current) throw fail(404, "CampaignBudget.lineNotFound");
    if (current.version !== input.version) throw fail(409, "CampaignBudget.versionConflict");
    const [row] = await tx.update(campaignBudgetLines).set({ plannedCents: BigInt(input.plannedCents), version: current.version + 1, updatedAt: new Date() })
      .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.id, lineId), eq(campaignBudgetLines.version, input.version))).returning({ id: campaignBudgetLines.id });
    if (!row) throw fail(409, "CampaignBudget.versionConflict");
    await audit(tx, tenantId, userId, "campaign.budget_line.update", lineId, { campaign: id, fields: "plannedCents" });
    return viewOf(tx, tenantId, id, finance);
  });
}

/** Removes a budget line. Expenses in that category stay and show as unplanned spending. */
export async function deleteBudgetLine(db: Database, userId: string, workspace: string, campaign: string, line: string, raw: unknown) {
  const id = uuidInput.parse(campaign), lineId = uuidInput.parse(line), { version } = budgetVersionInput.parse(raw);
  return asManager(db, userId, workspace, async (tx, tenantId, finance) => {
    await campaignOf(tx, tenantId, id, true);
    const [current] = await tx.select({ version: campaignBudgetLines.version }).from(campaignBudgetLines)
      .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, id), eq(campaignBudgetLines.id, lineId)));
    if (!current) throw fail(404, "CampaignBudget.lineNotFound");
    const [row] = await tx.delete(campaignBudgetLines).where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.id, lineId), eq(campaignBudgetLines.version, version)))
      .returning({ id: campaignBudgetLines.id });
    if (!row) throw fail(409, "CampaignBudget.versionConflict");
    await audit(tx, tenantId, userId, "campaign.budget_line.delete", lineId, { campaign: id });
    return viewOf(tx, tenantId, id, finance);
  });
}

/** `key` is the screen's retry key: sending the same expense again with it returns the first record instead of a second one. */
export async function createExpense(db: Database, userId: string, workspace: string, campaign: string, raw: unknown, key?: unknown) {
  const id = uuidInput.parse(campaign), input = expenseCreateInput.parse(raw);
  const idempotencyKey = "budget:" + (key === undefined || key === null ? crypto.randomUUID() : idempotencyKeyInput.parse(key));
  const fingerprint = workFingerprint("campaign.expense.create", { campaign: id, ...input });
  return asManager(db, userId, workspace, async (tx, tenantId) => {
    const currency = await writableCurrency(tx, tenantId, id);
    const earlier = async () => {
      const [row] = await tx.select({ id: ministryExpenses.id, fingerprint: ministryExpenses.fingerprint }).from(ministryExpenses)
        .where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.idempotencyKey, idempotencyKey)));
      if (!row) return null;
      if (row.fingerprint !== fingerprint) throw new AccessError(409, message("Fundraising.idempotencyConflict"));
      return { id: row.id, ...(await viewOf(tx, tenantId, id, true)) };
    };
    const first = await earlier();
    if (first) return first;
    const [{ total }] = await tx.select({ total: count() }).from(ministryExpenses).where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.campaignId, id), isNull(ministryExpenses.voidedAt)));
    if (total >= MAX_EXPENSES_PER_CAMPAIGN) throw fail(409, "CampaignBudget.tooManyExpenses");
    const [row] = await mapped(tx.insert(ministryExpenses).values({
      tenantId, campaignId: id, spentOn: input.spentOn, category: input.category, amountCents: BigInt(input.amountCents), currency,
      idempotencyKey, fingerprint, note: input.description, payee: input.payee, reference: input.reference, recordedBy: userId,
    }).onConflictDoNothing({ target: [ministryExpenses.tenantId, ministryExpenses.idempotencyKey] }).returning({ id: ministryExpenses.id }), "CampaignBudget.conflict");
    // Two sends at once: the other one inserted first.
    if (!row) { const other = await earlier(); if (other) return other; throw fail(409, "CampaignBudget.conflict"); }
    await audit(tx, tenantId, userId, "campaign.expense.create", row.id, { campaign: id, category: input.category });
    return { id: row.id, ...(await viewOf(tx, tenantId, id, true)) };
  }, true);
}

export async function updateExpense(db: Database, userId: string, workspace: string, campaign: string, expense: string, raw: unknown) {
  const id = uuidInput.parse(campaign), expenseId = uuidInput.parse(expense), input = expenseUpdateInput.parse(raw);
  return asManager(db, userId, workspace, async (tx, tenantId) => {
    await writableCurrency(tx, tenantId, id);
    const [current] = await tx.select({ version: ministryExpenses.version }).from(ministryExpenses)
      .where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.campaignId, id), isNull(ministryExpenses.voidedAt), eq(ministryExpenses.id, expenseId)));
    if (!current) throw fail(404, "CampaignBudget.expenseNotFound");
    if (current.version !== input.version) throw fail(409, "CampaignBudget.versionConflict");
    const { version, amountCents, description, ...rest } = input;
    const [row] = await mapped(tx.update(ministryExpenses).set({ ...rest, note: description, ...(amountCents !== undefined ? { amountCents: BigInt(amountCents) } : {}), version: version + 1 })
      .where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.id, expenseId), eq(ministryExpenses.campaignId, id), eq(ministryExpenses.version, version))).returning({ id: ministryExpenses.id }), "CampaignBudget.conflict");
    if (!row) throw fail(409, "CampaignBudget.versionConflict");
    await audit(tx, tenantId, userId, "campaign.expense.update", expenseId, { campaign: id, fields: Object.keys(input).filter((key) => key !== "version").sort().join(",") });
    return viewOf(tx, tenantId, id, true);
  }, true);
}

export async function deleteExpense(db: Database, userId: string, workspace: string, campaign: string, expense: string, raw: unknown) {
  const id = uuidInput.parse(campaign), expenseId = uuidInput.parse(expense), { version } = budgetVersionInput.parse(raw);
  return asManager(db, userId, workspace, async (tx, tenantId) => {
    await campaignOf(tx, tenantId, id, true);
    const [current] = await tx.select({ version: ministryExpenses.version }).from(ministryExpenses)
      .where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.campaignId, id), isNull(ministryExpenses.voidedAt), eq(ministryExpenses.id, expenseId)));
    if (!current) throw fail(404, "CampaignBudget.expenseNotFound");
    const [row] = await tx.update(ministryExpenses).set({ voidedAt: new Date(), version: version + 1 }).where(and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.id, expenseId), eq(ministryExpenses.campaignId, id), eq(ministryExpenses.version, version)))
      .returning({ id: ministryExpenses.id });
    if (!row) throw fail(409, "CampaignBudget.versionConflict");
    await audit(tx, tenantId, userId, "campaign.expense.delete", expenseId, { campaign: id });
    return viewOf(tx, tenantId, id, true);
  }, true);
}

/** Whether the campaign has at least one budget line (the "Define budget" checklist item ticks itself then). */
export async function hasBudgetLine(tx: Transaction, tenantId: string, campaignId: string) {
  const rows = await tx.select({ id: campaignBudgetLines.id }).from(campaignBudgetLines)
    .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, campaignId))).limit(1);
  return rows.length > 0;
}
