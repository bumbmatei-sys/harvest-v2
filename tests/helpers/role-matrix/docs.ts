import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  docComments, docFavorites, docFolders, docLinks, docNotifications, docPages, docPageVersions,
  docs, docShares, docTemplates,
} from "@/db/schema";
import { createDoc, createFolder, createPage, setDocFavorite, updatePage } from "@/server/docs";
import { createComment } from "@/server/docs-comments";
import { listVersions } from "@/server/docs-history";
import { addLink } from "@/server/docs-links";
import { setAccess, setShare } from "@/server/docs-sharing";
import { saveTemplate } from "@/server/docs-templates";
import { areaCases, managers, readers, writers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix document";
const foreign = "Synthetic foreign document";
const shared = { visibility: "ministry", ministryAccess: "view" };
const read = { staff: readers, grants: ["office", "view", "manage"], denied: 403 } as const;
const create = { staff: writers, grants: ["office", "manage"], denied: 403 } as const;
const manage = { ...create, staff: managers };
const doc = "/[docId]";
const page = doc + "/pages/[pageId]";
const pageTables = [docs, docPages, docPageVersions] as const;
const commentTables = [docComments, docNotifications] as const;

async function newDoc({ db, people }: MatrixFixture, title = local, other = false) {
  const tenant = other ? people.other : people.tenant;
  const owner = other ? people.outsider : people.owner;
  const record = await createDoc(db, owner, tenant, { title });
  await setAccess(db, owner, tenant, record.id, shared);
  return record;
}

async function newVersionedDoc(fixture: MatrixFixture, title = local, other = false) {
  const { db, people } = fixture;
  const tenant = other ? people.other : people.tenant;
  const owner = other ? people.outsider : people.owner;
  const record = await newDoc(fixture, title, other);
  const updated = await updatePage(db, owner, tenant, record.id, record.pageId, {
    version: 1, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: title }] }] },
  });
  const [version] = await listVersions(db, owner, tenant, record.id, record.pageId);
  return { ...record, versionId: version.id, version: updated.version };
}

export async function seedDocs(fixture: MatrixFixture) {
  const { db, people } = fixture;
  const own = await newVersionedDoc(fixture, local);
  const other = await newVersionedDoc(fixture, foreign, true);
  const linked = await newDoc(fixture, `${local} linked`);
  await addLink(db, people.owner, people.tenant, own.id, { kind: "doc", targetId: linked.id });
  await createComment(db, people.owner, people.tenant, own.id, own.pageId, { body: `${local} comment` });
  await createComment(db, people.outsider, people.other, other.id, other.pageId, { body: `${foreign} comment` });
  const template = await saveTemplate(db, people.owner, people.tenant, { name: `${local} template`, from: { scope: "doc", docId: own.id } });
  await saveTemplate(db, people.outsider, people.other, { name: `${foreign} template`, from: { scope: "doc", docId: other.id } });
  return { own, other, linked, template };
}

type Records = Awaited<ReturnType<typeof seedDocs>>;
const own = (_: MatrixFixture, { own, other }: Records) => ({
  params: { docId: own.id, pageId: own.pageId, versionId: own.versionId },
  excluded: [foreign, other.id, other.pageId, other.versionId],
});
const foreignDoc = (records: Records) => ({ foreign: { docId: records.other.id, pageId: records.other.pageId }, missing: { docId: randomUUID(), pageId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

function prepareDoc(body?: unknown) {
  return async (fixture: MatrixFixture, records: Records) => ({
    ...own(fixture, records), params: { docId: (await newDoc(fixture)).id }, body,
  });
}

function preparePage(body?: unknown) {
  return async (fixture: MatrixFixture, records: Records) => {
    const { db, people } = fixture;
    const { id: docId } = await newDoc(fixture);
    const { id: pageId } = await createPage(db, people.owner, people.tenant, docId, { title: "Synthetic second page" });
    return { ...own(fixture, records), params: { docId, pageId }, body };
  };
}

function prepareComment(body?: unknown) {
  return async (fixture: MatrixFixture, records: Records) => {
    const { db, people } = fixture;
    const { id: docId, pageId } = await newDoc(fixture);
    const { id: commentId } = await createComment(db, people.owner, people.tenant, docId, pageId, { body: "Synthetic comment to moderate" });
    return { ...own(fixture, records), params: { docId, commentId }, body };
  };
}

export const docCases = areaCases<Records>("/docs", [
  { path: "", method: "GET", ...read, prepare: own, verify: showsLocal },
  { path: "", method: "POST", ...create, tables: pageTables, prepare: () => ({ body: { title: "Synthetic new document" } }) },
  { path: doc, method: "GET", ...read, prepare: own, foreign: foreignDoc, verify: showsLocal },
  { path: doc, method: "PATCH", ...manage, tables: [docs], prepare: prepareDoc({ title: "Synthetic renamed document" }) },
  {
    path: doc + "/duplicate", method: "POST", ...create, tables: pageTables,
    prepare: own,
  },
  {
    path: doc + "/export", method: "GET", ...read,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ scope: "doc" }) }),
    verify: showsLocal,
  },
  {
    path: doc + "/favorite", method: "PUT", ...read, tables: [docFavorites],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { placement: "sidebar" } }),
  },
  {
    path: doc + "/favorite", method: "DELETE", ...read, tables: [docFavorites],
    prepare: async (fixture, records, actor) => {
      if (actor.user && (read.staff.some((role) => role === actor.label) || actor.area === "office")) {
        await setDocFavorite(fixture.db, actor.user, fixture.people.tenant, records.own.id, true);
      }
      return own(fixture, records);
    },
  },
  { path: page, method: "GET", ...read, prepare: own, foreign: foreignDoc, verify: showsLocal },
  {
    path: doc + "/pages", method: "POST", ...manage, tables: pageTables,
    prepare: prepareDoc({ title: "Synthetic inserted page" }),
  },
  {
    path: page, method: "PATCH", ...manage, tables: pageTables,
    prepare: preparePage({ version: 1, title: "Synthetic amended page" }),
  },
  {
    path: page, method: "DELETE", ...manage, tables: [...pageTables, docLinks, docComments, docNotifications],
    prepare: preparePage(),
  },
  {
    path: page + "/duplicate", method: "POST", ...manage, tables: pageTables,
    prepare: preparePage(),
  },
  {
    path: page + "/archive", method: "POST", ...manage, tables: pageTables,
    prepare: preparePage({ archived: true }),
  },
  {
    path: page + "/move", method: "POST", ...manage, tables: pageTables,
    prepare: preparePage({ parentId: null, index: 0 }),
  },
  {
    path: page + "/versions", method: "GET", ...manage, prepare: own,
    verify: (text, records) => expect(text).toContain(records.own.versionId),
  },
  { path: page + "/versions/[versionId]", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: page + "/versions/[versionId]/restore", method: "POST", ...manage, tables: pageTables,
    prepare: async (fixture, records) => {
      const row = await newVersionedDoc(fixture);
      return {
        ...own(fixture, records), params: { docId: row.id, pageId: row.pageId, versionId: row.versionId },
        body: { version: row.version },
      };
    },
  },
  {
    path: doc + "/comments", method: "GET", ...read,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ pageId: records.own.pageId }) }),
    verify: showsLocal,
  },
  {
    path: doc + "/comments", method: "POST", ...manage, tables: commentTables,
    prepare: (fixture, records) => ({
      ...own(fixture, records), body: { pageId: records.own.pageId, body: "Synthetic comment" },
    }),
  },
  {
    path: doc + "/comments/[commentId]", method: "PATCH", ...manage, tables: commentTables,
    prepare: prepareComment({ status: "resolved" }),
  },
  {
    path: doc + "/comments/[commentId]", method: "DELETE", ...manage, tables: commentTables,
    prepare: prepareComment(),
  },
  {
    path: doc + "/links", method: "GET", ...read,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ scope: "doc" }) }),
    verify: (text, records) => expect(text).toContain(records.linked.id),
  },
  {
    path: doc + "/links", method: "POST", ...manage, tables: [docLinks],
    prepare: (fixture, records) => prepareDoc({ kind: "doc", targetId: records.linked.id })(fixture, records),
  },
  {
    path: doc + "/links/[linkId]", method: "DELETE", ...manage, tables: [docLinks],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const { id: docId } = await newDoc(fixture);
      const { id: linkId } = await addLink(db, people.owner, people.tenant, docId, { kind: "doc", targetId: records.linked.id });
      return { ...own(fixture, records), params: { docId, linkId: linkId! } };
    },
  },
  {
    path: doc + "/links/search", method: "GET", ...read,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ kind: "doc", q: "linked" }) }),
    verify: (text, records) => expect(text).toContain(records.linked.id),
  },
  { path: doc + "/protection", method: "PUT", ...manage, tables: pageTables, prepare: prepareDoc({ protected: true }) },
  { path: doc + "/sharing", method: "GET", ...read, prepare: own },
  { path: doc + "/sharing", method: "PUT", ...manage, tables: [docs], prepare: prepareDoc({ visibility: "ministry", ministryAccess: "comment" }) },
  {
    path: doc + "/shares", method: "POST", ...manage, tables: [docShares, docNotifications],
    prepare: (fixture, records) => prepareDoc({ userId: fixture.people.viewer, role: "view" })(fixture, records),
  },
  {
    path: doc + "/shares/[userId]", method: "DELETE", ...manage, tables: [docShares, docNotifications],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const { id: docId } = await newDoc(fixture);
      const userId = people.admin;
      await setShare(db, people.owner, people.tenant, docId, { userId, role: "view" });
      return { ...own(fixture, records), params: { docId, userId } };
    },
  },
  {
    path: doc + "/typography", method: "POST", ...manage, tables: pageTables,
    prepare: prepareDoc({ font: "serif", size: "large", width: "wide" }),
  },
  {
    path: "/folders", method: "POST", ...create, tables: [docFolders],
    prepare: () => ({ body: { name: `Synthetic ${randomUUID()}` } }),
  },
  {
    path: "/folders/[folderId]", method: "PATCH", ...manage, tables: [docFolders, docs],
    prepare: async ({ db, people }) => {
      const { id: folderId } = await createFolder(db, people.owner, people.tenant, { name: `Synthetic ${randomUUID()}` });
      return { params: { folderId }, body: { name: `Edited ${randomUUID()}` } };
    },
  },
  {
    path: "/folders/[folderId]", method: "DELETE", ...manage, tables: [docFolders, docs],
    prepare: async ({ db, people }) => {
      const { id: folderId } = await createFolder(db, people.owner, people.tenant, { name: `Synthetic ${randomUUID()}` });
      return { params: { folderId } };
    },
  },
  { path: "/templates", method: "GET", ...read, prepare: own, verify: showsLocal },
  {
    path: "/templates", method: "POST", ...create, tables: [docTemplates],
    prepare: (_, records) => ({ body: { name: "Synthetic saved template", from: { scope: "doc", docId: records.own.id } } }),
  },
  {
    path: "/templates/[templateId]", method: "PATCH", ...manage, tables: [docTemplates],
    prepare: (_, records) => ({ params: { templateId: records.template.id }, body: { description: "Synthetic revised description" } }),
  },
  {
    path: "/templates/[templateId]", method: "DELETE", ...manage, tables: [docTemplates],
    prepare: async ({ db, people }, records) => {
      const { id: templateId } = await saveTemplate(db, people.owner, people.tenant, {
        name: "Synthetic removable template", from: { scope: "doc", docId: records.own.id },
      });
      return { params: { templateId } };
    },
  },
  { path: "/notifications", method: "GET", ...read, prepare: own },
  {
    path: "/notifications", method: "POST", ...read, tables: [docNotifications],
    prepare: () => ({ body: { ids: "all" } }),
  },
]);
