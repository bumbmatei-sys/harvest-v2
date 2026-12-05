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
import { changeMinistryExpense, createMinistryExpense, exportMinistryLedger, listMinistryLedger } from "../../src/server/ministry-ledger";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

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
  fixture = await testDatabase({ migrationOwner: true });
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
  expect(first).toMatchObject({ count: 6, limit: 1, offset: 0, entries: [{ id: corrected.reversalId, kind: "reversal", correctionOf: original.id }] });
  expect(second.entries[0].id).not.toBe(first.entries[0].id);
  expect(first.totals).toEqual([
    { currency: "EUR", incomeCents: "500", expenseCents: "180", netCents: "320" },
    { currency: "USD", incomeCents: "300", expenseCents: "400", netCents: "-100" },
  ]);
  expect(second.totals).toEqual(first.totals);

  const period = { from: "2026-01-11", to: "2026-01-11" };
  const campaignPage = await listMinistryLedger(db, owner, tenant, { ...period, campaignId: campaign });
  expect(campaignPage.entries.map((row) => row.id)).toEqual([eur.id, original.id]);
  expect(campaignPage.totals).toEqual([{ currency: "EUR", incomeCents: "600", expenseCents: "180", netCents: "420" }]);
  expect((await listMinistryLedger(db, owner, tenant, { fundraisingId: fundUsd })).entries).toMatchObject([{ kind: "gift", campaignId: null, amountCents: "300" }]);

  const filters = { ...period, type: "expense", category: "Supplies", campaignId: campaign };
  const page = await listMinistryLedger(db, owner, tenant, filters);
  const response = await exportRoute(new Request(`https://example.invalid/ledger/export?${new URLSearchParams(filters)}`, {
    headers: { "x-test-user": admin },
  }), { params: Promise.resolve({ tenantId: tenant }) });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toContain("ministry-ledger.csv");
  const csv = parseCsv(await response.text());
  expect(csv.ok && csv.rows).toEqual([
    [page.entries[0].id, "expense", "expense", input.date, input.category, campaign, "", "", "EUR", "180", "'=synthetic note", "1", ""],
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
    { action: "giving.expense.create", actor_id: owner, metadata: { version: 1 } },
    { action: "giving.expense.edit", actor_id: admin, metadata: { version: 2 } },
    { action: "giving.expense.void", actor_id: owner, metadata: { version: 3 } },
  ]);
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
