import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { leaveMinistry, removeMember } from "../../src/server/access";
import { createCatalogItem, enrolInCatalogItem, listMyNotes, saveLessonNote, setCatalogState } from "../../src/server/free-catalog";
import { listBibleSaved, saveBibleItem } from "../../src/server/personal-bible";
import { listNotes, writeNote } from "../../src/server/personal-notes";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

// A person's notes and saves belong to the person, not to a ministry: leaving one (or being removed) takes nothing of theirs.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "keep-owner", leaver = "keep-leaver", removed = "keep-removed", slug = "keeping-course";

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, leaver, removed].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Grace Fellowship", "church")).tenantId;
  for (const id of [leaver, removed]) await putMember(f.db, owner, tenant, `${id}@example.invalid`, "member");
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic lesson." }] }] };
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug, title: "Keeping course", visibility: "unlisted", lessons: [{ title: "First lesson", body, published: true }] });
  await setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("does not write a lesson note over one saved from another device", async () => {
  await enrolInCatalogItem(f.db, owner, slug);
  const lesson = (await f.admin.query("select id from catalog_lessons where tenant_id=$1 limit 1", [tenant])).rows[0].id as string;
  const save = (body: string, was: string) => saveLessonNote(f.db, owner, slug, lesson, { body, was });
  const stored = async () => (await listMyNotes(f.db, owner)).find((note) => note.lessonId === lesson)?.body;
  await save("From the phone", "");
  await expect(save("From the computer", "")).rejects.toMatchObject({ status: 409, details: { reason: "changed", theirs: JSON.stringify({ body: "From the phone" }) } });
  expect(await stored()).toBe("From the phone");
  await save("From the computer", "From the phone");
  expect(await stored()).toBe("From the computer");
});

it.each([["leaves", leaver], ["is removed", removed]] as const)("a member who %s keeps their notes, lesson notes and saved verses", async (how, person) => {
  await writeNote(f.db, person, { action: "note", id: randomUUID(), title: "My own note", body: "kept", source: { kind: "event", id: randomUUID() } });
  await enrolInCatalogItem(f.db, person, slug);
  const lesson = (await f.admin.query("select id from catalog_lessons where tenant_id=$1 limit 1", [tenant])).rows[0].id as string;
  await saveLessonNote(f.db, person, slug, lesson, { body: "my lesson note" });
  const range = { book: "JHN", chapter: 3, verse: 16 };
  await saveBibleItem(f.db, person, { kind: "reflection", version: "BSB", range, text: "kept too" });
  await saveBibleItem(f.db, person, { kind: "bookmark", version: "BSB", range });

  if (how === "leaves") await leaveMinistry(f.db, person, tenant); else await removeMember(f.db, owner, tenant, person);
  expect((await f.admin.query("select 1 from workspace_members where tenant_id=$1 and user_id=$2", [tenant, person])).rowCount).toBe(0);

  const notes = (await listNotes(f.db, person, new URLSearchParams())).notes;
  expect(notes.map((note) => note.body).sort()).toEqual(["kept", "my lesson note"]);
  expect((await listMyNotes(f.db, person)).map((note) => note.body)).toEqual(["my lesson note"]);
  expect((await listBibleSaved(f.db, person)).map((saved) => saved.kind).sort()).toEqual(["bookmark", "reflection"]);
});
