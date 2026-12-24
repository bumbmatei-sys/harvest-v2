// The public article page's writer and closing card (0365), under the restricted migration owner so row security applies to the definer. Synthetic data only.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { changeBlogPostState, createBlogPost, publicBlogPost, saveBlogPost } from "../../src/server/blog";
import { changeCampaignLink } from "../../src/server/campaign-links";
import { createFundraising, getFundraising, updateFundraising } from "../../src/server/fundraising";
import { saveGivePage } from "../../src/server/give-page";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const read = () => publicBlogPost(f.db, "blog-ministry", "harvest-story");

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("NODE_ENV", "test");
  p = await seedPeople(f, "blog");
  const draft = await createBlogPost(f.db, p.owner, p.tenant);
  const saved = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title: "Harvest story", slug: "harvest-story",
    body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Thank you all." }] }] } });
  await changeBlogPostState(f.db, p.owner, p.tenant, draft.id, { action: "publish", version: saved.version });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("names the writer only while they agreed to be shown", async () => {
  expect(await read()).toMatchObject({ writer: null, closing: null });
  await f.admin.query("insert into workspace_authors (tenant_id, user_id, shown, line) values ($1, $2, false, 'Pastor')", [p.tenant, p.owner]);
  expect((await read())?.writer).toBeNull();
  await f.admin.query("update workspace_authors set shown = true where tenant_id = $1", [p.tenant]);
  expect((await read())?.writer).toEqual({ name: expect.any(String), line: "Pastor" });
});

it("ends with the public fundraiser of a linked project, and with nothing once it is not public", async () => {
  const project = (await f.admin.query("insert into campaigns (tenant_id, owner_user_id, type, name, idempotency_key, fingerprint) values ($1,$2,'conference','Harvest dinner',$3,repeat('a',64)) returning id",
    [p.tenant, p.owner, randomUUID()])).rows[0].id as string;
  const article = (await f.admin.query("select id from blog_posts where tenant_id = $1", [p.tenant])).rows[0].id as string;
  await changeCampaignLink(f.db, p.owner, p.tenant, project, { kind: "article", targetId: article, linked: true });
  const fund = await createFundraising(f.db, p.owner, p.tenant, { title: "Kitchen for winter", goalCents: "100000", currency: "USD", campaignId: project }, randomUUID());
  await saveGivePage(f.db, p.owner, p.tenant, fund.id, { slug: "kitchen-for-winter", description: "Warm meals.", showAmount: true });
  // Not open yet: the page is not public, so the article says nothing about it.
  expect((await read())?.closing).toBeNull();
  const current = await getFundraising(f.db, p.owner, p.tenant, fund.id);
  await updateFundraising(f.db, p.owner, p.tenant, fund.id, { version: current.version, action: "open" });
  expect((await read())?.closing).toEqual({ slug: "kitchen-for-winter", title: "Kitchen for winter", description: "Warm meals." });
  // The flags the definer set do not outlive it, and the app role still reads none of these rows without a ministry.
  expect((await f.db.execute(sql`select * from campaign_links`)).rows).toEqual([]);
  expect((await f.db.execute(sql`select current_setting('app.blog_closing', true) as flag, current_setting('app.author_read', true) as author`)).rows[0]).toEqual({ flag: "", author: "" });
  await changeCampaignLink(f.db, p.owner, p.tenant, project, { kind: "article", targetId: article, linked: false });
  expect((await read())?.closing).toBeNull();
});
