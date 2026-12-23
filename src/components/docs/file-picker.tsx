"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { File as FileIcon, ImageIcon, Upload } from "lucide-react";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coverMimes } from "@/lib/forum";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { hasHiddenData } from "@/lib/public-picture";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRequest } from "@/hooks/use-request";

type FileRow = { id: string; name: string; mime: string; size: number; status: string };
/**
 * Files already uploaded to the ministry's Harvest Storage (ready ones only). Used to attach a file to a doc and to choose a cover image. An image choice
 * can also upload a new picture here (from a phone, its camera or photo library); it goes to the ministry's private files and is chosen at once.
 */
export function FilePicker({ open, onOpenChange, tenantId, title, imagesOnly = false, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string; title: string; imagesOnly?: boolean; onPick: (file: FileRow) => Promise<string | void> | void }) {
  const t = useTranslations("FilePicker"), request = useRequest();
  const [rows, setRows] = useState<FileRow[] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const phone = useMediaQuery("(max-width: 767px)"), app = useTranslations("ComponentsAppShell");
  const input = useRef<HTMLInputElement>(null), problems = useTranslations("Catalog.files.problems");
  // One number per opening: an upload that finishes after the picker was closed or reopened is dropped, never chosen.
  const opening = useRef(0);
  useEffect(() => { opening.current += 1; }, [open]);
  function change(next: boolean) { if (!next) { opening.current += 1; setBusy(false); setError(""); } onOpenChange(next); }
  async function choose(file: FileRow) { const e = await onPick(file); if (typeof e === "string" && e) setError(e); else change(false); }
  /** A picture from Files is chosen for a public place: one that still carries notes is copied without them, and the copy is chosen. */
  async function chooseStored(file: FileRow) {
    if (!imagesOnly) { await choose(file); return; }
    setError(""); setBusy(true);
    const mine = opening.current;
    let chosen: File;
    try {
      const link = await request<{ url: string }>(`/api/workspaces/${tenantId}/files/${file.id}/download`, { method: "GET" });
      if (!link.ok) throw new Error();
      const response = await fetch(link.data.url);
      if (!response.ok) throw new Error();
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (mine !== opening.current) { setBusy(false); return; }
      if (!hasHiddenData(bytes)) { setBusy(false); await choose(file); return; }
      chosen = new File([bytes], file.name, { type: file.mime });
    } catch { if (mine === opening.current) { setBusy(false); setError(t("unreadable")); } return; }
    await upload(chosen);
  }
  async function upload(file: File) {
    setError(""); setBusy(true);
    const mine = opening.current;
    const outcome = await uploadCatalogFile(request, tenantId, file, { accept: coverMimes, publicPicture: true, onStage: () => undefined, onProgress: () => undefined });
    if (mine !== opening.current) { setBusy(false); return; }
    if (input.current) input.current.value = "";
    setBusy(false);
    if (outcome.ok) await choose({ id: outcome.id, name: file.name, mime: file.type, size: file.size, status: outcome.status });
    else setError("problem" in outcome ? outcome.problem === "type" ? t("wrongPicture") : problems(outcome.problem) : outcome.error);
  }
  useEffect(() => {
    if (!open) return;
    let live = true;
    request<FileRow[]>(`/api/workspaces/${tenantId}/files`, { method: "GET" }).then((r) => { if (!live) return; if (r.ok) setRows(r.data.filter((f) => f.status === "ready" && (!imagesOnly || f.mime.startsWith("image/")))); else { setError(r.error); setRows([]); } });
    return () => { live = false; setRows(null); };
  }, [open, request, tenantId, imagesOnly]);
  const body = <>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {imagesOnly && <>
      <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => input.current?.click()} data-picture-upload="">
        {busy ? <Spinner decorative size="sm" /> : <Upload aria-hidden="true" />}{t(busy ? "uploading" : "upload")}</Button>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t("upload")} accept={coverMimes.join(",")} disabled={busy}
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    </>}
    {rows === null ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : rows.length === 0
      ? <div className="space-y-2 text-sm text-muted-foreground"><p>{imagesOnly ? t("noImages") : t("noFiles")}</p><Link href={`/workspaces/${tenantId}/files`} className="inline-flex min-h-11 items-center text-foreground underline underline-offset-2">{t("openStorage")}</Link></div>
      : <ul className="space-y-1">{rows.map((f) => <li key={f.id}><button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-start text-sm hover:bg-accent" disabled={busy} onClick={() => void chooseStored(f)}>
        {f.mime.startsWith("image/") ? <ImageIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}<span className="min-w-0 truncate">{f.name}</span></button></li>)}</ul>}
  </>;
  // A drawer on a phone, a dialog on a desktop.
  if (phone) return <PhoneSheet open={open} onOpenChange={change}><PhoneSheetContent title={title} closeLabel={app("phoneBack")} className="overflow-y-auto" aria-describedby={undefined}>
    <div className="flex flex-col gap-3">{body}</div></PhoneSheetContent></PhoneSheet>;
  return <Dialog open={open} onOpenChange={change}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
    <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
    {body}
  </DialogContent></Dialog>;
}
