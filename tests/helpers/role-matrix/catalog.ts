import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  catalogItems, catalogLandings, catalogLessonAttachments, catalogLessons, catalogLevels, catalogReviews, catalogSections,
  discoverControls, discoverListings,
} from "@/db/schema";
import { saveLanding, saveReview } from "@/server/catalog-landing";
import { createCatalogItem, enrolInCatalogItem, setCatalogState } from "@/server/free-catalog";
import { areaCases, managers, readers, type MatrixFixture } from "./cases";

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
  const own = await course(fixture, local);
  const other = await course(fixture, foreign, true);
  await saveLanding(fixture.db, own.owner, own.tenant, own.id, { version: 0, subtitle: local });
  await saveLanding(fixture.db, other.owner, other.tenant, other.id, { version: 0, subtitle: foreign });
  for (const [record, learner] of [[own, fixture.people.member], [other, fixture.people.outsider]] as const) {
    await setCatalogState(fixture.db, record.owner, record.tenant, record.id, { version: record.version, state: "published" });
    await enrolInCatalogItem(fixture.db, learner, record.slug);
  }
  return { own, other };
}

type Records = Awaited<ReturnType<typeof seedCatalog>>;
const own = (_: MatrixFixture, records: Records) => ({
  params: { itemId: records.own.id }, excluded: [records.other.id, records.other.slug, foreign],
});
const otherItem = (records: Records) => ({ foreign: { itemId: records.other.id }, missing: { itemId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

export const catalogCases = areaCases<Records>("/catalog", [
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
]);
