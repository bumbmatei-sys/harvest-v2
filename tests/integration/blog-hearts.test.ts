import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { blogHeart, changeBlogPostState, createBlogPost, saveBlogPost } from "../../src/server/blog";
import { withUser } from "../../src/server/tenancy";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// Hearts on articles (0391): one a person, taken back by tapping again, only on a published article with reactions on, and never who else.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
let spy: ReturnType<typeof noNetwork>;

beforeAll(async () => { spy = noNetwork(); f = await testDatabase({ migrationOwner: true }); p = await seedPeople(f, "heart"); }, 240_000);
afterAll(async () => { expect(spy).not.toHaveBeenCalled(); spy?.mockRestore(); await f?.close(); });

it("counts one heart a person and closes with the article or its switch", async () => {
  const draft = await createBlogPost(f.db, p.owner, p.tenant);
  const saved = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title: "A week of wells", slug: "a-week-of-wells", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We went." }] }] } });
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  const heart = (user: string | null, on: boolean | null = null) => blogHeart(f.db, handle, "a-week-of-wells", user, on);
  expect(await heart(p.member, true)).toBeNull();
  const live = await changeBlogPostState(f.db, p.owner, p.tenant, draft.id, { action: "publish", version: saved.version });
  expect(await heart(null)).toEqual({ count: 0, mine: false });
  expect(await heart(p.member, true)).toEqual({ count: 1, mine: true });
  expect(await heart(p.member, true)).toEqual({ count: 1, mine: true });
  expect(await heart(p.outsider, true)).toEqual({ count: 2, mine: true });
  // A visitor who is not signed in changes nothing.
  expect(await heart(null, true)).toEqual({ count: 2, mine: false });
  expect(await heart(p.member, false)).toEqual({ count: 1, mine: false });
  // The app role cannot read or write the table itself, so nobody learns who.
  await expect(withUser(f.db, p.owner, (tx) => tx.execute(sql`select * from blog_hearts`))).rejects.toThrow();
  const off = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: live.version, title: "A week of wells", reactions: false });
  expect(await heart(p.member, true)).toBeNull();
  const again = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: off.version, title: "A week of wells", reactions: true });
  expect(await heart(null)).toEqual({ count: 1, mine: false });
  await changeBlogPostState(f.db, p.owner, p.tenant, draft.id, { action: "unpublish", version: again.version });
  expect(await heart(p.member, true)).toBeNull();
  expect((await f.admin.query("select count(*)::int as n from blog_hearts")).rows[0].n).toBe(1);
});
