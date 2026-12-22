import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { and, eq, sql } from "drizzle-orm";
import type { Pool } from "pg";
import { testDatabase } from "../database";
import { communities, users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { activeMemberCounts, createCommunity, getCommunity, listCommunities, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, leaveCommunity } from "../../src/server/community-joining";
import { withUser } from "../../src/server/tenancy";

// 0268: the kept active member count on each community. Synthetic data only.
const seedTenant = "00000000-0000-4000-8000-000000000268", seeded = "00000000-0000-4000-8000-0000000002a1", seededEmpty = "00000000-0000-4000-8000-0000000002a2";
const seedPeople = ["mc-seed-owner", "mc-seed-1", "mc-seed-2", "mc-seed-3", "mc-seed-4", "mc-seed-5"];
const owner = "mc-owner", outsider = "mc-outsider", people = Array.from({ length: 6 }, (_, index) => `mc-member-${index}`);
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, open: string, hidden: string;

// Before 0268 runs: one community with 3 active, 1 pending and 1 left member, and one with nobody.
async function seedBeforeMigration(admin: Pool) {
  await admin.query("insert into users(id,name,email,email_verified) select id, id, id || '@example.invalid', true from unnest($1::text[]) id", [seedPeople]);
  await admin.query("insert into workspaces(tenant_id,name,created_by) values($1,'Seed Ministry',$2)", [seedTenant, seedPeople[0]]);
  await admin.query("insert into communities(tenant_id,id,slug,name) values($1,$2,'seed-circle','Seed circle'),($1,$3,'seed-empty','Seed empty')", [seedTenant, seeded, seededEmpty]);
  await admin.query(`insert into community_memberships(tenant_id,community_id,user_id,role,status) values
    ($1,$2,$3,'owner','active'),($1,$2,$4,'member','active'),($1,$2,$5,'member','active'),($1,$2,$6,'member','pending'),($1,$2,$7,'member','left')`,
    [seedTenant, seeded, ...seedPeople.slice(0, 5)]);
}

const count = async (id: string) => (await f.admin.query("select member_count from communities where id = $1", [id])).rows[0].member_count as number;
const actual = async (id: string) => (await f.admin.query("select count(*)::int n from community_memberships where community_id = $1 and status = 'active'", [id])).rows[0].n as number;

async function community(slug: string, published: boolean) {
  const id = (await createCommunity(f.db, owner, tenant, { name: `Circle ${slug}`, slug })).id;
  if (published) {
    await updateCommunity(f.db, owner, tenant, id, { version: (await getCommunity(f.db, owner, tenant, id)).version, allowOpen: true, visibility: "listed" });
    await publishCommunity(f.db, owner, tenant, id, { version: (await getCommunity(f.db, owner, tenant, id)).version, published: true });
  }
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, beforeCommunityMemberCountsMigration: seedBeforeMigration });
  await f.db.insert(users).values([owner, outsider, ...people].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Count Ministry", "creator")).tenantId;
  open = await community("count-open", true);
  hidden = await community("count-hidden", false);
}, 180_000);
afterAll(async () => { await f?.close(); });

it("backfills the active members of communities that existed before the migration, and nobody else", async () => {
  expect(await count(seeded)).toBe(3);
  expect(await count(seededEmpty)).toBe(0);
});

it("keeps the count through joins, leaves, status changes and deletes, counting only active members", async () => {
  // The creator joins as the active owner in the same transaction that makes the community.
  expect(await count(open)).toBe(1);
  expect(await count(hidden)).toBe(1);
  for (const person of people) await enterCommunity(f.db, person, "count-open", { rulesVersion: 0, adult: true });
  expect(await count(open)).toBe(7);
  await leaveCommunity(f.db, people[0], "count-open", {});
  expect(await count(open)).toBe(6);
  // Status changes that do not cross 'active' leave it alone; ones that do move it by one.
  await f.admin.query("update community_memberships set status = 'removed' where community_id = $1 and user_id = $2", [open, people[0]]);
  expect(await count(open)).toBe(6);
  await f.admin.query("update community_memberships set status = 'banned' where community_id = $1 and user_id = $2", [open, people[1]]);
  expect(await count(open)).toBe(5);
  await f.admin.query("update community_memberships set status = 'active' where community_id = $1 and user_id = $2", [open, people[1]]);
  expect(await count(open)).toBe(6);
  await f.admin.query("update community_memberships set status = 'active', notify_likes = false where community_id = $1 and user_id = $2", [open, people[2]]);
  expect(await count(open)).toBe(6);
  await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,status) values($1,$2,$3,'pending')", [tenant, hidden, people[3]]);
  expect(await count(hidden)).toBe(1);
  // Deleting a membership (account erasure deletes them) takes an active one off and a left one changes nothing.
  await f.admin.query("delete from community_memberships where community_id = $1 and user_id = $2", [open, people[2]]);
  await f.admin.query("delete from community_memberships where community_id = $1 and user_id = $2", [open, people[0]]);
  expect(await count(open)).toBe(5);
  for (const id of [open, hidden, seeded, seededEmpty]) expect(await count(id)).toBe(await actual(id));
});

it("refuses a negative count", async () => {
  await expect(f.admin.query("update communities set member_count = -1 where id = $1", [open])).rejects.toMatchObject({ constraint: "community_member_count" });
});

// A count of 1 to 4 can point at one person, so no owner-side read carries the column: only activeMemberCounts gives a count, with small ones withheld.
it("leaves the count out of the ministry's reads and writes, and withholds small counts from the owner", async () => {
  const listed = await listCommunities(f.db, owner, tenant);
  expect(listed.map((c) => c.id).sort()).toEqual([open, hidden].sort());
  const detail = await getCommunity(f.db, owner, tenant, hidden);
  const saved = await updateCommunity(f.db, owner, tenant, hidden, { version: detail.version, tagline: "Small group" });
  const published = await publishCommunity(f.db, owner, tenant, open, { version: (await getCommunity(f.db, owner, tenant, open)).version, published: true });
  const created = await createCommunity(f.db, owner, tenant, { name: "Circle new", slug: "count-new" });
  for (const row of [...listed, detail, saved, published, created]) expect(row).not.toHaveProperty("memberCount");
  expect(await activeMemberCounts(f.db, owner, tenant, [open, hidden])).toEqual({ [open]: 5, [hidden]: null });
});

it("shows the count only to someone who may read the community, and the count flag opens nothing to the application", async () => {
  const read = (user: string, id: string) => withUser(f.db, user, (tx) => tx.select({ n: communities.memberCount }).from(communities).where(and(eq(communities.tenantId, tenant), eq(communities.id, id))));
  expect(await read(people[3], open)).toEqual([{ n: 5 }]);
  expect(await read(outsider, open)).toEqual([]);
  expect(await read(outsider, hidden)).toEqual([]);
  expect(await read(people[3], hidden)).toEqual([]);
  const forged = await withUser(f.db, outsider, async (tx) => {
    await tx.execute(sql`select set_config('app.community_member_count', ${`${tenant}/${hidden}`}, true)`);
    return tx.select({ n: communities.memberCount }).from(communities).where(eq(communities.id, hidden));
  });
  expect(forged).toEqual([]);
  // The application can neither run the trigger function nor write the count past its policies.
  await expect(withUser(f.db, outsider, (tx) => tx.execute(sql`select public.community_member_count_sync()`))).rejects.toThrow();
  const bumped = await withUser(f.db, outsider, async (tx) => {
    await tx.execute(sql`select set_config('app.community_member_count', ${`${tenant}/${open}`}, true)`);
    return tx.update(communities).set({ memberCount: 999 }).where(eq(communities.id, open)).returning({ id: communities.id });
  });
  expect(bumped).toEqual([]);
  expect(await count(open)).toBe(5);
});
