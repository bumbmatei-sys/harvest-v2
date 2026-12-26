/** Harvest-owned: no kit code of its own. A full-screen phone detail in the shared PhoneDrawer (drawer1), laid out as product-quickview2 (a large preview, then the title and badge) with list-block4's label-left, value-right rows; the actions are the Files table's own (dashboard-modal2 pattern: Download, the public link, retry verification). Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Download, Eye, Link2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneDrawer } from "@/components/phone-drawer";
import { StatusBadge } from "@/components/status-badge";
import { FileMenu } from "@/components/files/file-menu";
import { EntryIcon } from "@/components/files/entry-icon";
import { byteSize, glyphOf, type FileEntry } from "@/lib/files-screen";
import type { StatusTone } from "@/lib/status-tone";

/**
 * One file on a phone, full screen: a preview (the picture itself for a ready ministry image, otherwise the type icon), the name with its scan state,
 * the details (type, size, added, source, who can open it) and the same actions as the desktop row. Ministry uploads have no move, star, delete or
 * folders on the server, so none are offered; files from a connected source stay preview-only.
 */
export function FileDetail({ entry, onClose, busy, tone, onHarvestAction, onPreview, onDelete }: {
  entry: FileEntry | null; onClose: () => void; busy: boolean; tone: (status: string) => StatusTone;
  onHarvestAction: (entry: FileEntry, action: "download" | "confirm") => void; onPreview: (entry: FileEntry) => void; onDelete: (entry: FileEntry) => void;
}) {
  const t = useTranslations("FilesScreen"), h = useTranslations("ComponentsFilesFileList"), format = useFormatter();
  const { tenantId } = useParams<{ tenantId: string }>();
  const harvest = entry?.harvest;
  const picture = Boolean(harvest && harvest.status === "ready" && harvest.mime.startsWith("image/"));
  // The picture's address is asked for when the detail opens (a short-lived link, as Download uses); nothing is fetched for other files.
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!picture || !harvest || !tenantId) return;
    let live = true;
    fetch(`/api/workspaces/${tenantId}/files/${harvest.id}/download`).then((response) => response.ok ? response.json() as Promise<{ url: string }> : null)
      .then((data) => { if (live && data?.url) setLoaded({ id: harvest.id, url: data.url }); }).catch(() => undefined);
    return () => { live = false; };
  }, [picture, harvest, tenantId]);
  const url = loaded && harvest && loaded.id === harvest.id ? loaded.url : null;
  const size = entry?.size == null ? null : byteSize(entry.size);
  const sizeText = size ? t("sizeValue", { value: format.number(size.value, size.unit === "B" ? "integer" : "fileSize"), unit: size.unit }) : t("noValue");
  const rows: [string, React.ReactNode][] = !entry ? [] : [
    [t("detail.type"), entry.mime ?? t("noValue")],
    [t("columns.size"), sizeText],
    [t("columns.added"), entry.addedAt ? format.dateTime(new Date(entry.addedAt), "date") : t("noValue")],
    [t("columns.source"), entry.group ? `${entry.source.name} · ${t(`groups.${entry.group}`)}` : entry.source.name],
    ...(harvest ? [[t("detail.access"), harvest.visibility === "public" ? t("detail.public") : t("detail.private")] as [string, React.ReactNode]] : []),
  ];
  const actions = !entry ? null : harvest ? <>
    {harvest.status === "ready" && <Button type="button" className="min-h-11 flex-1 rounded-full" disabled={busy} onClick={() => onHarvestAction(entry, "download")} aria-label={h("downloadValue", { name: harvest.name })}><Download aria-hidden="true" />{h("download")}</Button>}
    {harvest.publicUrl && <Button asChild variant="outline" className="min-h-11 flex-1 rounded-full"><a href={harvest.publicUrl} aria-label={h("publicLinkForValue", { name: harvest.name })}><Link2 aria-hidden="true" />{h("publicLink")}</a></Button>}
    {harvest.status === "uploaded" && harvest.canConfirm && <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-full" disabled={busy} onClick={() => onHarvestAction(entry, "confirm")}><RotateCw aria-hidden="true" />{h("retryVerification")}</Button>}
    {harvest.status === "quarantined" && <p className="flex-1 text-sm text-muted-foreground">{h("unavailable")}</p>}
    {harvest.canDelete && <FileMenu name={harvest.name} onDelete={() => onDelete(entry)} />}
  </> : <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-full" onClick={() => onPreview(entry)} aria-label={t("previewValue", { name: entry.name })}><Eye aria-hidden="true" />{t("preview")}</Button>;
  return <PhoneDrawer open={entry !== null} onOpenChange={(open) => { if (!open) onClose(); }} size="full" title={t("detail.title")} data-file-detail=""
    footer={actions ? <div className="flex w-full items-center gap-2">{actions}</div> : undefined}>
    {entry && <div className="space-y-5 px-4 pb-6">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border bg-muted" data-file-preview={url ? "image" : "icon"}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived private link, not an optimisable asset */}
        {url ? <img src={url} alt={entry.name} className="size-full object-contain" /> : <EntryIcon glyph={glyphOf(entry)} size="lg" />}
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-semibold break-words">{entry.name}</h2>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{sizeText}{harvest && <StatusBadge tone={tone(harvest.status)} label={h(`statusValues.${(harvest.checking ? "checking" : harvest.status) as "ready"}`)} dot />}</p>
      </div>
      <dl className="divide-y rounded-xl border bg-card" data-file-facts="">
        {rows.map(([label, value]) => <div key={label} className="flex min-h-11 items-center justify-between gap-4 px-4 py-2 text-sm">
          <dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 text-end break-words">{value}</dd></div>)}
      </dl>
    </div>}
  </PhoneDrawer>;
}
