import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, leaveCommunity } from "../../src/server/community-joining";
import { createCatalogItem, enrolInCatalogItem, getCatalogDraft, listMyLearning, listMyPurchases, setCatalogState, setCommunityProductLink } from "../../src/server/free-catalog";
import { withUser } from "../../src/server/tenancy";

// Purchased (0213): public.catalog_my_purchases lists only the caller's own active product grants, for products the catalogue still shows them.
const people = ["mp-owner", "mp-other-owner", "mp-buyer", "mp-peer", "mp-outsider"];
const [owner, otherOwner, buyer, peer, outsider] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const download = (slug: string, visibility: string, fileIds: string[] = []) => ({ kind: "download", slug, title: `Guide ${slug}`, summary: `About ${slug}`, visibility, fileIds });
/** A ready private file in the ministry (a download needs one to publish). */
async function file(scope: string, user: string) {
  const id = randomUUID();
  await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'guide.pdf','application/pdf',8,repeat('a',64),'ready')",
    [id, scope, user, `workspaces/${scope}/files/${id}`]);
  return id;
}
const slugs = async (user: string) => (await listMyPurchases(f.db, user)).map((row) => row.slug);

async function published(slug: string, visibility: string, workspace = () => tenant, by = owner) {
  const { id } = await createCatalogItem(f.db, by, workspace(), download(slug, visibility, [await file(workspace(), by)]));
  await setCatalogState(f.db, by, workspace(), id, { version: 1, state: "published" });
  return id;
}
async function setState(id: string, state: "draft" | "published") {
  const { version } = (await getCatalogDraft(f.db, owner, tenant, id)) as unknown as { version: number };
  await setCatalogState(f.db, owner, tenant, id, { version, state });
}
const grant = (user: string, item: string) => f.admin.query(`with e as (insert into catalog_enrolments(tenant_id,item_id,user_id) values ($1,$3,$2) returning tenant_id)
  insert into entitlements(tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) select tenant_id,$2,'product',$3,$3,'free_enrolment' from e`, [tenant, user, item]);

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Guides Ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(f.db, otherOwner, "Second Ministry", "church")).tenantId;
});
afterAll(async () => { await f?.close(); });

it("lists the caller's own products across ministries, newest first, and never courses or other people's", async () => {
  await published("mp-first", "unlisted");
  await enrolInCatalogItem(f.db, buyer, "mp-first");
  await published("mp-second", "listed", () => otherTenant, otherOwner);
  await enrolInCatalogItem(f.db, buyer, "mp-second");
  await enrolInCatalogItem(f.db, peer, "mp-first");
  // A course grant belongs to My learning, not here.
  const { id: course } = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "mp-course", title: "Course", visibility: "unlisted",
    lessons: [{ title: "One", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] } }] });
  await setCatalogState(f.db, owner, tenant, course, { version: 1, state: "published" });
  await enrolInCatalogItem(f.db, buyer, "mp-course");

  const mine = await listMyPurchases(f.db, buyer);
  expect(mine.map((row) => row.slug)).toEqual(["mp-second", "mp-first"]);
  expect(mine[1]).toMatchObject({ kind: "download", title: "Guide mp-first", summary: "About mp-first", hasCover: false });
  expect((await listMyLearning(f.db, buyer)).map((row) => row.slug)).toEqual(["mp-course"]);
  expect(await slugs(peer)).toEqual(["mp-first"]);
  expect(await listMyPurchases(f.db, outsider)).toEqual([]);
  expect((await f.admin.query("select public.catalog_my_purchases() as v")).rows).toEqual([{ v: [] }]);
});

it("leaves out unpublished products, drafts and revoked, ended or future access", async () => {
  const id = await published("mp-unpublish", "unlisted");
  await enrolInCatalogItem(f.db, buyer, "mp-unpublish");
  await setState(id, "draft");
  expect(await slugs(buyer)).not.toContain("mp-unpublish");
  await setState(id, "published");
  expect(await slugs(buyer)).toContain("mp-unpublish");
  const { id: draftId } = await createCatalogItem(f.db, owner, tenant, download("mp-draft", "unlisted"));
  await grant(buyer, draftId);
  expect(await slugs(buyer)).not.toContain("mp-draft");
  for (const [slug, patch] of [["mp-revoked", "revoked_at = now()"], ["mp-ended", "valid_from = now() - interval '1 day', valid_until = now() - interval '1 minute'"],
    ["mp-future", "valid_from = now() + interval '1 day'"]] as const) {
    const item = await published(slug, "unlisted");
    await enrolInCatalogItem(f.db, buyer, slug);
    expect(await slugs(buyer)).toContain(slug);
    await f.admin.query(`update entitlements set ${patch} where user_id=$1 and catalog_item_id=$2`, [buyer, item]);
    expect(await slugs(buyer)).not.toContain(slug);
  }
});

it("shows a members-only product only while it is on a shelf the caller can read", async () => {
  const circle = (await createCommunity(f.db, owner, tenant, { name: "Guides circle", slug: "mp-circle" })).id;
  const { version } = await getCommunity(f.db, owner, tenant, circle);
  const updated = await updateCommunity(f.db, owner, tenant, circle, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, circle, { version: updated.version, published: true });
  await enterCommunity(f.db, buyer, "mp-circle", { rulesVersion: 0, adult: true });
  const id = await published("mp-members", "hidden");
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  await enrolInCatalogItem(f.db, buyer, "mp-members");
  expect(await slugs(buyer)).toContain("mp-members");
  await setCommunityProductLink(f.db, owner, tenant, circle, id, undefined, true);
  expect(await slugs(buyer)).not.toContain("mp-members");
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  await grant(outsider, id);
  expect(await slugs(outsider)).not.toContain("mp-members");
  await leaveCommunity(f.db, buyer, "mp-circle", {});
  expect(await slugs(buyer)).not.toContain("mp-members");
});

it("is a read-only definer with a pinned search path, callable only by the app, that restores the settings it uses", async () => {
  const { rows: [fn] } = await f.admin.query(`select p.prosecdef, p.proconfig, p.prosrc,
    has_function_privilege('public', p.oid, 'execute') as public_exec, has_function_privilege('harvest_app', p.oid, 'execute') as app_exec
    from pg_proc p where p.proname = 'catalog_my_purchases' and p.pronamespace = 'public'::regnamespace`);
  expect(fn).toMatchObject({ prosecdef: true, proconfig: ["search_path=pg_catalog, pg_temp"], public_exec: false, app_exec: true });
  expect(fn.prosrc).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  expect(fn.prosrc).toMatch(/LIMIT 200/);
  expect(fn.prosrc).toMatch(/LIMIT 50/);
  const { rows: [policy] } = await f.admin.query("select roles, cmd, qual from pg_policies where tablename='entitlements' and policyname='catalog_my_purchases'");
  expect(policy.cmd).toBe("SELECT");
  expect(policy.roles).not.toContain("harvest_app");
  expect(policy.qual).toMatch(/app\.user_id/);
  for (const name of ["blog_scope_clear", "account_self_reset", "community_definer_reset"]) {
    const { rows: [clear] } = await f.admin.query("select prosrc from pg_proc where proname = $1", [name]);
    expect(clear.prosrc, name).toContain("'app.catalog_my_purchases'");
  }
  const after = await withUser(f.db, buyer, async (tx) => {
    await tx.execute(sql`select set_config('app.catalog_tenant', ${otherTenant}, true)`);
    await tx.execute(sql`select public.catalog_my_purchases()`);
    return (await tx.execute<{ t: string; m: string }>(sql`select current_setting('app.catalog_tenant', true) t, coalesce(current_setting('app.catalog_my_purchases', true), '') m`)).rows[0];
  });
  expect(after).toEqual({ t: otherTenant, m: "" });
  await expect(withUser(f.db, outsider, async (tx) => {
    await tx.execute(sql`select set_config('app.catalog_my_purchases', 'on', true)`);
    return (await tx.execute(sql`select user_id from entitlements where user_id <> ${outsider}`)).rows;
  })).resolves.toEqual([]);
});
