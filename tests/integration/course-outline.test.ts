import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { publicOutline } from "../../src/server/catalog-landing";

// The public course page's lesson list: published lessons of a course the viewer may see, as title, kind and minutes. Synthetic only.
const owner = "outline-owner", visitor = "outline-visitor";
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Inside the lesson" }] }] };
const lessons = [{ title: "Watch", body, published: true, videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationMinutes: 8 },
  { title: "Read", body, published: true }, { title: "Not ready", body, published: false }];
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, visitor].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Outline Ministry", "church")).tenantId;
}, 180_000);
afterAll(async () => { await f?.close(); });

it("lists only published lessons, only for a course the viewer may see, and nothing of their content", async () => {
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "outline-course", title: "Course", visibility: "unlisted", lessons });
  expect(await publicOutline(f.db, "outline-course")).toEqual([]);
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });
  const expected = [{ title: "Watch", video: true, minutes: 8 }, { title: "Read", video: false, minutes: null }];
  expect(await publicOutline(f.db, "outline-course")).toEqual(expected);
  expect(await publicOutline(f.db, "outline-course", visitor)).toEqual(expected);
  // Members only: a stranger gets nothing.
  await f.admin.query("update catalog_items set visibility = 'community' where id = $1", [item.id]);
  expect(await publicOutline(f.db, "outline-course", visitor)).toEqual([]);
  await f.admin.query("update catalog_items set visibility = 'listed', state = 'archived' where id = $1", [item.id]);
  expect(await publicOutline(f.db, "outline-course", visitor)).toEqual([]);
  expect(await publicOutline(f.db, "no-such-course")).toEqual([]);
  // The app role still cannot read the lessons themselves.
  expect((await f.db.execute((await import("drizzle-orm")).sql`select * from catalog_lessons`)).rows).toEqual([]);
});
