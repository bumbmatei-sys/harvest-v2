/** Harvest-owned unified phone list layout using existing shadcn ItemGroup/Item, shared AppTile, StatusBadge, and DocRowMenu primitives. Notes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Archive, ArchiveRestore, ChevronRight, Copy, FileText, Folder, FolderInput, MoreHorizontal, Pencil, Sheet, Star, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { DocRowMenu } from "@/components/docs/phone/doc-row-menu";
import { AppTile } from "@/components/phone-nav/app-dock";
import { StatusBadge } from "@/components/status-badge";
import { docHref, docsHref } from "@/lib/docs-list";
import { cn } from "@/lib/utils";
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
    <ItemGroup aria-label={t("folders")} data-testid="doc-folder-cards" data-docs-unified-folders="" className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
      {folders.map((folder) => {
        const subfolders = subfoldersOf(folder.id);
        const meta = [t("docCount", { count: folder.docCount }), subfolders ? t("folderCount", { count: subfolders }) : null].filter(Boolean).join(" · ");
        const canChange = canChangeFolder(folder);
        return (
          <Item key={folder.id} role="listitem" size="sm" data-testid="doc-folder-card" className="relative min-h-14 flex-nowrap gap-3 rounded-none border-0 px-3.5 py-2.5 hover:bg-accent/40">
            <ItemMedia>
              <AppTile app={{ icon: Folder, tone: "gold" }} className="size-10 rounded-xl [&>svg]:size-[18px]" />
            </ItemMedia>
            <ItemContent className="min-w-0 gap-0.5">
              <ItemTitle className="w-full min-w-0 flex-nowrap font-medium">
                <Link
                  href={docsHref(tenantId, { folder: folder.id })}
                  onClick={(e) => { e.preventDefault(); onOpenFolder(folder.id); }}
                  className="min-w-0 truncate outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
                >
                  {folder.name}
                </Link>
              </ItemTitle>
              <ItemDescription className="truncate text-xs line-clamp-none">{meta}</ItemDescription>
            </ItemContent>
            <ItemActions className="relative z-10 shrink-0 gap-0.5">
              {canChange ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("folderMenu", { name: folder.name })}>
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="min-h-11" onSelect={() => onFolderAction(folder, "rename")}>
                      <Pencil aria-hidden="true" />{t("rename")}
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11" onSelect={() => onFolderAction(folder, "move")}>
                      <FolderInput aria-hidden="true" />{t("moveTo")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => onFolderAction(folder, "delete")}>
                      <Trash2 aria-hidden="true" />{t("deleteFolder")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              )}
            </ItemActions>
          </Item>
        );
      })}
    </ItemGroup>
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
    <ItemGroup aria-label={t("title")} data-docs-unified-rows="" className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
      {docs.map((doc) => {
        const name = doc.title || t("untitled");
        const where = doc.folderId && showPath ? folderName(doc.folderId) : null;
        const inTrash = Boolean(doc.deletedAt);
        const mayChange = doc.rights.write;
        const isSpreadsheet = doc.kind === "spreadsheet";
        const updated = format.dateTime(new Date(doc.updatedAt), { dateStyle: "medium" });

        return (
          <Item key={doc.id} role="listitem" size="sm" data-doc-row={doc.id} className="relative min-h-14 flex-nowrap gap-3 rounded-none border-0 px-3.5 py-2.5 hover:bg-accent/40">
            <ItemMedia>
              <AppTile
                app={{ icon: isSpreadsheet ? Sheet : FileText, tone: isSpreadsheet ? "green" : "blue" }}
                className="size-10 rounded-xl [&>svg]:size-[18px]"
              />
            </ItemMedia>
            <ItemContent className="min-w-0 gap-0.5">
              <ItemTitle className="w-full min-w-0 flex-nowrap font-medium">
                {inTrash ? (
                  <span className="min-w-0 truncate">{name}</span>
                ) : (
                  <Link
                    href={docHref(tenantId, doc.id)}
                    data-testid="doc-link"
                    className="min-w-0 truncate outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
                  >
                    {name}
                  </Link>
                )}
              </ItemTitle>
              <ItemDescription className="flex min-w-0 items-center gap-2 text-xs line-clamp-none">
                {inTrash ? (
                  <StatusBadge tone="danger" label={t("statusTrash")} dot className="shrink-0" />
                ) : doc.archivedAt ? (
                  <StatusBadge tone="neutral" label={t("statusArchived")} dot className="shrink-0" />
                ) : null}
                <span className="min-w-0 truncate">
                  {where ? <><span data-testid="doc-path">{where}</span><span className="mx-1.5 inline-block size-1 rounded-full bg-muted-foreground align-middle" aria-hidden="true" /></> : null}
                  <time dateTime={doc.updatedAt}>{updated}</time>
                </span>
              </ItemDescription>
            </ItemContent>
            <ItemActions className="relative z-10 shrink-0 gap-0.5">
              {!inTrash && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-pressed={doc.favorite}
                  aria-label={doc.favorite ? t("unfavorite", { name }) : t("favorite", { name })}
                  onClick={() => onToggleFavorite(doc)}
                >
                  <Star className={cn("size-4", doc.favorite && "fill-current text-warning")} aria-hidden="true" />
                </Button>
              )}
              <DocRowMenu
                label={t("docMenu", { name })}
                title={name}
                actions={[
                  ...(!inTrash ? [{ id: "open", icon: FileText, label: t("open"), onSelect: () => onOpen(doc) }] : []),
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
              />
            </ItemActions>
          </Item>
        );
      })}
    </ItemGroup>
  );
}
