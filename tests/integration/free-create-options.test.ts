import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import pg from "pg";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { forumContext } from "../../src/server/community-forum";
import { myCommunities } from "../../src/server/community-joining";
import { messageCommunities } from "../../src/server/message-communities";
import { freeCreateOptions } from "../../src/server/free-create";

// The + menu's communities, read in one batch: it must offer exactly what reading each community by itself offers, to every kind of member.
type Db = Awaited<ReturnType<typeof testDatabase>>;
const people = ["c-owner", "c-b-owner", "c-member", "c-banned", "c-nogrant", "c-muted", "c-none"];

/** The same answer, worked out one community at a time through the member's own page reads. */
async function oneByOne(f: Db, user: string) {
  const message = await messageCommunities(f.db, user, null).catch(() => []);
  const joined = (await myCommunities(f.db, user)).joined.slice(0, 24);
  if (!joined.length) return { communities: [], message };
  const found = [];
  for (const community of joined) found.push(await forumContext(f.db, user, community.slug));
  return { message, communities: found.flatMap((context) => {
    if (!context?.canCreatePost) return [];
    const category = context.categories.find((item) => context.canModerate || !item.hostsOnly);
    return category ? [{ slug: context.slug, name: context.name, categoryId: category.id }] : [];
  }) };
}
async function queries<T>(run: () => Promise<T>) {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try { const result = await run(); return { result, count: spy.mock.calls.length }; } finally { spy.mockRestore(); }
}

describe.each([["row rules apply to the owner", false], ["the owner bypasses row rules", true]] as const)("the + menu's communities (%s)", (_name, ownerBypassesRowRules) => {
  let f: Db;
  beforeAll(async () => {
    f = await testDatabase({ migrationOwner: true, ownerBypassesRowRules, connections: 4 });
    await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
    const a = (await createWorkspace(f.db, "c-owner", "Grace Church", "church")).tenantId;
    const b = (await createWorkspace(f.db, "c-b-owner", "Other", "creator")).tenantId;
    const make = async (owner: string, tenant: string, slug: string, set = "") => {
      const id = (await createCommunity(f.db, owner, tenant, { name: `The ${slug}`, slug })).id;
      await f.admin.query(`update communities set status = 'published'${set} where id = $1`, [id]);
      return id;
    };
    const member = async (user: string, community: string, tenant: string, status = "active", grant = true, muted = false) => {
      await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status, muted_until) values ($1, $2, $3, 'member', $4, $5)",
        [tenant, community, user, status, muted ? new Date(Date.now() + 86_400_000) : null]);
      if (grant) await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, $2, 'community', $3, 'admin_grant')", [tenant, user, community]);
    };
    const open = await make("c-owner", a, "open-club", ", chat_enabled = true, dm_policy = 'members'");
    const hostsPost = await make("c-owner", a, "hosts-post", ", forum_posting = 'hosts'");
    const archived = await make("c-owner", a, "old-club");
    const draft = await make("c-owner", a, "draft-club");
    await f.admin.query("update communities set status = 'draft' where id = $1", [draft]);
    const hostsOnly = await make("c-owner", a, "notices");
    await f.admin.query("update community_categories set hosts_only = true where community_id = $1", [hostsOnly]);
    const two = await make("c-owner", a, "two-shelves");
    await f.admin.query("update community_categories set hosts_only = true where community_id = $1", [two]);
    await f.admin.query("insert into community_categories (tenant_id, community_id, name, position) values ($1, $2, 'Later', 2), ($1, $2, 'First open', 1)", [a, two]);
    const elsewhere = await make("c-b-owner", b, "elsewhere");
    for (const id of [open, hostsPost, archived, draft, hostsOnly, two]) await member("c-member", id, a);
    await member("c-member", elsewhere, b);
    // Closed to new members once archived, so archived only now.
    await f.admin.query("update communities set archived_at = now() where id = $1", [archived]);
    await member("c-banned", open, a, "banned");
    await member("c-nogrant", open, a, "active", false);
    await member("c-muted", open, a, "active", true, true);
  });
  afterAll(async () => { await f?.close(); });

  it("offers each person exactly what one read per community offers", async () => {
    for (const user of people) expect(await freeCreateOptions(f.db, user), user).toEqual(await oneByOne(f, user));
    const member = await freeCreateOptions(f.db, "c-member");
    expect(member.communities.map((c) => c.slug)).toEqual(["elsewhere", "open-club", "two-shelves"]);
    expect((await freeCreateOptions(f.db, "c-owner")).communities.map((c) => c.slug)).toEqual(["hosts-post", "notices", "open-club", "two-shelves"]);
    for (const user of ["c-banned", "c-nogrant", "c-muted", "c-none"]) expect((await freeCreateOptions(f.db, user)).communities, user).toEqual([]);
  });

  it("asks the database the same number of times however many communities a person is in", async () => {
    const many = await queries(() => freeCreateOptions(f.db, "c-member")), one = await queries(() => freeCreateOptions(f.db, "c-b-owner"));
    expect(many.count).toBe(one.count);
    expect(many.count).toBeLessThanOrEqual(10);
  });
});
