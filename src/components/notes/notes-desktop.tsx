/** Harvest-owned composition of shadcn parts (Input, NativeSelect, Button, Dialog, Field) with ChipRow, ConfirmDialog and EmptyState; no new kit code. The desktop form of the Notes list. Notes: docs/ui-sources/833.md. */
"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, FolderPlus, FolderX, Pin, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ChipRow } from "@/components/discover/discover-chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useNotesList } from "@/components/notes/notes-list";
import { noteSavedEvent, ownNoteRow, sortNoteRows, type NoteRow, type SavedNote } from "@/lib/note-rows";
import { cn } from "@/lib/utils";

/**
 * From 1024px the Notes screens are two panes: the list (search, All, Recent and Favorites, folders, pin marks) on the left and `children` on the right.
 * Below that the list pane is not drawn; `phoneEditor` keeps the right pane (the open note) on phones.
 */
export function NotesDesktop({ rows: initial, folders, openId, phoneEditor = false, children }: { rows: NoteRow[]; folders: { id: string; name: string }[]; openId?: string; phoneEditor?: boolean; children: ReactNode }) {
  const t = useTranslations("MyNotes");
  const [rows, setRows] = useState(initial), [from, setFrom] = useState(initial), [current, setCurrent] = useState(openId);
  if (from !== initial) { setFrom(initial); setRows(initial); }
  useEffect(() => {
    const saved = (event: Event) => {
      const note = (event as CustomEvent<SavedNote>).detail;
      setCurrent(note.id);
      setRows((list) => sortNoteRows([ownNoteRow(note, Date.now(), true, folders.find((folder) => folder.id === note.folderId)?.name, { untitled: t("untitled"), fallback: "" }),
        ...list.filter((row) => row.kind !== "note" || row.id !== note.id)]));
    };
    window.addEventListener(noteSavedEvent, saved);
    return () => window.removeEventListener(noteSavedEvent, saved);
  }, [folders, t]);
  const { query, setQuery, filter, setFilter, setFolder, naming, setNaming, busy, error, setError, open, shown, write } = useNotesList(rows, folders);
  const chips = (["all", "recent", "favorites"] as const).map((id) => ({ id, label: t(id), active: filter === id, onSelect: () => setFilter(id) }));
  return <div className={cn("lg:grid lg:h-[calc(100dvh-5.125rem)] lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-6", !phoneEditor && "max-lg:hidden")}>
    <section aria-label={t("title")} className="flex min-h-0 flex-col gap-3 max-lg:hidden" data-notes-pane="">
      <div className="flex items-center justify-between gap-2">
        {phoneEditor ? <p className="text-xl font-semibold tracking-tight">{t("title")}</p> : <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>}
        <Button asChild className="min-h-11"><Link href="/account/notes/new" prefetch={false}><Plus aria-hidden="true" />{t("newNote")}</Link></Button>
      </div>
      <Input type="search" className="h-11" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
      <ChipRow label={t("filters")} labelHidden className="mx-0 px-0" chips={chips} />
      <div className="flex items-center gap-2">
        <NativeSelect aria-label={t("folderFilter")} className="h-11 flex-1" value={open?.id ?? ""} onChange={(event) => setFolder(event.target.value || null)}>
          <NativeSelectOption value="">{t("allNotes")}</NativeSelectOption>
          {folders.map((folder) => <NativeSelectOption key={folder.id} value={folder.id}>{folder.name}</NativeSelectOption>)}
        </NativeSelect>
        <Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("newFolder")} onClick={() => { setError(false); setNaming(true); }}><FolderPlus aria-hidden="true" /></Button>
        {open && <ConfirmDialog trigger={<Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("deleteFolder")}><FolderX aria-hidden="true" /></Button>}
          title={t("deleteFolderTitle")} description={t("deleteFolderDescription")} confirmLabel={t("deleteFolder")} cancelLabel={t("editor.cancel")}
          onConfirm={async () => { if (!(await write({ action: "deleteFolder", id: open.id }))) return t("folderFailed"); setFolder(null); }} />}
      </div>
      {shown.length === 0 ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">{t(rows.length ? "noMatch" : "empty")}</p>
        : <ul aria-label={t("title")} className="min-h-0 flex-1 divide-y overflow-y-auto">{shown.map((row) => <li key={`${row.kind}:${row.id}`}>
          <Link href={row.href} prefetch={false} aria-current={row.id === current ? "page" : undefined} data-note-row={row.kind}
            className="flex min-h-14 items-center gap-2 rounded-md px-2 py-2 outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 aria-[current=page]:bg-muted">
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.title}</span><span className="block truncate text-xs text-muted-foreground">{row.line}</span></span>
            {row.kind === "lesson" && <BookOpen role="img" aria-label={t("lessonNote")} className="size-4 shrink-0 text-muted-foreground" />}
            {row.pinned && <Pin role="img" aria-label={t("pinned")} className="size-4 shrink-0 text-muted-foreground" />}
          </Link></li>)}</ul>}
    </section>
    <div className={cn("min-h-0 min-w-0", !phoneEditor && "overflow-y-auto")}>{children}</div>
    <Dialog open={naming} onOpenChange={(value) => { if (!busy) setNaming(value); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{t("newFolder")}</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void write({ action: "folder", name: String(new FormData(event.currentTarget).get("name") ?? "") }).then((ok) => { if (ok) setNaming(false); }); }}>
          <Field className="gap-1.5"><FieldLabel htmlFor="desktop-folder-name">{t("folderName")}</FieldLabel><Input id="desktop-folder-name" name="name" className="h-11" required maxLength={120} autoComplete="off" /></Field>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{t("folderFailed")}</AlertDescription></Alert>}
          <Button type="submit" disabled={busy} className="min-h-11">{t("createFolder")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}
