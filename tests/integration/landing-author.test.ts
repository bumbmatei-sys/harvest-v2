import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCatalogItem, getPublicCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { publicLanding } from "../../src/server/catalog-landing";
import { changeListing } from "../../src/server/discover/owner";
import { decideReview } from "../../src/server/discover/platform";
import { publicAuthorPage } from "../../src/server/creator-page";
import { setItemAuthor } from "../../src/server/authors";
import { publicCatalogDirectory } from "../../src/server/catalog-assets";
import { withUser } from "../../src/server/tenancy";

// 0223 and the consent rule: course and product pages name the author the item shows, only with that person's own yes and while their author page
// in the item's ministry is public; null otherwise, and pages then name the ministry. Synthetic people only.
const owner = "la-owner", writer = "la-writer", quiet = "la-quiet", outsider = "la-outsider", reviewer = "la-platform", visitor = "la-visitor";
const deps = { enabled: true, now: () => new Date() };
const lesson = { title: "Lesson", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] }, published: true };
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, other: string;

const control = async (type: string, id: string) => (await f.admin.query("select version from discover_controls where resource_type=$1 and resource_id=$2", [type, id])).rows[0];
async function approve(scope: string, user: string, id: string) {
  await changeListing(f.db, user, scope, "course", id, { version: (await control("course", id))?.version ?? 0, optIn: true }, deps);
  expect(await decideReview(f.workerPool, { tenantId: scope, type: "course", id, version: (await control("course", id)).version, reviewer }, { decision: "approve" })).toBe("approved");
}
const yes = (scope: string, user: string, id: string, shown = true) => setItemAuthor(f.db, user, scope, id, { own: { shown, line: "" } });
const choose = (scope: string, user: string, id: string, author = user) => setItemAuthor(f.db, user, scope, id, { authorUserId: author });
let publicItem: string;

async function course(scope: string, user: string, slug: string, visibility = "listed") {
  const item = await createCatalogItem(f.db, user, scope, { kind: "course", title: `Course ${slug}`, slug, summary: "Learn together", visibility, lessons: [lesson] });
  await setCatalogState(f.db, user, scope, item.id, { version: item.version, state: "published" });
  return item.id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, writer, quiet, outsider, reviewer, visitor].map(id => ({ id, name: id === writer ? "Wren Writer" : id === quiet ? "Quinn Quiet" : id,
    email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Author Ministry", "creator")).tenantId;
  other = (await createWorkspace(f.db, outsider, "Elsewhere Ministry", "church")).tenantId;
  for (const person of [writer, quiet, outsider]) await putMember(f.db, owner, tenant, `${person}@example.invalid`, "admin");
  // The writer has one approved public course, and a link-only course of their own.
  publicItem = await course(tenant, writer, "la-public");
  await approve(tenant, writer, publicItem);
  const linkOnly = await course(tenant, writer, "la-link-only", "unlisted");
  // Quinn has a published listed course that is opted in but never approved: no public author page.
  const pending = await course(tenant, quiet, "la-pending");
  await changeListing(f.db, quiet, tenant, "course", pending, { version: (await control("course", pending))?.version ?? 0, optIn: true }, deps);
  // The outsider is public in their own ministry only; here they have an unapproved course.
  const elsewhere = await course(other, outsider, "la-elsewhere");
  await approve(other, outsider, elsewhere);
  const cross = await course(tenant, outsider, "la-cross");
  // Nobody is named before they say yes themselves.
  expect((await publicLanding(f.db, "la-public"))?.author).toBeNull();
  expect((await publicCatalogDirectory(f.db, tenant, { limit: 10 })).items.map((entry) => entry.author)).toEqual([null]);
  await expect(publicAuthorPage(f.db, tenant, writer, {})).rejects.toMatchObject({ status: 404 });
  for (const [scope, person, id] of [[tenant, writer, publicItem], [tenant, writer, linkOnly], [tenant, quiet, pending], [other, outsider, elsewhere], [tenant, outsider, cross]]) {
    await yes(scope, person, id);
    await choose(scope, person, id);
  }
});
afterAll(async () => { await f?.close(); });

it("names the author with the ministry id of their author page, on the landing and the metadata read", async () => {
  const expected = { tenantId: tenant, id: writer, name: "Wren Writer" };
  expect((await publicLanding(f.db, "la-public"))?.author).toEqual(expected);
  expect((await getPublicCatalogItem(f.db, "la-public")).author).toEqual(expected);
  // A link-only item still links its author, whose author page lists their public items.
  expect((await publicLanding(f.db, "la-link-only", visitor))?.author).toEqual(expected);
  expect((await getPublicCatalogItem(f.db, "la-link-only", visitor)).author).toEqual(expected);
  // The same author the author page answers for.
  expect((await publicAuthorPage(f.db, tenant, writer, {})).author).toEqual({ id: writer, name: "Wren Writer" });
  // Existing fields are unchanged.
  expect(await publicLanding(f.db, "la-public")).toMatchObject({ title: "Course la-public", host: "Author Ministry", kind: "course" });
});

it("is null for an author with nothing public, for an author public only in another ministry, and for a removed author", async () => {
  for (const slug of ["la-pending", "la-cross"]) {
    expect((await publicLanding(f.db, slug))?.author).toBeNull();
    expect((await getPublicCatalogItem(f.db, slug)).author).toBeNull();
  }
  await expect(publicAuthorPage(f.db, tenant, quiet, {})).rejects.toMatchObject({ status: 404 });
  await expect(publicAuthorPage(f.db, tenant, outsider, {})).rejects.toMatchObject({ status: 404 });
  // Elsewhere the outsider does have an author page, under their own ministry's id.
  expect((await publicLanding(f.db, "la-elsewhere"))?.author).toEqual({ tenantId: other, id: outsider, name: outsider });
  // An item with no chosen author never borrows one, whoever made it.
  const orphan = await course(tenant, writer, "la-orphan");
  await approve(tenant, writer, orphan);
  expect((await publicLanding(f.db, "la-orphan"))?.author).toBeNull();
  expect((await getPublicCatalogItem(f.db, "la-orphan")).author).toBeNull();
});

it("drops the name everywhere the moment the yes is taken back", async () => {
  await yes(tenant, writer, publicItem, false);
  expect((await publicLanding(f.db, "la-public"))?.author).toBeNull();
  expect((await getPublicCatalogItem(f.db, "la-public")).author).toBeNull();
  expect((await publicCatalogDirectory(f.db, tenant, { limit: 10 })).items.every((entry) => entry.author === null)).toBe(true);
  await expect(publicAuthorPage(f.db, tenant, writer, {})).rejects.toMatchObject({ status: 404 });
});

it("answers nothing for an unknown item", async () => {
  expect(await publicLanding(f.db, "la-no-such-item")).toBeNull();
  await expect(getPublicCatalogItem(f.db, "la-no-such-item")).rejects.toMatchObject({ status: 404 });
  const { rows: [row] } = await f.db.execute<{ data: unknown }>(sql`select public.catalog_landing('la-no-such-item') as data`);
  expect(row.data).toBeNull();
});

it("restores the caller's settings and keeps the helper away from the app and worker roles", async () => {
  await withUser(f.db, visitor, async (tx) => {
    const sentinel = randomUUID();
    await tx.execute(sql`select set_config('app.catalog_slug', 'caller-slug', true), set_config('app.catalog_tenant', ${sentinel}, true),
      set_config('app.community_definer_tenant', ${sentinel}, true), set_config('app.discover_read', 'caller', true)`);
    for (const slug of ["la-public", "la-pending", "la-no-such-item"]) {
      await tx.execute(sql`select public.catalog_landing(${slug})`);
      const { rows: [scope] } = await tx.execute(sql`select current_setting('app.catalog_slug') as slug, current_setting('app.catalog_tenant') as tenant,
        current_setting('app.community_definer_tenant') as community, current_setting('app.discover_read') as discover, current_setting('app.user_id') as user`);
      expect(scope).toEqual({ slug: "caller-slug", tenant: sentinel, community: sentinel, discover: "caller", user: visitor });
    }
  });
  const { rows } = await f.admin.query(`select has_function_privilege('harvest_app', p.oid, 'execute') a, has_function_privilege('harvest_worker', p.oid, 'execute') w,
    p.prosecdef d, p.proconfig c from pg_proc p where p.proname = 'catalog_public_author'`);
  expect(rows).toEqual([{ a: false, w: false, d: false, c: ["search_path=pg_catalog, pg_temp"] }]);
  await expect(withUser(f.db, visitor, (tx) => tx.execute(sql`select public.catalog_public_author(${tenant}::uuid, ${writer})`))).rejects.toThrow();
});
