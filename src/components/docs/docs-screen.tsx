/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/file-manager/components/summary-cards.tsx and app/dashboard/(auth)/apps/file-manager/components/file-manager.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useMoment } from "@/components/reader-zone";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ArrowUpDown, Archive, ArchiveRestore, ArrowRight, ChevronDown, CloudDownload, Copy, Ellipsis, FilePlus2, FileText, FolderInput, FolderPlus, GripVertical, Upload, MoreHorizontal, Pencil, Search, Sheet, Star, Trash2, Undo2, Bell } from "lucide-react";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { DocsEmpty } from "@/components/docs/docs-empty";
import { DriveImportDialog } from "@/components/docs/drive-import-dialog";
import { EntryIcon } from "@/components/files/entry-icon";
import { useRenameDoc } from "@/components/docs/use-rename-doc";
import { NameDialog } from "@/components/docs/name-dialog";
import { MoveDialog } from "@/components/docs/move-dialog";
import { useRowsInView } from "@/components/docs/use-rows-in-view";
import { DocRowMenu } from "@/components/docs/phone/doc-row-menu";
import { DocsUnifiedDocList, DocsUnifiedFolderList } from "@/components/docs/phone/docs-unified-list";
import { NotificationsBell, NotificationsSheet, useDocsNotifications } from "@/components/docs/panels/notifications-bell";
import { useRequest } from "@/hooks/use-request";
import { readAgainIfReachable, useOnce } from "@/hooks/use-once";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useToolChips } from "@/components/phone-nav/tool-chips";
import { docHref, docsHref, folderPath, folderSubtree, type DocScope, type ListView } from "@/lib/docs-list";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { DocRow, DocsList, FolderRow } from "@/server/docs";

type Status = "active" | "archived" | "trash";
type DialogState = { kind: "newFolder" } | { kind: "renameFolder"; folder: FolderRow } | { kind: "moveFolder"; folder: FolderRow } | { kind: "deleteFolder"; folder: FolderRow }
  | { kind: "moveDoc"; doc: DocRow } | { kind: "trashDoc"; doc: DocRow } | null;

function FolderCard({ folder, subfolders, canChange, onOpen, onAction, href }: { folder: FolderRow; subfolders: number; canChange: boolean; onOpen: () => void; onAction: (kind: "rename" | "move" | "delete") => void; href: string }) {
  const t = useTranslations("Docs");
  const { setNodeRef, isOver } = useDroppable({ id: `folder:${folder.id}` });
  const meta = [t("docCount", { count: folder.docCount }), subfolders ? t("folderCount", { count: subfolders }) : null].filter(Boolean).join(" · ");
  return <li ref={setNodeRef} data-testid="doc-folder-card" data-drop-over={isOver || undefined}
    className={cn("group relative flex min-h-11 items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-accent", isOver && "border-primary bg-accent ring-2 ring-primary/40")}>
    <EntryIcon glyph="folder" size="lg" />
    <span className="min-w-0 flex-1">
      <Link href={href} onClick={(e) => { e.preventDefault(); onOpen(); }} className="block max-w-full truncate font-medium outline-none after:absolute after:inset-0 after:rounded-xl">{folder.name}</Link>
      <span className="block truncate text-sm text-muted-foreground">{meta}</span>
    </span>
    {canChange ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="relative z-10 size-11" aria-label={t("folderMenu", { name: folder.name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11" onSelect={() => onAction("rename")}><Pencil aria-hidden="true" />{t("rename")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onSelect={() => onAction("move")}><FolderInput aria-hidden="true" />{t("moveTo")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => onAction("delete")}><Trash2 aria-hidden="true" />{t("deleteFolder")}</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu> : <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />}
  </li>;
}

function DragGrip({ doc }: { doc: DocRow }) {
  const t = useTranslations("Docs");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `doc:${doc.id}` });
  return <button type="button" ref={setNodeRef} {...attributes} {...listeners} aria-label={t("dragDoc", { name: doc.title || t("untitled") })} aria-roledescription={t("draggable")}
    className={cn("flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:size-8", isDragging && "opacity-40")}><GripVertical className="size-4" aria-hidden="true" /></button>;
}
function CrumbDrop({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <span ref={setNodeRef} className={cn("rounded-md", isOver && "bg-accent ring-2 ring-primary/40")}>{children}</span>;
}

/**
 * The Docs list: folders on top (open, create, rename, move, delete), then the docs of the open folder, or the search results across every folder with
 * their folder path. On a phone the shared PhoneListHead orders the search with the docs bell, More (import, new folder, sort) and the round add button
 * (the New menu), the All, Starred, Archived and Trash pills, then the count; the folder path shows only inside a folder or a search.
 */
export function DocsScreen({ tenantId, list, folderId, q, status, sort, favorites, scope = null, driveImport = false }: { tenantId: string; list: DocsList; folderId: string | null; q: string; status: Status; sort: "updated" | "title"; favorites: boolean; /** The phone's Created by me, Shared with me and Private chips. */ scope?: DocScope | null;
  /** The person has their own connected drive (and the Office gate is open): offer Import from drive. */
  driveImport?: boolean }) {
  const t = useTranslations("Docs"), moment = useMoment(), router = useRouter(), request = useRequest(), unifiedPhone = useUnifiedPhone(), menu = useUnifiedMenu();
  const notifications = useDocsNotifications(tenantId), [notificationsOpen, setNotificationsOpen] = useState(false);
  const [search, setSearch] = useState(q), [dialog, setDialog] = useState<DialogState>(null), [error, setError] = useState(""), [dragging, setDragging] = useState<DocRow | null>(null);
  const canWrite = list.role === "owner" || list.role === "admin" || list.role === "member", manager = list.role === "owner" || list.role === "admin";
  // The phone create menu (`?create=document`) opens the New menu; picking a blank doc or wiki stays the person's own step.
  const [newMenu, setNewMenu] = useState(false), [phoneNew, setPhoneNew] = useState(false), [newSheet, setNewSheet] = useState(false), [driveOpen, setDriveOpen] = useState(false);
  // On a phone the New menu hangs from the list header's round add button.
  useCreateIntent("document", () => (window.matchMedia("(max-width: 1023.98px)").matches ? setPhoneNew : setNewMenu)(true), canWrite);
  const api = `/api/workspaces/${tenantId}/docs`;
  const view: ListView = { folder: folderId, q, status, sort, favorites, scope };
  const go = (next: ListView, replace = false) => { const href = docsHref(tenantId, next); if (replace) router.replace(href); else router.push(href); };
  const searching = q.length > 0 || favorites || status !== "active" || scope !== null;
  // The unified phone (founder's navigation reference): All, Created by me, Shared with me and Private chips; Favorites, Archived and Trash are ••• filters
  // (the newest first order, ••• Last updated, is the reference's Recent).
  const filter = favorites ? "favorites" : status === "active" ? null : status;
  const tool = useToolChips<"favorites" | "archived" | "trash">({ view: "all", onView: () => {}, recent: false, filter,
    filters: [{ id: "favorites", label: t("starred") }, { id: "archived", label: t("statusArchived") }, { id: "trash", label: t("statusTrash") }],
    onFilter: (value) => go({ ...view, scope: null, favorites: value === "favorites", status: value === "archived" || value === "trash" ? value : "active" }) });
  const scopeChips = ([null, "mine", "shared", "private"] as const).map((value) => ({ id: value ?? "all", label: value === null ? t("all") : t(`scope.${value}`),
    active: filter === null && scope === value, onSelect: () => go({ ...view, scope: value, favorites: false, status: "active" }) }));
  const phoneChips = [...scopeChips, ...tool.chips.filter((chip) => chip.id === "filter")];
  const path = folderPath(list.folders, folderId), folder = path[path.length - 1];
  const children = list.folders.filter((f) => f.parentId === folderId).sort((a, b) => a.name.localeCompare(b.name));
  const folderName = (id: string | null) => { const p = folderPath(list.folders, id); return p.length ? p.map((f) => f.name).join(" / ") : t("title"); };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }), useSensor(KeyboardSensor));

  // The search box writes to the URL after a short pause; the typed text stays in the box.
  const [pushed, setPushed] = useState(q), [seen, setSeen] = useState(q);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } const timer = setTimeout(() => { if (search.trim() !== q) { setPushed(search.trim()); go({ ...view, q: search.trim() }, true); } }, 300); return () => clearTimeout(timer); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  // A change of the address that the box did not make (a breadcrumb, Back) replaces the text.
  if (q !== seen) { setSeen(q); if (q !== pushed) setSearch(q); }

  async function call<T = unknown>(method: string, path: string, body?: unknown) {
    const result = await request<T>(`${api}${path}`, { method, body });
    if (!result.ok) { setError(result.error); return result; }
    setError(""); router.refresh(); return result;
  }
  const rename = useRenameDoc(tenantId);
  const fail = (result: { ok: boolean; error?: string }) => (result.ok ? undefined : result.error);
  const picker = useRef<HTMLInputElement>(null);
  async function importFile(file: File) {
    if (file.size > 1_000_000) { setError(t("importTooLarge")); return; }
    const r = await call<{ id: string }>("POST", "/import", { format: /\.(md|markdown|txt)$/i.test(file.name) ? "markdown" : "html", text: await file.text(), split: false, title: file.name.replace(/\.[^.]+$/, "").slice(0, 200), folderId });
    if (r.ok) router.push(docHref(tenantId, r.data.id));
  }
  // One at a time, and a press after a lost answer gets the document the first one made.
  const once = useOnce(), errors = useTranslations("SaveAnswer"), creating = useRef(false);
  async function createDoc(wiki = false) {
    if (creating.current) return;
    creating.current = true;
    const made = { title: "", folderId, ...(wiki ? { wiki: true } : {}) };
    const r = await request<{ id: string }>(api, { method: "POST", headers: { "Idempotency-Key": once.key(made) }, body: made });
    if (once.answered(r)) { setError(errors("maybeSavedSafe")); void readAgainIfReachable(() => router.refresh()); }
    else if (!r.ok) setError(r.error);
    if (r.ok) { setError(""); router.push(docHref(tenantId, r.data.id)); } else creating.current = false;
  }
  async function moveDoc(doc: DocRow, to: string | null) {
    if (doc.folderId === to) return undefined;
    const r = await call("PATCH", `/${doc.id}`, { folderId: to }); if (r.ok) notify.success(t("movedTo", { name: folderName(to) })); return fail(r);
  }
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const doc = list.docs.find((d) => `doc:${d.id}` === event.active.id), over = event.over?.id ? String(event.over.id) : "";
    if (!doc || !over) return;
    if (over.startsWith("folder:")) void moveDoc(doc, over.slice(7)); else if (over === "crumb:root") void moveDoc(doc, null);
  };

  const columns: DataTableColumn[] = [
    { id: "name", header: t("columns.name"), card: "title", className: "min-w-0 whitespace-normal break-words" }, { id: "owner", header: t("columns.owner"), showFrom: "@3xl" },
    { id: "updated", header: t("columns.updated"), showFrom: "@md" }, { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions", className: "w-32" },
  ];
  const { count: drawn, end: moreRows } = useRowsInView(docsHref(tenantId, view), list.docs.length), docs = list.docs.length > drawn ? list.docs.slice(0, drawn) : list.docs;
  const rows: DataTableRow[] = docs.map((doc) => {
    const name = doc.title || t("untitled"), where = doc.folderId && (q || favorites || status !== "active" || scope) ? folderName(doc.folderId) : null;
    const inTrash = Boolean(doc.deletedAt), mayChange = doc.rights.write;
    return { id: doc.id, label: name, cells: {
      name: <div className="flex min-w-0 items-center gap-2">
        {status === "active" && mayChange && !searching && <DragGrip doc={doc} />}
        {doc.kind === "spreadsheet" ? <Sheet className="size-5 shrink-0 text-muted-foreground" data-doc-kind="spreadsheet" aria-hidden="true" /> : <FileText className="size-5 shrink-0 text-muted-foreground" data-doc-kind="document" aria-hidden="true" />}
        <span className="min-w-0">{inTrash ? <span className="block truncate font-medium">{name}</span> : <Link href={docHref(tenantId, doc.id)} className="flex min-h-11 min-w-0 items-center truncate font-medium hover:underline lg:min-h-9" data-testid="doc-link">{name}</Link>}
          {where && <span className="block truncate text-xs text-muted-foreground" data-testid="doc-path">{where}</span>}</span></div>,
      owner: <span className="text-muted-foreground">{doc.ownerName}</span>,
      updated: <time dateTime={doc.updatedAt} className="whitespace-nowrap text-muted-foreground">{moment(new Date(doc.updatedAt), { dateStyle: "medium", timeStyle: "short" })}</time>,
      actions: <div className="flex items-center justify-end gap-1">
        {!inTrash && <Button type="button" variant="ghost" size="icon" className="size-11 lg:size-8" aria-pressed={doc.favorite} aria-label={doc.favorite ? t("unfavorite", { name }) : t("favorite", { name })}
          onClick={() => void call(doc.favorite ? "DELETE" : "PUT", `/${doc.id}/favorite`)}><Star className={cn("size-4", doc.favorite && "fill-current text-warning")} aria-hidden="true" /></Button>}
        <DocRowMenu label={t("docMenu", { name })} title={name} actions={[
          ...(!inTrash ? [{ id: "open", icon: FileText, label: t("open"), onSelect: () => router.push(docHref(tenantId, doc.id)) }] : []),
          ...(mayChange && !inTrash ? [{ id: "rename", icon: Pencil, label: t("rename"), onSelect: () => void rename.open(doc.id, doc.title) }] : []),
          ...(canWrite && !inTrash ? [{ id: "duplicate", icon: Copy, label: t("duplicate"), onSelect: async () => { const r = await call<{ id: string }>("POST", `/${doc.id}/duplicate`); if (r.ok) notify.success(t("duplicated")); } }] : []),
          ...(mayChange && !inTrash ? [{ id: "move", icon: FolderInput, label: t("moveTo"), onSelect: () => setDialog({ kind: "moveDoc", doc }) }] : []),
          ...(mayChange && !inTrash ? [doc.archivedAt ? { id: "unarchive", icon: ArchiveRestore, label: t("unarchive"), onSelect: () => void call("PATCH", `/${doc.id}`, { archived: false }) }
            : { id: "archive", icon: Archive, label: t("archive"), onSelect: () => void call("PATCH", `/${doc.id}`, { archived: true }) }] : []),
          ...(mayChange && inTrash ? [{ id: "restore", icon: Undo2, label: t("restore"), onSelect: () => void call("PATCH", `/${doc.id}`, { trashed: false }) }] : []),
          ...(mayChange && !inTrash ? [{ id: "trash", icon: Trash2, label: t("moveToTrash"), onSelect: () => setDialog({ kind: "trashDoc", doc }), danger: true, separated: true }] : []),
        ]} /></div>,
    } };
  });

  const openNotifications = () => { setNotificationsOpen(true); void notifications.load(); };
  // The count shows only when there is something unread.
  const notificationsLabel = notifications.unread > 0 ? `${t("notifications")} (${notifications.unread})` : t("notifications");
  const subfoldersOf = (id: string) => list.folders.filter((f) => f.parentId === id).length;
  const noDocs = list.docs.length === 0;
  const emptyTitle = q || scope ? t("noMatch") : favorites ? t("noFavorites") : status === "archived" ? t("noArchived") : status === "trash" ? t("trashEmpty") : folder ? t("folderEmpty") : t("emptyTitle");
  const deleteFolder = dialog?.kind === "deleteFolder" ? dialog.folder : null;
  const hasItems = deleteFolder ? deleteFolder.docTotal > 0 || subfoldersOf(deleteFolder.id) > 0 : false;

  return <DndContext id="docs-dnd" sensors={sensors} onDragStart={(e) => setDragging(list.docs.find((d) => `doc:${d.id}` === e.active.id) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
    <PhoneListHead className="min-w-0 space-y-6" data-docs-list="">
      <header {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-2 phone-list:hidden"><NotificationsBell tenantId={tenantId} />
        {canWrite && <>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => picker.current?.click()}><Upload aria-hidden="true" />{t("import")}</Button>
          <input ref={picker} type="file" className="sr-only" tabIndex={-1} aria-label={t("chooseFile")} accept=".html,.htm,.md,.markdown,.txt,text/html,text/markdown,text/plain" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setDialog({ kind: "newFolder" })}><FolderPlus aria-hidden="true" />{t("newFolder")}</Button>
          {driveImport && <Button type="button" variant="outline" className="min-h-11" onClick={() => setDriveOpen(true)} data-drive-import-open=""><CloudDownload aria-hidden="true" />{t("driveImport.button")}</Button>}
          <DropdownMenu open={newMenu} onOpenChange={setNewMenu}><DropdownMenuTrigger asChild><Button type="button" className="min-h-11"><FilePlus2 aria-hidden="true" />{t("newMenu")}<ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => void createDoc()}>{t("newBlankDoc")}</DropdownMenuItem><DropdownMenuItem className="min-h-11" onSelect={() => void createDoc(true)}>{t("newBlankWiki")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        </>}</div>
      </header>
      <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
        <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" className="min-h-11" aria-label={t("search")} placeholder={menu ? t("phoneSearch") : t("search")} value={search} onChange={(e) => setSearch(e.target.value)} /></InputGroup></div>
        <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
          <PhoneMoreSheet pin="docs" title={t("pageTitle")} label={t("moreActions")} actions={[
            ...tool.actions,
            { id: "import", label: t("import"), icon: Upload, onSelect: () => picker.current?.click(), hidden: !canWrite },
            { id: "drive", label: t("driveImport.button"), icon: CloudDownload, onSelect: () => setDriveOpen(true), hidden: !(canWrite && driveImport) },
            { id: "folder", label: t("newFolder"), icon: FolderPlus, onSelect: () => setDialog({ kind: "newFolder" }), hidden: !canWrite },
            { id: "updated", label: t("sortUpdated"), icon: ArrowUpDown, checked: sort === "updated", onSelect: () => go({ ...view, sort: "updated" }) },
            { id: "title", label: t("sortTitle"), icon: ArrowUpDown, checked: sort === "title", onSelect: () => go({ ...view, sort: "title" }) },
            { id: "notifications", label: notificationsLabel, icon: Bell, onSelect: openNotifications },
          ]} />
          <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} data-docs-more="" className="[[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem className="min-h-11" onSelect={openNotifications}><Bell aria-hidden="true" />{notificationsLabel}</DropdownMenuItem><DropdownMenuSeparator />
              {canWrite && <><DropdownMenuItem className="min-h-11" onSelect={() => picker.current?.click()}><Upload aria-hidden="true" />{t("import")}</DropdownMenuItem>
                {driveImport && <DropdownMenuItem className="min-h-11" onSelect={() => setDriveOpen(true)}><CloudDownload aria-hidden="true" />{t("driveImport.button")}</DropdownMenuItem>}
                <DropdownMenuItem className="min-h-11" onSelect={() => setDialog({ kind: "newFolder" })}><FolderPlus aria-hidden="true" />{t("newFolder")}</DropdownMenuItem><DropdownMenuSeparator /></>}
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("sort")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sort} onValueChange={(value) => go({ ...view, sort: value as "updated" | "title" })}>
                <DropdownMenuRadioItem value="updated" className="min-h-11">{t("sortUpdated")}</DropdownMenuRadioItem><DropdownMenuRadioItem value="title" className="min-h-11">{t("sortTitle")}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent></DropdownMenu>
          {canWrite && <DropdownMenu open={phoneNew} onOpenChange={setPhoneNew}><DropdownMenuTrigger asChild><PhoneRoundButton label={t("newMenu")} data-list-add="" onClick={() => { if (document.querySelector("[data-unified-phone]")) setNewSheet(true); else setPhoneNew(true); }}><FilePlus2 aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => void createDoc()}>{t("newBlankDoc")}</DropdownMenuItem><DropdownMenuItem className="min-h-11" onSelect={() => void createDoc(true)}>{t("newBlankWiki")}</DropdownMenuItem>
              {driveImport && <DropdownMenuItem className="min-h-11" onSelect={() => setDriveOpen(true)}><CloudDownload aria-hidden="true" />{t("driveImport.button")}</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu>}
          <NotificationsSheet tenantId={tenantId} open={notificationsOpen} onOpenChange={setNotificationsOpen} notifications={notifications} />
          {/* The unified phone: the same choices as a bottom sheet (founder's reference), opened by the floating button through the hidden header add. */}
          <PhoneSheet open={newSheet} onOpenChange={setNewSheet}><PhoneSheetContent title={t("newMenu")} closeLabel={t("close")}>
            <button type="button" className={phoneSheetOption} onClick={() => { setNewSheet(false); void createDoc(); }}><FilePlus2 aria-hidden="true" />{t("newBlankDoc")}</button>
            <button type="button" className={phoneSheetOption} onClick={() => { setNewSheet(false); void createDoc(true); }}><FilePlus2 aria-hidden="true" />{t("newBlankWiki")}</button>
            {driveImport && <button type="button" className={phoneSheetOption} onClick={() => { setNewSheet(false); setDriveOpen(true); }}><CloudDownload aria-hidden="true" />{t("driveImport.button")}</button>}
          </PhoneSheetContent></PhoneSheet>
        </div>
        <div {...phoneListSlot("chips")}><ChipRow label={t("status")} labelHidden className="mx-0 px-0" chips={menu ? phoneChips : ([["all", t("all")], ["starred", t("starred")], ["archived", t("statusArchived")], ["trash", t("statusTrash")]] as const).map(([id, label]) => ({
          id, label, active: id === "all" ? status === "active" && !favorites : id === "starred" ? favorites : status === id,
          onSelect: () => go({ ...view, favorites: id === "starred", status: id === "archived" || id === "trash" ? id : "active" }) }))} /></div>
        <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: list.docs.length })}</span></p>
      </div>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {/* The phone's All / Created by me / Shared with me / Private, on desktop too. */}
      <div className="phone-list:hidden" data-docs-scope=""><ChipRow label={t("status")} labelHidden className="mx-0 px-0" chips={scopeChips} /></div>
      <div className="flex flex-wrap items-center gap-2 phone-list:hidden">
        <div className="relative min-w-52 flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 ps-9" type="search" aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <NativeSelect aria-label={t("status")} className="min-h-11 w-40" value={status} onChange={(e) => go({ ...view, status: e.target.value as Status })}>
          <NativeSelectOption value="active">{t("statusActive")}</NativeSelectOption><NativeSelectOption value="archived">{t("statusArchived")}</NativeSelectOption><NativeSelectOption value="trash">{t("statusTrash")}</NativeSelectOption></NativeSelect>
        <NativeSelect aria-label={t("sort")} className="min-h-11 w-48" value={sort} onChange={(e) => go({ ...view, sort: e.target.value as "updated" | "title" })}>
          <NativeSelectOption value="updated">{t("sortUpdated")}</NativeSelectOption><NativeSelectOption value="title">{t("sortTitle")}</NativeSelectOption></NativeSelect>
        <Button type="button" variant="outline" className="min-h-11" aria-pressed={favorites} onClick={() => go({ ...view, favorites: !favorites })}><Star className={cn(favorites && "fill-current text-warning")} aria-hidden="true" />{t("starred")}</Button>
      </div>
      <Breadcrumb aria-label={t("location")} className={cn(path.length === 0 && !searching && "phone-list:hidden")}><BreadcrumbList>
        {path.length === 0 && !searching ? <BreadcrumbItem><BreadcrumbPage>{t("title")}</BreadcrumbPage></BreadcrumbItem>
          : <BreadcrumbItem><CrumbDrop id="crumb:root"><BreadcrumbLink asChild><Link href={docsHref(tenantId)} className="inline-flex min-h-11 items-center px-1 lg:min-h-8">{t("title")}</Link></BreadcrumbLink></CrumbDrop></BreadcrumbItem>}
        {!searching && path.map((f, i) => <Fragment key={f.id}><BreadcrumbSeparator />
          <BreadcrumbItem>{i === path.length - 1 ? <BreadcrumbPage>{f.name}</BreadcrumbPage> : <CrumbDrop id={`folder:${f.id}`}><BreadcrumbLink asChild><Link href={docsHref(tenantId, { folder: f.id })} className="inline-flex min-h-11 items-center px-1 lg:min-h-8">{f.name}</Link></BreadcrumbLink></CrumbDrop>}</BreadcrumbItem></Fragment>)}
        {searching && <><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{q ? t("searchResults") : scope ? t(`scope.${scope}`) : favorites ? t("starred") : status === "archived" ? t("statusArchived") : t("statusTrash")}</BreadcrumbPage></BreadcrumbItem></>}
      </BreadcrumbList></Breadcrumb>
      {!searching && list.pinned.length > 0 && <section aria-label={t("favoritesRow")} data-docs-pinned><h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("favoritesRow")}</h2>
        <ul className="flex flex-wrap gap-2">{list.pinned.map((f) => <li key={f.id}><Link href={docHref(tenantId, f.id)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-card px-3 text-sm hover:bg-accent"><Star className="size-4 fill-current text-warning" aria-hidden="true" /><span className="max-w-48 truncate">{f.title || t("untitled")}</span></Link></li>)}</ul></section>}
      <div className={unifiedPhone ? undefined : "space-y-6"} data-docs-content="">
      {!searching && children.length > 0 && (unifiedPhone
        ? <DocsUnifiedFolderList tenantId={tenantId} folders={children} subfoldersOf={subfoldersOf}
            canChangeFolder={(f) => manager || (canWrite && f.ownerId === list.userId)}
            onOpenFolder={(id) => go({ folder: id })}
            onFolderAction={(folder, kind) => setDialog({ kind: kind === "rename" ? "renameFolder" : kind === "move" ? "moveFolder" : "deleteFolder", folder })} />
        : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("folders")} data-testid="doc-folder-cards">
            {children.map((f) => <FolderCard key={f.id} folder={f} subfolders={subfoldersOf(f.id)} href={docsHref(tenantId, { folder: f.id })} canChange={manager || (canWrite && f.ownerId === list.userId)}
              onOpen={() => go({ folder: f.id })} onAction={(kind) => setDialog({ kind: kind === "rename" ? "renameFolder" : kind === "move" ? "moveFolder" : "deleteFolder", folder: f })} />)}
          </ul>)}
      {noDocs ? (!searching && canWrite
        // Create and Import side by side (empty-state15); Import opens the drive picker when the person has a drive, otherwise the file chooser.
        ? <DocsEmpty title={emptyTitle} description={t("emptyDescription")} createLabel={t("newDoc")} importLabel={t("emptyImport")} onCreate={() => void createDoc()}
          onImport={() => (driveImport ? setDriveOpen(true) : picker.current?.click())} />
        : <EmptyState icon={searching ? Search : FileText} size={searching ? "compact" : "standard"} title={emptyTitle} />)
        : unifiedPhone
          ? <DocsUnifiedDocList tenantId={tenantId} docs={docs} canWrite={canWrite} showPath={Boolean(q || favorites || scope || status !== "active")} folderName={folderName}
              onOpen={(doc) => router.push(docHref(tenantId, doc.id))}
              onToggleFavorite={(doc) => void call(doc.favorite ? "DELETE" : "PUT", `/${doc.id}/favorite`)}
              onRename={(doc) => void rename.open(doc.id, doc.title)}
              onDuplicate={async (doc) => { const r = await call<{ id: string }>("POST", `/${doc.id}/duplicate`); if (r.ok) notify.success(t("duplicated")); }}
              onMove={(doc) => setDialog({ kind: "moveDoc", doc })}
              onArchive={(doc, archived) => void call("PATCH", `/${doc.id}`, { archived })}
              onTrash={(doc) => setDialog({ kind: "trashDoc", doc })}
              onRestore={(doc) => void call("PATCH", `/${doc.id}`, { trashed: false })} />
          : <DataTable label={t("title")} columns={columns} rows={rows} />}
      {moreRows && <div ref={moreRows} aria-hidden="true" className="h-px" data-docs-more-rows="" />}
      </div>
    </PhoneListHead>
    <DragOverlay>{dragging ? <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 shadow-lg"><FileText className="size-4" aria-hidden="true" />{dragging.title || t("untitled")}</div> : null}</DragOverlay>

    {driveImport && <DriveImportDialog tenantId={tenantId} folderId={folderId} open={driveOpen} onOpenChange={setDriveOpen} />}
    <NameDialog open={dialog?.kind === "newFolder"} onOpenChange={(o) => !o && setDialog(null)} title={t("newFolder")} label={t("folderName")} submitLabel={t("create")}
      onSubmit={async (name) => fail(await call("POST", "/folders", { name, parentId: folderId }))} />
    <NameDialog open={dialog?.kind === "renameFolder"} onOpenChange={(o) => !o && setDialog(null)} title={t("renameFolder")} label={t("folderName")} submitLabel={t("save")} initial={dialog?.kind === "renameFolder" ? dialog.folder.name : ""}
      onSubmit={async (name) => dialog?.kind === "renameFolder" ? fail(await call("PATCH", `/folders/${dialog.folder.id}`, { name })) : undefined} />
    <NameDialog open={rename.renaming !== null} onOpenChange={(o) => !o && rename.close()} title={t("renameDoc")} label={t("docName")} submitLabel={t("save")} maxLength={200} required={false} initial={rename.renaming?.name ?? ""}
      onSubmit={rename.submit} />
    <MoveDialog open={dialog?.kind === "moveDoc"} onOpenChange={(o) => !o && setDialog(null)} title={t("moveDocTitle")} folders={list.folders} current={dialog?.kind === "moveDoc" ? dialog.doc.folderId : null}
      onMove={async (to) => dialog?.kind === "moveDoc" ? moveDoc(dialog.doc, to) : undefined} />
    <MoveDialog open={dialog?.kind === "moveFolder"} onOpenChange={(o) => !o && setDialog(null)} title={t("moveFolderTitle")} folders={list.folders} current={dialog?.kind === "moveFolder" ? dialog.folder.parentId : null}
      disabledIds={dialog?.kind === "moveFolder" ? folderSubtree(list.folders, dialog.folder.id) : []}
      onMove={async (to) => dialog?.kind === "moveFolder" ? fail(await call("PATCH", `/folders/${dialog.folder.id}`, { parentId: to })) : undefined} />
    <ConfirmDialog open={dialog?.kind === "trashDoc"} onOpenChange={(o) => !o && setDialog(null)} title={t("trashTitle")} description={t("trashBody")} confirmLabel={t("moveToTrash")} cancelLabel={t("cancel")}
      onConfirm={async () => { if (dialog?.kind !== "trashDoc") return; const r = await call("PATCH", `/${dialog.doc.id}`, { trashed: true }); return fail(r); }} />
    <ConfirmDialog open={dialog?.kind === "deleteFolder"} onOpenChange={(o) => !o && setDialog(null)} title={t("deleteFolderTitle", { name: deleteFolder?.name ?? "" })}
      description={hasItems && deleteFolder ? t("deleteFolderMove", { docs: deleteFolder.docTotal, folders: subfoldersOf(deleteFolder.id), where: folderName(deleteFolder.parentId) }) : t("deleteFolderEmpty")}
      confirmLabel={hasItems ? t("moveUpAndDelete") : t("deleteFolder")} cancelLabel={t("cancel")}
      onConfirm={async () => { if (!deleteFolder) return; const r = await call("DELETE", `/folders/${deleteFolder.id}`, { mode: hasItems ? "move_to_parent" : "refuse" }); if (r.ok && deleteFolder.id === folderId) go({ folder: deleteFolder.parentId }); return fail(r); }} />
  </DndContext>;
}
