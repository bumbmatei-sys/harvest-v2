import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";
import { correctionMinistries, sendCorrectionRequest } from "../../src/server/correction-requests";
import { createRightsRequest, listRightsRequests, updateRightsRequest } from "../../src/server/crm-rights-requests";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { withTenant, withUser } from "../../src/server/tenancy";

// Account deletion releases Office accounts, whose module is for the server only.
vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const ask = (user: string, tenantId: string, wrong = "My surname is misspelt", shouldBe = "Costa, not Coster", key: string = randomUUID()) =>
  sendCorrectionRequest(f.db, user, { tenantId, wrong, shouldBe, key });
const register = async (tenant: string) => (await f.admin.query("select * from crm_rights_requests where tenant_id=$1 order by received_at, id", [tenant])).rows;
const words = async (tenant: string) => (await f.admin.query("select * from crm_correction_notes where tenant_id=$1 order by created_at", [tenant])).rows;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "correction", "example.invalid");
});
afterAll(async () => { await f?.close(); });

it("offers only the person's own ministries, and nothing to someone who is signed out", async () => {
  expect((await correctionMinistries(f.db, p.member)).map((row) => row.tenantId)).toEqual([p.tenant]);
  expect((await correctionMinistries(f.db, p.outsider)).map((row) => row.tenantId)).toEqual([p.other]);
  expect(await correctionMinistries(f.db, "nobody")).toEqual([]);
});

it("sends one request into the ministry's Privacy requests, however often it is pressed", async () => {
  const key = randomUUID();
  await ask(p.member, p.tenant, undefined, undefined, key);
  await Promise.all([ask(p.member, p.tenant, undefined, undefined, key), ask(p.member, p.tenant)]);
  const rows = await register(p.tenant);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: "correction", verification: "pending", handler_id: null, contact_id: null, outcome: null });
  expect(rows[0].deadline > rows[0].received_at).toBe(true);
  // The register holds codes and dates only; the words sit beside it.
  expect(JSON.stringify(rows)).not.toContain("surname");
  const audit = (await f.admin.query("select action, actor_id, metadata from audit_logs where target_id=$1", [rows[0].id])).rows;
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ action: "privacy.rights_create", actor_id: p.member });
  expect(JSON.stringify(audit)).not.toContain("surname");
  const [listed] = (await listRightsRequests(f.db, p.owner, p.tenant, null)).requests;
  expect(listed).toMatchObject({ id: rows[0].id, wrong: "My surname is misspelt", shouldBe: "Costa, not Coster", personEmail: expect.stringContaining("@example.invalid") });
});

it("refuses a ministry the person does not belong to, and no other ministry sees it", async () => {
  await expect(ask(p.member, p.other)).rejects.toMatchObject({ status: 404 });
  await expect(ask("nobody", p.tenant)).rejects.toMatchObject({ status: 404 });
  expect(await register(p.other)).toHaveLength(0);
  expect((await listRightsRequests(f.db, p.outsider, p.other, null)).requests).toHaveLength(0);
  // Not even with the other ministry's context does the row come out.
  const seen = await withTenant(f.db, p.outsider, p.other, "workspace:read", (tx) => tx.execute(sql`select * from crm_correction_notes`));
  expect(seen.rows).toHaveLength(0);
  for (const actor of [p.member, p.viewer]) {
    const own = await withTenant(f.db, actor, p.tenant, "workspace:read", (tx) => tx.execute(sql`select * from crm_correction_notes`));
    expect(own.rows).toHaveLength(0);
  }
  // The application role cannot write beside the two functions.
  await expect(withUser(f.db, p.member, (tx) => tx.execute(sql`update crm_correction_notes set wrong = 'x'`))).rejects.toThrow();
});

it("keeps at most five open ones for a ministry, and drops the words when one is closed", async () => {
  for (let i = 0; i < 4; i++) await ask(p.member, p.tenant, `Wrong ${i}`, `Right ${i}`);
  await expect(ask(p.member, p.tenant, "A sixth", "One too many")).rejects.toMatchObject({ status: 429 });
  expect(await words(p.tenant)).toHaveLength(5);
  const first = (await listRightsRequests(f.db, p.owner, p.tenant, null)).requests[0];
  await updateRightsRequest(f.db, p.owner, p.tenant, { id: first.id, version: first.version, verification: "verified", outcome: "fulfilled" });
  expect(await words(p.tenant)).toHaveLength(4);
  expect(await register(p.tenant)).toHaveLength(5);
  // A request staff logged themselves is as before.
  expect(await createRightsRequest(f.db, p.owner, p.tenant, { kind: "correction" })).toMatchObject({ handlerId: p.owner });
  await ask(p.member, p.tenant, "A sixth", "Now there is room");
});

it("puts open words in the person's download and removes them with the account", async () => {
  const exported = (await withUser(f.db, p.member, (tx) => tx.execute<{ v: { data: { correctionRequests: { wrong: string }[] } } }>(sql`select public.account_export() as v`))).rows[0].v;
  expect(exported.data.correctionRequests.map((row) => row.wrong)).toContain("A sixth");
  const before = (await register(p.tenant)).length;
  await deleteMyAccount(f.db, p.member, new Date(), { confirm: "DELETE" }, null);
  expect(await words(p.tenant)).toHaveLength(0);
  expect(await register(p.tenant)).toHaveLength(before);
});
