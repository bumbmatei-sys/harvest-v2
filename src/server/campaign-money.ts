import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaignBudgetLines, campaignDrafts, campaigns } from "../db/schema";
import { message, type MessageKey } from "../i18n/messages";
import { budgetCategories, budgetCurrencyOf, firstBudgetCurrency } from "../lib/campaign-budget";
import { uuidInput } from "../lib/contact-input";
import { can } from "../lib/permissions";
import { planInput, type MoneyTransaction } from "../lib/money-screen";
import { plannedCentsInput } from "../lib/campaign-budget";
import { giftAttribution, giftContact, supporterName } from "./giving-history";
import { filteredLedger } from "./ministry-ledger";
import { AccessError } from "./permissions";
import { currencyOrder } from "./giving-people";
import { withTenant } from "./tenancy";

/**
 * Finance and Project budget screen reads and writes that sit beside the campaign budget service (src/server/campaign-budget.ts):
 * the project's transactions (gifts and expenses in every currency, same attribution and signed corrections as the Finance ledger, so the figures match exactly) and an
 * all-or-nothing save of the plan. Owners and admins only: individual gifts and expenses are finance records.
 */
const managers = ["owner", "admin"];
const fail = (status: 400 | 403 | 404 | 409, key: MessageKey) => new AccessError(status, message(key));
const sqlState = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  return "cause" in error ? sqlState(error.cause) : undefined;
};

async function fallbackCurrency(tx: Transaction, tenantId: string) {
  return firstBudgetCurrency(await currencyOrder(tx, tenantId));
}

async function budgetCurrency(tx: Transaction, tenantId: string, campaignId: string, writing: boolean) {
  const [campaign] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
  if (!campaign || (writing && campaign.archivedAt)) throw fail(404, "Campaigns.notFound");
  const [draft] = await tx.select({ budget: campaignDrafts.budget }).from(campaignDrafts).where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.campaignId, campaignId)));
  if (draft) return budgetCurrencyOf(draft.budget.currency);
  const [line] = await tx.select({ currency: campaignBudgetLines.currency }).from(campaignBudgetLines)
    .where(and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, campaignId))).limit(1);
  if (line) return budgetCurrencyOf(line.currency);
  return budgetCurrencyOf(null, await fallbackCurrency(tx, tenantId));
}

type Row = Omit<MoneyTransaction, "name" | "detail"> & { donor: string | null; method: string | null; note: string | null; category: string };

export async function getMoneyTransactions(db: Database, userId: string, workspace: string, campaign: string) {
  const campaignId = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, _role, access) => {
    if (!managers.includes(access)) throw fail(403, "CampaignBudget.managersOnly");
    const currency = await budgetCurrency(tx, tenantId, campaignId, false);
    if (!currency) return { currency: await fallbackCurrency(tx, tenantId), transactions: [] as MoneyTransaction[] };
    const donor = can(access, "giving:read_donors") ? (can(access, "contacts:read") ? sql`coalesce(c.name, ${supporterName})` : supporterName) : sql`null::text`;
    const contacts = can(access, "giving:read_donors") && can(access, "contacts:read")
      ? sql`left join public.contacts c on (c.tenant_id, c.id) = (g.tenant_id, ${giftContact}) and c.erased_at is null` : sql.empty();
    // The ledger rows decide which entries belong to the campaign (direct or through a fundraiser, signed corrections); the joins add the detail.
    const { rows } = await tx.execute<Row>(sql`
      select e.id, e.kind, e.currency, e.amount_cents::text as "amountCents", e.entry_date::text as date, e.category, e.note,
        case when e.entry_type = 'expense' then -e.amount_cents else e.amount_cents end::text as "signedCents",
        e.version, to_jsonb(e."voidedAt") as "voidedAt",
        ${donor} as donor, coalesce(g.method_label, original.method_label) as method,
        coalesce(g.reference, original.reference, x.reference) as reference, x.payee as payee
      from (${filteredLedger(tenantId, { campaignId })}) e
      left join public.giving_ledger_entries g on e.entry_type = 'income' and (g.tenant_id, g.id) = (${tenantId}::uuid, e.id)
      left join public.giving_ledger_entries original on g.kind = 'reversal' and (original.tenant_id, original.id) = (g.tenant_id, g.correction_of)
      left join public.ministry_expenses x on e.entry_type = 'expense' and (x.tenant_id, x.id) = (${tenantId}::uuid, e.id)
      ${giftAttribution}
      ${contacts}
      order by e.entry_date desc, e.id
      limit 2000
    `);
    const transactions = rows.map((row): MoneyTransaction => {
      const expense = row.kind === "expense";
      const category = (budgetCategories as readonly string[]).includes(row.category) ? row.category : "other";
      return {
        id: row.id, kind: row.kind, currency: row.currency, amountCents: (row as unknown as { signedCents: string }).signedCents, date: row.date,
        name: expense ? row.note ?? "" : row.donor ?? "", detail: expense ? category : row.method ?? "",
        reference: row.reference, payee: row.payee, version: expense ? row.version : null, voidedAt: row.voidedAt as string | null,
      };
    });
    return { currency, transactions };
  });
}

/**
 * Saves the plan in one transaction: lines in `set` are created (version null) or changed (version checked), lines in `remove` are deleted
 * (version checked). Any conflict rolls everything back. Owners and admins only, as the single-line routes.
 */
export async function saveBudgetPlan(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const campaignId = uuidInput.parse(campaign), input = planInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, role) => {
    if (!managers.includes(role)) throw fail(403, "CampaignBudget.managersOnly");
    const currency = await budgetCurrency(tx, tenantId, campaignId, true);
    if (!currency) throw fail(409, "CampaignBudget.currencyUnsupported");
    const scope = (category: string) => and(eq(campaignBudgetLines.tenantId, tenantId), eq(campaignBudgetLines.campaignId, campaignId), eq(campaignBudgetLines.category, category));
    for (const line of input.set) {
      const planned = plannedCentsInput.parse(line.plannedCents);
      if (line.version === null) {
        try {
          await tx.insert(campaignBudgetLines).values({ tenantId, campaignId, category: line.category, plannedCents: BigInt(planned), currency, createdBy: userId });
        } catch (error) {
          if (sqlState(error) === "23505") throw fail(409, "CampaignBudget.versionConflict");
          throw error;
        }
      } else {
        const [row] = await tx.update(campaignBudgetLines).set({ plannedCents: BigInt(planned), version: line.version + 1, updatedAt: new Date() })
          .where(and(scope(line.category), eq(campaignBudgetLines.version, line.version))).returning({ id: campaignBudgetLines.id });
        if (!row) throw fail(409, "CampaignBudget.versionConflict");
      }
    }
    for (const line of input.remove) {
      const [row] = await tx.delete(campaignBudgetLines).where(and(scope(line.category), eq(campaignBudgetLines.version, line.version))).returning({ id: campaignBudgetLines.id });
      if (!row) throw fail(409, "CampaignBudget.versionConflict");
    }
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "campaign.budget_plan.save", targetId: campaignId,
      metadata: { campaign: campaignId, set: String(input.set.length), removed: String(input.remove.length) } });
    return { saved: input.set.length + input.remove.length };
  });
}
