import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inflateRawSync } from "node:zlib";
import { users } from "../../src/db/schema";
import { createDoc, getDoc, getPage, updatePage } from "../../src/server/docs";
import { exportDoc } from "../../src/server/docs-io";
import { setAccess } from "../../src/server/docs-sharing";
import { copyDocPageToBlog } from "../../src/server/docs-to-blog";
import { getBlogPost } from "../../src/server/blog";
import { changeMemberAccess } from "../../src/server/access";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// Phone Docs editor: "Schedule as blog" (copy a doc page into a new article draft) and the Word (.docx) export. Synthetic data only.
vi.mock("server-only", () => ({}));
const owner = "d2b-owner", admin = "d2b-admin", member = "d2b-member", viewer = "d2b-viewer", outsider = "d2b-outsider", docsOnly = "d2b-docs", webOnly = "d2b-web";
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const db = () => fixture.db;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
const content = { type: "doc", content: [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Order of service" }] },
  { type: "paragraph", content: [{ type: "text", text: "Welcome & ", marks: [{ type: "bold" }] }, { type: "text", text: "notices", marks: [{ type: "link", attrs: { href: "https://example.invalid/notices" } }] }] },
  { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Song" }] }, { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Verse" }] }] }] }] }] },
  { type: "codeBlock", content: [{ type: "text", text: "a < b" }] },
] };

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "test");
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values([owner, admin, member, viewer, outsider, docsOnly, webOnly].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(fixture.db, owner, "Copy ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(fixture.db, outsider, "Other ministry", "church")).tenantId;
  await putMember(fixture.db, owner, tenant, `${admin}@example.invalid`, "admin");
  await putMember(fixture.db, owner, tenant, `${member}@example.invalid`, "member");
  await putMember(fixture.db, owner, tenant, `${viewer}@example.invalid`, "viewer");
  await putMember(fixture.db, owner, tenant, `${docsOnly}@example.invalid`, "viewer");
  await putMember(fixture.db, owner, tenant, `${webOnly}@example.invalid`, "viewer");
  await changeMemberAccess(fixture.db, owner, tenant, { userId: docsOnly, role: "collaborator", grants: { office: "manage" } });
  await changeMemberAccess(fixture.db, owner, tenant, { userId: webOnly, role: "collaborator", grants: { website: "manage" } });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await fixture?.close(); });

async function docWithContent(user: string, title: string) {
  const d = await createDoc(db(), user, tenant, { title });
  const pageId = (await getDoc(db(), user, tenant, d.id)).pages[0].id;
  const page = await getPage(db(), user, tenant, d.id, pageId);
  await updatePage(db(), user, tenant, d.id, pageId, { version: page.version, title: "Sunday notes", content });
  return { docId: d.id, pageId };
}

describe("schedule as blog", () => {
  it("copies the page title and content into a new article draft the owner can open", async () => {
    const { docId, pageId } = await docWithContent(owner, "Sermons");
    const { postId } = await copyDocPageToBlog(db(), owner, tenant, docId, { pageId });
    const { post } = await getBlogPost(db(), owner, tenant, postId);
    expect(post).toMatchObject({ title: "Sunday notes", status: "draft" });
    expect(JSON.stringify(post.body)).toContain("Order of service");
    // A copy: changing the page later leaves the article as it was.
    const page = await getPage(db(), owner, tenant, docId, pageId);
    await updatePage(db(), owner, tenant, docId, pageId, { version: page.version, title: "Changed" });
    expect((await getBlogPost(db(), owner, tenant, postId)).post.title).toBe("Sunday notes");
  });

  it("needs both read access to the page and blog access; other ministries and roles are refused", async () => {
    const { docId, pageId } = await docWithContent(owner, "Private plan");
    // A private doc of the owner: an admin may read it (leadership sees private docs) and manage the blog.
    expect(await status(copyDocPageToBlog(db(), admin, tenant, docId, { pageId }))).toBe(200);
    // A member cannot read someone else's private doc (not available) and has no blog access for their own.
    expect(await status(copyDocPageToBlog(db(), member, tenant, docId, { pageId }))).toBe(404);
    const own = await docWithContent(member, "Member doc");
    expect(await status(copyDocPageToBlog(db(), member, tenant, own.docId, { pageId: own.pageId }))).toBe(403);
    // Once every member may read the doc: a viewer and a Docs-only collaborator still lack blog access; a Website-only collaborator lacks Docs access.
    await setAccess(db(), owner, tenant, docId, { visibility: "ministry", ministryAccess: "view" });
    expect(await status(copyDocPageToBlog(db(), viewer, tenant, docId, { pageId }))).toBe(403);
    expect(await status(copyDocPageToBlog(db(), docsOnly, tenant, docId, { pageId }))).toBe(403);
    expect(await status(copyDocPageToBlog(db(), webOnly, tenant, docId, { pageId }))).toBe(403);
    // Wrong ministry: a stranger, and the owner naming another ministry.
    expect(await status(copyDocPageToBlog(db(), outsider, tenant, docId, { pageId }))).toBe(403);
    expect(await status(copyDocPageToBlog(db(), outsider, otherTenant, docId, { pageId }))).toBe(404);
    // A page of another doc, and malformed input.
    expect(await status(copyDocPageToBlog(db(), owner, tenant, own.docId, { pageId }))).toBe(404);
    expect(await status(copyDocPageToBlog(db(), owner, tenant, docId, { pageId, extra: 1 }))).toBe(400);
  });
});

/** Reads one entry of a zip made by the exporter (deflate, sizes in the local header). */
function entry(zip: Uint8Array, name: string) {
  const buf = Buffer.from(zip);
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18), nameLength = buf.readUInt16LE(at + 26), extra = buf.readUInt16LE(at + 28);
    const fileName = buf.subarray(at + 30, at + 30 + nameLength).toString("utf8"), start = at + 30 + nameLength + extra;
    if (fileName === name) return inflateRawSync(buf.subarray(start, start + size)).toString("utf8");
    at = start + size;
  }
  return null;
}

describe("word export", () => {
  it("returns a .docx with the page text, escaped, links and numbering, and follows read access", async () => {
    const { docId, pageId } = await docWithContent(owner, "Word export");
    const file = await exportDoc(db(), owner, tenant, docId, { scope: "page", pageId, format: "docx" });
    expect(file.filename).toBe("Sunday-notes.docx");
    expect(file.mime).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const zip = file.body as Uint8Array;
    expect(Buffer.from(zip).subarray(0, 2).toString()).toBe("PK");
    const document = entry(zip, "word/document.xml")!;
    expect(document).toContain("Order of service");
    expect(document).toContain('w:val="Heading2"');
    expect(document).toContain("a &lt; b");
    expect(document).toContain("Welcome &amp; ");
    expect(document).toContain('<w:ilvl w:val="1"/>');
    expect(entry(zip, "word/_rels/document.xml.rels")).toContain("https://example.invalid/notices");
    expect(entry(zip, "[Content_Types].xml")).toContain("wordprocessingml.document.main+xml");
    expect(await status(exportDoc(db(), member, tenant, docId, { scope: "doc", format: "docx" }))).toBe(404);
    expect(await status(exportDoc(db(), outsider, tenant, docId, { scope: "doc", format: "docx" }))).toBe(403);
  });
});
