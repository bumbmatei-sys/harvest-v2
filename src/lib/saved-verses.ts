import { Bookmark, Highlighter, NotebookPen } from "lucide-react";
import { formatReference, readerHref } from "./bible/reference";
import type { BibleSavedItem } from "./bible/types";

/** One icon and one theme colour per kind, in Saved and in the Bible's own Saved (a note wears the Notes app's colour). */
export const savedVerseTiles = { bookmark: { icon: Bookmark, tone: "violet" }, highlight: { icon: Highlighter, tone: "gold" }, note: { icon: NotebookPen, tone: "lime" } } as const;

/** A saved verse as Saved lists it: the same record the Bible's own Saved tab shows. A reflection is listed with the notes. */
export type SavedVerse = { id: string; kind: "bookmark" | "highlight" | "note"; title: string; version: string; text?: string; href: string };

export const savedVerses = (items: readonly BibleSavedItem[]): SavedVerse[] => items.map((item) => ({
  id: item.id, kind: item.kind === "reflection" ? "note" : item.kind, title: formatReference(item.range), version: item.version,
  ...(item.kind === "reflection" ? { text: item.text } : {}), href: readerHref(item.version, item.range, item.range.verse),
}));
