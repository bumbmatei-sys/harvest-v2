import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";

// 0172 (crm_inactivity_review) backfills a review row for every live contact, stamps flags raised before it and adds the
// flag/flagged_at check. Seeded before 0172 and migrated as the NOBYPASSRLS migration owner.
const tenant = randomUUID(), flagged = randomUUID(), verified = randomUUID(), untracked = randomUUID(), erased = randomUUID();
let f: Awaited<ReturnType<typeof testDatabase>>;
let seededAt: Date;

beforeAll(async () => {
  f = await testDatabase({
    migrationOwner: true,
    async beforeCrmInactivityMigration(db) {
      await db.query("insert into users (id,name,email) values ('inactivity-upgrade-owner','Owner','inactivity-upgrade-owner@example.invalid')");
      await db.query("insert into workspaces (tenant_id,name,created_by) values ($1,'Upgrade ministry','inactivity-upgrade-owner')", [tenant]);
      await db.query(`insert into contacts (tenant_id,id,name,updated_at,erased_at) values
        ($1,$2,'Synthetic flagged',now()-interval '30 months',null),($1,$3,'Synthetic verified',now(),null),
        ($1,$4,'Synthetic untracked',now()-interval '30 months',null),($1,$5,'Synthetic erased',now()-interval '30 months',now())`,
        [tenant, flagged, verified, untracked, erased]);
      await db.query(`insert into retention_contact_reviews (tenant_id,contact_id,verified_at,review_due) values
        ($1,$2,now()-interval '30 months',true),($1,$3,now(),false)`, [tenant, flagged, verified]);
      seededAt = new Date();
    },
  });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("backfills every live contact, keeps verified dates, stamps earlier flags and enforces the flag check", async () => {
  expect(f.migrationOwner).toBeTruthy();
  const rows = (await f.admin.query("select contact_id, verified_at, review_due, flagged_at from retention_contact_reviews where tenant_id=$1", [tenant])).rows;
  const byId = new Map(rows.map((row) => [row.contact_id, row]));
  expect(rows).toHaveLength(3);
  expect(byId.get(flagged)).toMatchObject({ review_due: true, verified_at: expect.any(Date), flagged_at: expect.any(Date) });
  expect(byId.get(flagged).flagged_at.getTime()).toBeGreaterThanOrEqual(seededAt.getTime() - 1_000);
  expect(byId.get(verified)).toMatchObject({ review_due: false, verified_at: expect.any(Date), flagged_at: null });
  expect(byId.get(untracked)).toEqual({ contact_id: untracked, review_due: false, verified_at: null, flagged_at: null });
  expect(byId.has(erased)).toBe(false);
  const { rows: [check] } = await f.admin.query("select convalidated from pg_constraint where conname='retention_contact_review_flag'");
  expect(check).toEqual({ convalidated: true });
  // With the stamping trigger out of the way, the check itself still refuses a flag without a start, or a start without a flag.
  await f.admin.query("begin");
  try {
    await f.admin.query("set local session_replication_role = replica");
    await expect(f.admin.query("update retention_contact_reviews set review_due=false where contact_id=$1", [flagged])).rejects.toMatchObject({ code: "23514" });
  } finally { await f.admin.query("rollback"); }
  await f.admin.query("begin");
  try {
    await f.admin.query("set local session_replication_role = replica");
    await expect(f.admin.query("update retention_contact_reviews set review_due=true where contact_id=$1", [untracked])).rejects.toMatchObject({ code: "23514" });
  } finally { await f.admin.query("rollback"); }
});
