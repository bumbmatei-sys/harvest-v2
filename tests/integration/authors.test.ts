import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { getItemAuthor, publicAuthor, publicAuthorPhoto, setItemAuthor } from "../../src/server/authors";
import { withTenant } from "../../src/server/tenancy";

const [owner, admin, member, outsider] = ["author-owner", "author-admin", "author-member", "author-outsider"];
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, item: string;
const slug = "author-course";
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, admin, member, outsider].map((id) => ({ id, name: `Name ${id}`, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Author Ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${admin}@example.test`, "admin");
  await putMember(f.db, owner, tenant, `${member}@example.test`, "member");
  item = (await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title: "Course", visibility: "unlisted", lessons: [{ title: "One", body: { type: "doc", content: [{ type: "paragraph" }] }, published: true }] })).id;
}, 180_000);
afterAll(async () => { await f?.close(); });

it("shows a person only by their own choice, to the public only for a published item, and nothing after they switch it off", async () => {
  // Off by default: nobody can be chosen, and nobody can switch another person on.
  expect((await getItemAuthor(f.db, owner, tenant, item)).authors).toEqual([]);
  await expect(setItemAuthor(f.db, owner, tenant, item, { authorUserId: admin })).rejects.toMatchObject({ status: 400 });
  await expect(withTenant(f.db, owner, tenant, "catalog:manage", (tx) => tx.execute(sql`insert into workspace_authors (tenant_id, user_id, shown) values (${tenant}, ${admin}, true)`))).rejects.toThrow();
  await expect(getItemAuthor(f.db, member, tenant, item)).rejects.toBeTruthy();
  await expect(getItemAuthor(f.db, outsider, tenant, item)).rejects.toBeTruthy();

  await setItemAuthor(f.db, admin, tenant, item, { own: { shown: true, line: "Pastor" } });
  const chosen = await setItemAuthor(f.db, owner, tenant, item, { authorUserId: admin });
  expect(chosen).toMatchObject({ chosen: admin, authors: [{ userId: admin, name: `Name ${admin}`, line: "Pastor" }], own: { shown: false } });
  // A draft shows nothing to the public.
  expect(await publicAuthor(f.db, slug)).toBeNull();
  await setCatalogState(f.db, owner, tenant, item, { version: 1, state: "published" });
  expect(await publicAuthor(f.db, slug)).toEqual({ name: `Name ${admin}`, line: "Pastor", bio: null, photo: null, page: null });
  expect(await publicAuthorPhoto(f.db, slug)).toBeNull();
  // The app role cannot read the rows outside the ministry.
  expect((await f.db.execute(sql`select * from workspace_authors`)).rows).toEqual([]);

  await setItemAuthor(f.db, admin, tenant, item, { own: { shown: false, line: "Pastor" } });
  expect(await publicAuthor(f.db, slug)).toBeNull();
  expect((await getItemAuthor(f.db, owner, tenant, item)).chosen).toBeNull();
});
