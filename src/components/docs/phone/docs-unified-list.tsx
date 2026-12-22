/** Harvest-owned unified phone Docs lists on the shared ToolRows, with the real folder and document menus. Notes: docs/ui-sources.md. */
"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Archive, ArchiveRestore, Copy, FileText, Folder, FolderInput, MoreHorizontal, Pencil, Sheet, Star, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DocRowMenu } from "@/components/docs/phone/doc-row-menu";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ToolRows, type ToolRow } from "@/components/phone-nav/tool-rows";
import { docHref, docsHref } from "@/lib/docs-list";
import type { DocRow, FolderRow } from "@/server/docs";

type FolderAction = "rename" | "move" | "delete";

export function DocsUnifiedFolderList({
  tenantId,
  folders,
  subfoldersOf,
  canChangeFolder,
  onOpenFolder,
  onFolderAction,
}: {
  tenantId: string;
  folders: readonly FolderRow[];
  subfoldersOf: (id: string) => number;
  canChangeFolder: (folder: FolderRow) => boolean;
  onOpenFolder: (folderId: string) => void;
  onFolderAction: (folder: FolderRow, action: FolderAction) => void;
}) {
  const t = useTranslations("Docs");

  return (
    <ToolRows app="docs" label={t("folders")} data-testid="doc-folder-cards" data-docs-unified-folders="" className="border-b border-[var(--hv-row-line)]" rows={folders.map((folder): ToolRow => {
      const subfolders = subfoldersOf(folder.id), href = docsHref(tenantId, { folder: folder.id });
      return {
        id: folder.id, title: folder.name, href, data: { "data-testid": "doc-folder-card" },
        subtitle: [t("docCount", { count: folder.docCount }), subfolders > 0 && t("folderCount", { count: subfolders })],
        media: <AppTile app={{ icon: Folder, tone: "gold" }} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />,
        onNavigate: (event) => { event.preventDefault(); onOpenFolder(folder.id); },
        actions: canChangeFolder(folder) ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("folderMenu", { name: folder.name })}><MoreHorizontal aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="min-h-11" onSelect={() => onFolderAction(folder, "rename")}><Pencil aria-hidden="true" />{t("rename")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => onFolderAction(folder, "move")}><FolderInput aria-hidden="true" />{t("moveTo")}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => onFolderAction(folder, "delete")}><Trash2 aria-hidden="true" />{t("deleteFolder")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : undefined,
      };
    })} />
  );
}

export function DocsUnifiedDocList({
  tenantId,
  docs,
  canWrite,
  showPath,
  folderName,
  onOpen,
  onToggleFavorite,
  onRename,
  onDuplicate,
  onMove,
  onArchive,
  onTrash,
  onRestore,
}: {
  tenantId: string;
  docs: readonly DocRow[];
  canWrite: boolean;
  showPath: boolean;
  folderName: (id: string | null) => string;
  onOpen: (doc: DocRow) => void;
  onToggleFavorite: (doc: DocRow) => void;
  onRename: (doc: DocRow) => void;
  onDuplicate: (doc: DocRow) => void;
  onMove: (doc: DocRow) => void;
  onArchive: (doc: DocRow, archived: boolean) => void;
  onTrash: (doc: DocRow) => void;
  onRestore: (doc: DocRow) => void;
}) {
  const t = useTranslations("Docs");
  const format = useFormatter();

  return (
    <ToolRows app="docs" label={t("title")} data-docs-unified-rows="" rows={docs.map((doc): ToolRow => {
      const name = doc.title || t("untitled");
      const inTrash = Boolean(doc.deletedAt), mayChange = doc.rights.write;
      const where = doc.folderId && showPath ? folderName(doc.folderId) : null;
      return {
        id: doc.id, title: name, href: inTrash ? undefined : docHref(tenantId, doc.id), data: { "data-doc-row": doc.id }, linkData: { "data-testid": "doc-link" },
        subtitle: [
          inTrash ? t("statusTrash") : doc.archivedAt ? t("statusArchived") : null,
          where && <span data-testid="doc-path">{where}</span>,
          doc.favorite && !inTrash && t("starred"),
          <time key="updated" dateTime={doc.updatedAt}>{format.dateTime(new Date(doc.updatedAt), { dateStyle: "medium" })}</time>,
        ],
        media: doc.kind === "spreadsheet" ? <AppTile app={{ icon: Sheet, tone: "green" }} className="size-6 rounded-[7px] [&>svg]:size-[15px]" /> : undefined,
        actions: <DocRowMenu
          label={t("docMenu", { name })}
          title={name}
          actions={[
            ...(!inTrash ? [{ id: "open", icon: FileText, label: t("open"), onSelect: () => onOpen(doc) }] : []),
            ...(!inTrash ? [{ id: "favorite", icon: Star, label: doc.favorite ? t("unfavorite", { name }) : t("favorite", { name }), onSelect: () => onToggleFavorite(doc) }] : []),
            ...(mayChange && !inTrash ? [{ id: "rename", icon: Pencil, label: t("rename"), onSelect: () => onRename(doc) }] : []),
            ...(canWrite && !inTrash ? [{ id: "duplicate", icon: Copy, label: t("duplicate"), onSelect: () => onDuplicate(doc) }] : []),
            ...(mayChange && !inTrash ? [{ id: "move", icon: FolderInput, label: t("moveTo"), onSelect: () => onMove(doc) }] : []),
            ...(mayChange && !inTrash
              ? [doc.archivedAt
                ? { id: "unarchive", icon: ArchiveRestore, label: t("unarchive"), onSelect: () => onArchive(doc, false) }
                : { id: "archive", icon: Archive, label: t("archive"), onSelect: () => onArchive(doc, true) }]
              : []),
            ...(mayChange && inTrash ? [{ id: "restore", icon: Undo2, label: t("restore"), onSelect: () => onRestore(doc) }] : []),
            ...(mayChange && !inTrash ? [{ id: "trash", icon: Trash2, label: t("moveToTrash"), onSelect: () => onTrash(doc), danger: true, separated: true }] : []),
          ]}
        />,
      };
    })} />
  );
}
