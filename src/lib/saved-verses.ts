import { formatReference, readerHref } from "./bible/reference";
import type { BibleSavedItem } from "./bible/types";

/** A saved verse as Saved lists it: the same record the Bible's own Saved tab shows. A reflection is listed with the notes. */
export type SavedVerse = { id: string; kind: "bookmark" | "highlight" | "note"; title: string; version: string; text?: string; href: string };

export const savedVerses = (items: readonly BibleSavedItem[]): SavedVerse[] => items.map((item) => ({
  id: item.id, kind: item.kind === "reflection" ? "note" : item.kind, title: formatReference(item.range), version: item.version,
  ...(item.kind === "reflection" ? { text: item.text } : {}), href: readerHref(item.version, item.range, item.range.verse),
}));
