import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { noteFolders as folders, personalNotes as notes } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { noteSnippet } from "../lib/note-markdown";
import { requireAccount } from "./account-lock";
import { chargeNewItem, requireRoom } from "./personal-limits";
import { withUser } from "./tenancy";

const id = z.string().uuid();
const version = z.number().int().positive().max(2147483647);
const noNul = (v: string) => !v.includes("\u0000");
const name = z.string().trim().min(1).max(120).refine(noNul);
const fields = z.object({
  title: z.string().max(300).refine(noNul), body: z.string().max(100000).refine(noNul),
  folderId: id.nullable(), pinned: z.boolean(),
  source: z.object({ kind: z.enum(["lesson", "event", "post"]), id }).strict().nullable(),
}).partial();
const command = z.discriminatedUnion("action", [
  fields.extend({ action: z.literal("note"), id: id.optional() }).strict(),
  fields.extend({ action: z.literal("save"), id, version }).strict(),
  z.object({ action: z.literal("delete"), id, version }).strict(),
  z.object({ action: z.literal("folder"), name }).strict(),
  z.object({ action: z.literal("rename"), id, name }).strict(),
  z.object({ action: z.literal("deleteFolder"), id, moveTo: id.nullish() }).strict(),
]);
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const touch = { version: sql`${notes.version} + 1`, updatedAt: sql`clock_timestamp()` };
const columns = { id: notes.id, title: notes.title, body: notes.body, updatedAt: notes.updatedAt,
  source: notes.source, pinned: notes.pinned, folderId: notes.folderId, version: notes.version };

export async function writeNote(db: Database, userId: string, raw: unknown) {
  const input = command.parse(raw);
  if (input.action === "note") await chargeNewItem(db, userId, "notes");
  return withUser(db, userId, async tx => {
    await requireAccount(tx, userId);
    const folder = (key: string) => and(eq(folders.userId, userId), eq(folders.id, key));
    const returning = { id: folders.id, name: folders.name };
    if (input.action === "folder") {
      return (await tx.insert(folders).values({ userId, name: input.name }).returning(returning))[0];
    }
    if (input.action === "rename") {
      const [row] = await tx.update(folders).set({ name: input.name }).where(folder(input.id)).returning(returning);
      if (!row) throw stale();
      return row;
    }
    const target = input.action === "deleteFolder" ? input.moveTo : "folderId" in input ? input.folderId : null;
    if (target && !(await tx.select(returning).from(folders).where(folder(target)).for("key share")).length) throw stale();
    if (input.action === "deleteFolder") {
      if (target === input.id || !(await tx.select(returning).from(folders).where(folder(input.id)).for("update")).length) throw stale();
      await tx.update(notes).set({ folderId: target ?? null, ...touch })
        .where(and(eq(notes.userId, userId), eq(notes.folderId, input.id)));
      await tx.delete(folders).where(folder(input.id));
      return { id: input.id };
    }
    if (input.action === "note") {
      const { title = "", body = "", source, folderId, pinned } = input;
      // A repeat of a create that already happened finds its note, also when there is no room for another.
      const existing = () => tx.select(columns).from(notes).where(and(eq(notes.userId, userId), eq(notes.id, input.id!)));
      const [before] = input.id ? await existing() : [];
      if (before) return before;
      await requireRoom(tx, userId, "notes");
      const [made] = await tx.insert(notes).values({ userId, id: input.id, title, body, source, folderId, pinned }).onConflictDoNothing().returning(columns);
      // The browser chooses the ID, so a create whose answer was lost finds its own note again instead of making a second.
      return made ?? (await existing())[0];
    }
    const match = and(eq(notes.userId, userId), eq(notes.id, input.id), eq(notes.version, input.version));
    const [row] = input.action === "delete"
      ? await tx.delete(notes).where(match).returning({ id: notes.id })
      : await tx.update(notes).set({ title: input.title, body: input.body, source: input.source,
        folderId: input.folderId, pinned: input.pinned, ...touch }).where(match).returning(columns);
    if (!row) throw stale();
    return row;
  });
}

export function listNotes(db: Database, userId: string, query: URLSearchParams) {
  const { q, sort, folderId } = z.object({ q: z.string().trim().max(200).default(""),
    sort: z.enum(["newest", "oldest", "title"]).default("newest"), folderId: id.optional() }).parse(Object.fromEntries(query));
  return withUser(db, userId, async tx => {
    const groups = await tx.select({ id: folders.id, name: folders.name }).from(folders)
      .where(eq(folders.userId, userId)).orderBy(folders.name);
    const own = await tx.select(columns).from(notes).where(and(eq(notes.userId, userId), folderId ? eq(notes.folderId, folderId) : undefined));
    type Lesson = { lessonId: string; lesson: string | null; body: string; updatedAt: string };
    const lessons = folderId ? [] : (await tx.execute<{ data: Lesson[] }>(sql`select public.catalog_my_notes() as data`)).rows[0].data;
    const items = [...own.map(n => ({ ...n, kind: "note" })), ...lessons.map(n => ({
      ...n, title: n.lesson ?? "", kind: "lesson", pinned: false, id: n.lessonId,
    }))]// Search reads the words, not the Markdown marks.
      .filter(n => !q || [n.title, noteSnippet(n.body, Infinity)].some(value => value.toLowerCase().includes(q.toLowerCase())));
    items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (sort === "title" ? a.title.localeCompare(b.title)
      : (new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()) * (sort === "oldest" ? -1 : 1)) || a.id.localeCompare(b.id));
    return { folders: groups, notes: items };
  });
}

/** One of the person's own notes with their folders, or null. */
export function getNote(db: Database, userId: string, noteId: string) {
  const parsed = id.safeParse(noteId);
  return withUser(db, userId, async tx => {
    const [note] = parsed.success ? await tx.select(columns).from(notes).where(and(eq(notes.userId, userId), eq(notes.id, parsed.data))) : [];
    const groups = await tx.select({ id: folders.id, name: folders.name }).from(folders).where(eq(folders.userId, userId)).orderBy(folders.name);
    return { note: note ?? null, folders: groups };
  });
}
