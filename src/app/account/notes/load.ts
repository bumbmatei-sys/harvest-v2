import "server-only";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyNotes } from "@/server/free-catalog";
import { listNotes } from "@/server/personal-notes";
import { serverNow } from "@/server/event-page";
import { ownNoteRow, sortNoteRows, type NoteRow } from "@/lib/note-rows";

/** The person's own notes and their lesson notes, as the list draws them. */
export async function loadNotes(userId: string) {
  const t = await getTranslations("MyNotes");
  const [lessons, own] = await Promise.all([freeCatalogEnabled() ? listMyNotes(getDb(), userId) : Promise.resolve([]), listNotes(getDb(), userId, new URLSearchParams())]);
  // "Recent" is a note changed in the last 30 days.
  const recentFrom = serverNow() - 30 * 86_400_000, names = new Map(own.folders.map((folder) => [folder.id, folder.name]));
  const day = (at: Date | string) => new Date(at);
  const rows = sortNoteRows([
    ...own.notes.filter((note) => note.kind === "note").map((note) => {
      const item = note as typeof note & { folderId: string | null }, at = day(item.updatedAt).getTime();
      return ownNoteRow(item, at, at >= recentFrom, item.folderId ? names.get(item.folderId) : null, { untitled: t("untitled"), fallback: t("updated", { date: day(item.updatedAt) }) });
    }),
    ...lessons.map((note): NoteRow => ({ id: note.lessonId, kind: "lesson", title: note.lesson ?? note.course?.title ?? t("unavailable"),
      line: note.course && note.lesson ? t("lessonLine", { course: note.course.title }) : t("updated", { date: day(note.updatedAt) }), search: `${note.course?.title ?? ""} ${note.body}`,
      href: note.course && note.lesson ? `/courses/${note.course.slug}/learn?lesson=${note.lessonId}` : "/account/notes", pinned: false, folderId: null, recent: day(note.updatedAt).getTime() >= recentFrom, at: day(note.updatedAt).getTime() })),
  ]);
  return { rows, folders: own.folders, lessons };
}
