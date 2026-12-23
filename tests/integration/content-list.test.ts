import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { defaultBrand } from "../../src/lib/email/blocks";
import { templateDocument } from "../../src/lib/email/templates";
import { writeCampaign } from "../../src/server/newsletter-campaigns/campaigns";
import { testDatabase } from "../database";
import { createBlogPost } from "../../src/server/blog";
import { listContent, contentPageSize } from "../../src/server/content-list";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let tenant: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "content", "example.invalid");
  tenant = people.tenant;
  for (let n = 0; n < contentPageSize + 5; n++) await createBlogPost(f.db, people.owner, tenant, { title: n === 0 ? "Zebra crossing" : `Article ${n}`, body: { type: "doc", content: [{ type: "paragraph" }] } });
}, 180_000);
afterAll(async () => { await f?.close(); });

it("pages newest first with one cursor, and every row arrives once", async () => {
  const first = await listContent(f.db, people.owner, tenant, {});
  expect(first.items).toHaveLength(contentPageSize);
  expect(first.failed).toEqual([]);
  expect(first.nextCursor).not.toBeNull();
  const second = await listContent(f.db, people.owner, tenant, { cursor: first.nextCursor });
  const ids = [...first.items, ...second.items].map((item) => item.id);
  expect(new Set(ids).size).toBe(contentPageSize + 5);
  expect(second.nextCursor).toBeNull();
  const dates = [...first.items, ...second.items].map((item) => item.at);
  expect(dates).toEqual([...dates].sort((a, b) => b.localeCompare(a)));
});

it("dates a campaign draft by its last change and merges it with the other sources", async () => {
  const campaign = await writeCampaign(f.db, people.owner, tenant, { name: "Harvest news", subject: "Hello", selection: { listIds: [] }, content: templateDocument("welcome", { ...defaultBrand, address: "1 Main Street" }) });
  const found = (await listContent(f.db, people.owner, tenant, { q: "Harvest news" })).items;
  expect(found).toMatchObject([{ source: "email", id: campaign.id, state: "draft" }]);
  expect(Date.now() - Date.parse(found[0].at)).toBeLessThan(60_000);
});

it("searches and narrows by status on the server, past the first page", async () => {
  expect((await listContent(f.db, people.owner, tenant, { q: "zebra" })).items.map((item) => item.title)).toEqual(["Zebra crossing"]);
  expect((await listContent(f.db, people.owner, tenant, { q: "%" })).items).toEqual([]);
  expect((await listContent(f.db, people.owner, tenant, { status: "published" })).items).toEqual([]);
  expect((await listContent(f.db, people.owner, tenant, { status: "drafts" })).items).toHaveLength(contentPageSize);
});

it("leaves out what the person may not read, without naming it as a failure", async () => {
  const seen = await listContent(f.db, people.viewer, tenant, {});
  expect(seen).toEqual({ items: [], failed: [], readable: [], nextCursor: null });
  await expect(listContent(f.db, people.owner, tenant, { cursor: "nonsense" })).rejects.toMatchObject({ status: 400 });
});
