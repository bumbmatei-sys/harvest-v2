import { NotesViewProvider } from "@/components/notes/notes-view";

export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return <NotesViewProvider>{children}</NotesViewProvider>;
}
