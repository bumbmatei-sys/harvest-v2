import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  catalogItems, catalogLandings, catalogLessonAttachments, catalogLessons, catalogLevels, catalogReviews, catalogSections, readingPlans, readingPlanCoverFiles,
  discoverControls, discoverListings, workspaceAuthors,
} from "@/db/schema";
import { saveLanding, saveReview } from "@/server/catalog-landing";
import { createReadingPlan } from "@/server/reading-plans";
import { createCatalogItem, enrolInCatalogItem, setCatalogState } from "@/server/free-catalog";
import { areaCases, managers, readers, type MatrixCase, type MatrixFixture } from "./cases";

const local = "Synthetic matrix course";
const foreign = "Synthetic other ministry course";
const lesson = (title: string) => ({
  title, published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: title }] }] },
});
const item = "/[itemId]";
const structure = [catalogItems, catalogLevels, catalogSections, catalogLessons, catalogLessonAttachments, discoverControls, discoverListings] as const;
const read = { staff: readers, grants: ["catalog", "view", "manage"], denied: 404 } as const;
const manage = { staff: managers, grants: ["catalog", "manage"], denied: 404 } as const;

const slug = () => `role-matrix-${randomUUID()}`;
const draft = (slug: string, title: string) => ({ kind: "course", title, slug, visibility: "listed", lessons: [lesson(title)] });

async function course(fixture: MatrixFixture, title = local, other = false) {
  const { db, people } = fixture;
  const tenant = other ? people.other : people.tenant;
  const owner = other ? people.outsider : people.owner;
  const input = draft(slug(), title);
  const row = await createCatalogItem(db, owner, tenant, input);
  return { ...row, tenant, owner, slug: input.slug };
}

export async function seedCatalog(fixture: MatrixFixture) {
  const { db, people } = fixture;
  const own = await course(fixture, local);
  const other = await course(fixture, foreign, true);
  await saveLanding(fixture.db, own.owner, own.tenant, own.id, { version: 0, subtitle: local });
  await saveLanding(fixture.db, other.owner, other.tenant, other.id, { version: 0, subtitle: foreign });
  for (const [record, learner] of [[own, fixture.people.member], [other, fixture.people.outsider]] as const) {
    await setCatalogState(fixture.db, record.owner, record.tenant, record.id, { version: record.version, state: "published" });
    await enrolInCatalogItem(fixture.db, learner, record.slug);
  }
  const fileId = randomUUID();
  await fixture.admin.query(`insert into public.files (id, tenant_id, owner_id, key, name, mime, size, checksum, status)
    values ($1,$2,$3,$4,'synthetic.txt','text/plain',5,repeat('a',64),'ready')`,
  [fileId, own.tenant, own.owner, `workspaces/${own.tenant}/files/${fileId}`]);
  const downloadSlug = slug();
  const product = await createCatalogItem(db, own.owner, own.tenant, { kind: "download", slug: downloadSlug,
    title: "Synthetic download", visibility: "unlisted", fileIds: [fileId] });
  await setCatalogState(db, own.owner, own.tenant, product.id, { version: product.version, state: "published" });
  await enrolInCatalogItem(db, people.member, downloadSlug);
  return { own, other, downloadSlug, fileId };
}

type Records = Awaited<ReturnType<typeof seedCatalog>>;
const own = (_: MatrixFixture, records: Records) => ({
  params: { itemId: records.own.id }, excluded: [records.other.id, records.other.slug, foreign],
});
const otherItem = (records: Records) => ({ foreign: { itemId: records.other.id }, missing: { itemId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

export const catalogCases: MatrixCase<Records>[] = [...areaCases<Records>("/catalog", [
  { path: item, method: "GET", ...read, prepare: own, foreign: otherItem, verify: showsLocal },
  {
    path: item, method: "PUT", ...manage, tables: structure,
    prepare: async (fixture, records) => {
      const row = await course(fixture);
      return {
        ...own(fixture, records), params: { itemId: row.id },
        body: { version: row.version, draft: draft(row.slug, "Synthetic revised course") },
      };
    },
  },
  {
    path: item + "/state", method: "PUT", ...manage, tables: [catalogItems, discoverControls, discoverListings],
    prepare: async (fixture, records) => {
      const row = await course(fixture);
      return { ...own(fixture, records), params: { itemId: row.id }, body: { version: row.version, state: "archived" } };
    },
  },
  {
    path: item + "/publication", method: "PUT", ...manage, tables: [catalogItems, discoverControls, discoverListings],
    prepare: async (fixture, records) => {
      const row = await course(fixture);
      return { ...own(fixture, records), params: { itemId: row.id }, body: { version: row.version, visibility: "unlisted" } };
    },
  },
  { path: item + "/landing", method: "GET", ...manage, prepare: own, foreign: otherItem, verify: showsLocal },
  {
    path: item + "/landing", method: "PUT", ...manage, tables: [catalogLandings, discoverControls, discoverListings],
    prepare: async (fixture, records) => ({
      ...own(fixture, records), params: { itemId: (await course(fixture)).id }, body: { version: 0, subtitle: local },
    }),
  },
  {
    path: item + "/landing/reviews/[userId]", method: "PUT", ...manage, tables: [catalogReviews],
    prepare: async (fixture, records) => {
      const row = await course(fixture);
      const userId = fixture.people.member;
      await setCatalogState(fixture.db, row.owner, row.tenant, row.id, { version: row.version, state: "published" });
      await enrolInCatalogItem(fixture.db, userId, row.slug);
      await saveReview(fixture.db, userId, row.slug, { rating: 5, body: "Synthetic learner review" });
      return { ...own(fixture, records), params: { itemId: row.id, userId }, body: { hidden: true } };
    },
  },
  { path: item + "/author", method: "GET", ...manage, denied: 403, prepare: own, foreign: otherItem,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ chosen: null, own: { shown: false } }) },
  {
    path: item + "/author", method: "PUT", ...manage, denied: 403, tables: [catalogItems, workspaceAuthors],
    prepare: async (fixture, records) => ({ ...own(fixture, records), params: { itemId: (await course(fixture)).id }, body: { authorUserId: null } }),
  },
  {
    path: item + "/progress", method: "GET", ...manage, prepare: own, foreign: otherItem,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ enrolled: null }),
  },
  {
    path: "/analytics", method: "GET", staff: managers, grants: ["catalog"], denied: 403, prepare: own,
    deniedFor: (actor) => actor.area === "catalog" && actor.level === "manage" ? 404 : undefined,
  },
  {
    path: "/your-access", method: "GET", staff: [], allSignedIn: true, denied: 404, prepare: own,
    verify: (text, records, actor) => {
      const items = JSON.parse(text).items;
      if (actor.label === "member") expect(items).toContainEqual(expect.objectContaining({ id: records.own.id, title: local }));
      else expect(items).toEqual([]);
    },
  },
]),
  ...["", "/inline"].map((suffix): MatrixCase<Records> => ({
    path: `/api/catalog/[slug]/files/[fileId]${suffix}`, method: "GET", staff: [], denied: 404,
    allowedFor: (actor) => actor.label === "member",
    prepare: (_, records) => ({ params: { slug: records.downloadSlug, fileId: records.fileId } }),
    verify: (response) => {
      if (suffix === "/inline") expect(response).toBe("hello");
      else expect(JSON.parse(response)).toMatchObject({ url: expect.stringMatching(/\/inline$/) });
    },
  })),
];

const planBody = { title: "Synthetic plan", description: "", days: [{ passages: [{ book: "JHN", chapter: 1 }] }] };
const planManage = { staff: managers, grants: ["catalog", "manage"], denied: 403 } as const;
const seededPlan = async ({ db, people }: MatrixFixture) => createReadingPlan(db, people.owner, people.tenant, planBody);
// Reading plans share the Courses area.
catalogCases.push(
  { path: "/api/workspaces/[tenantId]/reading-plans", method: "GET", ...planManage, verify: (text) => expect(JSON.parse(text)).toHaveProperty("plans") },
  { path: "/api/workspaces/[tenantId]/reading-plans", method: "POST", ...planManage, status: 201, tables: [readingPlans], prepare: () => ({ body: planBody }) },
  { path: "/api/workspaces/[tenantId]/reading-plans/[planId]", method: "PUT", ...planManage, tables: [readingPlans],
    prepare: async (fixture) => { const plan = await seededPlan(fixture); return { params: { planId: plan.id }, body: { ...planBody, version: plan.version } }; } },
  { path: "/api/workspaces/[tenantId]/reading-plans/[planId]", method: "PATCH", ...planManage, tables: [readingPlans],
    prepare: async (fixture) => { const plan = await seededPlan(fixture); return { params: { planId: plan.id }, body: { action: "submit", version: plan.version } }; } },
  { path: "/api/workspaces/[tenantId]/reading-plans/[planId]", method: "DELETE", ...planManage, tables: [readingPlans],
    prepare: async (fixture) => ({ params: { planId: (await seededPlan(fixture)).id } }) },
);
const coverPath = "/api/workspaces/[tenantId]/reading-plans/[planId]/cover";
/** A plan whose draft names a ready cover file, written directly: the upload itself is the event cover's. */
async function planWithCover(fixture: MatrixFixture) {
  const plan = await seededPlan(fixture), file = randomUUID(), tenant = fixture.people.tenant;
  await fixture.admin.query("insert into reading_plan_cover_files (id, tenant_id, key, name, mime, size, checksum, status) values ($1,$2,$3,'cover.png','image/png',10,$4,'ready')",
    [file, tenant, `workspaces/${tenant}/reading-plans/covers/${file}`, "a".repeat(64)]);
  await fixture.admin.query("update reading_plans set draft = jsonb_set(draft, '{cover}', to_jsonb($2::text)) where id = $1", [plan.id, file]);
  return { params: { planId: plan.id } };
}
catalogCases.push(
  { path: coverPath, method: "GET", ...planManage, prepare: planWithCover, verify: (text) => expect(JSON.parse(text)).toHaveProperty("url") },
  { path: coverPath, method: "PUT", ...planManage, tables: [readingPlans],
    prepare: async (fixture) => { const plan = await seededPlan(fixture); return { params: { planId: plan.id }, body: { fileId: null, version: plan.version } }; } },
  { path: `${coverPath}/uploads`, method: "POST", ...planManage, status: 201, tables: [readingPlanCoverFiles],
    prepare: async (fixture) => ({ params: { planId: (await seededPlan(fixture)).id }, body: { kind: "cover", name: "cover.png", mime: "image/png", size: 10, checksum: "a".repeat(64) } }) },
  { path: `${coverPath}/uploads/[fileId]/confirm`, method: "POST", ...planManage, status: 404, tables: [readingPlanCoverFiles],
    prepare: async (fixture) => ({ params: { planId: (await seededPlan(fixture)).id, fileId: "00000000-0000-4000-8000-000000000005" } }) },
);
