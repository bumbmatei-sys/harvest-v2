/** Harvest-owned composition of the shared tool-screen parts, ChipRow, EmptyState, the phone sheet and shadcn Field/Input; no new kit code. Layout: docs/design/reference/navigation/nav-reference.html (Notes). Notes: docs/ui-sources.md. */
"use client";
import { QuickField, quickFormClass } from "@/components/quick-create/quick-form";
import { useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Folder, FolderPlus, FolderX, NotebookPen, Pin, SquarePen } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { EarlyTap } from "@/components/early-tap";
import { EmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { ToolRow, ToolRows, ToolScreen, sheetPrimary } from "@/components/personal/tool-screen";
import { phoneAppPresentation } from "@/lib/phone-apps";
import type { NoteRow } from "@/lib/note-rows";
import { noNotesChoice, type NotesChoice, type NotesFilter } from "@/components/notes/notes-view";

export type { NoteRow };

type Filter = NotesFilter;

/** The list's choices (chips, folder, search) and folder writes, shared by the phone list and the desktop pane. */
export function useNotesList(rows: readonly NoteRow[], folders: { id: string; name: string }[], kept?: readonly [NotesChoice, Dispatch<SetStateAction<NotesChoice>>]) {
  const router = useRouter();
  // The desktop pane keeps its choices in the Notes layout; the phone list keeps its own.
  const own = useState<NotesChoice>(noNotesChoice), [choice, setChoice] = kept ?? own, { query, filter, folder } = choice;
  const setQuery = (value: string) => setChoice((now) => ({ ...now, query: value })), setFilter = (value: Filter) => setChoice((now) => ({ ...now, filter: value })),
    setFolder = (value: string | null) => setChoice((now) => ({ ...now, folder: value }));
  const [naming, setNaming] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const open = folders.find((item) => item.id === folder) ?? null;
  const wanted = query.trim().toLocaleLowerCase();
  const shown = rows.filter((row) => (!open || row.folderId === open.id) && (filter === "all" || (filter === "recent" ? row.recent : row.pinned))
    && (!wanted || `${row.title} ${row.search}`.toLocaleLowerCase().includes(wanted)));
  async function write(body: Record<string, unknown>) {
    setBusy(true); setError(false);
    const response = await fetch("/api/account/notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setError(true); return false; }
    router.refresh();
    return true;
  }
  return { query, setQuery, filter, setFilter, setFolder, naming, setNaming, busy, error, setError, open, shown, write };
}

export function NotesList({ rows, folders }: { rows: NoteRow[]; folders: { id: string; name: string }[] }) {
  const t = useTranslations("MyNotes"), shell = useTranslations("ComponentsAppShell"), router = useRouter();
  const { query, setQuery, filter, setFilter, setFolder, naming, setNaming, busy, error, setError, open, shown, write } = useNotesList(rows, folders);
  const newNote = () => router.push("/account/notes/new");
  const actions = [
    { id: "new", label: t("newNote"), icon: SquarePen, onSelect: newNote },
    { id: "folder", label: t("newFolder"), icon: FolderPlus, onSelect: () => { setError(false); setNaming(true); } },
    ...(folders.length ? [{ id: "every", label: t("allNotes"), icon: NotebookPen, checked: !open, onSelect: () => setFolder(null) },
      ...folders.map((item) => ({ id: item.id, label: item.name, icon: Folder, checked: open?.id === item.id, onSelect: () => setFolder(item.id) }))] : []),
  ];
  const chip = (id: Filter) => ({ id, label: t(id === "favorites" ? "favorites" : id), active: filter === id, onSelect: () => setFilter(id) });
  const presentation = phoneAppPresentation("notes");
  return <div data-notes-list="">
    <ToolScreen search={{ value: query, onChange: setQuery, label: t("search"), placeholder: t("searchPlaceholder") }} more={actions} moreTitle={shell("phoneApps.notes")}>
      <ChipRow label={t("filters")} labelHidden className="mx-0 px-0" chips={[chip("all"), chip("recent"), chip("favorites")]} />
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{t("folderFailed")}</AlertDescription></Alert>}
      {/* One flat list under the chips; a chosen folder is named above it. */}
      <div>
        {open && <p className="pb-1 text-xs font-medium text-muted-foreground" data-note-folder="">{open.name}</p>}
        {shown.length === 0 ? <div role="status"><EmptyState icon={NotebookPen} {...(rows.length ? { size: "compact" as const } : { illustration: "emptyNotes" as const })} title={t(rows.length ? "noMatch" : "empty")} description={rows.length ? undefined : t("emptyOwnDescription")}
          action={rows.length ? undefined : <EarlyTap><Button type="button" size="responsive" onClick={newNote}>{t("newNote")}</Button></EarlyTap>} /></div>
          : <ToolRows label={t("title")}>{shown.map((row) => <ToolRow key={`${row.kind}:${row.id}`} compact app={presentation} title={row.title} subtitle={row.line} href={row.href}
            end={row.pinned ? <Pin aria-label={t("pinned")} role="img" className="size-4" /> : undefined} data={{ "data-note-row": row.kind, "data-personal-row": "" }} />)}</ToolRows>}
        {open && <ConfirmDialog trigger={<Button type="button" variant="ghost" className="mt-2 h-11 w-full gap-2 text-sm text-destructive"><FolderX aria-hidden="true" />{t("deleteFolder")}</Button>}
          title={t("deleteFolderTitle")} description={t("deleteFolderDescription")} confirmLabel={t("deleteFolder")} cancelLabel={t("editor.cancel")}
          onConfirm={async () => { if (!(await write({ action: "deleteFolder", id: open.id }))) return t("folderFailed"); setFolder(null); }} />}
      </div>
    </ToolScreen>
    <PhoneSheet open={naming} onOpenChange={(value) => { if (!busy) setNaming(value); }}>
      {naming && <PhoneSheetContent title={t("newFolder")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]">
        <form className={quickFormClass} onSubmit={(event) => { event.preventDefault(); void write({ action: "folder", name: String(new FormData(event.currentTarget).get("name") ?? "") }).then((ok) => { if (ok) setNaming(false); }); }}>
          <QuickField id="folder-name" label={t("folderName")}><Input id="folder-name" name="name" required maxLength={120} autoComplete="off" /></QuickField>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{t("folderFailed")}</AlertDescription></Alert>}
          <Button type="submit" disabled={busy} className={sheetPrimary}>{t("createFolder")}</Button>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
