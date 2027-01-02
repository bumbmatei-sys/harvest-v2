import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GET as listRoute, POST as uploadRoute } from "../../src/app/api/workspaces/[tenantId]/giving/statements/route";
import { POST as reviewRoute } from "../../src/app/api/workspaces/[tenantId]/giving/statements/review/route";
import { changeMemberAccess } from "../../src/server/access";
import { createContact, eraseContact } from "../../src/server/contacts";
import { correctGeneralGift, recordGeneralGift } from "../../src/server/fundraising";
import { createGivingRecurrence, listGivingRecurrences } from "../../src/server/giving-recurrences";
import { withTenant } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-user");
    return id ? { user: { id } } : null;
  } } }),
}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const origin = "https://statement.example.invalid";
const mapping = { date: 0, amount: 1, currency: 2, reference: 3, counterpartyName: 4 };
const csv = (...rows: string[]) => ["Date,Amount,Currency,Description,Name,Other", ...rows].join("\n");
const review = (body: object, user = people.owner, tenantId = people.tenant) => reviewRoute(
  new Request(`${origin}/review`, { method: "POST", headers: { origin, "x-test-user": user, "content-type": "application/json" }, body: JSON.stringify(body) }),
  { params: Promise.resolve({ tenantId }) },
);
const confirm = (id: string, match: object = { kind: "new_gift" }) => ({ id, match });
const submit = (data: string, options: { action?: string; mapping?: object | null; user?: string; tenantId?: string; origin?: string } = {}) => {
  const form = new FormData();
  form.set("file", new File([data], "synthetic-statement-private.csv", { type: "text/csv" }));
  form.set("action", options.action ?? "import");
  if (options.mapping !== null) form.set("mapping", JSON.stringify(options.mapping ?? mapping));
  return uploadRoute(new Request(`${origin}/statements`, { method: "POST", headers: { origin: options.origin ?? origin, "x-test-user": options.user ?? people.owner }, body: form }),
    { params: Promise.resolve({ tenantId: options.tenantId ?? people.tenant }) });
};
const list = (user = people.owner, tenantId = people.tenant) => listRoute(new Request(`${origin}/statements`, {
  headers: { "x-test-user": user },
}), { params: Promise.resolve({ tenantId }) });

type ReviewRow = { id: string; reference: string; amountCents: string; giftDate: string; expiresAt: string;
  suggestion: { kind: string; confidence: string; recurrenceId?: string; contactId?: string; dueOn?: string } };
async function pending(reference: string) {
  const data = await (await list()).json() as { rows: ReviewRow[] };
  const row = data.rows.find((row) => row.reference === reference);
  expect(row).toBeDefined();
  return row!;
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "statement", "example.invalid");
}, 120_000);
afterEach(async () => {
  await fixture.admin.query("delete from rate_limits where key like 'giving-statement:%'");
  vi.restoreAllMocks();
});
afterAll(async () => { vi.unstubAllEnvs(); await fixture?.close(); });

it("inspects headers without storing the file or rows, maps semicolon and decimal-comma CSV, and drops outgoing and zero rows", async () => {
  const data = ["Memo;CCY;Payer;Value;Booking;Private", "Synthetic incoming;ron;Teodor Sample;12,55;10/12/2026;UNMAPPED-PRIVATE",
    "OUTGOING-PRIVATE;;Synthetic Outgoing;-4,20;invalid;XX00SYNTHETIC0000", "ZERO-PRIVATE;;;0;invalid;unmapped"].join("\n");
  const selected = { date: 4, amount: 3, currency: 1, reference: 0, counterpartyName: 2, dateFormat: "dmy" };
  const preview = await submit(data, { action: "inspect", mapping: null });
  expect(preview.status).toBe(200);
  expect(await preview.json()).toEqual({ headers: ["Memo", "CCY", "Payer", "Value", "Booking", "Private"], mapping: null });
  expect((await fixture.admin.query("select count(*)::int as n from giving_statement_rows")).rows[0].n).toBe(0);
  const network = noNetwork();
  expect(await (await submit(data, { mapping: selected, user: people.admin })).json()).toEqual({ staged: 1, dropped: 2, duplicates: 0 });
  expect(network).not.toHaveBeenCalled();
  const visible = await pending("Synthetic incoming");
  expect(visible).toMatchObject({ amountCents: "1255", giftDate: "2026-12-10", suggestion: { kind: "new_gift", confidence: "low" } });
  expect(Date.parse(visible.expiresAt) - Date.now()).toBeGreaterThan(30 * 86_400_000 - 60_000);
  expect(Date.parse(visible.expiresAt) - Date.now()).toBeLessThanOrEqual(30 * 86_400_000);
  expect(await (await submit(data, { action: "inspect", mapping: null })).json()).toMatchObject({ mapping: selected });
  expect(await (await submit(data, { mapping: null })).json()).toEqual({ staged: 0, dropped: 2, duplicates: 1 });
  expect((await pending("Synthetic incoming")).expiresAt).toBe(visible.expiresAt);
  expect(await (await submit(data, { action: "inspect", mapping: null, user: people.outsider, tenantId: people.other })).json()).toMatchObject({ mapping: null });
  const stored = await fixture.admin.query("select * from giving_statement_rows");
  expect(stored.rows).toHaveLength(1);
  expect(JSON.stringify(stored.rows)).not.toMatch(/PRIVATE|XX00SYNTHETIC|synthetic-statement-private\.csv/);
  expect((await fixture.admin.query("select count(*)::int as n from files")).rows[0].n).toBe(0);
  expect((await fixture.admin.query("select count(*)::int as n from crm_import_rows")).rows[0].n).toBe(0);
});

it("uses explicit suggestions for a recurring gift, a CRM person and an anonymous gift, and confirms a selection exactly once", async () => {
  const { db } = fixture, { owner, admin, tenant } = people;
  const donor = await createContact(db, owner, tenant, { name: "Ștefan Example" });
  const person = await createContact(db, owner, tenant, { name: "Synthetic CRM Person" });
  const recurrence = await createGivingRecurrence(db, owner, tenant, { contactId: donor.id, startsOn: "2026-12-01",
    amountCents: "1775", currency: "EUR", frequency: "monthly" });
  const data = csv('2026-12-08,17.75,EUR,"Synthetic recurrence, with comma",Example Stefan,private',
    '2026-12-08,"9,21",EUR,Synthetic person,Synthetic CRM Person,private', "2026-12-09,5.25,USD,Synthetic no donor,Synthetic Stranger,private");
  expect(await (await submit(data)).json()).toEqual({ staged: 3, dropped: 0, duplicates: 0 });
  const recurring = await pending("Synthetic recurrence, with comma"), crm = await pending("Synthetic person"), anonymous = await pending("Synthetic no donor");
  const recurringChoice = { kind: "recurring", recurrenceId: recurrence.id, dueOn: "2026-12-01" };
  const personChoice = { kind: "person", contactId: person.id };
  expect(recurring.suggestion).toMatchObject({ ...recurringChoice, confidence: "medium" });
  expect(crm.suggestion).toMatchObject({ ...personChoice, confidence: "medium" });
  expect(anonymous.suggestion).toEqual({ kind: "new_gift", confidence: "low" });
  expect((await fixture.admin.query("select id from giving_ledger_entries")).rowCount).toBe(0);
  const selection = { action: "confirm", rows: [confirm(recurring.id, recurringChoice), confirm(crm.id, personChoice), confirm(anonymous.id)] };
  const [first, retry] = await Promise.all([review(selection, admin), review(selection)]);
  expect(first.status).toBe(200);
  expect(retry.status).toBe(200);
  const confirmed = (await first.json()).confirmed as Array<{ id: string; giftId: string }>;
  expect(await retry.json()).toEqual({ confirmed });
  expect((await fixture.admin.query("select id from giving_ledger_entries")).rowCount).toBe(3);
  const { rows } = await fixture.admin.query("select * from giving_statement_rows where id = any($1)", [confirmed.map(({ id }) => id)]);
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row).toMatchObject({ gift_id: expect.any(String), gift_date: null, amount_cents: null,
    currency: null, reference: null, counterparty_name: null, fingerprint: null, expires_at: null });
  const recurringGift = confirmed.find(({ id }) => id === recurring.id)!.giftId;
  expect((await listGivingRecurrences(db, admin, tenant, new Date("2026-12-08T12:00Z"))).occurrences).toContainEqual(
    expect.objectContaining({ recurrenceId: recurrence.id, status: "settled", giftId: recurringGift }));
  await correctGeneralGift(db, owner, tenant, recurringGift, { confirmed: true, reason: "refunded" }, randomUUID());
  expect((await listGivingRecurrences(db, admin, tenant, new Date("2026-12-09T12:00Z"))).occurrences).toContainEqual(
    expect.objectContaining({ recurrenceId: recurrence.id, status: "expected", giftId: null }));
  expect(await (await submit(data)).json()).toEqual({ staged: 0, dropped: 0, duplicates: 3 });
  expect((await fixture.admin.query("select id from giving_ledger_entries where kind='gift'")).rowCount).toBe(3);
});

it("lets staff confirm a row with a person or a recurring schedule other than the suggestion, checked in the ministry, once", async () => {
  const { db } = fixture, { owner, admin, tenant, outsider, other } = people;
  const suggested = await createContact(db, owner, tenant, { name: "Synthetic Suggested" });
  const picked = await createContact(db, owner, tenant, { name: "Synthetic Picked" });
  const scheduled = await createContact(db, owner, tenant, { name: "Synthetic Scheduled" });
  const erased = await createContact(db, owner, tenant, { name: "Synthetic Erased" });
  const foreign = await createContact(db, outsider, other, { name: "Synthetic Foreign" });
  const schedule = await createGivingRecurrence(db, owner, tenant, { contactId: scheduled.id, startsOn: "2026-12-01", amountCents: "4200", currency: "GBP", frequency: "monthly" });
  const named = await createGivingRecurrence(db, owner, tenant, { supporterName: "Synthetic Name Only", startsOn: "2026-12-01", amountCents: "4200", currency: "GBP", frequency: "monthly" });
  const otherCurrency = await createGivingRecurrence(db, owner, tenant, { contactId: scheduled.id, startsOn: "2026-12-01", amountCents: "4200", currency: "USD", frequency: "monthly" });
  const foreignSchedule = await createGivingRecurrence(db, outsider, other, { contactId: foreign.id, startsOn: "2026-12-01", amountCents: "4200", currency: "GBP", frequency: "monthly" });
  await eraseContact(db, owner, tenant, erased.id);
  const data = csv("2026-12-08,7.10,GBP,Synthetic pick person,Synthetic Suggested,unused", "2026-12-08,42.00,GBP,Synthetic pick schedule,Someone Else,unused");
  expect(await (await submit(data)).json()).toEqual({ staged: 2, dropped: 0, duplicates: 0 });
  const personRow = await pending("Synthetic pick person"), scheduleRow = await pending("Synthetic pick schedule");
  expect(personRow.suggestion).toMatchObject({ kind: "person", contactId: suggested.id });
  // The suggestion path still refuses a different person as stale.
  expect(await (await review({ action: "confirm", rows: [confirm(personRow.id, { kind: "person", contactId: picked.id })] })).json()).toMatchObject({ details: { reason: "stale" } });
  // Erased, other-ministry or unknown people and schedules, a name-only schedule and a schedule in another currency are refused; nothing is recorded.
  for (const [match, status] of [[{ kind: "choose_person", contactId: erased.id }, 404], [{ kind: "choose_person", contactId: foreign.id }, 404],
    [{ kind: "choose_person", contactId: randomUUID() }, 404], [{ kind: "choose_recurring", recurrenceId: foreignSchedule.id }, 404],
    [{ kind: "choose_recurring", recurrenceId: named.id }, 404], [{ kind: "choose_recurring", recurrenceId: randomUUID() }, 404],
    [{ kind: "choose_recurring", recurrenceId: otherCurrency.id }, 400]] as const) {
    expect((await review({ action: "confirm", rows: [confirm(scheduleRow.id, match)] })).status, JSON.stringify(match)).toBe(status);
  }
  // Another ministry's staff cannot confirm this ministry's row, even naming its own person.
  expect((await review({ action: "confirm", rows: [confirm(personRow.id, { kind: "choose_person", contactId: foreign.id })] }, outsider, other)).status).toBe(404);
  expect((await fixture.admin.query("select id from giving_ledger_entries where tenant_id = $1 and gift_date = '2026-12-08' and currency = 'GBP'", [tenant])).rowCount).toBe(0);

  const selection = { action: "confirm", rows: [confirm(personRow.id, { kind: "choose_person", contactId: picked.id }),
    confirm(scheduleRow.id, { kind: "choose_recurring", recurrenceId: schedule.id })] };
  const first = await review(selection, admin);
  expect(first.status).toBe(200);
  const confirmed = (await first.json()).confirmed as Array<{ id: string; giftId: string }>;
  // Confirming again, or with a different pick, returns the same gifts and records nothing new.
  expect(await (await review(selection)).json()).toEqual({ confirmed });
  expect(await (await review({ action: "confirm", rows: [confirm(personRow.id, { kind: "choose_person", contactId: scheduled.id })] })).json())
    .toEqual({ confirmed: [confirmed.find(({ id }) => id === personRow.id)] });
  const { rows: gifts } = await fixture.admin.query(`select g.id, l.contact_id from giving_ledger_entries g join giving_contact_links l on (l.tenant_id, l.entry_id) = (g.tenant_id, g.id)
    where g.tenant_id = $1 and g.gift_date = '2026-12-08' and g.currency = 'GBP' order by g.amount_cents`, [tenant]);
  expect(gifts).toEqual([{ id: confirmed.find(({ id }) => id === personRow.id)!.giftId, contact_id: picked.id },
    { id: confirmed.find(({ id }) => id === scheduleRow.id)!.giftId, contact_id: scheduled.id }]);
  // The schedule's gift settles its due date.
  expect((await listGivingRecurrences(db, admin, tenant, new Date("2026-12-08T12:00Z"))).occurrences).toContainEqual(
    expect.objectContaining({ recurrenceId: schedule.id, status: "settled", giftId: confirmed.find(({ id }) => id === scheduleRow.id)!.giftId }));
});

it("skips a previously entered matching gift within the ministry and supports rejecting or ignoring rows", async () => {
  const { db } = fixture, { owner, tenant, outsider, other } = people;
  await recordGeneralGift(db, owner, tenant, { confirmed: true, giftDate: "2026-11-25", amountCents: "1850", currency: "RON",
    reference: "Synthetic manual", supporterName: "Synthetic Donor" }, randomUUID());
  const manual = csv("2026-11-25,18.50,RON,Synthetic manual,Synthetic Donor,unused");
  expect(await (await submit(manual)).json()).toEqual({ staged: 0, dropped: 0, duplicates: 1 });
  expect(await (await submit(manual, { user: outsider, tenantId: other })).json()).toEqual({ staged: 1, dropped: 0, duplicates: 0 });
  const data = csv("2026-11-25,11.50,RON,Synthetic discard,Unknown,unused", "2026-11-25,11.80,RON,Synthetic ignore,Unknown,unused");
  expect(await (await submit(data)).json()).toEqual({ staged: 2, dropped: 0, duplicates: 0 });
  for (const [action, reference] of [["reject", "Synthetic discard"], ["ignore", "Synthetic ignore"]]) {
    const { id } = await pending(reference);
    expect(await (await review({ action, ids: [id] })).json()).toEqual({ removed: 1 });
    expect(await (await review({ action: "confirm", rows: [confirm(id)] })).status).toBe(404);
  }
});

it("expires the review at 30 days and erases the unconfirmed payload through the restricted worker", async () => {
  const { tenant } = people;
  const data = csv("2026-12-10,2.50,EUR,Synthetic expires,Person,unused", "2026-12-10,2.60,EUR,Synthetic retains,Person,unused");
  expect((await submit(data)).status).toBe(200);
  const { id } = await pending("Synthetic expires");
  const retained = await pending("Synthetic retains");
  expect((await review({ action: "confirm", rows: [confirm(retained.id)] })).status).toBe(200);
  const unexpired = randomUUID();
  await fixture.admin.query(`insert into giving_statement_rows(tenant_id,id,gift_date,amount_cents,currency,fingerprint,expires_at)
    values ($1,$2,'2026-12-10',200,'EUR',repeat('a',64),now()+interval '1 hour')`, [tenant, unexpired]);
  await fixture.admin.query("update giving_statement_rows set expires_at = now() - interval '1 second' where id = $1", [id]);
  expect((await (await list()).json()).rows).not.toContainEqual(expect.objectContaining({ id }));
  expect((await review({ action: "confirm", rows: [confirm(id)] })).status).toBe(404);
  await expect(fixture.workerPool.query("select id from giving_statement_rows")).rejects.toMatchObject({ code: "42501" });
  const worker = await fixture.workerPool.connect();
  try {
    await worker.query("begin");
    await worker.query("select set_config('app.user_id','synthetic-worker-scope',true), set_config('app.retention_jobs','prior',true)");
    const { rows: [{ result }] } = await worker.query("select public.retention_run_rule('giving_statement_rows') as result");
    expect(result).toMatchObject({ deleted: 1, errorCode: null });
    const { rows: [scope] } = await worker.query("select current_setting('app.user_id') as actor, current_setting('app.retention_jobs') as retention");
    expect(scope).toEqual({ actor: "synthetic-worker-scope", retention: "prior" });
    await worker.query("commit");
  } finally { await worker.query("rollback"); worker.release(); }
  expect((await fixture.admin.query("select id from giving_statement_rows where id in ($1,$2)", [id, unexpired])).rows).toEqual([{ id: unexpired }]);
  expect((await fixture.admin.query("select id from giving_statement_rows where id = $1 and gift_id is not null", [retained.id])).rowCount).toBe(1);
});

it("enforces staff roles and ministry isolation in the API and the database", async () => {
  const { db } = fixture, { owner, admin, member, viewer, outsider, other, tenant } = people;
  const data = csv("2026-12-08,1.10,EUR,Synthetic scope,Person,unused");
  expect((await submit(data, { user: admin })).status).toBe(200);
  const row = await pending("Synthetic scope");
  expect((await list(owner)).status).toBe(200);
  expect((await list(admin)).status).toBe(200);
  for (const [user, role] of [[member, "member"], [viewer, "viewer"], [outsider, "outsider"]]) {
    expect((await list(user)).status, role).toBe(403);
    expect((await submit(data, { user })).status, role).toBe(403);
    expect((await review({ action: "confirm", rows: [confirm(row.id)] }, user)).status, role).toBe(403);
  }
  await changeMemberAccess(db, owner, tenant, { userId: viewer, role: "collaborator", grants: { giving: "manage", crm: "manage" } });
  expect((await submit(data, { user: viewer })).status).toBe(403);
  expect((await review({ action: "confirm", rows: [confirm(row.id)] }, outsider, other)).status).toBe(404);
  expect(await (await review({ action: "reject", ids: [row.id] }, outsider, other)).json()).toEqual({ removed: 0 });
  expect((await submit(data, { origin: "https://foreign.example.invalid" })).status).toBe(403);
  for (const [user, ministry] of [[member, tenant], [outsider, other]]) {
    const rows = await withTenant(db, user, ministry, "workspace:read", (tx) => tx.execute(sql`
      select id from giving_statement_rows where id = ${row.id}
    `));
    expect(rows.rows).toEqual([]);
  }
  const client = await fixture.admin.connect();
  try {
    await client.query(`SET ROLE "${fixture.migrationOwner}"`);
    expect((await client.query("select id from giving_statement_rows")).rows).toEqual([]);
  } finally { await client.query("RESET ROLE"); client.release(); }
});

it("bounds uploads and charges inspect, invalid CSV and import requests against one ministry budget", async () => {
  const tooMany = csv(...Array.from({ length: 5001 }, () => "2026-12-08,1.01,EUR,Synthetic overflow,Person,unused"));
  expect(await (await submit(tooMany)).json()).toMatchObject({ details: { reason: "too_many_rows" } });
  expect((await submit("x".repeat(5 * 1024 * 1024 + 1))).status).toBe(413);
  expect(await (await submit(csv("2026-12-08,1.01,EUR,\u0000,Person,unused"))).json()).toMatchObject({ details: { reason: "invalid_text" } });
  const data = csv("2026-12-08,1.01,EUR,Synthetic limit,Person,unused");
  for (let i = 0; i < 9; i++) expect((await submit(data, { action: "inspect", mapping: null })).status).toBe(200);
  const denied = await submit(data, { user: people.admin });
  expect(denied.status).toBe(429);
  expect(Number(denied.headers.get("retry-after"))).toBeGreaterThan(0);
  expect((await submit(data, { user: people.outsider, tenantId: people.other })).status).toBe(200);
});

it("preserves two identical-looking rows in one CSV and deduplicates them 1:1 on re-import", async () => {
  const row = "2026-12-11,15.00,EUR,Synthetic duplicate ref,Same Donor,unused";
  const data = csv(row, row);
  expect(await (await submit(data)).json()).toEqual({ staged: 2, dropped: 0, duplicates: 0 });
  const visible = ((await (await list()).json()) as { rows: ReviewRow[] }).rows
    .filter((item) => item.reference === "Synthetic duplicate ref");
  expect(visible).toHaveLength(2);
  expect(visible[0].id).not.toBe(visible[1].id);
  expect(await (await submit(data)).json()).toEqual({ staged: 0, dropped: 0, duplicates: 2 });
  const confirmed = await review({ action: "confirm", rows: visible.map((item) => confirm(item.id)) });
  expect(confirmed.status).toBe(200);
  const confirmedIds = ((await confirmed.json()) as { confirmed: Array<{ id: string; giftId: string }> }).confirmed;
  expect(new Set(confirmedIds.map((item) => item.giftId)).size).toBe(2);
  expect(await (await submit(data)).json()).toEqual({ staged: 0, dropped: 0, duplicates: 2 });
});


it("lets two gifts already entered by hand cover two identical lines, and one gift only one", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const enter = async (reference: string) => (await recordGeneralGift(db, owner, tenant, { confirmed: true, giftDate: "2026-11-27", amountCents: "2200", currency: "RON", reference, supporterName: "Twin Donor" }, randomUUID())).id;
  const lines = (reference: string) => csv(`2026-11-27,22.00,RON,${reference},Twin Donor,unused`, `2026-11-27,22.00,RON,${reference},Twin Donor,unused`);
  await enter("Synthetic pair"); await enter("Synthetic pair");
  expect(await (await submit(lines("Synthetic pair"))).json()).toEqual({ staged: 0, dropped: 0, duplicates: 2 });
  const single = await enter("Synthetic single");
  expect(await (await submit(lines("Synthetic single"))).json()).toEqual({ staged: 1, dropped: 0, duplicates: 1 });
  // The one left is a gift of its own: confirming it records it, not a link to the one already there.
  const left = await pending("Synthetic single");
  const confirmed = (await (await review({ action: "confirm", rows: [confirm(left.id)] })).json()) as { confirmed: Array<{ giftId: string }> };
  expect(confirmed.confirmed).toHaveLength(1);
  expect(confirmed.confirmed[0]!.giftId).not.toBe(single);
});

it("never lets a gift taken back as a mistake hide a second identical line, while a refunded one still counts", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const enter = async (reference: string) => (await recordGeneralGift(db, owner, tenant, { confirmed: true, giftDate: "2026-11-28", amountCents: "2300", currency: "RON", reference, supporterName: "Twin Donor" }, randomUUID())).id;
  const lines = (reference: string) => csv(`2026-11-28,23.00,RON,${reference},Twin Donor,unused`, `2026-11-28,23.00,RON,${reference},Twin Donor,unused`);
  const taken = async (reference: string, reason: string) => {
    await enter(reference);
    await correctGeneralGift(db, owner, tenant, await enter(reference), { reason, confirmed: true }, randomUUID());
    return (await submit(lines(reference))).json();
  };
  expect(await taken("Synthetic error", "entered_in_error")).toEqual({ staged: 1, dropped: 0, duplicates: 1 });
  expect(await taken("Synthetic amount", "wrong_amount")).toEqual({ staged: 1, dropped: 0, duplicates: 1 });
  expect(await taken("Synthetic refund", "refunded")).toEqual({ staged: 0, dropped: 0, duplicates: 2 });
});

it("lets a gift entered by hand cover the line no import has covered yet", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const line = "2026-11-29,24.00,RON,Synthetic later,Twin Donor,unused";
  expect(await (await submit(csv(line))).json()).toEqual({ staged: 1, dropped: 0, duplicates: 0 });
  const first = await pending("Synthetic later");
  expect((await review({ action: "confirm", rows: [confirm(first.id)] })).status).toBe(200);
  await recordGeneralGift(db, owner, tenant, { confirmed: true, giftDate: "2026-11-29", amountCents: "2400", currency: "RON", reference: "Synthetic later", supporterName: "Twin Donor" }, randomUUID());
  expect(await (await submit(csv(line, line))).json()).toEqual({ staged: 0, dropped: 0, duplicates: 2 });
});

it("lets a single gift taken back as a mistake cover no line at all, and a refunded one its line", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const alone = async (reference: string, reason: string) => {
    const gift = await recordGeneralGift(db, owner, tenant, { confirmed: true, giftDate: "2026-11-30", amountCents: "2500", currency: "RON", reference, supporterName: "Twin Donor" }, randomUUID());
    await correctGeneralGift(db, owner, tenant, gift.id, { reason, confirmed: true }, randomUUID());
    return (await submit(csv(`2026-11-30,25.00,RON,${reference},Twin Donor,unused`))).json();
  };
  expect(await alone("Synthetic alone", "entered_in_error")).toEqual({ staged: 1, dropped: 0, duplicates: 0 });
  expect(await alone("Synthetic returned", "refunded")).toEqual({ staged: 0, dropped: 0, duplicates: 1 });
});
