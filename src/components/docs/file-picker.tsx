"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { File as FileIcon, ImageIcon, Upload } from "lucide-react";
import { UploadAlert, useUploadSentence } from "@/components/catalog/use-upload-sentence";
import { uploadCatalogFile, type StoredUploadOutcome } from "@/lib/stored-upload";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coverAccept } from "@/lib/event-cover";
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
  const input = useRef<HTMLInputElement>(null), sentence = useUploadSentence(true), [retry, setRetry] = useState<(() => void) | null>(null);
  // One number per opening: an upload that finishes after the picker was closed or reopened is dropped, never chosen.
  const opening = useRef(0);
  useEffect(() => { opening.current += 1; }, [open]);
  function change(next: boolean) { if (!next) { opening.current += 1; setBusy(false); setError(""); setRetry(null); } onOpenChange(next); }
  async function choose(file: FileRow) { setRetry(null); const e = await onPick(file); if (typeof e === "string" && e) setError(e); else change(false); }
  /** A picture from Files is chosen for a public place: one that still carries notes is copied without them, and the copy is chosen. */
  async function chooseStored(file: FileRow) {
    if (!imagesOnly) { await choose(file); return; }
    setError(""); setRetry(null); setBusy(true);
    const mine = opening.current;
    let chosen: File;
    try {
      // Our own address: the storage does not let a page read from it.
      const response = await fetch(`/api/workspaces/${tenantId}/files/${file.id}/picture`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (mine !== opening.current) { setBusy(false); return; }
      if (!hasHiddenData(bytes)) { setBusy(false); await choose(file); return; }
      chosen = new File([bytes], file.name, { type: file.mime });
    } catch { if (mine === opening.current) { setBusy(false); setError(t("unreadable")); } return; }
    await upload(chosen);
  }
  async function upload(file: File) {
    if (input.current) input.current.value = "";
    await settle(file, uploadCatalogFile(request, tenantId, file, { publicPicture: true }));
  }
  async function settle(file: File, work: Promise<StoredUploadOutcome>) {
    setError(""); setRetry(null); setBusy(true);
    const mine = opening.current, outcome = await work;
    if (mine !== opening.current) { setBusy(false); return; }
    setBusy(false);
    if (outcome.ok) { await choose({ id: outcome.id, name: file.name, mime: file.type, size: file.size, status: outcome.status }); return; }
    const again = outcome.again;
    setError(sentence(outcome)); setRetry(again ? () => () => void settle(file, again()) : null);
  }
  useEffect(() => {
    if (!open) return;
    let live = true;
    request<FileRow[]>(`/api/workspaces/${tenantId}/files`, { method: "GET" }).then((r) => { if (!live) return; if (r.ok) setRows(r.data.filter((f) => f.status === "ready" && (!imagesOnly || f.mime.startsWith("image/")))); else { setError(r.error); setRows([]); } });
    return () => { live = false; setRows(null); };
  }, [open, request, tenantId, imagesOnly]);
  const body = <>
    {error && <UploadAlert message={error} disabled={busy} onRetry={retry} />}
    {imagesOnly && <>
      <Button type="button" variant="outline" className="h-12 w-full rounded-full" disabled={busy} onClick={() => input.current?.click()} data-picture-upload="">
        {busy ? <Spinner decorative size="sm" /> : <Upload aria-hidden="true" />}{t(busy ? "uploading" : "upload")}</Button>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t("upload")} accept={coverAccept} disabled={busy}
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
