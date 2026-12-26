import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { ministryFeed, readMinistryFeed } from "../../src/server/notification-feed";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// The Free plan's two other answers (0419): a person's own join of a full community, and the owner's notices in the app. Synthetic people only.
// Exercises public.ministry_community_full through the join, and public.ministry_intake_tick through the owner's own notice read.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "full-owner", admin = "full-admin", joiner = "full-joiner";

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, admin, joiner].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Full ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${admin}@example.invalid`, "admin");
  const id = (await createCommunity(f.db, owner, tenant, { name: "Full study", slug: "full-study" })).id;
  await updateCommunity(f.db, owner, tenant, id, { version: (await getCommunity(f.db, owner, tenant, id)).version, allowOpen: true, visibility: "listed", rulesList: ["Be kind."] });
  await publishCommunity(f.db, owner, tenant, id, { version: (await getCommunity(f.db, owner, tenant, id)).version, published: true });
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("refuses a join of a full community only under the switch, and only for someone new", async () => {
  // 99 more members besides the owner: the Free limit of 100 is reached.
  await f.admin.query("insert into users(id,name,email,email_verified) select 'fill-'||n, 'Fill', 'fill-'||n||'@example.invalid', true from generate_series(1,99) n");
  await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status,joined_at) select c.tenant_id, c.id, 'fill-'||n, 'member', 'active', now() from communities c, generate_series(1,99) n where c.slug='full-study'");
  const join = () => enterCommunity(f.db, joiner, "full-study", { rulesVersion: 1, adult: true }).catch((error: unknown) => error);
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
  const refused = await join();
  expect(refused).toMatchObject({ status: 409, details: { reason: "full" } });
  expect((await f.admin.query("select count(*)::int n from community_memberships where user_id=$1", [joiner])).rows[0].n).toBe(0);
  // A member already there is not told it is full.
  expect(await enterCommunity(f.db, owner, "full-study", { rulesVersion: 1, adult: true })).toEqual({ outcome: "already_member" });
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "");
  expect(await join()).toEqual({ outcome: "joined" });
});

it("tells the owner in the app, not an admin, and marks the notice read", async () => {
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.plan_intake', '100', true)");
    await client.query("insert into contacts(tenant_id,name) select $1, 'Synthetic ' || n from generate_series(1,101) n", [tenant]);
    await client.query("commit");
  } finally { client.release(); }
  const plan = async (user: string) => (await ministryFeed(f.db, user, tenant)).items.filter((item) => item.source === "plan");
  expect(await plan(admin)).toEqual([]);
  const [notice] = await plan(owner);
  expect(notice).toMatchObject({ kind: "intake_started", unread: true, href: `/workspaces/${tenant}/home?settings=plan` });
  await readMinistryFeed(f.db, owner, tenant, { source: "plan", id: notice.id });
  expect((await plan(owner))[0].unread).toBe(false);
});

it("answers about a ministry only to that ministry's own transaction", async () => {
  await f.admin.query("update ministry_intake_grace set ends_at = now() - interval '1 minute'");
  expect((await f.pool.query("select public.ministry_intake_closed('ministry', $1) as c", [tenant])).rows[0].c).toBe(false);
  const client = await f.pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true)", [tenant]);
    expect((await client.query("select public.ministry_intake_closed('ministry', $1) as c", [tenant])).rows[0].c).toBe(true);
    await client.query("commit");
  } finally { client.release(); }
});
