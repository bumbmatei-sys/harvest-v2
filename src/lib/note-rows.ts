// The Notes list's rows, built the same way on the server and from a save in the open editor. Pure.
import { noteSnippet } from "./note-markdown";

export type NoteRow = { id: string; kind: "note" | "lesson"; title: string; line: string; search: string; href: string; pinned: boolean; recent: boolean; folderId: string | null; at: number };
/** Sent by the open editor after a save, so a list beside it shows the new words without a reload. */
export const noteSavedEvent = "harvest:note-saved";
export type SavedNote = { id: string; title: string; body: string; pinned: boolean; folderId: string | null; /** False for the last save of an editor already left. */ open?: boolean };

export function ownNoteRow(note: SavedNote, at: number, recent: boolean, folderName: string | null | undefined, words: { untitled: string; fallback: string }): NoteRow {
  const snippet = noteSnippet(note.body);
  return { id: note.id, kind: "note", title: note.title.trim() || snippet || words.untitled, line: folderName || snippet || words.fallback,
    search: noteSnippet(note.body, Infinity), href: `/account/notes/${note.id}`, pinned: note.pinned, folderId: note.folderId, recent, at };
}
/** Pinned first, then the latest changed. */
export const sortNoteRows = (rows: readonly NoteRow[]) => [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
