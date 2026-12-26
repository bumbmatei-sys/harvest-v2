import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import {
  createCatalogItem, enrolInCatalogItem, setCommunityProductLink, getCatalogContent, getCatalogDraft, updateCatalogItem, getCatalogProgress, leaveCourse, listMyLearning, listMyNotes, saveLessonNote,
  setCatalogState, setLessonComplete,
} from "../../src/server/free-catalog";
import { withUser } from "../../src/server/tenancy";

// "Leave course" (0389).
const learners = Array.from({ length: 7 }, (_, n) => `cl-learner-${n}`);
const people = ["cl-owner", "cl-stranger", ...learners];
const [owner, stranger] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const notFound = { status: 404 };
type Content = { lessons: { id: string }[]; completed: string[]; notes: { body: string }[] };
const content = async (user: string, slug: string) => (await getCatalogContent(f.db, user, slug)) as unknown as Content;

async function published(slug: string) {
  const { id } = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title: `Course ${slug}`, visibility: "unlisted",
    sections: [{ title: "Week one", lessons: [{ title: "One", body: body("One"), published: true }] }] });
  await setCatalogState(f.db, owner, tenant, id, { version: 1, state: "published" });
  return id;
}
const grants = async (user: string, item: string) => (await f.admin.query(
  "select revoked_at is null as live, revoked_by, reason from entitlements where user_id=$1 and catalog_item_id=$2 order by created_at", [user, item])).rows;

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Leave Ministry", "church")).tenantId;
});
afterAll(async () => { await f?.close(); });

it("ends the person's own access, keeps progress and notes, and gives them back on joining again", async () => {
  const slug = "leave-course", id = await published(slug), [a, b] = learners;
  for (const user of [a, b]) await enrolInCatalogItem(f.db, user, slug);
  const lesson = (await content(a, slug)).lessons[0].id;
  await setLessonComplete(f.db, a, slug, lesson, { completed: true });
  await saveLessonNote(f.db, a, slug, lesson, { body: "Keep this" });

  await expect(leaveCourse(f.db, a, slug)).resolves.toEqual({ left: true });
  // Twice is the same as once: one revoked grant, one audit entry.
  await expect(leaveCourse(f.db, a, slug)).resolves.toEqual({ left: true });
  expect(await grants(a, id)).toEqual([{ live: false, revoked_by: a, reason: "left" }]);
  expect((await f.admin.query("select count(*)::int as n from audit_logs where action='catalog.leave' and actor_id=$1", [a])).rows[0].n).toBe(1);
  await expect(content(a, slug)).rejects.toMatchObject(notFound);
  await expect(setLessonComplete(f.db, a, slug, lesson, { completed: false })).rejects.toMatchObject(notFound);
  expect(await listMyLearning(f.db, a)).toEqual([]);
  expect((await listMyNotes(f.db, a)).map((note) => note.body)).toEqual(["Keep this"]);
  // Nobody else is touched.
  expect((await listMyLearning(f.db, b)).map((course) => course.slug)).toEqual([slug]);

  await enrolInCatalogItem(f.db, a, slug);
  await enrolInCatalogItem(f.db, a, slug);
  expect(await grants(a, id)).toEqual([{ live: false, revoked_by: a, reason: "left" }, { live: true, revoked_by: null, reason: null }]);
  const back = await content(a, slug);
  expect(back.completed).toEqual([lesson]);
  expect(back.notes).toEqual([expect.objectContaining({ body: "Keep this" })]);
  expect((await listMyLearning(f.db, a)).map((course) => course.slug)).toEqual([slug]);
  // Leaving a second time works after a rejoin.
  await leaveCourse(f.db, a, slug);
  await expect(content(a, slug)).rejects.toMatchObject(notFound);
});

it("counts only the people learning now", async () => {
  const slug = "leave-count", id = await published(slug);
  for (const user of learners.slice(0, 6)) {
    await enrolInCatalogItem(f.db, user, slug);
    await setLessonComplete(f.db, user, slug, (await content(user, slug)).lessons[0].id, { completed: true });
  }
  expect(await getCatalogProgress(f.db, owner, tenant, id)).toMatchObject({ enrolled: 6, lessons: [{ completed: 6 }] });
  await leaveCourse(f.db, learners[0], slug);
  expect(await getCatalogProgress(f.db, owner, tenant, id)).toMatchObject({ enrolled: 5, lessons: [{ completed: 5 }] });
});

it("works for a course the ministry has since unpublished, and for nobody who never joined", async () => {
  const slug = "leave-hidden", id = await published(slug), a = learners[6];
  await enrolInCatalogItem(f.db, a, slug);
  await setCatalogState(f.db, owner, tenant, id, { version: 2, state: "draft" });
  await expect(leaveCourse(f.db, stranger, slug)).rejects.toMatchObject(notFound);
  await expect(leaveCourse(f.db, a, "no-such-course")).rejects.toMatchObject(notFound);
  await expect(leaveCourse(f.db, a, slug)).resolves.toEqual({ left: true });
  // No draft becomes readable and the course cannot be joined while it is closed.
  await expect(enrolInCatalogItem(f.db, a, slug)).rejects.toMatchObject(notFound);
});

it("gives the app no way to leave for someone else", async () => {
  const slug = "leave-own", id = await published(slug), [a, b] = learners;
  await enrolInCatalogItem(f.db, a, slug);
  // Calling as someone else leaves only their own (nothing, here), and a raw write reaches no row of another person's.
  await expect(leaveCourse(f.db, b, slug)).rejects.toMatchObject(notFound);
  await withUser(f.db, b, (tx) => tx.execute(sql`update entitlements set revoked_at=now() where user_id=${a}`)).catch(() => {});
  await withUser(f.db, b, (tx) => tx.execute(sql`update catalog_enrolments set left_at=now() where user_id=${a}`)).catch(() => {});
  expect((await grants(a, id))[0].live).toBe(true);
  await expect(content(a, slug)).resolves.toBeTruthy();
});

it("lets a member join a hidden course again from their community's shelf", async () => {
  const circle = (await createCommunity(f.db, owner, tenant, { name: "Leave circle", slug: "leave-circle" })).id;
  const { version } = await getCommunity(f.db, owner, tenant, circle);
  const updated = await updateCommunity(f.db, owner, tenant, circle, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, circle, { version: updated.version, published: true });
  const a = learners[5], slug = "leave-shelved";
  await enterCommunity(f.db, a, "leave-circle", { rulesVersion: 0, adult: true });
  const { id } = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title: "Shelved", visibility: "hidden", sections: [{ title: "Week one", lessons: [{ title: "One", body: body("One"), published: true }] }] });
  await setCatalogState(f.db, owner, tenant, id, { version: 1, state: "published" });
  await setCommunityProductLink(f.db, owner, tenant, circle, id, { position: 0 });
  await enrolInCatalogItem(f.db, a, slug);
  await leaveCourse(f.db, a, slug);
  await expect(enrolInCatalogItem(f.db, a, slug)).resolves.toEqual({ enrolled: true });
  await expect(content(a, slug)).resolves.toBeTruthy();
});

it("keeps a lesson a video lesson before its link is pasted, and when an older save leaves the field out", async () => {
  const slug = "video-kind";
  const { id } = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title: "Kinds", visibility: "unlisted",
    sections: [{ title: "Week one", lessons: [{ title: "Watch", body: body("Watch"), published: true, videoLesson: true }, { title: "Read", body: body("Read"), published: true }] }] });
  type Draft = { version: number; lessons: { id: string; title: string; videoLesson: boolean }[]; sections: { id: string }[] };
  const read = async () => (await getCatalogDraft(f.db, owner, tenant, id)) as unknown as Draft;
  const first = await read();
  expect(first.lessons.map((lesson) => lesson.videoLesson)).toEqual([true, false]);
  await updateCatalogItem(f.db, owner, tenant, id, { version: first.version, draft: { kind: "course", slug, title: "Kinds", visibility: "unlisted",
    sections: [{ id: first.sections[0].id, title: "Week one", lessons: first.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title, body: body(lesson.title), published: true })) }] } });
  expect((await read()).lessons.map((lesson) => lesson.videoLesson)).toEqual([true, false]);
});
