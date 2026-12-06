import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { createCatalogItem, enrolInCatalogItem, getCatalogContent, getCatalogDraft, setCatalogState, setCommunityProductLink, updateCatalogItem } from "../../src/server/free-catalog";

// 0212: a lesson's optional Scripture and outline. Authors save and read them with the lesson; learners read them only on published lessons of a course
// they hold an active grant for (catalog_access 'content'), with the members-only shelf rules.
const people = ["lso-owner", "lso-learner", "lso-member", "lso-outsider"];
const [owner, learner, member, outsider] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const scripture = "Psalm 23:1\nThe Lord is my shepherd; I shall not want.";
const lessons = () => [
  { title: "Rest", body: body("Rest"), published: true, scripture: `  ${scripture}  `, outline: [" Green pastures ", "", "Still waters", "   "] },
  { title: "Plain", body: body("Plain"), published: true, scripture: "   ", outline: [] },
  { title: "Draft", body: body("Draft"), published: false, scripture: "John 1:1", outline: ["Hidden point"] },
];
type Lesson = { id: string; title: string; scripture?: string | null; outline?: string[] | null };
const course = (slug: string, visibility: string) => ({ kind: "course", slug, title: `Course ${slug}`, visibility, sections: [{ title: "", lessons: lessons() }] });
const content = async (user: string, slug: string) => ((await getCatalogContent(f.db, user, slug)) as unknown as { lessons: Lesson[] }).lessons;
const draft = async (id: string) => (await getCatalogDraft(f.db, owner, tenant, id)) as unknown as { version: number; lessons: Lesson[] };

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Psalms Ministry", "church")).tenantId;
});
afterAll(async () => { await f?.close(); });

it("saves Scripture and the outline with the lesson, trimmed, blanks dropped, empty as null, and edits replace them", async () => {
  const { id } = await createCatalogItem(f.db, owner, tenant, course("lso-save", "unlisted"));
  const saved = await draft(id);
  expect(saved.lessons.map(({ title, scripture, outline }) => ({ title, scripture, outline }))).toEqual([
    { title: "Rest", scripture, outline: ["Green pastures", "Still waters"] },
    { title: "Plain", scripture: null, outline: null },
    { title: "Draft", scripture: "John 1:1", outline: ["Hidden point"] },
  ]);
  // An edit sends the whole lesson: a cleared field is cleared; the lesson keeps its id.
  const kept = saved.lessons.map((lesson, at) => ({ ...lessons()[at], id: lesson.id }));
  kept[0] = { ...kept[0], scripture: "Psalm 46:10", outline: ["Be still"] };
  kept[2] = { ...kept[2], scripture: "", outline: [] };
  await updateCatalogItem(f.db, owner, tenant, id, { version: saved.version, draft: { ...course("lso-save", "unlisted"), sections: [{ title: "", lessons: kept }] } });
  const edited = await draft(id);
  expect(edited.lessons.map((lesson) => lesson.id)).toEqual(saved.lessons.map((lesson) => lesson.id));
  expect(edited.lessons.map(({ scripture, outline }) => ({ scripture, outline }))).toEqual([
    { scripture: "Psalm 46:10", outline: ["Be still"] }, { scripture: null, outline: null }, { scripture: null, outline: null }]);
  // A save that leaves the fields out keeps them (like attachments); an explicit null clears them.
  const omitted = edited.lessons.map((lesson, at) => { const rest: Record<string, unknown> = { ...lessons()[at] }; delete rest.scripture; delete rest.outline; return { ...rest, id: lesson.id }; });
  await updateCatalogItem(f.db, owner, tenant, id, { version: edited.version, draft: { ...course("lso-save", "unlisted"), sections: [{ title: "", lessons: omitted }] } });
  const untouched = await draft(id);
  expect(untouched.lessons.map(({ scripture, outline }) => ({ scripture, outline }))).toEqual([
    { scripture: "Psalm 46:10", outline: ["Be still"] }, { scripture: null, outline: null }, { scripture: null, outline: null }]);
  const nulled = untouched.lessons.map((lesson, at) => ({ ...omitted[at], scripture: null, outline: null }));
  await updateCatalogItem(f.db, owner, tenant, id, { version: untouched.version, draft: { ...course("lso-save", "unlisted"), sections: [{ title: "", lessons: nulled }] } });
  expect((await draft(id)).lessons[0]).toMatchObject({ scripture: null, outline: null });
});

it("refuses an outline over 30 points or 200 characters, and the database refuses bad values written directly", async () => {
  const many = { ...course("lso-many", "unlisted"), sections: [{ title: "", lessons: [{ ...lessons()[0], outline: Array.from({ length: 31 }, (_, at) => `Point ${at}`) }] }] };
  await expect(createCatalogItem(f.db, owner, tenant, many)).rejects.toThrow();
  const long = { ...course("lso-long", "unlisted"), sections: [{ title: "", lessons: [{ ...lessons()[0], outline: ["x".repeat(201)] }] }] };
  await expect(createCatalogItem(f.db, owner, tenant, long)).rejects.toThrow();
  const longScripture = { ...course("lso-scripture", "unlisted"), sections: [{ title: "", lessons: [{ ...lessons()[0], scripture: "x".repeat(2001) }] }] };
  await expect(createCatalogItem(f.db, owner, tenant, longScripture)).rejects.toThrow();
  const { id } = await createCatalogItem(f.db, owner, tenant, course("lso-direct", "unlisted"));
  for (const patch of ["scripture = '   '", "outline = '{}'::text[]", "outline = array[null]::text[]", "outline = array_fill('x'::text, array[31])"])
    await expect(f.admin.query(`update catalog_lessons set ${patch} where item_id = $1`, [id])).rejects.toThrow(/catalog_lesson_(scripture|outline)/);
});

it("sends them to an enrolled learner on published lessons only, and to nobody without a grant", async () => {
  const { id } = await createCatalogItem(f.db, owner, tenant, course("lso-read", "unlisted"));
  await setCatalogState(f.db, owner, tenant, id, { version: 1, state: "published" });
  await expect(getCatalogContent(f.db, outsider, "lso-read")).rejects.toMatchObject({ status: 404 });
  await enrolInCatalogItem(f.db, learner, "lso-read");
  const read = await content(learner, "lso-read");
  expect(read.map(({ title, scripture, outline }) => ({ title, scripture, outline }))).toEqual([
    { title: "Rest", scripture, outline: ["Green pastures", "Still waters"] }, { title: "Plain", scripture: null, outline: null }]);
  expect(JSON.stringify(read)).not.toContain("Hidden point");
  expect(JSON.stringify(read)).not.toContain("John 1:1");
});

it("sends a members-only course's lesson fields only while the learner can read its community shelf", async () => {
  const circle = (await createCommunity(f.db, owner, tenant, { name: "Psalms circle", slug: "lso-circle" })).id;
  const { version } = await getCommunity(f.db, owner, tenant, circle);
  const updated = await updateCommunity(f.db, owner, tenant, circle, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, circle, { version: updated.version, published: true });
  await enterCommunity(f.db, member, "lso-circle", { rulesVersion: 0, adult: true });
  const { id } = await createCatalogItem(f.db, owner, tenant, course("lso-members", "hidden"));
  await setCatalogState(f.db, owner, tenant, id, { version: 1, state: "published" });
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  await enrolInCatalogItem(f.db, member, "lso-members");
  expect((await content(member, "lso-members"))[0]).toMatchObject({ scripture, outline: ["Green pastures", "Still waters"] });
  // Someone outside the community cannot enrol or read it.
  await expect(enrolInCatalogItem(f.db, outsider, "lso-members")).rejects.toMatchObject({ status: 404 });
  await expect(getCatalogContent(f.db, outsider, "lso-members")).rejects.toMatchObject({ status: 404 });
  // Off the shelf, even the enrolled member reads nothing.
  await setCommunityProductLink(f.db, owner, tenant, circle, id, undefined, true);
  await expect(getCatalogContent(f.db, member, "lso-members")).rejects.toMatchObject({ status: 404 });
});
