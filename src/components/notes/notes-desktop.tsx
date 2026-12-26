/** Harvest-owned composition of shadcn parts (InputGroup, Button, DropdownMenu, Tooltip, Dialog, Field) with ChipRow, ConfirmDialog and EmptyState; no new kit code. The desktop form of the Notes list. Notes: docs/ui-sources/833.md. */
"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, ChevronDown, FolderPlus, Pin, Plus, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChipRow } from "@/components/discover/discover-chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useNotesList } from "@/components/notes/notes-list";
import { useNotesView } from "@/components/notes/notes-view";
import { noteSavedEvent, ownNoteRow, sortNoteRows, type NoteRow, type SavedNote } from "@/lib/note-rows";
import { cn } from "@/lib/utils";

/**
 * From 1024px the Notes screens are two panes: the list (search, All, Recent and Favorites, folders, pin marks) on the left and `children` on the right.
 * Below that the list pane is not drawn; `phoneEditor` keeps the right pane (the open note) on phones.
 */
export function NotesDesktop({ rows: given, folders, openId, phoneEditor = false, children }: { /** The server's list; left out beside an open note, where the pane reads it. */ rows?: NoteRow[]; folders: { id: string; name: string }[]; openId?: string; phoneEditor?: boolean; children: ReactNode }) {
  const t = useTranslations("MyNotes");
  const { choice, setChoice, rows: kept, setRows } = useNotesView();
  const [current, setCurrent] = useState(openId), [draft, setDraft] = useState(0), [removing, setRemoving] = useState(false);
  const folderButton = useRef<HTMLButtonElement>(null);
  const rows = kept ?? given ?? null;
  // Bumped by the last save of an editor already left, so the list is read again.
  const [again, setAgain] = useState(0);
  useEffect(() => { if (given) setRows(given); }, [given, setRows]);
  // Wide screens read the list here: the server's copy may be left out (beside an open note) or be old (browser Back shows a kept page).
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)"), controller = new AbortController();
    const read = () => { if (wide.matches) void fetch("/api/account/notes?rows=1", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (response.ok) setRows(((await response.json()) as { rows: NoteRow[] }).rows); }).catch(() => undefined); };
    read();
    wide.addEventListener("change", read);
    return () => { controller.abort(); wide.removeEventListener("change", read); };
  }, [folders, again, setRows]);
  useEffect(() => {
    const saved = (event: Event) => {
      const note = (event as CustomEvent<SavedNote>).detail;
      if (note.open !== false) setCurrent(note.id);
      else setAgain((count) => count + 1);
      setRows((list) => {
        const base = list ?? given;
        return base ? sortNoteRows([ownNoteRow(note, Date.now(), true, folders.find((folder) => folder.id === note.folderId)?.name, { untitled: t("untitled"), fallback: "" }),
          ...base.filter((row) => row.kind !== "note" || row.id !== note.id)]) : null;
      });
    };
    window.addEventListener(noteSavedEvent, saved);
    return () => window.removeEventListener(noteSavedEvent, saved);
  }, [folders, given, t, setRows]);
  // Every "New note" link names its own draft, so it always opens an empty editor, also right after a new note that only changed the address.
  useEffect(() => { const start = window.setTimeout(() => setDraft(Date.now())); return () => window.clearTimeout(start); }, []);
  const { query, setQuery, filter, setFilter, setFolder, naming, setNaming, busy, error, setError, open, shown, write } = useNotesList(rows ?? [], folders, [choice, setChoice]);
  const chips = (["all", "recent", "favorites"] as const).map((id) => ({ id, label: t(id), active: filter === id, onSelect: () => setFilter(id) }));
  return <div className={cn("lg:grid lg:h-[calc(100dvh-5.125rem)] lg:grid-cols-[23rem_minmax(0,1fr)] lg:gap-4", !phoneEditor && "max-lg:hidden")}>
    <section aria-label={t("title")} className="flex min-h-0 flex-col gap-3 max-lg:hidden lg:border-e lg:pe-3" data-notes-pane="">
      <div className="flex items-center justify-between gap-2">
        {phoneEditor ? <p className="text-xl font-semibold tracking-tight">{t("title")}</p> : <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>}
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild><Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("newFolder")} onClick={() => { setError(false); setNaming(true); }}><FolderPlus aria-hidden="true" /></Button></TooltipTrigger>
            <TooltipContent>{t("newFolder")}</TooltipContent>
          </Tooltip>
          <Button asChild className="h-11"><Link href={draft ? `/account/notes/new?draft=${draft}` : "/account/notes/new"} prefetch={false} onClick={() => window.setTimeout(() => setDraft(Date.now()))}><Plus aria-hidden="true" />{t("newNote")}</Link></Button>
        </div>
      </div>
      <InputGroup className="h-11 shrink-0">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
      </InputGroup>
      <ChipRow label={t("filters")} labelHidden className="mx-0 shrink-0 px-0.5 py-1 -my-1 lg:flex-nowrap lg:gap-1" chips={chips}
        end={<DropdownMenu>
          <DropdownMenuTrigger asChild><Button ref={folderButton} type="button" variant={open ? "secondary" : "outline"} size="responsive" data-chip="" aria-label={t("folderPill", { name: open?.name ?? t("allNotes") })}
            className={cn("min-w-0 shrink rounded-full", open && "border border-border bg-foreground/10 text-foreground hover:bg-foreground/15")}>
            <span className="min-w-0 truncate">{open?.name ?? t("allNotes")}</span><ChevronDown aria-hidden="true" className="shrink-0" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-72">
            <DropdownMenuRadioGroup value={open?.id ?? ""} onValueChange={(value) => setFolder(value || null)}>
              <DropdownMenuRadioItem value="" className="min-h-11">{t("allNotes")}</DropdownMenuRadioItem>
              {folders.map((folder) => <DropdownMenuRadioItem key={folder.id} value={folder.id} className="min-h-11"><span className="truncate">{folder.name}</span></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
            {open && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => setRemoving(true)}>{t("deleteFolder")}</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>} />
      {open && <ConfirmDialog open={removing} onOpenChange={setRemoving} returnFocusRef={folderButton}
        title={t("deleteFolderTitle")} description={t("deleteFolderDescription")} confirmLabel={t("deleteFolder")} cancelLabel={t("editor.cancel")}
        onConfirm={async () => { if (!(await write({ action: "deleteFolder", id: open.id }))) return t("folderFailed"); setFolder(null); }} />}
      {rows === null ? <div aria-busy="true" className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
        : !rows.length ? null /* The pane on the right says there are none yet; the list does not say it twice. */
        : shown.length === 0 ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">{t(open && !query.trim() && filter === "all" ? "emptyFolder" : "noMatch")}</p>
        : <ul aria-label={t("title")} className="min-h-0 flex-1 divide-y overflow-y-auto">{shown.map((row) => <li key={`${row.kind}:${row.id}`}>
          <Link href={row.href} prefetch={false} aria-current={row.id === current ? "page" : undefined} data-note-row={row.kind}
            className="flex min-h-14 items-center gap-2 rounded-md px-2 py-2 outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 aria-[current=page]:bg-foreground/10">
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
