"use client";
import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { NoteRow } from "@/lib/note-rows";

export type NotesFilter = "all" | "recent" | "favorites";
export type NotesChoice = { query: string; filter: NotesFilter; folder: string | null };
export const noNotesChoice: NotesChoice = { query: "", filter: "all", folder: null };
type View = { choice: NotesChoice; setChoice: Dispatch<SetStateAction<NotesChoice>>; rows: NoteRow[] | null; setRows: Dispatch<SetStateAction<NoteRow[] | null>> };

const Context = createContext<View | null>(null);
/** What the desktop notes list keeps while notes are opened one after another: the search, chip and folder, and the rows last read. Lives in the Notes layout. */
export function NotesViewProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<NotesChoice>(noNotesChoice), [rows, setRows] = useState<NoteRow[] | null>(null);
  return <Context.Provider value={{ choice, setChoice, rows, setRows }}>{children}</Context.Provider>;
}
export function useNotesView() {
  const view = useContext(Context);
  if (!view) throw new Error("NOTES_VIEW_PROVIDER");
  return view;
}
