import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { withTenant, withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { hostedCommunity } from "../../src/server/community-joining";
import { emailHash, emailHint, hashSecret, newInviteToken } from "../../src/lib/community-listing";

vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>, a: string, b: string, open: string, hidden: string;
const people = ["j-owner", "j-b-owner", "j-joiner", "j-invited", "j-other", "j-banned"];
const enter = (user: string, slug: string, version: number, adult: boolean, hash: string | null = null, id: string | null = null) =>
  withUser(f.db, user, async (tx) => (await tx.execute<{ o: string }>(sql`select public.community_enter(${slug}, ${version}, 0, '{}'::jsonb, ${adult}, ${hash}, ${id}::uuid) as o`)).rows[0].o);
const publicView = (slug: string, hash: string | null = null) => f.db.transaction(async (tx) => (await tx.execute<{ v: Record<string, unknown> | null }>(sql`select public.community_public(${slug}, ${hash}) as v`)).rows[0].v);

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  a = (await createWorkspace(f.db, "j-owner", "Grace Church", "church")).tenantId;
  b = (await createWorkspace(f.db, "j-b-owner", "Other", "creator")).tenantId;
  open = (await createCommunity(f.db, "j-owner", a, { name: "Open study", slug: "open-study" })).id;
  hidden = (await createCommunity(f.db, "j-owner", a, { name: "Secret team", slug: "secret-team" })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true, rules_list = '{\"Be kind.\"}', rules_version = 1 where id = $1", [open]);
  await f.admin.query("update communities set status = 'published', visibility = 'hidden' where id = $1", [hidden]);
});
afterAll(async () => { await f?.close(); });

it("shows published listed communities, hides drafts and hidden ones without an invite", async () => {
  expect(await publicView("open-study")).toMatchObject({ name: "Open study", hostName: "Grace Church", rulesList: ["Be kind."], rulesVersion: 1, invited: false });
  expect(await publicView("secret-team")).toBeNull();
  expect(await publicView("no-such-community")).toBeNull();
  await f.admin.query("update communities set status = 'draft' where id = $1", [open]);
  expect(await publicView("open-study")).toBeNull();
  await f.admin.query("update communities set status = 'published' where id = $1", [open]);
});

it("joins with current rules and adult confirmation, idempotently, and refuses the rest", async () => {
  expect(await enter("j-joiner", "open-study", 0, true)).toBe("rules_changed");
  expect(await enter("j-joiner", "open-study", 1, false)).toBe("adult_required");
  expect(await enter("j-joiner", "secret-team", 0, true)).toBe("not_found");
  expect(await enter("j-joiner", "open-study", 1, true)).toBe("joined");
  expect(await enter("j-joiner", "open-study", 1, true)).toBe("already_member");
  const { rows } = await f.admin.query("select role, status, rules_version_accepted, adult_confirmed_at is not null as adult from community_memberships where user_id = 'j-joiner'");
  expect(rows).toEqual([{ role: "member", status: "active", rules_version_accepted: 1, adult: true }]);
  expect((await f.admin.query("select source from entitlements where user_id = 'j-joiner'")).rows).toEqual([{ source: "community_free_join" }]);
  expect((await f.admin.query("select action from audit_logs where actor_id = 'j-joiner'")).rows).toEqual([{ action: "community.join" }]);
  await f.admin.query("update communities set allow_open = false where id = $1", [open]);
  expect(await enter("j-other", "open-study", 1, true)).toBe("not_allowed");
  await f.admin.query("update communities set allow_open = true where id = $1", [open]);
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status) values ($1, $2, 'j-banned', 'member', 'banned')", [a, open]);
  expect(await enter("j-banned", "open-study", 1, true)).toBe("banned");
  await expect(f.db.transaction((tx) => tx.execute(sql`select public.community_enter('open-study', 1, 0, '{}'::jsonb, true, null, null)`))).rejects.toMatchObject({ cause: { code: "42501" } });
});

it("redeems a personal invite once, only for the invited email, before expiry and revocation", async () => {
  const token = newInviteToken(), stale = newInviteToken(), revoked = newInviteToken();
  const insert = (t: string, email: string, expires = "now() + interval '14 days'") => f.admin.query(
    `insert into community_invites (tenant_id, community_id, email_hash, email_hint, token_hash, created_by, expires_at) values ($1, $2, $3, $4, $5, 'j-owner', ${expires}) returning id`,
    [a, hidden, emailHash(email), emailHint(email), hashSecret(t)]);
  await insert(token, "j-invited@example.test");
  expect(await publicView("secret-team", hashSecret(token))).toMatchObject({ name: "Secret team", invited: true });
  expect(await enter("j-other", "secret-team", 0, true, hashSecret(token))).toBe("invite_invalid");
  expect(await enter("j-invited", "open-study", 1, true, hashSecret(token))).toBe("invite_invalid");
  expect(await enter("j-invited", "secret-team", 0, true, hashSecret(token))).toBe("joined");
  expect(await enter("j-invited", "secret-team", 0, true, hashSecret(token))).toBe("invite_invalid");
  expect((await f.admin.query("select source, granted_by from entitlements where user_id = 'j-invited'")).rows).toEqual([{ source: "invitation", granted_by: "j-owner" }]);
  await insert(stale, "j-other@example.test", "now() - interval '1 minute'");
  expect(await enter("j-other", "secret-team", 0, true, hashSecret(stale))).toBe("invite_invalid");
  // An expired invite still blocks a second open one for the same address; createInvite revokes it first.
  await f.admin.query("update community_invites set revoked_at = now() where token_hash = $1", [hashSecret(stale)]);
  const { rows: [{ id }] } = await insert(revoked, "j-other@example.test");
  await f.admin.query("update community_invites set revoked_at = now() where id = $1", [id]);
  expect(await enter("j-other", "secret-team", 0, true, null, id)).toBe("invite_invalid");
});

it("lists a person's own open invitations only", async () => {
  await f.admin.query(`insert into community_invites (tenant_id, community_id, email_hash, email_hint, token_hash, expires_at) values ($1, $2, $3, 'j•••@example.test', $4, now() + interval '1 day')`,
    [a, hidden, emailHash("j-joiner@example.test"), hashSecret(newInviteToken())]);
  const mine = await withUser(f.db, "j-joiner", async (tx) => (await tx.execute<{ v: { slug: string } }>(sql`select public.community_my_invites() as v`)).rows.map((r) => r.v.slug));
  expect(mine).toEqual(["secret-team"]);
  expect(await withUser(f.db, "j-b-owner", async (tx) => (await tx.execute(sql`select public.community_my_invites()`)).rows)).toEqual([]);
});

it("returns Discover rows only from the projection, filtered and paged", async () => {
  await f.admin.query(`insert into discover_listings (resource_type, resource_id, tenant_id, slug, name, tagline, host_name, pricing, admission, search_text)
    values ('community', $1, $2, 'open-study', 'Open study', null, 'Grace Church', 'free', '{open,invite}', 'open study grace church')`, [open, a]);
  const find = (q: string, openOnly = false) => f.db.transaction(async (tx) => (await tx.execute<{ v: { slug: string } }>(sql`select public.discover_communities(${q}, ${openOnly}, null, null, 24) as v`)).rows.map((r) => r.v.slug));
  expect(await find("")).toEqual(["open-study"]);
  expect(await find("GRACE")).toEqual(["open-study"]);
  expect(await find("%")).toEqual([]);
  expect(await find("nothing")).toEqual([]);
});

it("keeps invites and listings out of reach of members, visitors and other ministries", async () => {
  expect(await withUser(f.db, "j-joiner", async (tx) => (await tx.execute(sql`select * from community_invites`)).rows)).toEqual([]);
  expect(await withUser(f.db, "j-joiner", async (tx) => (await tx.execute(sql`select * from discover_listings`)).rows)).toEqual([]);
  expect(await withTenant(f.db, "j-b-owner", b, "communities:manage", async (tx) => (await tx.execute(sql`select * from community_invites`)).rows)).toEqual([]);
  expect((await f.admin.query("select count(*)::int as n from community_invites where token_hash !~ '^[a-f0-9]{64}$' or email_hash !~ '^[a-f0-9]{64}$'")).rows[0].n).toBe(0);
});

it("answers a fake invitation identically for a missing and a hidden community, refuses paid and closed-invite paths, and survives concurrent joins", async () => {
  const fake = hashSecret(newInviteToken());
  expect(await enter("j-other", "no-such-community", 0, true, fake)).toBe("invite_invalid");
  expect(await enter("j-other", "secret-team", 0, true, fake)).toBe("invite_invalid");
  // Neither an open join nor an invitation bypasses a price.
  const token = newInviteToken();
  await f.admin.query(`insert into community_invites (tenant_id, community_id, email_hash, email_hint, token_hash, expires_at) values ($1, $2, $3, 'j•••@example.test', $4, now() + interval '1 day')`,
    [a, hidden, emailHash("j-b-owner@example.test"), hashSecret(token)]);
  await f.admin.query("update communities set pricing = 'paid' where id = any($1)", [[open, hidden]]);
  expect(await enter("j-b-owner", "open-study", 1, true)).toBe("not_allowed");
  expect(await enter("j-b-owner", "secret-team", 0, true, hashSecret(token))).toBe("not_allowed");
  await f.admin.query("update communities set pricing = 'free' where id = any($1)", [[open, hidden]]);
  // Turning invitations off stops outstanding links.
  await f.admin.query("update communities set allow_invite = false where id = $1", [hidden]);
  expect(await enter("j-b-owner", "secret-team", 0, true, hashSecret(token))).toBe("invite_invalid");
  await f.admin.query("update communities set allow_invite = true where id = $1", [hidden]);
  // Two simultaneous first joins by one person on separate connections: the second waits on the first insert, then
  // reports already_member through ON CONFLICT instead of failing (review on #59).
  await f.db.insert(users).values({ id: "j-twice", name: "j-twice", email: "j-twice@example.test", emailVerified: true });
  const { Client } = await import("pg");
  const one = new Client({ connectionString: f.appURL }), two = new Client({ connectionString: f.appURL });
  await one.connect(); await two.connect();
  try {
    for (const client of [one, two]) { await client.query("begin"); await client.query("select set_config('app.user_id', 'j-twice', true)"); }
    const call = (client: InstanceType<typeof Client>) => client.query<{ o: string }>("select public.community_enter('open-study', 1, 0, '{}'::jsonb, true, null, null) as o");
    const first = (await call(one)).rows[0].o;
    const second = call(two);
    // Prove the second call is really blocked on the first, uncommitted membership row before releasing it.
    await vi.waitFor(async () => {
      const { rows } = await f.admin.query("select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and query like '%community_enter%'");
      expect(rows[0].n).toBe(1);
    }, { timeout: 5000, interval: 50 });
    await one.query("commit");
    expect([first, (await second).rows[0].o]).toEqual(["joined", "already_member"]);
    await two.query("commit");
  } finally { await one.end(); await two.end(); }
  expect((await f.admin.query("select count(*)::int as n from community_memberships where user_id = 'j-twice'")).rows[0].n).toBe(1);
  expect((await f.admin.query("select count(*)::int as n from entitlements where user_id = 'j-twice'")).rows[0].n).toBe(1);
});


it("lets a ministry's admins set up a community they did not create, and drops the creator who lost the role", async () => {
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, 'j-other', 'admin')", [a]);
  expect(await hostedCommunity(f.db, "j-other", "open-study")).toMatchObject({ tenantId: a, slug: "open-study" });
  expect(await hostedCommunity(f.db, "j-joiner", "open-study")).toBeUndefined();
  await f.admin.query("update workspace_members set role_id = 'member' where tenant_id = $1 and user_id = 'j-other'", [a]);
  expect(await hostedCommunity(f.db, "j-other", "open-study")).toBeUndefined();
  await f.admin.query("delete from workspace_members where tenant_id = $1 and user_id = 'j-other'", [a]);
});
