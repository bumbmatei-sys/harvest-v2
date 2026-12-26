/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/file-manager/components/table-recent-files.tsx and app/dashboard/(auth)/apps/file-manager/components/file-manager.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useState, useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Eye } from "lucide-react";
import { FileMenu } from "@/components/files/file-menu";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { defineStatusTones } from "@/lib/status-tone";
import { EntryIcon } from "@/components/files/entry-icon";
import { FileDetail } from "@/components/files/file-detail";
import { cn } from "@/lib/utils";
import { ViewToggle } from "@/components/discover/catalog-view-bar";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { ToolRows, type ToolRow } from "@/components/phone-nav/tool-rows";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useIsMobile } from "@/hooks/use-mobile";
import { byteSize, glyphOf, type FileEntry } from "@/lib/files-screen";

const scanTone = defineStatusTones({ ready: "success", uploaded: "pending", pending: "pending", quarantined: "danger" });

// The phone list or grid choice (prototype Files), shared by the recent and folder lists and kept per browser; it falls back to the list.
const viewKey = "harvest-files-view", viewEvent = "harvest-files-view";
let memoryView: "list" | "grid" = "list";
function readView(): "list" | "grid" { try { const stored = localStorage.getItem(viewKey); if (stored) return stored === "grid" ? "grid" : "list"; } catch { /* storage blocked: the choice lives in memory */ } return memoryView; }
function writeView(view: "list" | "grid") { memoryView = view; try { localStorage.setItem(viewKey, view); } catch { /* kept in memory until the page closes */ } window.dispatchEvent(new Event(viewEvent)); }
export function useFilesPhoneView() {
  const view = useSyncExternalStore((notify) => { window.addEventListener(viewEvent, notify); return () => window.removeEventListener(viewEvent, notify); }, readView, () => "list" as const);
  return [view, writeView] as const;
}

/**
 * Files and folders as one table (cards below 768px). Harvest rows keep the existing actions and scan states exactly (download only when ready, the public link,
 * retry verification, quarantined files unavailable). Provider rows can only be opened (folders) or previewed (files): download, share, upload and delete are
 * hard-off on the server and have no control here. While `marked` is true each row names its source in the accessible name of the entry. On a phone (below
 * 1024px) the rows are the list-block13 phone rows or a two-column grid (the product-list3 switch above them), and a file opens full screen (FileDetail).
 */
export function FilesTable({ entries, marked, label, note, phoneNote = true, busyId, onOpenFolder, onHarvestAction, onDelete, onPreview, state = "ready", empty, error, pagination, bordered = false }: {
  entries: readonly FileEntry[]; marked: boolean; label: string; note?: string; /** Phones show the note only when it is a constraint (not a helper line); otherwise screen readers keep it. */ phoneNote?: boolean; busyId: string | null;
  onOpenFolder: (entry: FileEntry) => void; onHarvestAction: (entry: FileEntry, action: "download" | "confirm") => void; onDelete: (entry: FileEntry) => void; onPreview: (entry: FileEntry) => void;
  state?: "ready" | "loading" | "error"; empty: React.ReactNode; error?: React.ReactNode; pagination?: React.ReactNode; bordered?: boolean;
}) {
  const t = useTranslations("FilesScreen"), unified = useUnifiedPhone();
  const h = useTranslations("ComponentsFilesFileList");
  const format = useFormatter();
  const phone = useIsMobile(), [view, setView] = useFilesPhoneView(), [opened, setOpened] = useState<FileEntry | null>(null);
  const columns: DataTableColumn[] = [
    { id: "name", header: t("columns.name"), card: "title", className: "min-w-0 whitespace-normal break-words" },
    ...(marked ? [{ id: "source", header: t("columns.source"), showFrom: "@lg" as const }] : []),
    { id: "size", header: t("columns.size"), showFrom: "@md" },
    ...(entries.some((entry) => entry.addedAt) ? [{ id: "added", header: t("columns.added"), showFrom: "@lg" as const }] : []),
    ...(entries.some((entry) => entry.harvest) ? [{ id: "status", header: t("columns.status") }] : []),
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const rows: DataTableRow[] = entries.map((entry) => {
    const harvest = entry.harvest, isFolder = entry.kind === "folder", size = entry.size === null ? null : byteSize(entry.size);
    const name = marked ? t("entryIn", { kind: entry.kind, name: entry.name, source: entry.source.name }) : undefined;
    const body = <><EntryIcon glyph={glyphOf(entry)} source={marked ? entry.source : undefined} /><span className="min-w-0 break-words font-medium">{entry.name}</span></>;
    return { id: entry.key, label: entry.name, className: undefined, cells: {
      name: isFolder
        ? <button type="button" aria-label={name} onClick={() => onOpenFolder(entry)} data-testid="entry-folder" className="flex min-h-11 w-full items-center gap-3 rounded-md text-start outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:min-h-9">{body}</button>
        : marked ? <span role="img" aria-label={name} data-testid="entry-file" className="flex items-center gap-3">{body}</span>
        : <span data-testid="entry-file" className="flex items-center gap-3">{body}</span>,
      source: <span className="whitespace-nowrap text-muted-foreground">{entry.source.name}</span>,
      size: size ? <span className="whitespace-nowrap tabular-nums text-muted-foreground">{t("sizeValue", { value: format.number(size.value, size.unit === "B" ? "integer" : "fileSize"), unit: size.unit })}</span> : <span aria-hidden="true">{t("noValue")}</span>,
      added: entry.addedAt ? <time dateTime={entry.addedAt} className="whitespace-nowrap text-muted-foreground">{format.dateTime(new Date(entry.addedAt), "date")}</time> : <span aria-hidden="true">{t("noValue")}</span>,
      status: harvest ? <StatusBadge tone={scanTone(harvest.status)} label={h(`statusValues.${harvest.checking ? "checking" : harvest.status}`)} /> : <span aria-hidden="true">{t("noValue")}</span>,
      actions: harvest ? <>
        {harvest.status === "ready" && <Button variant="outline" size="sm" disabled={busyId === harvest.id} onClick={() => onHarvestAction(entry, "download")} aria-label={h("downloadValue", { name: harvest.name })}>{h("download")}</Button>}
        {harvest.publicUrl && <Button asChild variant="outline" size="sm"><a href={harvest.publicUrl} aria-label={h("publicLinkForValue", { name: harvest.name })}>{h("publicLink")}</a></Button>}
        {harvest.status === "uploaded" && harvest.canConfirm && <Button variant="outline" size="sm" disabled={busyId === harvest.id} onClick={() => onHarvestAction(entry, "confirm")}>{h("retryVerification")}</Button>}
        {harvest.status === "quarantined" && <span className="text-xs text-muted-foreground">{h("unavailable")}</span>}
        {harvest.canDelete && <FileMenu name={harvest.name} onDelete={() => onDelete(entry)} />}
      </> : isFolder ? null
        : <Button variant="outline" size="sm" onClick={() => onPreview(entry)} aria-label={t("previewValue", { name: entry.name })}><Eye aria-hidden="true" />{t("preview")}</Button>,
    } };
  });
  const table = <DataTable label={label} note={note} columns={columns} rows={rows} state={state} bordered={bordered} empty={empty} error={error} pagination={pagination} loadingLabel={t("loading")} />;
  if (state !== "ready" || entries.length === 0 || (!phone && view === "list")) return table;
  const open = (entry: FileEntry) => entry.kind === "folder" ? onOpenFolder(entry) : setOpened(entry);
  const sizeOf = (entry: FileEntry) => { const size = entry.size === null ? null : byteSize(entry.size); return size ? t("sizeValue", { value: format.number(size.value, size.unit === "B" ? "integer" : "fileSize"), unit: size.unit }) : null; };
  const meta = (entry: FileEntry) => [sizeOf(entry), entry.addedAt ? format.dateTime(new Date(entry.addedAt), "date") : null, marked ? entry.source.name : null].filter(Boolean).join(" · ");
  const badge = (entry: FileEntry) => entry.harvest && entry.harvest.status !== "ready" ? <StatusBadge tone={scanTone(entry.harvest.status)} label={h(`statusValues.${entry.harvest.checking ? "checking" : entry.harvest.status}`)} /> : undefined;
  const nameOf = (entry: FileEntry) => marked ? t("entryIn", { kind: entry.kind, name: entry.name, source: entry.source.name }) : undefined;
  // The unified phone (founder's navigation reference): the shared flat rows; the list or grid choice sits behind the screen's •••.
  const toolRows: ToolRow[] = entries.map((entry) => {
    const count = (entry as FileEntry & { count?: number }).count, isFolder = entry.kind === "folder", scan = entry.harvest && entry.harvest.status !== "ready" ? h(`statusValues.${entry.harvest.checking ? "checking" : entry.harvest.status}`) : null;
    return { id: entry.key, title: entry.name, onOpen: () => open(entry), openLabel: nameOf(entry), titleOnly: marked, data: { "data-file-row": entry.kind },
      subtitle: isFolder ? [t("phoneFolder"), count !== undefined && t("items", { count }), marked && entry.source.name] : [scan, sizeOf(entry), entry.addedAt && format.dateTime(new Date(entry.addedAt), "date"), marked && entry.source.name],
      media: marked ? <EntryIcon glyph={glyphOf(entry)} source={entry.source} /> : undefined };
  });
  const grid = <ul aria-label={label} className={cn("grid gap-3", phone ? "grid-cols-2" : "grid-cols-4 p-3 xl:grid-cols-6")} data-phone-grid={phone ? "" : undefined} data-files-grid="">{entries.map((entry) => <li key={entry.key}>
          <button type="button" onClick={() => open(entry)} aria-label={nameOf(entry)} data-file-tile={entry.kind}
            className="flex min-h-11 w-full flex-col items-start gap-2 rounded-xl border bg-card p-3 text-start outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <EntryIcon glyph={glyphOf(entry)} source={marked ? entry.source : undefined} size="lg" />
            <span className="w-full min-w-0 truncate text-sm font-medium">{entry.name}</span>
            <span className="w-full min-w-0 truncate text-xs text-muted-foreground">{entry.kind === "folder" ? entry.source.name : sizeOf(entry) ?? entry.source.name}</span>
            {badge(entry)}
          </button></li>)}</ul>;
  const detail = <FileDetail entry={opened} onClose={() => setOpened(null)} busy={busyId !== null && busyId === opened?.harvest?.id} tone={scanTone}
      onHarvestAction={onHarvestAction} onPreview={onPreview} onDelete={(entry) => { setOpened(null); onDelete(entry); }} />;
  // Desktop grid: the phone's tiles, four or six to a row; the switch sits on the view chips row.
  if (!phone) return <>{grid}{pagination}{detail}</>;
  return <div className={unified ? "space-y-3" : "space-y-3 p-3"} data-files-phone={view}>
    <div className={unified && !(note && phoneNote) ? "sr-only" : "flex items-center justify-between gap-2"}>
      {note && phoneNote ? <p className="text-xs text-muted-foreground">{note}</p> : <span>{note && <span className="sr-only">{note}</span>}</span>}
      {!unified && <ViewToggle view={view} onView={setView} label={t("detail.view")} listLabel={t("detail.list")} gridLabel={t("detail.grid")} buttonClassName="size-11" />}
    </div>
    {view === "list"
      ? unified ? <ToolRows app="files" label={label} rows={toolRows} /> : <PhoneItemList label={label} flat items={entries.map((entry) => ({ id: entry.key, bareIcon: true,
          icon: <EntryIcon glyph={glyphOf(entry)} source={marked ? entry.source : undefined} />, title: entry.name, onOpen: () => open(entry), openLabel: nameOf(entry),
          badge: badge(entry), meta: entry.kind === "folder" ? undefined : meta(entry), data: { "data-file-row": entry.kind } }))} />
      : grid}
    {pagination}
    {detail}
  </div>;
}
