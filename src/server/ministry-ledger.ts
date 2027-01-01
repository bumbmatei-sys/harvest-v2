import { campaignArchiveLock } from "../lib/campaign-wizard";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { campaigns, ministryExpenses } from "../db/schema";
import { message } from "../i18n/messages";
import { budgetCurrencyOf, firstBudgetCurrency } from "../lib/campaign-budget";
import { uuidInput } from "../lib/contact-input";
import { can } from "../lib/permissions";
import { budgetCategories, type BudgetCategory } from "../lib/campaign-budget";
import { CSV_BOM, CSV_MAX_ROWS, csvLine } from "../lib/csv";
import { centsInput, fundraisingCurrencies, idempotencyKeyInput, looksLikeAccountNumber, centsText } from "../lib/fundraising";
import { ledgerAggregates, type LedgerAggregates } from "../lib/ministry-ledger";
import { audit, changedFields } from "./audit";
import { countedDay, mayCountIn } from "./giving-day";
import { workFingerprint } from "./jobs/primitives";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { giftDonorNames, giftDonorSearch } from "./giving-history";
import { currencyOrder } from "./giving-people";
import { mayRead } from "./may-read";
import { ministryTimeZone } from "./ministry-time-zone";
import { zonedIsoDate } from "../lib/time-zone";

const category = z.string().trim().min(1).max(80);
const filtersInput = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  type: z.enum(["income", "expense"]).optional(),
  category: category.optional(),
  campaignId: uuidInput.optional(),
  fundraisingId: uuidInput.optional(),
}).strict().refine(({ from, to }) => !from || !to || from <= to);
const listInput = z.object({
  ...filtersInput.shape,
  offset: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().max(2_147_483_647)).default(0),
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().min(1).max(200)).default(50),
  // Search over the whole ledger (entries and their count only; totals and charts keep the filters' figures).
  q: z.string().trim().max(100).optional(),
  // "recorded": the latest written first, whatever day each entry is dated (the list's Recent). Otherwise by ledger day.
  sort: z.enum(["recorded"]).optional(),
}).strict().refine(({ from, to }) => !from || !to || from <= to);

const expenseInput = z.object({
  amountCents: centsInput,
  currency: z.enum(fundraisingCurrencies),
  date: z.iso.date(),
  category,
  note: z.string().trim().max(500).nullable().refine((note) => !looksLikeAccountNumber(note)).optional(),
  campaignId: uuidInput.nullish(),
}).strict();
const version = z.number().int().min(1).max(2_147_483_647);
const changeInput = z.union([
  z.object({ action: z.literal("void"), version }).strict(),
  expenseInput.partial().extend({ action: z.literal("edit"), version }).refine(
    ({ amountCents, currency, date, category, note, campaignId }) =>
      [amountCents, currency, date, category, note, campaignId].some((value) => value !== undefined),
  ),
]);

type Filters = z.output<typeof filtersInput>;
type LedgerRow = {
  id: string;
  type: "income" | "expense";
  kind: "gift" | "reversal" | "expense";
  date: string;
  category: string;
  campaignId: string | null;
  fundraisingId: string | null;
  correctionOf: string | null;
  currency: string;
  amountCents: string;
  note: string | null;
  version: number | null;
  voidedAt: string | null;
  reason: string | null;
};
type LedgerPage = {
  entries: LedgerRow[];
  count: number;
  totals: { currency: string; incomeCents: string; expenseCents: string; netCents: string }[];
  campaignBudgets: {
    campaignId: string;
    currency: string;
    budgetCents: string;
    actualCents: string;
    remainingCents: string;
  }[];
} & LedgerAggregates;

const asFinance = <T>(db: Database, userId: string, workspace: string, run: (tx: Transaction, tenantId: string) => Promise<T>) =>
  withTenant(db, userId, uuidInput.parse(workspace), "giving:record", run);

function conflict() {
  return new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
}

async function checkCampaign(tx: Transaction, tenantId: string, campaignId: string | null | undefined) {
  if (!campaignId) return false;
  // The shared lock makes an archive wait for this write, as for a project's tasks.
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${campaignArchiveLock(campaignId)}, 0))`);
  const [campaign] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns)
    .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId))).for("key share");
  if (!campaign) throw new AccessError(404, message("Campaigns.notFound"));
  return campaign.archivedAt !== null;
}
/** An archived project is read only: nothing new is recorded on it, and what is there can still be corrected. */
const archived = () => new AccessError(409, message("Errors.thisProjectIsArchived"));

export function createMinistryExpense(db: Database, userId: string, workspace: string, raw: unknown, key: unknown) {
  return asFinance(db, userId, workspace, async (tx, tenantId) => {
    const { amountCents, date, category, currency, campaignId = null, note = null } = expenseInput.parse(raw);
    const idempotencyKey = idempotencyKeyInput.parse(key);
    const fingerprint = workFingerprint("giving.expense.create", { amountCents, date, category, currency, campaignId, note });
    const closed = await checkCampaign(tx, tenantId, campaignId);
    const sameKey = and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.idempotencyKey, idempotencyKey));
    // A retry of what was saved while the project was open is answered below; nothing new is.
    if (closed && !(await tx.select({ id: ministryExpenses.id }).from(ministryExpenses).where(sameKey)).length) throw archived();
    const [inserted] = await tx.insert(ministryExpenses).values({
      tenantId, recordedBy: userId, campaignId, spentOn: date, category, currency, note, amountCents: BigInt(amountCents), idempotencyKey, fingerprint,
    }).onConflictDoNothing({ target: [ministryExpenses.tenantId, ministryExpenses.idempotencyKey] })
      .returning({ id: ministryExpenses.id, version: ministryExpenses.version });
    if (inserted) {
      await audit(tx, tenantId, userId, "giving.expense.create", inserted.id, {
        version: inserted.version, fields: ["amountCents", "spentOn", "category", "currency", "note", "campaignId"],
      });
      return inserted;
    }

    const [existing] = await tx.select({ id: ministryExpenses.id, version: ministryExpenses.version, fingerprint: ministryExpenses.fingerprint }).from(ministryExpenses)
      .where(sameKey);
    if (existing?.fingerprint !== fingerprint) throw new AccessError(409, message("Fundraising.idempotencyConflict"));
    return { id: existing.id, version: existing.version };
  });
}

export function changeMinistryExpense(db: Database, userId: string, workspace: string, expense: string, raw: unknown) {
  return asFinance(db, userId, workspace, async (tx, tenantId) => {
    const id = uuidInput.parse(expense);
    const input = changeInput.parse(raw);
    const expenseScope = and(eq(ministryExpenses.tenantId, tenantId), eq(ministryExpenses.id, id));
    const [current] = await tx.select()
      .from(ministryExpenses).where(expenseScope);
    if (!current) throw new AccessError(404, message("CampaignBudget.expenseNotFound"));
    if (current.voidedAt || current.version !== input.version) throw conflict();

    const nextVersion = input.version + 1;
    const edits = input.action === "edit" ? {
      amountCents: input.amountCents === undefined ? undefined : BigInt(input.amountCents),
      spentOn: input.date, campaignId: input.campaignId, category: input.category, note: input.note, currency: input.currency,
    } : undefined;
    const changes = edits ?? { voidedAt: sql`now()` };
    if (input.action === "edit" && await checkCampaign(tx, tenantId, input.campaignId) && input.campaignId !== current.campaignId) throw archived();
    const [row] = await tx.update(ministryExpenses).set({ ...changes, version: nextVersion })
      .where(and(expenseScope, eq(ministryExpenses.version, input.version), isNull(ministryExpenses.voidedAt)))
      .returning({ id: ministryExpenses.id, version: ministryExpenses.version });
    if (!row) throw conflict();
    await audit(tx, tenantId, userId, `giving.expense.${input.action}`, id, {
      version: row.version, fields: edits ? changedFields(edits, current) : ["voidedAt"],
    });
    return row;
  });
}

/** Preserve the canonical signed gift and reversal entries, each on the day it counts (giving-day.ts). */
export function filteredLedger(tenantId: string, filters: Filters) {
  const predicates = [
    filters.from && sql`entry_date >= ${filters.from}::date`,
    filters.to && sql`entry_date <= ${filters.to}::date`,
    filters.type && sql`entry_type = ${filters.type}`,
    filters.category && sql`category = ${filters.category}`,
    filters.campaignId && sql`"campaignId" = ${filters.campaignId}::uuid`,
    filters.fundraisingId && sql`"fundraisingId" = ${filters.fundraisingId}::uuid`,
  ].filter(Boolean);
  return sql`
    select * from (
      select g.id, 'income' as entry_type, g.kind, ${countedDay} as entry_date, 'gift' as category,
        coalesce(g.campaign_id, f.campaign_id) as "campaignId", g.fundraising_id as "fundraisingId", g.correction_of as "correctionOf",
        g.currency, g.amount_cents, g.fund_name as note, null::int as version, null::timestamptz as "voidedAt", g.confirmed_at as recorded_at, g.method_label as method, g.reason
      from public.giving_ledger_entries g
      left join public.fundraising_campaigns f on f.tenant_id = g.tenant_id and f.id = g.fundraising_id
      where g.tenant_id = ${tenantId} and ${mayCountIn(filters.from, filters.to)}
      union all
      select id, 'expense', 'expense', spent_on, category, campaign_id, null, null,
        currency, amount_cents, note, version, voided_at, created_at, null::text, null::text
      from public.ministry_expenses where tenant_id = ${tenantId}
    ) ledger
    ${predicates.length ? sql`where ${sql.join(predicates, sql` and `)}` : sql.empty()}
  `;
}

/** Campaign Budget uses the same direct/fundraiser attribution and signed corrections as Finance. */
export async function campaignIncome(tx: Transaction, tenantId: string, campaignId: string, currency: string) {
  const result = await tx.execute<{ cents: string }>(sql`
    select coalesce(sum(amount_cents), 0)::text as cents
    from (${filteredLedger(tenantId, { campaignId, type: "income" })}) entries
    where currency = ${currency}
  `);
  return result.rows[0].cents;
}

/** A project's gifts, one total per currency that has any: currencies are never added up or converted. */
export async function campaignIncomeByCurrency(tx: Transaction, tenantId: string, campaignId: string) {
  const result = await tx.execute<{ currency: string; cents: string }>(sql`
    select currency, sum(amount_cents)::text as cents
    from (${filteredLedger(tenantId, { campaignId, type: "income" })}) entries
    group by currency order by currency
  `);
  return result.rows.map((row) => ({ currency: row.currency, raisedCents: row.cents }));
}

/**
 * A project's money in currencies other than `own` (its budget's): gifts and expenses that are not voided, per currency. Currencies are never added up
 * or converted, so a screen that totals one currency writes these on their own lines. Expenses are only read by owners and admins (RLS).
 */
export async function campaignOtherMoney(tx: Transaction, tenantId: string, campaignId: string, own: string | null) {
  const result = await tx.execute<{ currency: string; raised: string; spent: string }>(sql`
    select currency,
      coalesce(sum(amount_cents) filter (where entry_type = 'income'), 0)::text as raised,
      coalesce(sum(amount_cents) filter (where entry_type = 'expense' and "voidedAt" is null), 0)::text as spent
    from (${filteredLedger(tenantId, { campaignId })}) entries
    where currency <> ${own ?? ""}
    group by currency order by currency
  `);
  return result.rows.filter((row) => row.raised !== "0" || row.spent !== "0").map((row) => ({ currency: row.currency, raisedCents: row.raised, spentCents: row.spent }));
}

const rowColumns = sql`id, entry_type as type, kind, entry_date::text as date, category, "campaignId", "fundraisingId",
  "correctionOf", currency, amount_cents::text as "amountCents", note, version, to_jsonb("voidedAt") as "voidedAt", to_jsonb(recorded_at) as "createdAt", method, reason`;
const ledgerOrder = sql`entry_date desc, entry_type, id`;

/** What a budget category is called; anything typed by hand is its own name. */
const isBudgetCategory = (value: string): value is BudgetCategory => (budgetCategories as readonly string[]).includes(value);
const categoryName = (value: string) => isBudgetCategory(value) ? message(`Money.categories.${value}`) : value;

/** A ledger row the search text finds: note, category (also by its readable name), currency, amount, fundraiser, the project's name for a reader of projects, and `donor`. */
export function matches(tenantId: string, q: string, projects: boolean, donor?: SQL) {
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const named = budgetCategories.filter((key) => categoryName(key).toLowerCase().includes(q.toLowerCase()));
  return sql`(note ilike ${like} or category ilike ${like} ${named.length ? sql`or category in (${sql.join(named.map((key) => sql`${key}`), sql`, `)})` : sql.empty()} or currency ilike ${like} or to_char(amount_cents / 100.0, 'FM999999999990.00') like ${like}
    or exists (select 1 from public.fundraising_campaigns f where f.tenant_id = ${tenantId} and f.id = "fundraisingId" and f.title ilike ${like})
    ${projects ? sql`or exists (select 1 from public.campaigns c where c.tenant_id = ${tenantId} and c.id = "campaignId" and c.name ilike ${like})` : sql.empty()}
    ${donor ? sql`or ${donor}` : sql.empty()})`;
}

/** Months the chart covers: the filtered period, or the 12 months up to this one without a date filter; at most the latest 120 months. */
function chartMonths(filters: Filters, today: string) {
  const end = filters.to ? sql`${filters.to}::date` : filters.from ? sql`greatest(${today}::date, ${filters.from}::date)` : sql`${today}::date`;
  const start = filters.from ? sql`${filters.from}::date` : sql`(${end} - interval '11 months')`;
  return sql`select to_char(month, 'YYYY-MM') as month from generate_series(
    date_trunc('month', greatest(${start}, ${end} - interval '119 months')), date_trunc('month', ${end}), interval '1 month') month`;
}

/** The rows that show who gave: a gift and its refund. */
const named = (entry: LedgerRow) => entry.kind === "gift" || (entry.kind === "reversal" && entry.reason === "refunded");

export function listMinistryLedger(db: Database, userId: string, workspace: string, raw: unknown) {
  return withTenant(db, userId, uuidInput.parse(workspace), "giving:record", async (tx, tenantId, _role, access) => {
    const { limit, offset, q, sort, ...filters } = listInput.parse(raw);
    const order = sort === "recorded" ? sql`sort_at desc, id` : ledgerOrder;
    const campaignFilter = filters.campaignId ? sql`and c.id = ${filters.campaignId}::uuid` : sql.empty();
    const budgetCategoryFilter = filters.category ? sql`and l.category = ${filters.category}` : sql.empty();
    const supportedCurrencies = sql.join(fundraisingCurrencies.map(currency => sql`${currency}`), sql`, `);
    // Gifts are searched by who gave only by someone who may see that.
    const donor = q && filters.type === "income" && can(access, "giving:read_donors") && can(access, "contacts:read") ? await giftDonorSearch(tenantId, q) : undefined;
    const today = zonedIsoDate(new Date(), await ministryTimeZone(tx, tenantId));
    const primaryCurrency = firstBudgetCurrency(await currencyOrder(tx, tenantId));
    // One statement keeps the page, count, totals and chart figures on the same database snapshot. The chart figures count exactly what the
    // totals count (signed gifts and reversals as income, expenses unless voided), per currency, and are never added across currencies.
    const { rows: [page] } = await tx.execute<LedgerPage>(sql`
      with filtered as (${filteredLedger(tenantId, filters)}),
      matched as (select * from filtered ${q ? sql`where ${matches(tenantId, q, mayRead(tenantId, access, "campaigns:read"), donor)}` : sql.empty()}),
      page as (select ${rowColumns}, entry_date, entry_type, recorded_at as sort_at from matched order by ${order} limit ${limit} offset ${offset}),
      currency_totals as (
        select currency,
          coalesce(sum(amount_cents) filter (where entry_type = 'income'), 0) as income,
          coalesce(sum(amount_cents) filter (where entry_type = 'expense' and "voidedAt" is null), 0) as expenses
        from filtered group by currency
      ),
      months as (${chartMonths(filters, today)}),
      month_sums as (
        select currency, to_char(entry_date, 'YYYY-MM') as month,
          coalesce(sum(amount_cents) filter (where entry_type = 'income'), 0) as income,
          coalesce(sum(amount_cents) filter (where entry_type = 'expense' and "voidedAt" is null), 0) as expenses
        from filtered group by 1, 2
      ),
      monthly as (
        select c.currency, m.month, coalesce(s.income, 0) as income, coalesce(s.expenses, 0) as expenses
        from currency_totals c cross join months m left join month_sums s on s.currency = c.currency and s.month = m.month
      ),
      category_sums as (
        select currency, category, sum(amount_cents) as expenses
        from filtered where entry_type = 'expense' and "voidedAt" is null group by currency, category
      ),
      campaign_currency as (
        select c.id, coalesce(
          d.budget->>'currency',
          (select l.currency from public.campaign_budget_lines l where l.tenant_id = c.tenant_id and l.campaign_id = c.id limit 1),
          -- As the project's own totals (0441): spending that is all in another currency is compared in that one, not shown as nothing.
          (select e.currency from public.ministry_expenses e where e.tenant_id = c.tenant_id and e.campaign_id = c.id and e.voided_at is null
            order by (e.currency = ${budgetCurrencyOf(null, primaryCurrency)}) desc, e.created_at, e.id limit 1),
          ${budgetCurrencyOf(null, primaryCurrency)}
        ) as currency
        from public.campaigns c
        left join public.campaign_drafts d on d.tenant_id = c.tenant_id and d.campaign_id = c.id
        where c.tenant_id = ${tenantId} ${campaignFilter}
      ),
      campaign_plan as (
        select l.campaign_id, l.currency, sum(l.planned_cents) as planned
        from public.campaign_budget_lines l where l.tenant_id = ${tenantId} ${budgetCategoryFilter}
        group by l.campaign_id, l.currency
      ),
      campaign_actual as (
        select "campaignId", currency, sum(amount_cents) as spent
        from filtered where entry_type = 'expense' and "voidedAt" is null and "campaignId" is not null
        group by "campaignId", currency
      ),
      campaign_comparison as (
        select c.id, c.currency, coalesce(p.planned, 0) as budget, coalesce(a.spent, 0) as actual
        from campaign_currency c
        left join campaign_plan p on p.campaign_id = c.id and p.currency = c.currency
        left join campaign_actual a on a."campaignId" = c.id and a.currency = c.currency
        where c.currency in (${supportedCurrencies})
      )
      select
        (select coalesce(jsonb_agg(to_jsonb(page) - 'entry_date' - 'entry_type' - 'sort_at' order by ${order}), '[]') from page) as entries,
        (select count(*)::int from matched) as count,
        (select coalesce(jsonb_agg(jsonb_build_object('currency', currency, 'incomeCents', income::text,
          'expenseCents', expenses::text, 'netCents', (income - expenses)::text) order by currency), '[]') from currency_totals) as totals,
        (select coalesce(jsonb_agg(jsonb_build_object('currency', currency, 'month', month, 'incomeCents', income::text,
          'expenseCents', expenses::text) order by currency, month), '[]') from monthly) as monthly,
        (select coalesce(jsonb_agg(jsonb_build_object('currency', currency, 'category', category, 'expenseCents', expenses::text)
          order by currency, expenses desc, category), '[]') from category_sums) as categories,
        (select coalesce(jsonb_agg(jsonb_build_object('campaignId', id, 'currency', currency, 'budgetCents', budget::text,
          'actualCents', actual::text, 'remainingCents', (budget - actual)::text) order by id), '[]') from campaign_comparison) as "campaignBudgets",
        ${today.slice(0, 7)}::text as "currentMonth"
    `);
    const { monthly, categories, currentMonth } = ledgerAggregates.parse(page);
    // Who gave, on each gift row, only for a reader of donors: without it a row says nothing about its giver (not even "anonymous").
    const gifts = can(access, "giving:read_donors") ? await giftDonorNames(tx, tenantId, page.entries.filter(named).map((entry) => entry.id), can(access, "contacts:read")) : null;
    const entries = gifts ? page.entries.map((entry) => named(entry) ? { ...entry, donorName: gifts.get(entry.id) ?? null } : entry) : page.entries;
    return { entries, count: page.count, totals: page.totals, campaignBudgets: page.campaignBudgets,
      monthly, categories, currentMonth, limit, offset };
  });
}

export function exportMinistryLedger(db: Database, userId: string, workspace: string, raw: unknown) {
  return asFinance(db, userId, workspace, async (tx, tenantId) => {
    const filters = filtersInput.parse(raw);
    const { rows } = await tx.execute<LedgerRow>(sql`
      select ${rowColumns} from (${filteredLedger(tenantId, filters)}) filtered
      order by ${ledgerOrder} limit ${CSV_MAX_ROWS + 1}
    `);
    if (rows.length > CSV_MAX_ROWS) throw new AccessError(413, message("Errors.exportFilterLimit", { max: CSV_MAX_ROWS }));
    // Names a person can read in place of internal ids, and money as a decimal with its currency in the next column.
    const names = async (ids: (string | null)[], table: "campaigns" | "fundraising_campaigns", column: "name" | "title") => {
      const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
      if (!wanted.length) return new Map<string, string>();
      const found = await tx.execute<{ id: string; name: string }>(sql`select id::text as id, ${sql.identifier(column)} as name from ${sql.identifier(table)}
        where tenant_id = ${tenantId} and id in (${sql.join(wanted.map((id) => sql`${id}::uuid`), sql`, `)})`);
      return new Map(found.rows.map((row) => [row.id, row.name]));
    };
    const projects = await names(rows.map((row) => row.campaignId), "campaigns", "name");
    const fundraisers = await names(rows.map((row) => row.fundraisingId), "fundraising_campaigns", "title");
    const body = CSV_BOM + csvLine([
      message("Exports.giving.columns.date"), message("Exports.giving.ledger.type"), message("Exports.giving.ledger.kind"), message("Exports.giving.ledger.category"),
      message("Exports.giving.columns.project"), message("Exports.giving.columns.fundraiser"), message("Exports.giving.columns.amount"), message("Exports.giving.columns.currency"),
      message("Exports.giving.ledger.note"), message("Exports.giving.ledger.voided"),
    ]) + rows.map((row) => csvLine([
      row.date, message(`Ledger.types.${row.type}`), message(`Ledger.kinds.${row.kind}`), row.type === "expense" ? categoryName(row.category) : "",
      row.campaignId ? projects.get(row.campaignId) : "", row.fundraisingId ? fundraisers.get(row.fundraisingId) : "", centsText(row.amountCents), row.currency,
      row.note, row.voidedAt?.slice(0, 10),
    ])).join("");
    await audit(tx, tenantId, userId, "giving.ledger.export", null, { count: rows.length });
    return body;
  });
}
