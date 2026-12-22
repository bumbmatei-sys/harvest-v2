import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { users } from "@/db/schema";
import { enterCommunity, leaveCommunity } from "@/server/community-joining";
import { moderateMember } from "@/server/community-moderation";
import { memberInvitation } from "@/server/community-member-invites";
import { createCommunity, grantCommunityAccess } from "@/server/communities";
import { createWorkspace } from "@/server/workspaces";
import { deleteMyAccount } from "@/server/account-deletion";
import { testDatabase } from "../database";

// 0270. Joins and leaves of ONE community at the same time, on separate connections. The shared test pool has one connection, so it runs them
// one after another and cannot show a lock-order fault. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "parallel-owner", slug = "synthetic-parallel";
const people = (group: string) => Array.from({ length: 8 }, (_, index) => `parallel-${group}-${index}`);
const invited = people("invited"), walkIn = people("open"), second = people("second"), late = "parallel-late";
let f: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"], id: string, token: string;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://invites.example.invalid");
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-test-key-1234567");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, late, ...invited, ...walkIn, ...second].map((user) => ({ id: user, name: "Synthetic " + user, email: user + "@example.invalid", emailVerified: true })));
  const tenant = (await createWorkspace(f.db, owner, "Synthetic parallel ministry", "creator")).tenantId;
  id = (await createCommunity(f.db, owner, tenant, { name: "Synthetic parallel", slug })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true");
  await memberInvitation(f.db, owner, slug, "settings", { enabled: true });
  const link = await memberInvitation(f.db, owner, slug, "get");
  if (!("url" in link)) throw new Error("Missing invite URL");
  token = new URL(link.url).searchParams.get("invite")!;
  pool = new Pool({ connectionString: f.appURL, max: 8 });
  many = drizzle(pool, { schema }) as typeof many;
}, 180_000);
afterAll(async () => {
  await pool?.end();
  vi.unstubAllEnvs();
  await f?.close();
});

const counts = async () => (await f.admin.query(`select c.member_count as kept, (select count(*)::int from community_memberships m
  where m.community_id = c.id and m.status = 'active') as actual from communities c where c.id = $1`, [id])).rows[0] as { kept: number; actual: number };
const enter = (user: string, invite?: string) => enterCommunity(many, user, slug, { ...(invite ? { invite } : {}), rulesVersion: 0, adult: true });

it("lets many people join through one member's link at once", async () => {
  expect(await Promise.all(invited.map((user) => enter(user, token)))).toEqual(invited.map(() => ({ outcome: "joined" })));
  expect(await counts()).toEqual({ kept: 9, actual: 9 });
});

it("takes link joins, open joins and leaves of the same community at once", async () => {
  const outcomes = await Promise.all([...walkIn.map((user) => enter(user)), ...second.map((user) => enter(user, token)), ...invited.map((user) => leaveCommunity(many, user, slug, {}))]);
  expect(outcomes).toHaveLength(24);
  expect(await counts()).toEqual({ kept: 17, actual: 17 });
});

it("takes rejoins, the same person twice and removals by the host at once", async () => {
  // Those who left in the test before come back (half through the link), one new person arrives twice at once, and the host removes others.
  const back = invited.map((user, index) => enter(user, index % 2 ? token : undefined));
  const twice = [enter(late, token), enter(late, token)];
  const removed = walkIn.slice(0, 4).map((user) => moderateMember(many, owner, slug, { userId: user, action: "ban" }));
  const leaving = second.slice(0, 4).map((user) => leaveCommunity(many, user, slug, {}));
  const results = await Promise.allSettled([...back, ...twice, ...removed, ...leaving]);
  // Nothing may fail: a second request for the same join answers that the person is already a member.
  expect(results.filter((result) => result.status === "rejected").map((result) => String((result as PromiseRejectedResult).reason))).toEqual([]);
  const after = await counts();
  expect(after.kept).toBe(after.actual);
  expect(after.actual).toBe(17 + 8 + 1 - 4 - 4);
});

// Each race below is repeated in fresh communities: which request arrives first is not fixed.
let spares = 0;
async function newUsers(count: number) {
  const ids = Array.from({ length: count }, () => `parallel-spare-${++spares}`);
  await f.db.insert(users).values(ids.map((user) => ({ id: user, name: "Synthetic " + user, email: user + "@example.invalid", emailVerified: true })));
  return ids;
}
async function newCommunity() {
  const [host] = await newUsers(1), slug = `synthetic-race-${spares}`;
  const tenant = (await createWorkspace(f.db, host, "Synthetic race ministry " + spares, "creator")).tenantId;
  const community = (await createCommunity(f.db, host, tenant, { name: "Synthetic race", slug })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true where id = $1", [community]);
  await memberInvitation(f.db, host, slug, "settings", { enabled: true });
  const link = await memberInvitation(f.db, host, slug, "get");
  if (!("url" in link)) throw new Error("Missing invite URL");
  const token = new URL(link.url).searchParams.get("invite")!;
  return { host, slug, id: community, join: (user: string, invite = false) =>
    enterCommunity(many, user, slug, { ...(invite ? { invite: token } : {}), rulesVersion: 0, adult: true }) };
}
const exact = async (community: string) => {
  const row = (await f.admin.query(`select c.member_count as kept, (select count(*)::int from community_memberships m
    where m.community_id = c.id and m.status = 'active') as actual from communities c where c.id = $1`, [community])).rows[0] as { kept: number; actual: number };
  expect(row.kept).toBe(row.actual);
  return row.actual;
};
const reasons = (results: PromiseSettledResult<unknown>[]) => results.flatMap((result) => {
  if (result.status === "fulfilled") return [];
  let error = result.reason as { message?: string; code?: string; cause?: unknown };
  while (error.cause) error = error.cause as typeof error;
  return [`${error.code ?? ""} ${error.message ?? ""}`];
});

it("lets people in the same two communities delete their accounts while others join", async () => {
  const one = await newCommunity(), two = await newCommunity();
  const leavers = await newUsers(16), joiners = await newUsers(16);
  for (const [index, user] of leavers.entries()) {
    // Half joined one community first and half the other, so their rows are not stored in the same order.
    for (const community of index % 2 ? [two, one] : [one, two]) await community.join(user);
  }
  const results = await Promise.allSettled([
    ...leavers.map((user) => deleteMyAccount(many, user, new Date(), { confirm: "DELETE" }, null)),
    ...joiners.map((user, index) => (index % 2 ? one : two).join(user, index % 4 < 2)),
  ]);
  expect(reasons(results)).toEqual([]);
  expect(await exact(one.id)).toBe(1 + 8);
  expect(await exact(two.id)).toBe(1 + 8);
});

it("takes a host's ban while the same person is rejoining", async () => {
  const community = await newCommunity();
  for (let round = 0; round < 8; round++) {
    const [person] = await newUsers(1);
    await community.join(person);
    await leaveCommunity(many, person, community.slug, {});
    const results = await Promise.allSettled([community.join(person, true), moderateMember(many, community.host, community.slug, { userId: person, action: "ban" })]);
    expect(reasons(results).filter((reason) => reason.startsWith("40P01")), `round ${round}`).toEqual([]);
    await exact(community.id);
  }
});

it("takes the same person leaving and rejoining at once", async () => {
  const community = await newCommunity();
  const members = await newUsers(8);
  for (const user of members) await community.join(user);
  for (let round = 0; round < 3; round++) {
    const results = await Promise.allSettled(members.flatMap((user) => [leaveCommunity(many, user, community.slug, {}), community.join(user, true)]));
    expect(reasons(results).filter((reason) => reason.startsWith("40P01")), `round ${round}`).toEqual([]);
    await exact(community.id);
  }
});

// The ban race above rarely lines up, so this holds the order a ban takes (the person's membership, then the community through the count
// trigger) in another session while the same person rejoins through a link.
it("lets a removal that already holds the membership finish while that person rejoins through a link", async () => {
  const community = await newCommunity();
  const [person] = await newUsers(1);
  await community.join(person);
  await leaveCommunity(many, person, community.slug, {});
  await f.admin.query("begin");
  let joining: Promise<unknown> = Promise.resolve();
  try {
    await f.admin.query("select 1 from community_memberships where community_id = $1 and user_id = $2 for update", [community.id, person]);
    joining = community.join(person, true).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await f.admin.query("update community_memberships set status = 'active' where community_id = $1 and user_id = $2", [community.id, person]);
    await f.admin.query("update community_memberships set status = 'banned' where community_id = $1 and user_id = $2", [community.id, person]);
    await f.admin.query("commit");
  } finally { await f.admin.query("rollback").catch(() => undefined); }
  // Neither side was cancelled: the join waited, then was refused because the person is banned by now.
  expect(await joining).toMatchObject({ status: 409 });
  expect((await f.admin.query("select status from community_memberships where community_id = $1 and user_id = $2", [community.id, person])).rows[0].status).toBe("banned");
  await exact(community.id);
});

// 0271. An owner grants access to someone at the moment of that person's first join through a link: both create the same membership.
it("takes an owner's grant and the person's first link join at once", async () => {
  const community = await newCommunity();
  const tenant = (await f.admin.query("select tenant_id from communities where id = $1", [community.id])).rows[0].tenant_id as string;
  for (let round = 0; round < 16; round++) {
    const [person] = await newUsers(1);
    const results = await Promise.allSettled([community.join(person, true), grantCommunityAccess(many, community.host, tenant, community.id, { userId: person })]);
    expect(reasons(results), `round ${round}`).toEqual([]);
    expect((await f.admin.query("select status from community_memberships where community_id = $1 and user_id = $2", [community.id, person])).rows).toEqual([{ status: "active" }]);
    await exact(community.id);
  }
});
