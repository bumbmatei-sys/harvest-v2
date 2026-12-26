import { listFiles } from "../../src/server/files/service";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { nextCourseAfter, nextCourseChoice, setNextCourse } from "../../src/server/next-course";
import { createCatalogItem, enrolInCatalogItem, setCatalogState, updateCatalogItem } from "../../src/server/free-catalog";
import { claimSamplePicture, getLanding, landingFiles, landingPhoto, listLandingImages, publicLanding, landingSample, saveLanding, saveReview, setReviewHidden } from "../../src/server/catalog-landing";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { withTenant, withUser } from "../../src/server/tenancy";

// Account deletion releases Office accounts, whose module is for the server only.
vi.mock("server-only", () => ({}));

// Product and course landing page (0154): owner editing, the public read, sale rules, reviews, hiding, small-group stats and account deletion.
// Synthetic people only.
const people = ["lp-owner", "lp-admin", "lp-member", "lp-other", "lp-l1", "lp-l2", "lp-l3", "lp-l4", "lp-l5", "lp-outsider"];
const [owner, admin, member, other, l1, l2, l3, l4, l5, outsider] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, foreign: string, courseId: string, draftId: string;
const lesson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const sales = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Why this course" }] },
  { type: "paragraph", content: [{ type: "text", text: "Six weeks of prayer." }] }] };
const notFound = { status: 404 };
const day = 24 * 60 * 60 * 1000;
const landing = (version: number, extra: Record<string, unknown> = {}) => ({ version, subtitle: "Learn to pray every day", body: sales, included: ["Six lessons", "A prayer guide"],
  aboutHeading: "About the teacher", aboutBody: "Pastor of a small church.", aboutPhotoId: null, faq: [{ question: "How long?", answer: "Six weeks." }],
  ctaQuote: "Prayer changed my week.", ctaLabel: "Start now", price: null, sale: null, ...extra });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: `${id.replace("lp-", "").toUpperCase()} Person`, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Landing Ministry", "church")).tenantId;
  foreign = (await createWorkspace(f.db, other, "Other Ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${admin}@example.invalid`, "admin");
  await putMember(f.db, owner, tenant, `${member}@example.invalid`, "member");
  const course = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "pray-daily", title: "Pray daily", visibility: "listed",
    sections: [{ title: "Week one", lessons: [{ title: "One", body: lesson, published: true }, { title: "Two", body: lesson, published: true }] },
      { title: "Week two", lessons: [{ title: "Three", body: lesson, published: true }] }] });
  courseId = course.id;
  await setCatalogState(f.db, owner, tenant, courseId, { version: course.version, state: "published" });
  draftId = (await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "draft-course", title: "Draft course", visibility: "listed",
    lessons: [{ title: "One", body: lesson, published: true }] })).id;
});
afterAll(async () => { await f?.close(); });

it("lets owners and admins edit the landing, and nobody else (wrong ministry, a member, a foreign owner)", async () => {
  expect((await getLanding(f.db, owner, tenant, courseId)).landing).toMatchObject({ version: 0, subtitle: "", price: null });
  await expect(saveLanding(f.db, admin, tenant, courseId, landing(0))).resolves.toEqual({ version: 1 });
  await expect(saveLanding(f.db, owner, tenant, courseId, landing(0))).rejects.toMatchObject({ status: 409 });
  await expect(saveLanding(f.db, member, tenant, courseId, landing(1))).rejects.toMatchObject(notFound);
  await expect(getLanding(f.db, member, tenant, courseId)).rejects.toMatchObject(notFound);
  // Another ministry's owner, through their own ministry or through this one.
  await expect(saveLanding(f.db, other, foreign, courseId, landing(1))).rejects.toMatchObject(notFound);
  await expect(saveLanding(f.db, other, tenant, courseId, landing(1))).rejects.toMatchObject(notFound);
  const read = (await getLanding(f.db, owner, tenant, courseId)).landing;
  expect(read).toMatchObject({ version: 1, subtitle: "Learn to pray every day", included: ["Six lessons", "A prayer guide"], faq: [{ question: "How long?", answer: "Six weeks." }] });
  expect(read.body).toMatchObject({ type: "doc" });
  // The app role reads no landing row outside its own staff scope.
  const raw = await withUser(f.db, outsider, (tx) => tx.execute("select count(*)::int n from catalog_landings"));
  expect(raw.rows[0]).toEqual({ n: 0 });
});

it("shows the landing only while the item is published and visible", async () => {
  await saveLanding(f.db, owner, tenant, draftId, landing(0));
  expect(await publicLanding(f.db, "draft-course")).toBeNull();
  expect(await publicLanding(f.db, "no-such-course")).toBeNull();
  const page = await publicLanding(f.db, "pray-daily");
  expect(page).toMatchObject({ title: "Pray daily", host: "Landing Ministry", subtitle: "Learn to pray every day", price: null,
    stats: { people: null, modules: 2, lessons: 3, files: 0 }, rating: { average: null, count: 0, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }, viewer: { signedIn: false, canReview: false, review: null } });
  expect(JSON.stringify(page)).not.toContain(tenant);
  expect(JSON.stringify(page)).not.toContain(courseId);
});

it("applies a sale only while it runs, refuses a sale that is not lower or already over, and blocks free enrolment of a priced item", async () => {
  const now = Date.now();
  const running = { cents: 1900, startsAt: new Date(now - day).toISOString(), endsAt: new Date(now + day).toISOString() };
  await expect(saveLanding(f.db, owner, tenant, courseId, landing(1, { price: { cents: 2900, currency: "USD" }, sale: { ...running, cents: 2900 } })))
    .rejects.toMatchObject({ status: 400, details: { reason: "sale_notLower" } });
  await expect(saveLanding(f.db, owner, tenant, courseId, landing(1, { sale: running }))).rejects.toMatchObject({ details: { reason: "sale_needsPrice" } });
  await expect(saveLanding(f.db, owner, tenant, courseId, landing(1, { price: { cents: 2900, currency: "USD" },
    sale: { cents: 1900, startsAt: new Date(now - 3 * day).toISOString(), endsAt: new Date(now - day).toISOString() } }))).rejects.toMatchObject({ details: { reason: "sale_ended" } });
  await saveLanding(f.db, owner, tenant, courseId, landing(1, { price: { cents: 2900, currency: "USD" }, sale: running }));
  expect((await publicLanding(f.db, "pray-daily"))?.price).toMatchObject({ currency: "USD", cents: 1900, oldCents: 2900 });
  // A sale that ended since it was saved is not applied (moved into the past directly; the server refuses to save one).
  await f.admin.query("update catalog_landings set sale_starts_at = now() - interval '3 days', sale_ends_at = now() - interval '1 day' where item_id = $1", [courseId]);
  expect((await publicLanding(f.db, "pray-daily"))?.price).toEqual({ currency: "USD", cents: 2900, oldCents: null, saleEndsAt: null });
  // A sale that has not started yet is not applied either.
  await f.admin.query("update catalog_landings set sale_starts_at = now() + interval '1 day', sale_ends_at = now() + interval '2 days' where item_id = $1", [courseId]);
  expect((await publicLanding(f.db, "pray-daily"))?.price).toMatchObject({ cents: 2900, oldCents: null });
  // Checkout is off: the free flow refuses a priced item.
  await expect(enrolInCatalogItem(f.db, outsider, "pray-daily")).rejects.toMatchObject(notFound);
  // Removing the price restores free enrolment.
  await saveLanding(f.db, owner, tenant, courseId, landing(2));
  expect((await publicLanding(f.db, "pray-daily"))?.price).toBeNull();
  // A price in Romanian lei (4 Dec) is accepted and projected like any other currency; an unsupported one is refused by the schema and the database.
  await saveLanding(f.db, owner, tenant, courseId, landing(3, { price: { cents: 4900, currency: "RON" }, sale: running }));
  expect((await publicLanding(f.db, "pray-daily"))?.price).toMatchObject({ currency: "RON", cents: 1900, oldCents: 4900 });
  await expect(saveLanding(f.db, owner, tenant, courseId, landing(4, { price: { cents: 4900, currency: "SEK" } }))).rejects.toMatchObject({ status: 400 });
  await expect(f.admin.query("update catalog_landings set currency = 'SEK' where item_id = $1", [courseId])).rejects.toThrow(/catalog_landing_price/);
  await saveLanding(f.db, owner, tenant, courseId, landing(4));
});

it("lets only people who have the item review it, once each and editable, and masks small groups", async () => {
  // Not enrolled (signed in, outsider) and signed in without access: refused.
  await expect(saveReview(f.db, outsider, "pray-daily", { rating: 5, body: "Great" })).rejects.toMatchObject({ status: 403 });
  expect((await publicLanding(f.db, "pray-daily", outsider))?.viewer).toEqual({ signedIn: true, canReview: false, review: null });
  for (const person of [l1, l2, l3, l4]) await enrolInCatalogItem(f.db, person, "pray-daily");
  expect((await publicLanding(f.db, "pray-daily"))?.stats.people).toBeNull();
  await enrolInCatalogItem(f.db, l5, "pray-daily");
  expect((await publicLanding(f.db, "pray-daily"))?.stats.people).toBe(5);
  await expect(saveReview(f.db, l1, "pray-daily", { rating: 0, body: "x" })).rejects.toMatchObject({ status: 400 });
  await expect(saveReview(f.db, l1, "pray-daily", { rating: 5, body: "y".repeat(1001) })).rejects.toMatchObject({ status: 400 });
  await saveReview(f.db, l1, "pray-daily", { rating: 4, body: "Helpful." });
  await saveReview(f.db, l1, "pray-daily", { rating: 5, body: "Very helpful." });
  await saveReview(f.db, l2, "pray-daily", { rating: 3, body: "Good start." });
  const page = await publicLanding(f.db, "pray-daily", l1);
  expect(page?.rating).toEqual({ average: 4, count: 2, breakdown: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 } });
  expect(page?.reviews.map((r) => [r.name, r.rating, r.body]).sort()).toEqual([["L1", 5, "Very helpful."], ["L2", 3, "Good start."]]);
  expect(page?.viewer).toEqual({ signedIn: true, canReview: true, review: { rating: 5, body: "Very helpful.", hidden: false } });
  // A review of an unpublished item is refused like a missing one.
  await expect(saveReview(f.db, l1, "draft-course", { rating: 5, body: "" })).rejects.toMatchObject(notFound);
});

it("lets owners and admins hide a review (audited); a hidden review is not public", async () => {
  await expect(setReviewHidden(f.db, member, tenant, courseId, l2, { hidden: true })).rejects.toMatchObject(notFound);
  await expect(setReviewHidden(f.db, other, foreign, courseId, l2, { hidden: true })).rejects.toMatchObject(notFound);
  await setReviewHidden(f.db, admin, tenant, courseId, l2, { hidden: true });
  const page = await publicLanding(f.db, "pray-daily", l2);
  expect(page?.reviews.map((r) => r.name)).toEqual(["L1"]);
  expect(page?.rating).toEqual({ average: 5, count: 1, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 } });
  expect(page?.viewer.review).toEqual({ rating: 3, body: "Good start.", hidden: true });
  // Editing keeps it hidden.
  await saveReview(f.db, l2, "pray-daily", { rating: 4, body: "Edited." });
  expect((await publicLanding(f.db, "pray-daily"))?.reviews.map((r) => r.name)).toEqual(["L1"]);
  expect((await getLanding(f.db, owner, tenant, courseId)).reviews.find((r) => r.userId === l2)).toMatchObject({ hidden: true, body: "Edited." });
  const { rows } = await f.admin.query("select action, actor_id, metadata from audit_logs where action = 'catalog.review_hide' and target_id = $1", [courseId]);
  expect(rows).toEqual([{ action: "catalog.review_hide", actor_id: admin, metadata: { reviewer: l2 } }]);
  // The app role cannot change a rating or body directly, even as staff.
  await expect(f.db.transaction(async (tx) => { await tx.execute(`select set_config('app.user_id', '${owner}', true), set_config('app.tenant_id', '${tenant}', true)`);
    await tx.execute("update catalog_reviews set rating = 1"); })).rejects.toThrow();
});

it("counts all visible stars even when the newest 30 reviews omit an older rating", async () => {
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "star-breakdown",
    title: "Synthetic star breakdown", visibility: "listed", lessons: [{ title: "One", body: lesson, published: true }] });
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });
  await f.admin.query(`insert into users (id, name, email)
    select 'lp-stars-' || n, 'Synthetic Reviewer', 'lp-stars-' || n || '@example.invalid'
    from generate_series(1, 36) n`);
  await f.admin.query(`insert into catalog_reviews (tenant_id, item_id, user_id, rating, body, updated_at, hidden_at)
    select $1, $2, 'lp-stars-' || n,
      case when n <= 3 then 1 when n <= 6 then 2 when n <= 10 then 3 when n <= 15 then 4 else 5 end,
      'Synthetic review', now() + n * interval '1 second', case when n = 36 then now() end
    from generate_series(1, 36) n`, [tenant, item.id]);

  const page = await publicLanding(f.db, "star-breakdown", "lp-stars-36");
  expect(page?.reviews).toHaveLength(30);
  expect(page?.reviews.some((review) => review.rating === 1)).toBe(false);
  expect(page?.rating).toEqual({ average: 4, count: 35, breakdown: { 1: 3, 2: 3, 3: 4, 4: 5, 5: 20 } });
  expect(page?.viewer.review).toMatchObject({ rating: 5, hidden: true });
});

it("leaves no flag behind, is not executable by the worker role, and keeps the app role away from the landing tables", async () => {
  const flags = await withUser(f.db, outsider, async (tx) => {
    await tx.execute("select public.catalog_landing('pray-daily')");
    return (await tx.execute<{ s: string; t: string; c: string }>("select current_setting('app.catalog_slug', true) s, current_setting('app.catalog_tenant', true) t, current_setting('app.community_definer_tenant', true) c")).rows[0];
  });
  expect(flags).toEqual({ s: "", t: "", c: "" });
  await withUser(f.db, outsider, async (tx) => {
    const sentinel = randomUUID();
    await tx.execute(sql`select set_config('app.catalog_slug', 'caller-slug', true),
      set_config('app.catalog_tenant', ${sentinel}, true), set_config('app.community_definer_tenant', ${sentinel}, true)`);
    for (const slug of ["no-such-course", "pray-daily"]) {
      await tx.execute(sql`select public.catalog_landing(${slug})`);
      const { rows: [scope] } = await tx.execute(sql`select current_setting('app.catalog_slug') as slug,
        current_setting('app.catalog_tenant') as tenant, current_setting('app.community_definer_tenant') as community`);
      expect(scope).toEqual({ slug: "caller-slug", tenant: sentinel, community: sentinel });
    }
  });

  const { rows } = await f.admin.query(`select p.proname, has_function_privilege('harvest_worker', p.oid, 'execute') w, p.prosecdef d, p.proconfig c from pg_proc p
    where p.proname in ('catalog_landing','catalog_review_save','catalog_landing_photo','catalog_landing_sample') order by 1`);
  for (const row of rows) { expect(row.w).toBe(false); expect(row.d).toBe(true); expect(row.c).toEqual(["search_path=pg_catalog, pg_temp"]); }
  const { rows: tables } = await f.admin.query(`select relname, relrowsecurity r, relforcerowsecurity f from pg_class where relname in ('catalog_landings','catalog_reviews') order by 1`);
  expect(tables).toEqual([{ relname: "catalog_landings", r: true, f: true }, { relname: "catalog_reviews", r: true, f: true }]);
});

it("removes the person's reviews when they delete their account", async () => {
  expect((await publicLanding(f.db, "pray-daily"))?.reviews.map((r) => r.name)).toEqual(["L1"]);
  await deleteMyAccount(f.db, l1, new Date(), { confirm: "DELETE" }, { async deleteObject() {} }, new Date());
  const { rows } = await f.admin.query("select count(*)::int n from catalog_reviews where user_id = $1", [l1]);
  expect(rows[0].n).toBe(0);
  expect((await publicLanding(f.db, "pray-daily"))?.rating).toEqual({ average: null, count: 0, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  // The admin who hid a review can delete their account too; the review stays hidden with no hider.
  await deleteMyAccount(f.db, admin, new Date(), { confirm: "DELETE" }, { async deleteObject() {} }, new Date());
  expect((await f.admin.query("select hidden_by, hidden_at is not null h from catalog_reviews where user_id = $1", [l2])).rows).toEqual([{ hidden_by: null, h: true }]);
});

it("accepts only private ready regular images and clears the reference on file deletion", async () => {
  const ids = { regular: randomUUID(), social: randomUUID(), pending: randomUUID(), public: randomUUID() };
  for (const [kind, id] of Object.entries(ids)) {
    await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status,visibility,social_upload,media_metadata)
      values ($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'photo.png','image/png',8,repeat('a',64),
        $4,$5,$6,case when $6 then '{}'::jsonb end)`, [id, tenant, owner, kind === "pending" ? "pending" : "ready",
      kind === "public" ? "public" : "private", kind === "social"]);
  }
  const { version } = (await getLanding(f.db, owner, tenant, courseId)).landing;
  expect((await listLandingImages(f.db, owner, tenant)).map(photo => photo.id)).toEqual([ids.regular]);
  for (const id of [ids.social, ids.pending, ids.public]) {
    await expect(saveLanding(f.db, owner, tenant, courseId, landing(version, { aboutPhotoId: id })))
      .rejects.toMatchObject({ status: 400, details: { reason: "photo" } });
    await f.admin.query("update catalog_landings set about_photo_id=$1 where item_id=$2", [id, courseId]);
    expect((await publicLanding(f.db, "pray-daily"))?.about.photo).toBe(false);
    expect(await landingPhoto(f.db, "pray-daily")).toBeNull();
  }
  await saveLanding(f.db, owner, tenant, courseId, landing(version, { aboutPhotoId: ids.regular }));
  expect((await publicLanding(f.db, "pray-daily"))?.about.photo).toBe(true);
  expect(await landingPhoto(f.db, "pray-daily")).toMatchObject({ name: "photo.png" });
  await f.admin.query("delete from files where id=$1", [ids.regular]);
  expect((await getLanding(f.db, owner, tenant, courseId)).landing.aboutPhotoId).toBeNull();
  expect(await landingPhoto(f.db, "pray-daily")).toBeNull();
});

it("withholds a draft price from ministry members even if they know its ID", async () => {
  const { version } = (await getLanding(f.db, owner, tenant, draftId)).landing;
  await saveLanding(f.db, owner, tenant, draftId, landing(version, { price: { cents: 2900, currency: "USD" } }));
  const read = (actor: string) => withTenant(f.db, actor, tenant, "catalog:read", tx => tx.execute<{ price: Record<string, unknown> }>(
    sql`select public.catalog_staff_card_prices(${tenant}::uuid,array[${draftId}::uuid]) as price`));
  expect((await read(member)).rows[0].price).toEqual({});
  expect((await read(owner)).rows[0].price).toMatchObject({ [draftId]: { cents: 2900 } });
});

it("offers one next course of the same ministry, only when learners may see it, and enrolls nobody (U07-04)", async () => {
  const next = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "pray-further", title: "Pray further", visibility: "listed", lessons: [{ title: "One", body: lesson, published: true }] });
  await expect(setNextCourse(f.db, member, tenant, courseId, { nextId: next.id })).rejects.toMatchObject({ status: expect.any(Number) });
  await expect(setNextCourse(f.db, other, foreign, courseId, { nextId: next.id })).rejects.toMatchObject(notFound);
  await expect(setNextCourse(f.db, owner, tenant, courseId, { nextId: courseId })).rejects.toMatchObject(notFound);
  await setNextCourse(f.db, owner, tenant, courseId, { nextId: next.id });
  expect((await nextCourseChoice(f.db, owner, tenant, courseId)).nextId).toBe(next.id);
  // A draft is chosen but not shown.
  expect(await nextCourseAfter(f.db, "pray-daily")).toBeNull();
  await setCatalogState(f.db, owner, tenant, next.id, { version: next.version, state: "published" });
  expect(await nextCourseAfter(f.db, "pray-daily")).toEqual({ slug: "pray-further", title: "Pray further" });
  expect((await f.admin.query("select count(*)::int as n from catalog_enrolments where item_id = $1", [next.id])).rows[0].n).toBe(0);
  await setNextCourse(f.db, owner, tenant, courseId, { nextId: null });
  expect(await nextCourseAfter(f.db, "pray-daily")).toBeNull();
});

it("shows visitors only the \"Look inside\" pictures the server accepted, and deletes them when switched off, replaced or archived", async () => {
  vi.stubEnv("HARVEST_FILE_SCAN", "test");
  const pdf = (pages: number) => { const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(" ")}] >>`,
    ...Array.from({ length: pages }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>")];
    let out = "%PDF-1.4\n"; const at = objects.map((o, i) => { const offset = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return offset; }); const xref = out.length;
    return new TextEncoder().encode(`${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`); };
  const file = async (name: string, mime: string, size = 8, owns = tenant) => {
    const id = randomUUID();
    await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status,visibility)
      values ($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,$4,$5,$6,repeat('a',64),'ready','private')`, [id, owns, owns === tenant ? owner : other, name, mime, size]);
    return id;
  };
  const guide = await file("guide.pdf", "application/pdf"), short = await file("short.pdf", "application/pdf");
  const claim = async (id: string, item: string) => (await claimSamplePicture(f.db, owner, tenant, item, { fileId: id })).id;
  const fresh = async (item: string) => [await claim(await file("look-inside-1.jpg", "image/jpeg"), item), await claim(await file("look-inside-2.jpg", "image/jpeg"), item)];
  let bytes = pdf(6);
  const open = async () => new Response(bytes as BodyInit).body;
  const save = (id: string, version: number, ids?: string[]) => saveLanding(f.db, owner, tenant, id, landing(version, ids ? { sampleFileIds: ids } : {}), Date.now(), open);
  const left = async (ids: string[]) => (await f.admin.query("select id from files where id = any($1)", [ids])).rows.length;

  const product = await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: "evening-guide", title: "Evening guide", visibility: "listed", fileIds: [guide] });
  const published = await setCatalogState(f.db, owner, tenant, product.id, { version: product.version, state: "published" });
  const [one, two] = await fresh(product.id), third = await claim(await file("look-inside-3.jpg", "image/jpeg"), product.id), big = await file("look-inside-1.jpg", "image/jpeg", 700_000);
  const theirs = await file("look-inside-1.jpg", "image/jpeg", 8, foreign);
  // Six pages allow two pictures; the file itself, a picture too large and another ministry's are refused.
  // Only a small, fresh, unused JPEG of the caller's ministry can be marked, and only a marked one can be shown.
  const plain = await file("look-inside-1.jpg", "image/jpeg"), old = await file("family.jpg", "image/jpeg");
  await f.admin.query("update files set created_at = now() - interval '2 hours' where id = $1", [old]);
  for (const bad of [guide, big, theirs, old]) await expect(claim(bad, product.id)).rejects.toMatchObject({ status: 400 });
  for (const bad of [[one, two, third], [guide], [big], [theirs], [plain]]) await expect(save(product.id, 0, bad)).rejects.toMatchObject({ status: 400 });
  expect((await listFiles(f.db, owner, tenant)).map((row) => row.id)).not.toContain(one);
  expect((await listLandingImages(f.db, owner, tenant)).map((row) => row.id)).not.toContain(one);
  bytes = pdf(2);
  await expect(save(product.id, 0, [one])).rejects.toMatchObject({ status: 400, details: { reason: "sample" } });
  bytes = pdf(6);
  await save(product.id, 0, [two, one]);
  expect((await landingSample(f.db, "evening-guide")).map((page) => page.name)).toEqual(["look-inside-2.jpg", "look-inside-1.jpg"]);
  // Without the virus check nothing is shown.
  vi.stubEnv("HARVEST_FILE_SCAN", "");
  expect(await landingSample(f.db, "evening-guide")).toEqual([]);
  vi.stubEnv("HARVEST_FILE_SCAN", "test");
  await save(product.id, 1);
  expect((await getLanding(f.db, owner, tenant, product.id)).landing.sampleFileIds).toEqual([two, one]);
  await save(product.id, 2, []);
  expect(await landingSample(f.db, "evening-guide")).toEqual([]);
  expect(await left([one, two])).toBe(0);

  // A picture something else points at all the same stays there, unseen; switching off, replacing and archiving still work.
  const held = async (id: string) => (await f.admin.query("select status, visibility from files where id = $1", [id])).rows;
  await f.admin.query("create table held_picture (file_id uuid references files(id))");
  const off = await fresh(product.id);
  await save(product.id, 3, off);
  await f.admin.query("insert into held_picture values ($1)", [off[0]]);
  await save(product.id, 4, []);
  expect(await landingSample(f.db, "evening-guide")).toEqual([]);
  expect(await held(off[0])).toEqual([{ status: "sample", visibility: "private" }]);
  expect(await left([off[1]])).toBe(0);

  // A replaced file switches it off and deletes the pictures; a later save that says nothing about them still works, without reading a file.
  const again = await fresh(product.id);
  await save(product.id, 5, again);
  await f.admin.query("insert into held_picture values ($1)", [again[0]]);
  await updateCatalogItem(f.db, owner, tenant, product.id, { version: published.version, live: true,
    draft: { kind: "download", slug: "evening-guide", title: "Evening guide", visibility: "listed", fileIds: [short] } });
  expect(await landingSample(f.db, "evening-guide")).toEqual([]);
  expect(await left([again[1]])).toBe(0);
  expect((await getLanding(f.db, owner, tenant, product.id)).landing.sampleFileIds).toEqual([]);
  await saveLanding(f.db, owner, tenant, product.id, landing(6, { subtitle: "Typed after the swap" }), Date.now(), async () => { throw new Error(); });

  // Clean-up never goes by name: an unmarked old file with that name stays, a marked one on no product goes, only when the switch is used.
  const own = await file("look-inside-1.jpg", "image/jpeg"), stray = (await fresh(product.id))[0];
  await f.admin.query("update files set created_at = now() - interval '2 hours' where id = any($1)", [[own, stray]]);
  await save(product.id, 7);
  expect(await left([own, stray])).toBe(2);
  bytes = pdf(6);
  const last = await fresh(product.id);
  await save(product.id, 8, last);
  expect(await left([own, stray])).toBe(1);
  expect(await left([own])).toBe(1);

  // So does archiving the product.
  await f.admin.query("insert into held_picture values ($1)", [last[0]]);
  await setCatalogState(f.db, owner, tenant, product.id, { version: published.version + 1, state: "archived" });
  expect(await left([last[1]])).toBe(0);
  expect(await landingSample(f.db, "evening-guide")).toEqual([]);
  await f.admin.query("drop table held_picture");
  expect(await landingSample(f.db, "draft-course")).toEqual([]);
});

it("tells a published product's file types, sizes and names, and nothing that would reach the files", async () => {
  const fileId = randomUUID();
  await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'secret-name.pdf','application/pdf',2048,repeat('a',64),'ready')`, [fileId, tenant, owner]);
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: "facts-guide", title: "Facts guide", visibility: "unlisted", fileIds: [fileId] });
  expect(await landingFiles(f.db, "facts-guide")).toEqual([]);
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });
  // The name and page count are what "What is inside" shows; the server has no count for this file.
  expect(await landingFiles(f.db, "facts-guide")).toEqual([{ mime: "application/pdf", size: 2048, name: "secret-name.pdf", pages: null }]);
  expect(await landingFiles(f.db, "pray-daily")).toEqual([]);
  expect(await landingFiles(f.db, "no-such-product")).toEqual([]);
  // A hidden product (only a community's members reach it) answers nothing to anyone else.
  await f.admin.query("update catalog_items set visibility = 'hidden' where id = $1", [item.id]);
  expect(await landingFiles(f.db, "facts-guide")).toEqual([]);
  await f.admin.query("update catalog_items set visibility = 'unlisted' where id = $1", [item.id]);
  expect(await landingFiles(f.db, "facts-guide")).toHaveLength(1);
  // Nor one with a price.
  await saveLanding(f.db, owner, tenant, item.id, landing(0, { price: { cents: 900, currency: "EUR" } }));
  expect(await landingFiles(f.db, "facts-guide")).toEqual([]);
});

it("never lets a ministry's own product team review its product; everyone else who has it may, and earlier reviews stay", async () => {
  const fileId = randomUUID();
  await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'guide.pdf','application/pdf',2048,repeat('b',64),'ready')`, [fileId, tenant, owner]);
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: "team-guide", title: "Team guide", visibility: "listed", fileIds: [fileId] });
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });
  const editor = "lp-editor";
  await f.db.insert(users).values({ id: editor, name: "Editor Person", email: `${editor}@example.invalid`, emailVerified: true });
  await putMember(f.db, owner, tenant, `${editor}@example.invalid`, "admin");
  for (const person of [owner, editor, member]) await enrolInCatalogItem(f.db, person, "team-guide");
  // A review the admin wrote before joining the team.
  await f.admin.query("insert into catalog_reviews(tenant_id,item_id,user_id,rating,body) values($1,$2,$3,4,'Kept.')", [tenant, item.id, editor]);
  for (const person of [owner, editor]) {
    await expect(saveReview(f.db, person, "team-guide", { rating: 5, body: "Ours" })).rejects.toMatchObject({ status: 403 });
    expect((await publicLanding(f.db, "team-guide", person))?.viewer).toEqual({ signedIn: true, canReview: false, review: null });
  }
  // A member cannot edit products, so reviews like anyone.
  await saveReview(f.db, member, "team-guide", { rating: 5, body: "Useful." });
  expect((await publicLanding(f.db, "team-guide"))?.reviews.map((r) => r.body).sort()).toEqual(["Kept.", "Useful."]);
});
