import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// account_delete is patched by text in several migrations (request repeats, booking, staff roles). One person with something from each, deleted under a
// restricted migration owner: none of the patches lost another's part.
vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-joined-delete-secret-0123456789";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "jd-owner", leaver = "jd-leaver";

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, leaver].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Grace Church", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${leaver}@example.invalid`, "member");
}, 180_000);
afterAll(async () => { await f?.close(); });

it("removes the person's kept form keys, booking settings and ministry place together", async () => {
  await f.admin.query("insert into request_repeats(tenant_id,user_id,key,kind,fingerprint) values($1,$2,gen_random_uuid(),'synthetic',repeat('a',64))", [tenant, leaver]);
  await f.admin.query("insert into booking_members(tenant_id,user_id,offered,time_zone,hours) values($1,$2,true,'UTC','[]')", [tenant, leaver]);
  await f.admin.query("insert into booking_days_off(tenant_id,user_id,from_day,to_day) values($1,$2,current_date,current_date)", [tenant, leaver]);
  await f.admin.query(`insert into bookings(tenant_id,host_user_id,kind_name,minutes,place,break_minutes,address_hash,name,starts_at,ends_at,visitor_zone,status,request_id)
    values($1,$2,'x',30,'phone',0,'h','n',now() + interval '5 days',now() + interval '5 days 30 minutes','UTC','booked',gen_random_uuid())`, [tenant, leaver]);
  await deleteMyAccount(f.db, leaver, new Date(), { confirm: "DELETE" }, null);
  for (const [table, column] of [["request_repeats", "user_id"], ["booking_members", "user_id"], ["booking_days_off", "user_id"], ["workspace_members", "user_id"], ["bookings", "host_user_id"]])
    expect([table, (await f.admin.query(`select count(*)::int n from ${table} where ${column} = $1`, [leaver])).rows[0].n]).toEqual([table, 0]);
  // The visitor's meeting stays, waiting for an owner to give it to somebody else.
  expect((await f.admin.query("select host_user_id, status from bookings")).rows).toEqual([{ host_user_id: null, status: "booked" }]);
});
