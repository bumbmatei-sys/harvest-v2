import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET } from "@/app/api/account/serving/route";
import { createContact } from "@/server/contacts";
import { assignFollowUpCase, transitionFollowUpCase } from "@/server/follow-up-cases";
import { listOpenShifts, listPersonalServing } from "@/server/personal-serving";
import { changeVolunteerRoster } from "@/server/volunteer-roster";
import { putMember } from "@/server/workspaces";
import { hc13Fixture } from "./hc13-fixture";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ctx.f.db }));
vi.mock("@/server/auth-instance", () => ({ getAuth: () => ({ api: {
  getSession: async () => actor ? { user: { id: actor } } : null,
} }) }));

let ctx: Awaited<ReturnType<typeof hc13Fixture>>, actor: string | null;
const member = "d-member", owner = "d-owner", event = randomUUID();
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const past = day(-2), future = day(2);
const times = (date: string) => ({ startsAt: date + "T10:00:00.000Z", endsAt: date + "T11:00:00.000Z" });

beforeAll(async () => {
  ctx = await hc13Fixture({ migrationOwner: true });
  const { f, tenantA, tenantB } = ctx;
  // One ministry outside UTC: the read returns each ministry's own zone.
  await f.admin.query("update workspaces set time_zone='America/New_York' where tenant_id=$1", [tenantA]);
  await putMember(f.db, "d-other", tenantB, member + "@example.test", "member");
  const { caseId } = await ctx.seedCase();
  await transitionFollowUpCase(f.db, owner, tenantA, caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(f.db, owner, tenantA, caseId, { assigneeId: member, version: 2 });
  const contact = await createContact(f.db, owner, tenantA, { name: "Synthetic contact", email: member + "@example.test" });
  await f.admin.query("insert into events(tenant_id,id,title,time_zone,starts_at,ends_at) values($1,$2,'Synthetic event','UTC',$3,$4)",
    [tenantA, event, times(future).startsAt, times(future).endsAt]);
  for (const [tenant, staff] of [[tenantA, owner], [tenantB, "d-other"]]) {
    const run = (input: unknown) => changeVolunteerRoster(f.db, staff, tenant, input);
    const roleId = (await run({ action: "role", name: "Welcome" })).id;
    const slot = async (title: string, date: string, eventId?: string) =>
      (await run({ action: "slot", roleId, title, ...times(date), needed: 2, eventId })).id;
    if (tenant === tenantB) {
      await run({ action: "assign", slotId: await slot("Earlier", past), userId: member });
      await run({ action: "assign", slotId: await slot("Old", day(-60)), userId: member });
      continue;
    }
    const volunteer = await run({ action: "volunteer", roleId, userId: member, startDate: future, note: "Private" });
    await run({ action: "assign", slotId: await slot("Later", future, event), volunteerId: volunteer.id });
    await run({ action: "assign", slotId: await slot("Owner only", future), userId: owner });
    const crm = await run({ action: "volunteer", roleId, contactId: contact.id, startDate: future });
    await run({ action: "assign", slotId: await slot("Contact only", future), volunteerId: crm.id });
  }
}, 120_000);
afterAll(async () => { await ctx?.f.close(); });

async function read(user: string | null, query = "", status = 200) {
  actor = user;
  const response = await GET(new Request("https://example.test/api/account/serving" + query));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.status).toBe(status);
  return response.json();
}

it("returns only owned shifts across ministries, excluding follow-up cases, contact matches and private fields", async () => {
  const common = { id: expect.any(String), slotId: expect.any(String), roleName: "Welcome", pending: null };
  expect(await read(member)).toEqual([
    { ...common, ministryId: ctx.tenantB, ministryName: "HC-13 B", title: "Earlier", ...times(past), status: "recent", timeZone: "UTC" },
    { ...common, ministryId: ctx.tenantA, ministryName: "HC-13 A", title: "Later", ...times(future), status: "upcoming", timeZone: "America/New_York" },
  ]);
  expect(await read(owner)).toEqual([expect.objectContaining({ title: "Owner only" })]);
  expect(await read("d-admin")).toEqual([]);
  expect(await read("d-stranger")).toEqual([]);
});

it("filters by status and inclusive service day before limiting", async () => {
  expect(await read(member, "?status=upcoming")).toEqual([expect.objectContaining({ title: "Later" })]);
  expect(await read(member, `?from=${past}&to=${past}&status=recent`)).toEqual([expect.objectContaining({ title: "Earlier" })]);
  expect(await listPersonalServing(ctx.f.db, member, { to: day(-50) })).toEqual([expect.objectContaining({ title: "Old" })]);
});

it("authenticates first and rejects invalid, repeated and unknown filters", async () => {
  await read(null, "?from=bad", 401);
  for (const query of ["from=2026-02-29", "to=bad", "from=2026-02-01&to=2026-01-01", "status=bad",
    "status=recent&status=upcoming", "userId=d-owner", "tenantId=other", "__proto__=x"]) await read(member, "?" + query, 400);
});

it("caps tied shifts globally and orders them consistently across ministries", async () => {
  const { f, tenantA, tenantB } = ctx;
  const user = "d-member2";
  await putMember(f.db, "d-other", tenantB, user + "@example.test", "member");
  for (const tenant of [tenantA, tenantB]) {
    await f.admin.query(`with added as (
      insert into volunteer_slots (tenant_id, role_id, title, starts_at, ends_at, service_date, needed)
      select tenant_id, id, 'Synthetic shift', $2, $3, $4, 1
      from volunteer_roles cross join generate_series(1, 55) where tenant_id = $1 and name = 'Welcome'
      returning tenant_id, id, role_id
    ) insert into volunteer_assignments (tenant_id, slot_id, role_id, user_id)
      select tenant_id, id, role_id, $5 from added`, [tenant, times(future).startsAt, times(future).endsAt, future, user]);
  }
  const rows = await listPersonalServing(f.db, user);
  expect(rows).toHaveLength(100);
  const keys = rows.map(row => row.ministryId + row.id);
  expect(keys).toEqual(keys.toSorted());
  expect(new Set(keys).size).toBe(100);
});

it("offers open shifts only where the roster lets the person sign up, and marks a shift they asked to leave", async () => {
  const run = (user: string, input: unknown) => changeVolunteerRoster(ctx.f.db, user, ctx.tenantA, input);
  const roleId = (await run(owner, { action: "role", name: "Welcome open" })).id;
  const add = async (title: string, date: string, open: boolean) => (await run(owner, { action: "slot", roleId, title, ...times(date), needed: 1, open })).id!;
  const free = await add("Open one", day(4), true);
  await add("Closed", day(4), false);
  await add("Started", day(-1), true);
  const full = await add("Full", day(5), true);
  await run(owner, { action: "assign", slotId: full, userId: owner });
  expect((await listOpenShifts(ctx.f.db, member)).map((shift) => [shift.slotId, shift.roleName, shift.timeZone])).toEqual([[free, "Welcome open", "America/New_York"]]);
  expect(await listOpenShifts(ctx.f.db, "d-stranger")).toEqual([]);

  await run(member, { action: "signup", slotId: free });
  expect(await listOpenShifts(ctx.f.db, member)).toEqual([]);
  await run(member, { action: "decline", slotId: free });
  expect((await listPersonalServing(ctx.f.db, member, { status: "upcoming" })).filter((shift) => shift.slotId === free).map((shift) => shift.pending)).toEqual(["decline"]);

  // A pending swap request holds the shift too.
  const swapped = await add("Swapped", day(6), true);
  await run(member, { action: "signup", slotId: swapped });
  await run(member, { action: "swap", slotId: swapped, replacementUserId: owner });
  expect((await listPersonalServing(ctx.f.db, member, { status: "upcoming" })).find((shift) => shift.slotId === swapped)?.pending).toBe("swap");
});
