import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, leaveCommunity } from "../../src/server/community-joining";
import {
  createCatalogItem, enrolInCatalogItem, getCatalogContent, getCatalogDraft, listMyLearning, setCatalogState, setCommunityProductLink, setLessonComplete,
} from "../../src/server/free-catalog";
import { withUser } from "../../src/server/tenancy";

// My learning (0211): public.catalog_my_learning lists only the caller's own active course grants, for courses the catalogue still shows them.
const people = ["ml-owner", "ml-other-owner", "ml-learner", "ml-peer", "ml-outsider"];
const [owner, otherOwner, learner, peer, outsider] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const lesson = (title: string, published = true) => ({ title, body: body(title), published });
const course = (slug: string, visibility: string) => ({ kind: "course", slug, title: `Course ${slug}`, summary: `About ${slug}`, visibility,
  sections: [{ title: "Week one", lessons: [lesson("One"), lesson("Two"), lesson("Three"), lesson("Draft", false)] }] });
const lessonsOf = async (user: string, slug: string) => ((await getCatalogContent(f.db, user, slug)) as unknown as { lessons: { id: string; title: string }[] }).lessons;
const slugs = async (user: string) => (await listMyLearning(f.db, user)).map((row) => row.slug);

async function published(slug: string, visibility: string, workspace = () => tenant, by = owner) {
  const { id } = await createCatalogItem(f.db, by, workspace(), course(slug, visibility));
  await setCatalogState(f.db, by, workspace(), id, { version: 1, state: "published" });
  return id;
}
async function setState(id: string, state: "draft" | "published", workspace = () => tenant, by = owner) {
  const { version } = (await getCatalogDraft(f.db, by, workspace(), id)) as unknown as { version: number };
  await setCatalogState(f.db, by, workspace(), id, { version, state });
}

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Learning Ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(f.db, otherOwner, "Second Ministry", "church")).tenantId;
});
afterAll(async () => { await f?.close(); });

it("lists the caller's own courses across ministries with published lesson counts, most recent activity first", async () => {
  await published("ml-second", "listed", () => otherTenant, otherOwner);
  await enrolInCatalogItem(f.db, learner, "ml-second");
  await published("ml-first", "unlisted");
  await enrolInCatalogItem(f.db, learner, "ml-first");
  await enrolInCatalogItem(f.db, peer, "ml-first");
  const [one, two, three] = await lessonsOf(learner, "ml-first");
  await setLessonComplete(f.db, learner, "ml-first", one.id, { completed: true });
  await setLessonComplete(f.db, learner, "ml-first", two.id, { completed: true });
  await f.admin.query("update catalog_lessons set duration_minutes=12 where id=$1", [three.id]);

  const mine = await listMyLearning(f.db, learner);
  expect(mine.map((row) => row.slug)).toEqual(["ml-first", "ml-second"]);
  // Three published lessons (the draft lesson is not counted), two of them done, the third is next.
  expect(mine[0]).toMatchObject({ title: "Course ml-first", summary: "About ml-first", hasCover: false, lessons: 3, completed: 2, nextLesson: three.id, nextLessonTitle: three.title, nextLessonDurationMinutes: 12 });
  const firstOfSecond = (await lessonsOf(learner, "ml-second"))[0];
  expect(mine[1]).toMatchObject({ title: "Course ml-second", lessons: 3, completed: 0, nextLesson: firstOfSecond.id, nextLessonTitle: firstOfSecond.title, nextLessonDurationMinutes: null });
  expect(Date.parse(mine[0].lastActivity)).toBeGreaterThanOrEqual(Date.parse(mine[1].lastActivity));
  // Another learner of the same course sees only their own progress; someone with no grant sees nothing; no caller, nothing.
  expect(await listMyLearning(f.db, peer)).toEqual([expect.objectContaining({ slug: "ml-first", completed: 0, nextLesson: one.id })]);
  expect(await listMyLearning(f.db, outsider)).toEqual([]);
  expect((await f.admin.query("select public.catalog_my_learning() as v")).rows).toEqual([{ v: [] }]);
});

it("leaves out unpublished courses, drafts and revoked or ended access", async () => {
  const id = await published("ml-unpublish", "unlisted");
  await enrolInCatalogItem(f.db, learner, "ml-unpublish");
  expect(await slugs(learner)).toContain("ml-unpublish");
  await setState(id, "draft");
  expect(await slugs(learner)).not.toContain("ml-unpublish");
  await setState(id, "published");
  expect(await slugs(learner)).toContain("ml-unpublish");

  // A grant on a course that was never published (inserted directly) never shows it.
  const { id: draftId } = await createCatalogItem(f.db, owner, tenant, course("ml-draft", "unlisted"));
  await f.admin.query(`with e as (insert into catalog_enrolments(tenant_id,item_id,user_id) values ($1,$3,$2) returning tenant_id)
    insert into entitlements(tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) select tenant_id,$2,'course',$3,$3,'free_enrolment' from e`,
    [tenant, learner, draftId]);
  expect(await slugs(learner)).not.toContain("ml-draft");

  // Revoked, ended and not yet started grants (a revocation is final, so each case has its own course).
  for (const [slug, patch] of [["ml-revoked", "revoked_at = now()"], ["ml-ended", "valid_from = now() - interval '1 day', valid_until = now() - interval '1 minute'"],
    ["ml-future", "valid_from = now() + interval '1 day'"]] as const) {
    const course = await published(slug, "unlisted");
    await enrolInCatalogItem(f.db, learner, slug);
    expect(await slugs(learner)).toContain(slug);
    await f.admin.query(`update entitlements set ${patch} where user_id=$1 and catalog_item_id=$2`, [learner, course]);
    expect(await slugs(learner)).not.toContain(slug);
  }
  await f.admin.query("update entitlements set valid_from = now() - interval '1 minute' where user_id=$1 and catalog_item_id=(select id from catalog_items where slug='ml-future')", [learner]);
  expect(await slugs(learner)).toContain("ml-future");
});

it("shows a members-only course only while it is on a shelf the caller can read", async () => {
  const circle = (await createCommunity(f.db, owner, tenant, { name: "Learning circle", slug: "ml-circle" })).id;
  const { version } = await getCommunity(f.db, owner, tenant, circle);
  const updated = await updateCommunity(f.db, owner, tenant, circle, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, circle, { version: updated.version, published: true });
  await enterCommunity(f.db, learner, "ml-circle", { rulesVersion: 0, adult: true });
  const id = await published("ml-members", "hidden");
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  await enrolInCatalogItem(f.db, learner, "ml-members");
  expect(await slugs(learner)).toContain("ml-members");
  // Off the shelf: hidden from the list (the grant stays); back on the shelf: listed again.
  await setCommunityProductLink(f.db, owner, tenant, circle, id, undefined, true);
  expect(await slugs(learner)).not.toContain("ml-members");
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  expect(await slugs(learner)).toContain("ml-members");
  // A grant alone is not enough for someone who cannot read the community.
  await f.admin.query(`with e as (insert into catalog_enrolments(tenant_id,item_id,user_id) values ($1,$3,$2) returning tenant_id)
    insert into entitlements(tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) select tenant_id,$2,'course',$3,$3,'free_enrolment' from e`,
    [tenant, outsider, id]);
  expect(await slugs(outsider)).not.toContain("ml-members");
  // Leaving the community takes it off the list.
  await leaveCommunity(f.db, learner, "ml-circle", {});
  expect(await slugs(learner)).not.toContain("ml-members");
});

it("is a read-only definer with a pinned search path, callable only by the app, that restores the settings it uses", async () => {
  const { rows: [fn] } = await f.admin.query(`select p.prosecdef, p.proconfig, p.provolatile, p.prosrc,
    has_function_privilege('public', p.oid, 'execute') as public_exec, has_function_privilege('harvest_app', p.oid, 'execute') as app_exec
    from pg_proc p where p.proname = 'catalog_my_learning' and p.pronamespace = 'public'::regnamespace`);
  expect(fn).toMatchObject({ prosecdef: true, proconfig: ["search_path=pg_catalog, pg_temp"], public_exec: false, app_exec: true });
  expect(fn.prosrc).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  expect(fn.prosrc).toMatch(/LIMIT 200/);
  expect(fn.prosrc).toMatch(/LIMIT 50/);
  // The flag's owner policy reads only the caller's own course grants, and every shared owner-scope clear blanks it.
  const { rows: [policy] } = await f.admin.query("select roles, cmd, qual from pg_policies where tablename='entitlements' and policyname='catalog_my_learning'");
  expect(policy.cmd).toBe("SELECT");
  expect(policy.roles).not.toContain("harvest_app");
  expect(policy.qual).toMatch(/app\.user_id/);
  for (const name of ["blog_scope_clear", "account_self_reset", "community_definer_reset"]) {
    const { rows: [clear] } = await f.admin.query("select prosrc from pg_proc where proname = $1", [name]);
    expect(clear.prosrc, name).toContain("'app.catalog_my_learning'");
  }
  // Settings it touches are put back as they were.
  const after = await withUser(f.db, learner, async (tx) => {
    await tx.execute(sql`select set_config('app.catalog_tenant', ${otherTenant}, true), set_config('app.catalog_learner_tenant', 'x', true)`);
    await tx.execute(sql`select public.catalog_my_learning()`);
    return (await tx.execute<{ t: string; l: string; m: string }>(sql`select current_setting('app.catalog_tenant', true) t,
      current_setting('app.catalog_learner_tenant', true) l, coalesce(current_setting('app.catalog_my_learning', true), '') m`)).rows[0];
  });
  expect(after).toEqual({ t: otherTenant, l: "x", m: "" });
  // The app role cannot read anyone's grants through the flag by setting it by hand.
  await expect(withUser(f.db, outsider, async (tx) => {
    await tx.execute(sql`select set_config('app.catalog_my_learning', 'on', true)`);
    return (await tx.execute(sql`select user_id from entitlements where user_id <> ${outsider}`)).rows;
  })).resolves.toEqual([]);
});
