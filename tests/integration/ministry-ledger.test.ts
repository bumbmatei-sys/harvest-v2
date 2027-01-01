import { getCampaignBudget } from "../../src/server/campaign-budget";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST as createExpenseRoute } from "../../src/app/api/workspaces/[tenantId]/giving/ledger/expenses/route";
import { PATCH as changeExpenseRoute } from "../../src/app/api/workspaces/[tenantId]/giving/ledger/expenses/[expenseId]/route";
import { GET as ledgerRoute } from "../../src/app/api/workspaces/[tenantId]/giving/ledger/route";
import { GET as exportRoute } from "../../src/app/api/workspaces/[tenantId]/giving/ledger/export/route";
import { users } from "../../src/db/schema";
import { readSiteAddresses, siteAddressScope } from "../../src/lib/site-address";
import { parseCsv } from "../../src/lib/csv";
import { changeMemberAccess } from "../../src/server/access";
import { createCampaign } from "../../src/server/campaigns";
import { correctGift, createFundraising, recordGift, recordPledge } from "../../src/server/fundraising";
import { giftTotals, listGivers } from "../../src/server/giving-people";
import { changeMinistryExpense, createMinistryExpense, exportMinistryLedger, listMinistryLedger } from "../../src/server/ministry-ledger";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember, updateWorkspaceTimeZone } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-user");
    return id ? { user: { id } } : null;
  } } }),
}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, other: string, campaign: string, otherCampaign: string, fundraiser: string;

const owner = "ledger-owner", admin = "ledger-admin", member = "ledger-member", collaborator = "ledger-collaborator", outsider = "ledger-outsider";
const input = { date: "2026-01-11", currency: "EUR", amountCents: "180", category: "Supplies", note: "=synthetic note" };
const asApp = (user: string, workspace: string, query: ReturnType<typeof sql>) =>
  withTenant(fixture.db, user, workspace, "workspace:read", (tx) => tx.execute(query));
const expense = (overrides: object = {}, user = owner, workspace = tenant, key = randomUUID()) =>
  createMinistryExpense(fixture.db, user, workspace, { ...input, ...overrides }, key);

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true, connections: 8 });
  await fixture.db.insert(users).values([owner, admin, member, collaborator, outsider].map((id) =>
    ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(fixture.db, owner, "Ledger A")).tenantId;
  other = (await createWorkspace(fixture.db, outsider, "Ledger B")).tenantId;
  await putMember(fixture.db, owner, tenant, `${admin}@example.invalid`, "admin");
  await putMember(fixture.db, owner, tenant, `${member}@example.invalid`, "member");
  await putMember(fixture.db, owner, tenant, `${collaborator}@example.invalid`, "member");
  await changeMemberAccess(fixture.db, owner, tenant, { userId: collaborator, role: "collaborator", grants: { giving: "manage" } });
  campaign = (await createCampaign(fixture.db, owner, tenant, { name: "Outreach", type: "conference" }, randomUUID())).id;
  otherCampaign = (await createCampaign(fixture.db, outsider, other, { name: "Other outreach", type: "conference" }, randomUUID())).id;
  fundraiser = (await createFundraising(fixture.db, owner, tenant, {
    title: "General Fund", campaignId: campaign, goalCents: "1000", currency: "EUR",
  }, randomUUID())).id;
});
afterAll(async () => { await fixture?.close(); });

it("uses canonical gifts and reversals, separates currencies, and totals the full filtered list", async () => {
  const db = fixture.db;
  const fundUsd = (await createFundraising(db, owner, tenant, { title: "USD fund", goalCents: "1000", currency: "USD" }, randomUUID())).id;
  const original = await recordGift(db, owner, tenant, fundraiser, { amountCents: "600", giftDate: "2026-01-11", confirmed: true }, randomUUID());
  const corrected = await correctGift(db, owner, tenant, fundraiser, original.id, {
    reason: "wrong_amount", replacementCents: "500", replacementDate: "2026-01-12", confirmed: true,
  }, randomUUID());
  await recordPledge(db, owner, tenant, fundraiser, { amountCents: "900" }, randomUUID());
  await recordGift(db, owner, tenant, fundUsd, { amountCents: "300", giftDate: "2026-01-12", confirmed: true }, randomUUID());
  const eur = await expense({ campaignId: campaign });
  await expense({ currency: "USD", amountCents: "400" });
  await expense({ category: "Travel", currency: "USD", amountCents: "999" }, outsider, other);

  const first = await listMinistryLedger(db, admin, tenant, { limit: "1" });
  const second = await listMinistryLedger(db, owner, tenant, { limit: "1", offset: "1" });
  expect(first).toMatchObject({ count: 6, limit: 1, offset: 0 });
  // The correction counts on the day of the gift it corrects.
  expect((await listMinistryLedger(db, owner, tenant, {})).entries.find((row) => row.id === corrected.reversalId)).toMatchObject({ kind: "reversal", correctionOf: original.id, date: "2026-01-11" });
  expect(second.entries[0].id).not.toBe(first.entries[0].id);
  expect(first.totals).toEqual([
    { currency: "EUR", incomeCents: "500", expenseCents: "180", netCents: "320" },
    { currency: "USD", incomeCents: "300", expenseCents: "400", netCents: "-100" },
  ]);
  expect(second.totals).toEqual(first.totals);

  const period = { from: "2026-01-11", to: "2026-01-11" };
  const campaignPage = await listMinistryLedger(db, owner, tenant, { ...period, campaignId: campaign });
  expect(campaignPage.entries.map((row) => row.id).sort()).toEqual([eur.id, original.id, corrected.reversalId].sort());
  expect(campaignPage.totals).toEqual([{ currency: "EUR", incomeCents: "0", expenseCents: "180", netCents: "-180" }]);
  expect((await listMinistryLedger(db, owner, tenant, { fundraisingId: fundUsd })).entries).toMatchObject([{ kind: "gift", campaignId: null, amountCents: "300" }]);

  const filters = { ...period, type: "expense", category: "Supplies", campaignId: campaign };
  const response = await exportRoute(new Request(`https://example.invalid/ledger/export?${new URLSearchParams(filters)}`, {
    headers: { "x-test-user": admin },
  }), { params: Promise.resolve({ tenantId: tenant }) });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toContain("ministry-ledger.csv");
  const csv = parseCsv(await response.text());
  const campaignName = (await fixture.admin.query("select name from campaigns where id = $1", [campaign])).rows[0].name as string;
  expect(csv.ok && csv.headers).toEqual(["Date", "Type", "Entry", "Category", "Project", "Fundraiser", "Amount", "Currency", "Note", "Voided"]);
  expect(csv.ok && csv.rows).toEqual([
    // Names in place of ids, and the amount as a decimal beside its currency.
    [input.date, "Expense", "Expense", input.category, campaignName, "", "1.80", "EUR", "'=synthetic note", ""],
  ]);
  expect((await fixture.admin.query("select actor_id, metadata from audit_logs where tenant_id = $1 and action = 'giving.ledger.export'", [tenant])).rows)
    .toEqual([{ actor_id: admin, metadata: { count: 1 } }]);
});

it("keeps expense mutations versioned and retry-safe, retains voids without affecting totals, and audits each success", async () => {
  const key = randomUUID();
  const raw = { category: "Operations", campaignId: campaign };
  const origin = "https://example.invalid";
  const addresses = readSiteAddresses({ BETTER_AUTH_URL: origin });
  const create = (requestOrigin: string) => siteAddressScope.run(addresses, () => createExpenseRoute(new Request(`${origin}/expenses`, {
    method: "POST", headers: { origin: requestOrigin, "x-test-user": owner, "idempotency-key": key },
    body: JSON.stringify({ ...input, ...raw }),
  }), { params: Promise.resolve({ tenantId: tenant }) }));
  expect((await create("https://other.example.invalid")).status).toBe(403);
  const response = await create(origin);
  expect(response.status).toBe(200);
  const created: { id: string; version: number } = await response.json();
  expect(await expense(raw, owner, tenant, key)).toEqual(created);
  await expect(expense({ ...raw, amountCents: "200" }, owner, tenant, key)).rejects.toMatchObject({ status: 409 });
  await expect(changeMinistryExpense(fixture.db, owner, tenant, created.id, { action: "edit", version: 2, amountCents: "190" })).rejects.toMatchObject({ status: 409 });
  const editResponse = await siteAddressScope.run(addresses, () => changeExpenseRoute(new Request(`${origin}/expenses/${created.id}`, {
    method: "PATCH", headers: { origin, "x-test-user": admin },
    body: JSON.stringify({ action: "edit", version: 1, amountCents: "210", campaignId: null }),
  }), { params: Promise.resolve({ tenantId: tenant, expenseId: created.id }) }));
  expect(editResponse.status).toBe(200);
  expect(await editResponse.json()).toEqual({ id: created.id, version: 2 });
  const attempts = await Promise.allSettled([
    changeMinistryExpense(fixture.db, owner, tenant, created.id, { action: "void", version: 2 }),
    changeMinistryExpense(fixture.db, owner, tenant, created.id, { action: "void", version: 2 }),
  ]);
  expect(attempts.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(attempts.find((result) => result.status === "rejected")?.reason).toMatchObject({ status: 409 });
  await expect(changeMinistryExpense(fixture.db, owner, tenant, created.id, { action: "edit", version: 3, note: null })).rejects.toMatchObject({ status: 409 });
  await expect(asApp(owner, tenant, sql`update ministry_expenses set voided_at = null, version = 4 where id = ${created.id}`))
    .rejects.toMatchObject({ cause: { code: "23514" } });
  await expect(asApp(owner, tenant, sql`delete from ministry_expenses where id = ${created.id}`))
    .rejects.toMatchObject({ cause: { code: "42501" } });

  const page = await listMinistryLedger(fixture.db, owner, tenant, { category: "Operations" });
  expect(page.entries).toMatchObject([{ id: created.id, campaignId: null, amountCents: "210", version: 3, voidedAt: expect.any(String) }]);
  expect(page.totals).toEqual([{ currency: "EUR", incomeCents: "0", expenseCents: "0", netCents: "0" }]);
  expect((await fixture.admin.query(`select action, actor_id, metadata from audit_logs
    where tenant_id = $1 and target_id = $2 order by (metadata->>'version')::int`, [tenant, created.id])).rows).toEqual([
    { action: "giving.expense.create", actor_id: owner, metadata: { version: 1, fields: ["amountCents", "spentOn", "category", "currency", "note", "campaignId"] } },
    { action: "giving.expense.edit", actor_id: admin, metadata: { version: 2, fields: ["amountCents", "campaignId"] } },
    { action: "giving.expense.void", actor_id: owner, metadata: { version: 3, fields: ["voidedAt"] } },
  ]);
  expect((await asApp(outsider, other, sql`select id from audit_logs where target_id = ${created.id}`)).rows).toEqual([]);

});

it("searches the whole ledger on the server: rows and count narrow, totals do not, and another ministry's rows never match", async () => {
  const db = fixture.db;
  await expense({ note: "Hall for 100% of December", amountCents: "80000" });
  await expense({ note: "Other ministry hall" }, outsider, other);
  const all = await listMinistryLedger(db, owner, tenant, {});
  const hall = await listMinistryLedger(db, owner, tenant, { q: "hall FOR", limit: "1" });
  expect(hall.count).toBe(1);
  expect(hall.entries).toMatchObject([{ note: "Hall for 100% of December" }]);
  expect(hall.totals).toEqual(all.totals);
  expect((await listMinistryLedger(db, owner, tenant, { q: "800.00" })).count).toBe(1);
  // Wildcards are ordinary characters.
  expect((await listMinistryLedger(db, owner, tenant, { q: "100%" })).count).toBe(1);
  expect((await listMinistryLedger(db, owner, tenant, { q: "1_0%" })).count).toBe(0);
  // By project and by fundraiser name.
  expect((await listMinistryLedger(db, owner, tenant, { q: "Outreach" })).count).toBeGreaterThan(0);
  expect((await listMinistryLedger(db, owner, tenant, { q: "General Fund" })).count).toBeGreaterThan(0);
  await expect(listMinistryLedger(db, member, tenant, { q: "hall" })).rejects.toMatchObject({ status: 403 });
});

it("orders Recent by when an entry was recorded, over the whole ledger", async () => {
  const db = fixture.db;
  await expense({ note: "Dated long ago, written last", amountCents: "100", date: "2020-01-05" });
  const byDay = await listMinistryLedger(db, owner, tenant, { limit: "1" });
  const recent = await listMinistryLedger(db, owner, tenant, { sort: "recorded", limit: "1" });
  expect(recent.entries).toMatchObject([{ note: "Dated long ago, written last" }]);
  expect(byDay.entries[0]!.note).not.toBe("Dated long ago, written last");
  expect(recent.count).toBe(byDay.count);
  await expect(listMinistryLedger(db, owner, tenant, { sort: "amount" })).rejects.toThrow();
});

it("enforces role and ministry isolation at the routes, service, and PostgreSQL policy", async () => {
  const id = (await expense()).id;
  await expense({}, outsider, other);
  const url = "https://example.invalid/ledger";
  const context = { params: Promise.resolve({ tenantId: tenant }) };
  expect((await ledgerRoute(new Request(url), context)).status).toBe(401);
  for (const user of [member, collaborator, outsider]) {
    const request = new Request(url, { headers: { "x-test-user": user } });
    expect((await ledgerRoute(request, context)).status).toBe(403);
    expect((await exportRoute(request, context)).status).toBe(403);
    await expect(expense({}, user)).rejects.toMatchObject({ status: 403 });
    await expect(changeMinistryExpense(fixture.db, user, tenant, id, { action: "void", version: 1 })).rejects.toMatchObject({ status: 403 });
  }
  await expect(expense({ campaignId: otherCampaign })).rejects.toMatchObject({ status: 404 });
  await expect(changeMinistryExpense(fixture.db, outsider, other, id, { action: "void", version: 1 })).rejects.toMatchObject({ status: 404 });
  expect(await exportMinistryLedger(fixture.db, outsider, other, {})).not.toContain(id);

  const rows = sql`select id from ministry_expenses where id = ${id}`;
  expect((await asApp(owner, tenant, rows)).rows).toEqual([{ id }]);
  for (const [user, workspace] of [[member, tenant], [collaborator, tenant], [outsider, other]]) {
    expect((await asApp(user, workspace, rows)).rows).toEqual([]);
    expect((await asApp(user, workspace, sql`update ministry_expenses set version = 2 where id = ${id}`)).rowCount).toBe(0);
    await expect(asApp(user, workspace, sql`insert into ministry_expenses
      (tenant_id, spent_on, category, amount_cents, currency, idempotency_key, fingerprint)
      values (${tenant}, '2026-01-11', 'Travel', 1, 'EUR', 'test', 'test')`)).rejects.toMatchObject({ cause: { code: "42501" } });
  }
  await expect(asApp(owner, tenant, sql`update ministry_expenses set campaign_id = ${otherCampaign}, version = 2 where id = ${id}`))
    .rejects.toMatchObject({ cause: { code: "23503" } });
  const { rows: policies } = await fixture.admin.query("select relrowsecurity, relforcerowsecurity from pg_class where oid = 'public.ministry_expenses'::regclass");
  expect(policies).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);
});

it("sends chart figures under the list's filters, per currency, counting voids and corrections like the totals", async () => {
  const db = fixture.db;
  const ministry = (await createLegacyWorkspace(db, owner, "Ledger charts")).tenantId;
  await putMember(db, owner, ministry, `${member}@example.invalid`, "member");
  const outreach = (await createCampaign(db, owner, ministry, { name: "Charts outreach", type: "conference" }, randomUUID())).id;
  const fundEur = (await createFundraising(db, owner, ministry, { title: "Charts EUR", campaignId: outreach, goalCents: "1000", currency: "EUR" }, randomUUID())).id;
  const fundUsd = (await createFundraising(db, owner, ministry, { title: "Charts USD", goalCents: "1000", currency: "USD" }, randomUUID())).id;
  const spend = (overrides: object) => expense(overrides, owner, ministry);
  const gift = await recordGift(db, owner, ministry, fundEur, { amountCents: "1000", giftDate: "2026-02-10", confirmed: true }, randomUUID());
  // The correction's reversal counts on the day of the gift it corrects, the replacement on its own date.
  await correctGift(db, owner, ministry, fundEur, gift.id, { reason: "wrong_amount", replacementCents: "700", replacementDate: "2026-03-05", confirmed: true }, randomUUID());
  await recordGift(db, owner, ministry, fundUsd, { amountCents: "300", giftDate: "2026-03-20", confirmed: true }, randomUUID());
  await spend({ category: "Rent", amountCents: "400", date: "2026-02-15", campaignId: outreach });
  const supplies = await spend({ category: "Supplies", amountCents: "150", date: "2026-03-01" });
  await changeMinistryExpense(db, owner, ministry, supplies.id, { action: "edit", version: 1, amountCents: "250" });
  const travel = await spend({ category: "Travel", amountCents: "999", date: "2026-03-02" });
  await changeMinistryExpense(db, owner, ministry, travel.id, { action: "void", version: 1 });
  await spend({ category: "Rent", amountCents: "50", date: "2026-03-03", currency: "USD" });
  // Another ministry's entries in the same months never reach these figures.
  await expense({ category: "Rent", amountCents: "7777", date: "2026-03-03" }, outsider, other);

  const month = (currency: string, at: string, incomeCents: string, expenseCents: string) => ({ currency, month: at, incomeCents, expenseCents });
  const period = { from: "2026-02-01", to: "2026-03-31" };
  const page = await listMinistryLedger(db, owner, ministry, period);
  expect(page.monthly).toEqual([
    month("EUR", "2026-02", "0", "400"), month("EUR", "2026-03", "700", "250"),
    month("USD", "2026-02", "0", "0"), month("USD", "2026-03", "300", "50"),
  ]);
  expect(page.categories).toEqual([
    { currency: "EUR", category: "Rent", expenseCents: "400" }, { currency: "EUR", category: "Supplies", expenseCents: "250" },
    { currency: "USD", category: "Rent", expenseCents: "50" },
  ]);
  // The months add up to the totals in each currency, and paging does not change them.
  for (const total of page.totals) {
    const rows = page.monthly.filter((row) => row.currency === total.currency);
    expect(String(rows.reduce((sum, row) => sum + BigInt(row.incomeCents), 0n))).toBe(total.incomeCents);
    expect(String(rows.reduce((sum, row) => sum + BigInt(row.expenseCents), 0n))).toBe(total.expenseCents);
  }
  const paged = await listMinistryLedger(db, owner, ministry, { ...period, limit: "1", offset: "2" });
  expect({ monthly: paged.monthly, categories: paged.categories, totals: paged.totals }).toEqual({ monthly: page.monthly, categories: page.categories, totals: page.totals });

  // Type, category and campaign filters apply to the chart figures exactly as to the list and totals.
  const rent = await listMinistryLedger(db, owner, ministry, { ...period, type: "expense", category: "Rent" });
  expect(rent.monthly).toEqual([month("EUR", "2026-02", "0", "400"), month("EUR", "2026-03", "0", "0"), month("USD", "2026-02", "0", "0"), month("USD", "2026-03", "0", "50")]);
  expect(rent.categories).toEqual([{ currency: "EUR", category: "Rent", expenseCents: "400" }, { currency: "USD", category: "Rent", expenseCents: "50" }]);
  const income = await listMinistryLedger(db, owner, ministry, { ...period, type: "income" });
  expect(income.categories).toEqual([]);
  expect(income.monthly).toEqual([month("EUR", "2026-02", "0", "0"), month("EUR", "2026-03", "700", "0"), month("USD", "2026-02", "0", "0"), month("USD", "2026-03", "300", "0")]);
  const campaignOnly = await listMinistryLedger(db, owner, ministry, { ...period, campaignId: outreach });
  expect(campaignOnly.monthly).toEqual([month("EUR", "2026-02", "0", "400"), month("EUR", "2026-03", "700", "0")]);
  expect(campaignOnly.totals).toEqual([{ currency: "EUR", incomeCents: "700", expenseCents: "400", netCents: "300" }]);
  const march = await listMinistryLedger(db, owner, ministry, { from: "2026-03-01", to: "2026-03-31" });
  expect(march.monthly.map((row) => row.month)).toEqual(["2026-03", "2026-03"]);
  expect((await listMinistryLedger(db, owner, ministry, { from: "2030-01-01", to: "2030-12-31" }))).toMatchObject({ count: 0, totals: [], monthly: [], categories: [] });

  // Without a date filter: the 12 months up to the current one; older entries count in the totals and categories but are not charted.
  await spend({ category: "Archive", amountCents: "10", date: "2020-01-05" });
  const all = await listMinistryLedger(db, owner, ministry, {});
  const eurMonths = all.monthly.filter((row) => row.currency === "EUR");
  expect(eurMonths).toHaveLength(12);
  // The correction was made this month but counts in February, the month of its gift, so nothing shows here.
  expect(eurMonths.at(-1)).toEqual(month("EUR", all.currentMonth, "0", "0"));
  expect(all.monthly.some((row) => row.month === "2020-01")).toBe(false);
  expect(all.categories).toContainEqual({ currency: "EUR", category: "Archive", expenseCents: "10" });

  // The route returns the same figures; members and other ministries are refused (giving read rules unchanged).
  const context = { params: Promise.resolve({ tenantId: ministry }) };
  const response = await ledgerRoute(new Request(`https://example.invalid/ledger?${new URLSearchParams(period)}`, { headers: { "x-test-user": admin } }), context);
  expect(response.status).toBe(403);
  const owned = await ledgerRoute(new Request(`https://example.invalid/ledger?${new URLSearchParams(period)}`, { headers: { "x-test-user": owner } }), context);
  expect(owned.status).toBe(200);
  expect(await owned.json()).toMatchObject({ monthly: page.monthly, categories: page.categories, currentMonth: page.currentMonth });
  for (const user of [member, outsider]) {
    expect((await ledgerRoute(new Request("https://example.invalid/ledger", { headers: { "x-test-user": user } }), context)).status).toBe(403);
    await expect(listMinistryLedger(db, user, ministry, {})).rejects.toMatchObject({ status: 403 });
  }
  expect((await listMinistryLedger(db, outsider, other, period)).categories).toEqual([{ currency: "EUR", category: "Rent", expenseCents: "7777" }]);
});

it("compares only filtered ledger spend with the matching campaign budget currency", async () => {
  const db = fixture.db;
  const budgetCampaign = (await createCampaign(db, owner, tenant, { name: "Budget campaign", type: "conference" }, randomUUID())).id;
  await fixture.admin.query(
    "insert into campaign_drafts (tenant_id, created_by, client_key, status, type, name, budget, outreach, campaign_id, finished_at) values ($1,$2,$3,'finished','conference','Budget campaign',$4,'{}',$5,now())",
    [tenant, owner, randomUUID(), { currency: "EUR" }, budgetCampaign],
  );
  await fixture.admin.query(
    "insert into campaign_budget_lines(tenant_id,campaign_id,category,planned_cents,currency,created_by) values ($1,$2,'administration',1000,'EUR',$3), ($1,$2,'other',500,'EUR',$3), ($4,$5,'administration',999,'USD',$6)",
    [tenant, budgetCampaign, owner, other, otherCampaign, outsider],
  );
  await fixture.admin.query(
    "insert into campaign_expenses(tenant_id,campaign_id,spent_on,category,amount_cents,currency,description,recorded_by) values ($1,$2,$3,'administration',180,'EUR','Same synthetic spend',$4)",
    [tenant, budgetCampaign, input.date, owner],
  );
  await expense({ category: "administration", campaignId: budgetCampaign });
  await expense({ category: "administration", campaignId: budgetCampaign, currency: "USD", amountCents: "275" });
  await expense({ category: "administration", campaignId: budgetCampaign, date: "2026-02-01", amountCents: "30" });
  const voided = await expense({ category: "administration", campaignId: budgetCampaign, amountCents: "50" });
  await changeMinistryExpense(db, owner, tenant, voided.id, { action: "void", version: 1 });

  const filters = { campaignId: budgetCampaign, category: "administration", from: input.date, to: input.date, limit: "1" };
  const query = (actor: string, scope: string) => ledgerRoute(new Request(
    `https://example.invalid/ledger?${new URLSearchParams(filters)}`, { headers: { "x-test-user": actor } }),
    { params: Promise.resolve({ tenantId: scope }) },
  );
  const response = await query(owner, tenant);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    count: 3,
    entries: [expect.anything()],
    totals: [
      expect.objectContaining({ currency: "EUR", expenseCents: "180" }),
      expect.objectContaining({ currency: "USD", expenseCents: "275" }),
    ],
    campaignBudgets: [{ campaignId: budgetCampaign, currency: "EUR", budgetCents: "1000", actualCents: "180", remainingCents: "820" }],
  });
  const full = await listMinistryLedger(db, owner, tenant, { campaignId: budgetCampaign });
  const budget = await getCampaignBudget(db, owner, tenant, budgetCampaign);
  expect(budget.totals).toMatchObject({ plannedCents: "1500", spentCents: full.campaignBudgets[0].actualCents });
  expect(full.campaignBudgets).toEqual([{ campaignId: budgetCampaign, currency: "EUR", budgetCents: "1500", actualCents: "210", remainingCents: "1290" }]);
  expect((await listMinistryLedger(db, owner, tenant, { ...filters, type: "income" })).campaignBudgets)
    .toEqual([{ campaignId: budgetCampaign, currency: "EUR", budgetCents: "1000", actualCents: "0", remainingCents: "1000" }]);
  expect((await listMinistryLedger(db, owner, tenant, {})).campaignBudgets.map(row => row.campaignId)).not.toContain(otherCampaign);
  expect(await (await query(outsider, other)).json()).toMatchObject({ campaignBudgets: [], count: 0 });
  expect((await query(outsider, tenant)).status).toBe(403);
  expect((await query(member, tenant)).status).toBe(403);
  expect((await query(collaborator, tenant)).status).toBe(403);
});

it("dates a ministry's own records by its time zone's day, not the server's", async () => {
  const db = fixture.db;
  const ministry = (await createLegacyWorkspace(db, owner, "Ledger far east")).tenantId;
  await updateWorkspaceTimeZone(db, owner, ministry, { timeZone: "Pacific/Kiritimati" });
  const fund = (await createFundraising(db, owner, ministry, { title: "Far east", goalCents: "1000", currency: "EUR" }, randomUUID())).id;
  const gift = await recordGift(db, owner, ministry, fund, { amountCents: "600", giftDate: "2026-11-20", confirmed: true }, randomUUID());
  // Noon UTC on 31 December is already 1 January in Kiritimati (UTC+14).
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
  try {
    // A refund counts on the day it is made (a correction would count on its gift's day).
    await correctGift(db, owner, ministry, fund, gift.id, { reason: "refunded", confirmed: true }, randomUUID());
    const page = await listMinistryLedger(db, owner, ministry, {});
    expect(page.entries.map((entry) => entry.date).sort()).toEqual(["2026-11-20", "2027-01-01"]);
    expect(page.currentMonth).toBe("2027-01");
    expect(page.monthly.at(-1)).toMatchObject({ month: "2027-01", incomeCents: "-600" });
  } finally {
    vi.useRealTimers();
  }
});

it("names the giver on a gift row only for a reader of donors", async () => {
  const db = fixture.db;
  const ministry = (await createLegacyWorkspace(db, owner, "Ledger givers")).tenantId;
  const fund = (await createFundraising(db, owner, ministry, { title: "Givers", goalCents: "1000", currency: "EUR" }, randomUUID())).id;
  await recordGift(db, owner, ministry, fund, { amountCents: "600", giftDate: "2026-02-10", supporterName: "Synthetic Giver", confirmed: true }, randomUUID());
  await expense({ date: "2026-02-11" }, owner, ministry);
  const rows = (await listMinistryLedger(db, owner, ministry, {})).entries;
  expect(rows.find((row) => row.kind === "gift")).toMatchObject({ donorName: "Synthetic Giver" });
  expect(rows.find((row) => row.kind === "expense")).not.toHaveProperty("donorName");
});

it("lists this year's givers: the first gift over every currency, a refund on its own day and a correction on its gift's", async () => {
  const db = fixture.db;
  const ministry = (await createLegacyWorkspace(db, owner, "Givers across years")).tenantId;
  const fund = async (currency: string) => (await createFundraising(db, owner, ministry, { title: `${currency} fund`, goalCents: "1000", currency }, randomUUID())).id;
  const eur = await fund("EUR"), usd = await fund("USD");
  const year = new Date().getUTCFullYear(), today = new Date().toISOString().slice(0, 10);
  const give = (fundraising: string, amountCents: string, giftDate: string, supporterName: string) =>
    recordGift(db, owner, ministry, fundraising, { amountCents, giftDate, supporterName, confirmed: true }, randomUUID());
  // Gave in EUR before, and only in USD now: not a first gift.
  await give(eur, "700", `${year - 1}-06-15`, "Earlier Giver");
  await give(usd, "300", today, "Earlier Giver");
  // Last year's gift refunded this year, next to a gift of this year: the money went back this year.
  const old = await give(usd, "9000", `${year - 1}-06-15`, "Refunded Giver");
  await correctGift(db, owner, ministry, usd, old.id, { reason: "refunded", confirmed: true }, randomUUID());
  await give(usd, "5000", today, "Refunded Giver");
  // Typed for this year, really last year: only the other gift of this year is left.
  const early = await give(usd, "50000", today, "Moved Back");
  await correctGift(db, owner, ministry, usd, early.id, { reason: "other", replacementCents: "50000", replacementDate: `${year - 1}-03-10`, confirmed: true }, randomUUID());
  await give(usd, "1000", today, "Moved Back");
  // Typed for last year, really this year.
  const late = await give(usd, "10000", `${year - 1}-03-10`, "Moved Forward");
  await correctGift(db, owner, ministry, usd, late.id, { reason: "other", replacementCents: "10000", replacementDate: today, confirmed: true }, randomUUID());

  const list = await listGivers(db, owner, ministry);
  expect(list.year).toBe(year);
  expect(list.givers.map(({ name, currency, cents, firstOn }) => ({ name, currency, cents, firstOn }))).toEqual([
    { name: "Moved Forward", currency: "USD", cents: "10000", firstOn: today },
    { name: "Moved Back", currency: "USD", cents: "1000", firstOn: `${year - 1}-03-10` },
    { name: "Earlier Giver", currency: "USD", cents: "300", firstOn: `${year - 1}-06-15` },
    { name: "Refunded Giver", currency: "USD", cents: "-4000", firstOn: today },
  ]);
  await expect(listGivers(db, member, ministry)).rejects.toThrow();
});

it("takes the givers' year from the ministry's clock and its currency from a fundraiser when nothing is given yet", async () => {
  const db = fixture.db;
  const ministry = (await createLegacyWorkspace(db, owner, "Givers at New Year")).tenantId;
  await updateWorkspaceTimeZone(db, owner, ministry, { timeZone: "Pacific/Auckland" });
  const fund = (await createFundraising(db, owner, ministry, { title: "EUR only", goalCents: "1000", currency: "EUR" }, randomUUID())).id;
  expect((await giftTotals(db, owner, ministry)).currency).toBe("EUR");
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    // Noon on 31 December in UTC is already 1 January in Auckland.
    vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
    await recordGift(db, owner, ministry, fund, { amountCents: "400", giftDate: "2027-01-01", supporterName: "New Year Giver", confirmed: true }, randomUUID());
    const list = await listGivers(db, owner, ministry);
    expect(list.year).toBe(2027);
    expect(list.givers.map((giver) => giver.name)).toEqual(["New Year Giver"]);
    expect((await giftTotals(db, owner, ministry)).thisYear).toEqual([{ currency: "EUR", cents: "400" }]);
  } finally {
    vi.useRealTimers();
  }
});

it("takes no new expense for an archived project, and still corrects the ones already there", async () => {
  const db = fixture.db;
  const closed = (await createCampaign(db, owner, tenant, { name: "Closed outreach", type: "conference" }, randomUUID())).id;
  const key = randomUUID(), body = { campaignId: closed };
  const before = await expense(body, owner, tenant, key);
  const outside = await expense();
  await fixture.admin.query("update campaigns set archived_at = now() where id = $1", [closed]);
  await expect(expense(body)).rejects.toMatchObject({ status: 409 });
  // A retry of what was saved while the project was open answers with it.
  expect((await expense(body, owner, tenant, key)).id).toBe(before.id);
  await expect(changeMinistryExpense(db, owner, tenant, outside.id, { action: "edit", version: outside.version, campaignId: closed })).rejects.toMatchObject({ status: 409 });
  await expect(changeMinistryExpense(db, owner, tenant, before.id, { action: "edit", version: before.version, campaignId: closed, amountCents: "190" })).resolves.toBeDefined();
});
