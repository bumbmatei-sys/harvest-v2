import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { listPosts } from "../../src/server/community-forum";

// The Overview shows one post: asking for one must give the very post that leads the forum's first page.
let f: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase();
  await f.db.insert(users).values({ id: "fp-owner", name: "Owner", email: "fp-owner@example.test", emailVerified: true });
  const tenant = (await createWorkspace(f.db, "fp-owner", "First post ministry", "church")).tenantId;
  const community = (await createCommunity(f.db, "fp-owner", tenant, { name: "First circle", slug: "first-circle" })).id;
  await f.admin.query("update communities set status='published' where id=$1", [community]);
  const category = (await f.admin.query<{ id: string }>("select id from community_categories where community_id=$1 limit 1", [community])).rows[0]!.id;
  for (const [title, pinned, age] of [["Old and pinned", true, 30], ["Newest", false, 1], ["Older", false, 10]] as const)
    await f.admin.query(`insert into community_posts (tenant_id,community_id,category_id,author_id,title,body,body_text,pinned,created_at)
      values ($1,$2,$3,'fp-owner',$4,'{"type":"doc"}','Synthetic words',$5,now() - make_interval(days => $6))`, [tenant, community, category, title, pinned, age]);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("the first post", () => {
  it("is the leading one of the whole page, with the same details", async () => {
    const page = await listPosts(f.db, "fp-owner", "first-circle"), one = await listPosts(f.db, "fp-owner", "first-circle", {}, 1);
    expect(page.posts).toHaveLength(3);
    expect(one.posts).toEqual([page.posts[0]]);
    expect(one.hasMore).toBe(true);
  });
});
