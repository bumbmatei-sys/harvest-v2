import { removeMember } from "../../src/server/access";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { getItemAuthor, listMyAuthorChoices, publicAuthor, publicAuthorPhoto, publicAuthorWithItems, setItemAuthor, stopShowingMe } from "../../src/server/authors";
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
  expect(await publicAuthor(f.db, slug)).toEqual({ name: `Name ${admin}`, line: "Pastor", bio: null, photo: null });
  expect(await publicAuthorPhoto(f.db, slug)).toBeNull();
  // The author's page lists only their published, listed items: this one is link-only, so it is not there.
  expect((await publicAuthorWithItems(f.db, slug))?.items).toEqual([]);
  const listed = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "author-listed", title: "Listed course", visibility: "listed", lessons: [{ title: "One", body: { type: "doc", content: [{ type: "paragraph" }] }, published: true }] });
  await setItemAuthor(f.db, owner, tenant, listed.id, { authorUserId: admin });
  expect((await publicAuthorWithItems(f.db, slug))?.items).toEqual([]);
  await setCatalogState(f.db, owner, tenant, listed.id, { version: 1, state: "published" });
  expect((await publicAuthorWithItems(f.db, slug))?.items).toEqual([{ slug: "author-listed", kind: "course", title: "Listed course", summary: "", hasCover: false }]);
  // The app role cannot read the rows outside the ministry.
  expect((await f.db.execute(sql`select * from workspace_authors`)).rows).toEqual([]);

  // The line alone never changes the person's yes or no, in either direction, and the switch alone keeps the line.
  expect((await setItemAuthor(f.db, admin, tenant, item, { own: { line: "Elder" } })).own).toMatchObject({ shown: true, line: "Elder" });
  expect((await setItemAuthor(f.db, admin, tenant, item, { own: { shown: false } })).own).toMatchObject({ shown: false, line: "Elder" });
  expect((await setItemAuthor(f.db, admin, tenant, item, { own: { line: "Pastor" } })).own).toMatchObject({ shown: false, line: "Pastor" });
  expect((await setItemAuthor(f.db, owner, tenant, item, { own: { line: "Nobody yet" } })).own).toMatchObject({ shown: false, line: "" });
  expect(await publicAuthor(f.db, slug)).toBeNull();
  expect((await getItemAuthor(f.db, owner, tenant, item)).chosen).toBeNull();
  expect(await publicAuthorWithItems(f.db, slug)).toBeNull();
});

it("lets a person take the yes back without the role, hides them while their role cannot be chosen, and forgets the yes when they leave", async () => {
  await putMember(f.db, owner, tenant, `${admin}@example.test`, "admin");
  await setItemAuthor(f.db, admin, tenant, item, { own: { shown: true, line: "" } });
  await setItemAuthor(f.db, owner, tenant, item, { authorUserId: admin });
  expect((await publicAuthor(f.db, slug))?.name).toBe(`Name ${admin}`);
  // Another role: the yes stays, nobody sees it or can choose it, and the person can still say no.
  await putMember(f.db, owner, tenant, `${admin}@example.test`, "member");
  await expect(getItemAuthor(f.db, admin, tenant, item)).rejects.toBeTruthy();
  expect(await publicAuthor(f.db, slug)).toBeNull();
  expect(await getItemAuthor(f.db, owner, tenant, item)).toMatchObject({ chosen: null, authors: [] });
  await expect(setItemAuthor(f.db, owner, tenant, item, { authorUserId: admin })).rejects.toMatchObject({ status: 400 });
  expect(await listMyAuthorChoices(f.db, admin)).toEqual([{ tenantId: tenant, ministry: "Author Ministry", kind: "catalog" }]);
  expect(await listMyAuthorChoices(f.db, owner)).toEqual([]);
  expect(await stopShowingMe(f.db, admin, { tenantId: tenant })).toEqual([]);
  await putMember(f.db, owner, tenant, `${admin}@example.test`, "admin");
  expect(await publicAuthor(f.db, slug)).toBeNull();
  // Leaving deletes the yes with the membership: coming back needs a new one.
  await setItemAuthor(f.db, admin, tenant, item, { own: { shown: true, line: "" } });
  await removeMember(f.db, owner, tenant, admin);
  await putMember(f.db, owner, tenant, `${admin}@example.test`, "admin");
  expect((await getItemAuthor(f.db, admin, tenant, item)).own.shown).toBe(false);
  expect(await publicAuthor(f.db, slug)).toBeNull();
});

it("offers the switch only to a role that can be shown: a collaborator who manages the catalogue is not offered it", async () => {
  await f.admin.query("update workspace_members set role_id = 'collaborator' where tenant_id = $1 and user_id = $2", [tenant, member]);
  await f.admin.query("insert into workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1, $2, 'catalog', 'manage', $3)", [tenant, member, owner]);
  expect((await getItemAuthor(f.db, member, tenant, item)).own.eligible).toBe(false);
  expect((await getItemAuthor(f.db, owner, tenant, item)).own.eligible).toBe(true);
});
