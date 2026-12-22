import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { users } from "@/db/schema";
import { enterCommunity, leaveCommunity } from "@/server/community-joining";
import { moderateMember } from "@/server/community-moderation";
import { memberInvitation } from "@/server/community-member-invites";
import { createCommunity } from "@/server/communities";
import { createWorkspace } from "@/server/workspaces";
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
